const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const lock = require('proper-lockfile')
const { firestore } = require('./middleware/auth')
const { check } = require('../frontend/src/finance.mjs')
const dir = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'))
fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
const file = path.join(dir, 'workspace-v3.json')
function read(name, fallback) {
  const f = path.join(dir, name)
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : fallback
}
function workspace() {
  return {
    profile: {},
    clients: [],
    products: [],
    expenses: [],
    invoices: [],
    recurring: [],
    events: [],
    version: 0,
  }
}
function migrate() {
  const users = read('auth_users.json', [])
  const spaces = {}
  for (const u of users) {
    const w = workspace()
    spaces[u.id] = w
    w.clients = read('clients.json', [])
      .filter((c) => c.uid === u.id)
      .map((c) => ({ ...c, id: String(c.id) }))
    // Retain original financial history separately when ownership is certain.
    w.legacy = read('invoices.json', []).filter((i) => i.uid === u.id)
  }
  return { schema: 3, users, spaces }
}
function load() {
  const data = read('workspace-v3.json', undefined)
  if (data === undefined) return migrate()
  check(
    data?.schema === 3 && data.spaces && Array.isArray(data.users),
    'Invalid workspace. Restore a verified backup.',
  )
  return data
}
function transaction(fn) {
  const release = lock.lockSync(dir, { stale: 60000 })
  try {
    const data = load()
    const result = fn(data)
    const temp = file + '.' + crypto.randomUUID() + '.tmp'
    fs.writeFileSync(temp, JSON.stringify(data), { mode: 0o600, flag: 'wx', flush: true })
    fs.renameSync(temp, file)
    return result
  } finally {
    release()
  }
}
function get(uid, data = load()) {
  return Object.hasOwn(data.spaces, uid) ? data.spaces[uid] : workspace()
}
function change(uid, action, fn) {
  const w = transaction((data) => {
    const w = get(uid, data)
    fn(w)
    w.version++
    w.events.unshift({ action, time: new Date().toISOString() })
    Object.defineProperty(data.spaces, uid, {
      enumerable: true,
      writable: true,
      configurable: true,
      value: w,
    })
    return w
  })
  if (process.env.FIRESTORE_MIRROR === 'true') {
    if (!firestore) console.error('Mirror unavailable')
    else {
      const ref = firestore.collection('workspaceSnapshots').doc(encodeURIComponent(uid))
      firestore
        .runTransaction(async (t) => {
          const old = await t.get(ref)
          if (!old.exists || old.data().version < w.version) t.set(ref, w)
        })
        .catch(() => console.error('Workspace mirror failed. Local version retained.'))
    }
  }
  return w
}
module.exports = { load, transaction, get, change, workspace, dir }
