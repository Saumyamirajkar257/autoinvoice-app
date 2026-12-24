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
const cloudEnabled = () => process.env.FIRESTORE_MIRROR === 'true' && Boolean(firestore)
const pending = new Set()
function track(promise) {
  pending.add(promise)
  promise.finally(() => pending.delete(promise))
  return promise
}
function persistUsers(users) {
  if (!cloudEnabled()) return
  const ref = firestore.collection('appMeta').doc('users')
  return track(
    firestore
      .runTransaction(async (t) => {
        const snap = await t.get(ref)
        const existing = Array.isArray(snap.data()?.users) ? snap.data().users : []
        const byId = new Map(existing.map((u) => [u.id, u]))
        for (const u of users) byId.set(u.id, u)
        t.set(ref, { users: [...byId.values()], updatedAt: new Date().toISOString() })
      })
      .catch((e) => console.error('Cloud users sync failed:', e.message || e)),
  )
}
function persistSpace(uid, w) {
  if (!cloudEnabled()) return
  const ref = firestore.collection('workspaceSnapshots').doc(encodeURIComponent(uid))
  return track(
    firestore
      .runTransaction(async (t) => {
        const old = await t.get(ref)
        if (!old.exists || (old.data()?.version || 0) < w.version) t.set(ref, w)
      })
      .catch((e) => console.error('Cloud workspace sync failed:', e.message || e)),
  )
}
async function hydrate() {
  if (!cloudEnabled()) return false
  try {
    const [usersSnap, spacesSnap] = await Promise.all([
      firestore.collection('appMeta').doc('users').get(),
      firestore.collection('workspaceSnapshots').get(),
    ])
    const cloudUsers = Array.isArray(usersSnap.data()?.users) ? usersSnap.data().users : []
    transaction(
      (data) => {
        const byId = new Map(data.users.map((u) => [u.id, u]))
        for (const u of cloudUsers) {
          if (u?.id && u?.email) byId.set(u.id, u)
        }
        data.users = [...byId.values()]
        for (const doc of spacesSnap.docs) {
          const uid = decodeURIComponent(doc.id)
          const remote = doc.data()
          const local = Object.hasOwn(data.spaces, uid) ? data.spaces[uid] : null
          if (remote && (!local || (remote.version || 0) >= (local.version || 0))) {
            Object.defineProperty(data.spaces, uid, {
              enumerable: true,
              writable: true,
              configurable: true,
              value: remote,
            })
          }
        }
      },
      { syncUsers: false },
    )
    console.log(
      'Hydrated from Firestore:',
      cloudUsers.length,
      'users,',
      spacesSnap.size,
      'workspaces',
    )
    return true
  } catch (e) {
    console.error('Firestore hydrate failed:', e.message || e)
    return false
  }
}
async function flush() {
  if (pending.size) await Promise.allSettled([...pending])
}
function transaction(fn, { syncUsers = true } = {}) {
  const release = lock.lockSync(dir, { stale: 60000 })
  try {
    const data = load()
    const usersBefore = data.users.length
    const result = fn(data)
    const temp = file + '.' + crypto.randomUUID() + '.tmp'
    fs.writeFileSync(temp, JSON.stringify(data), { mode: 0o600, flag: 'wx', flush: true })
    fs.renameSync(temp, file)
    if (syncUsers && data.users.length !== usersBefore) persistUsers(data.users)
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
  persistSpace(uid, w)
  return w
}
module.exports = {
  load,
  transaction,
  get,
  change,
  workspace,
  dir,
  hydrate,
  flush,
  storageMode: () => (cloudEnabled() ? 'firestore' : 'local-ephemeral'),
}
