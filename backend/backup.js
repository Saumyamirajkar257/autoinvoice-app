const fs = require('node:fs')
const path = require('node:path')
const { check } = require('../frontend/src/finance.mjs')
const db = require('./database')
function snapshot(target) {
  const data = db.load()
  check(data.schema === 3, 'Invalid store.')
  fs.writeFileSync(target, JSON.stringify(data), { mode: 0o600, flag: 'wx', flush: true })
}
function restore(source, target) {
  const data = JSON.parse(fs.readFileSync(source, 'utf8'))
  check(
    data.schema === 3 &&
      Array.isArray(data.users) &&
      data.spaces &&
      typeof data.spaces === 'object',
    'Incorrect snapshot.',
  )
  for (const w of Object.values(data.spaces)) {
    check(
      Array.isArray(w.invoices) && Array.isArray(w.clients) && Array.isArray(w.expenses),
      'Missing records.',
    )
    for (const r of w.recurring || []) r.automatic = false
    if (w.mail)
      for (const k of Object.keys(w.mail)) if (typeof w.mail[k] === 'boolean') w.mail[k] = false
    for (const j of [...(w.statements || []), ...w.invoices.flatMap((d) => d.deliveries || [])]) {
      if (['Sending', 'Retry scheduled', 'Queued'].includes(j.status)) j.status = 'Skipped'
      delete j.claim
    }
    for (const d of w.invoices) {
      const net = d.payments.reduce(
        (sum, p) =>
          sum + (p.status === 'Verified' ? p.amount : p.status === 'Refunded' ? -p.amount : 0),
        0,
      )
      check(d.paid === net && d.total >= net + d.credited && net >= 0, 'Balances do not reconcile.')
      delete d.link
    }
  }
  // Only a new directory can be restored. Existing stores are never replaced.
  fs.mkdirSync(target, { mode: 0o700 })
  fs.writeFileSync(path.join(target, 'workspace-v3.json'), JSON.stringify(data), {
    mode: 0o600,
    flag: 'wx',
    flush: true,
  })
}
if (require.main === module) {
  const [mode, source, target] = process.argv.slice(2)
  if (mode === 'save') snapshot(source)
  else if (mode === 'restore') restore(source, target)
  else throw Error('Use save <new file> or restore <snapshot> <new directory>')
}
module.exports = { snapshot, restore }
