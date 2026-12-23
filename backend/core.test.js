const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const temp = () => fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'invoice-test-'))
Object.assign(process.env, {
  DATA_DIR: temp(),
  FIRESTORE_MIRROR: 'false',
  FIREBASE_SERVICE_ACCOUNT_PATH: 'disabled',
  EMAIL_MODE: 'capture',
  SESSION_SIGNING_KEY: require('crypto').randomBytes(48).toString('hex'),
})
const app = require('./server')
const { calculate, today, balance } = require('../frontend/src/finance.mjs')
const item = { quantity: '1.25', rate: '80', tax: 18, description: 'Design' }
const doc = {
  currency: 'INR',
  registered: true,
  state: '27',
  place: '27',
  items: [item],
  template: 'Editorial',
  created: today(),
  client: 'Test',
  clientEmail: 'test@example.invalid',
}
test('fractional, inclusive, interstate, mixed discounts and rounding', () => {
  assert.equal(calculate(doc).cgst, 900)
  assert.equal(calculate({ ...doc, place: '29' }).igst, 1800)
  assert.equal(
    calculate({ ...doc, inclusive: true, items: [{ ...item, rate: 118, quantity: 1 }] }).taxable,
    10000,
  )
  const mixed = calculate({
    ...doc,
    discount: 10,
    items: [
      { ...item, discount: 20, discountType: 'fixed' },
      { ...item, tax: 5 },
    ],
  })
  assert.equal(mixed.total, 17946)
  assert.equal(calculate({ ...doc, items: [{ ...item, rate: '0.50' }], roundOff: true }).total, 100)
  assert.equal(calculate({ ...doc, items: [{ ...item, rate: '0' }] }).total, 0)
  assert.equal(
    calculate({ ...doc, currency: 'KWD', items: [{ ...item, tax: 0, rate: '0.004' }] }).total,
    5,
  )
  assert.equal(
    calculate({ ...doc, items: [{ ...item, rate: '99999999999' }] }).total,
    14749999999853,
  )
  for (const rate of [-1, NaN, '0.001', '', '9999999999999'])
    assert.throws(() => calculate({ ...doc, items: [{ ...item, rate }] }))
})
test('isolated accounts, lifecycle, reconciliation, portal and conversion', async (t) => {
  const sink = await require('./capture').startCapture()
  t.after(() => sink.close())
  const server = app.listen(0, '127.0.0.1')
  await require('events').once(server, 'listening')
  t.after(() => server.close())
  let token = ''
  async function call(url, body, code = 200, method = body ? 'POST' : 'GET') {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + url, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await r.json()
    assert.equal(r.status, code, url + ' ' + (data.error || ''))
    return data
  }
  await call('workspace', undefined, 401)
  const signup = async (email) =>
    (await call('auth/signup', { fullName: 'Test', email, password: 'private-test-only' })).token
  const other = await signup('other@example.invalid')
  token = await signup('owner@example.invalid')
  await call('auth/login', { email: 'owner@example.invalid', password: 'wrong' }, 401)
  token = (
    await call('auth/login', { email: 'owner@example.invalid', password: 'private-test-only' })
  ).token
  const owner = token
  await call('admin/overview', undefined, 403)
  await call(
    'profile',
    { businessName: 'Studio', registered: true, state: '27', gstin: '27ABCDE1234F1Z5' },
    200,
    'PUT',
  )
  const clientId = (await call('clients', { company: 'Test' })).clients[0].id
  await call('clients', { company: 'Test' }, 422)
  await call('clients/import', [{ company: 'Another' }, { company: 'Test' }], 422)
  assert.equal((await call('clients')).length, 1)
  await call('products/import', [{ description: 'Service', rate: 120, sku: 'ABC' }])
  const product = (await call('products'))[0]
  await call('products/' + product.id, { ...product, archived: true }, 200, 'PUT')
  assert.equal((await call('products'))[0].archived, true)
  await call(
    'expenses',
    { receipt: 'data:image/png;base64,AAAA', title: 'X', category: 'Y', amount: 10, date: today() },
    422,
  )
  await call('expenses', { title: 'Taxi', category: 'Travel', amount: 120, date: today() })
  const fields = { ...doc, clientId, total: 1, status: 'Paid', number: 'INV-01', issue: true }
  const requestKey = require('crypto').randomUUID()
  const d = (await call('invoices', { ...fields, requestKey })).invoices[0]
  await call('invoices', { ...fields, number: '', requestKey }, 422)
  assert.equal(d.total, 11800)
  assert.equal(d.status, 'Issued')
  const url = 'invoices/' + d.id + '/'
  await call('invoices', fields, 422)
  await call(url.slice(0, -1), fields, 422, 'PUT')
  token = other
  assert.equal((await call('invoices')).length, 0)
  await call(url + 'share', {}, 404)
  await call('clients/' + clientId, { company: 'No' }, 404, 'PUT')
  token = owner
  const link = (await call(url + 'share', {})).invoices[0].link.token
  const portal = 'public/invoices/' + link
  token = ''
  await call('public/invoices/INV-01', undefined, 404)
  const pay = { reference: 'test-ref', amount: 40, date: today(), method: 'UPI' }
  const pending = await call(portal + '/confirm-payment', pay)
  assert.equal(pending.paid, 0)
  assert(!pending.link && !pending.history)
  await call(portal + '/confirm-payment', pay, 422)
  token = owner
  const id = pending.payments[0].id
  assert.equal(pending.payments[0].reference, undefined)
  assert.equal(pending.requestKey, undefined)
  assert.equal(pending.items[0].productId, undefined)
  assert.equal(balance((await call(url + 'verify', { id })).invoices[0]), 7800)
  await call(url + 'verify', { id }, 422)
  await call(url + 'record-payment', { ...pay, reference: 'another', amount: 90 }, 422)
  assert.equal(
    (await call(url + 'record-payment', { ...pay, reference: 'other', amount: 78 })).invoices[0]
      .status,
    'Paid',
  )
  assert.equal((await call(url + 'refund', { ...pay, reference: 'return' })).invoices[0].paid, 7800)
  const schedule = (await call('recurring', { source: d.id, next: today(), frequency: 'Monthly' }))
    .recurring[0]
  const generate = 'recurring/' + schedule.id + '/generate'
  const generated = await call(generate, { occurrence: today() })
  assert.equal(generated.invoices[0].status, 'Draft')
  await call(generate, { occurrence: today() }, 422)
  assert.equal(require('./schedules').advance('2024-01-31', 1), '2024-02-29')
  await call(url + 'reminder', { date: today() })
  const send = { kind: 'Reminder', message: 'Test reminder', key: require('crypto').randomUUID() }
  const sent = await call(url + 'send', send)
  assert.equal(sent.invoices.find((x) => x.id === d.id).deliveries[0].status, 'Queued')
  await require('./worker').tick()
  assert.equal(
    (await call('invoices')).find((x) => x.id === d.id).deliveries[0].status,
    'Captured locally',
  )
  await call(url + 'send', send, 422)
  await call(url + 'revoke', {})
  await call(portal, undefined, 404)
  const q = (await call('invoices', { ...fields, kind: 'Quotation', number: '', due: today() }))
    .invoices[0]
  const quote = 'invoices/' + q.id + '/'
  const share = (await call(quote + 'share', {})).invoices[0].link
  await call('public/invoices/' + share.token + '/approve', {})
  const draft = (await call(quote + 'convert', {})).invoices[0]
  await call(quote + 'convert', {}, 422)
  await call('invoices/' + draft.id, { ...draft, issue: true }, 200, 'PUT')
  const note = (await call('invoices/' + draft.id + '/credit', { reason: 'Returned' })).invoices[0]
  assert.equal(note.kind, 'Credit note')
  const drafts = await call('invoices', { ...doc, clientId })
  const revision = drafts.invoices[0]
  const editPath = 'invoices/' + revision.id
  await call(editPath, { ...revision, notes: 'first revision' }, 200, 'PUT')
  await call(editPath, { ...revision, notes: 'stale revision' }, 422, 'PUT')
  await call(editPath + '/cancel', {})
  await call(editPath + '/record-payment', pay, 422)
  await call('clients/' + clientId, { company: 'Test', archived: true }, 200, 'PUT')
  assert((await call('invoices')).some((x) => x.id === d.id))
  const backup = path.join(temp(), 'backup.json')
  const target = path.join(temp(), 'restored')
  const { snapshot, restore } = require('./backup')
  snapshot(backup)
  restore(backup, target)
  const restored = require(path.join(target, 'workspace-v3.json'))
  assert.equal(
    Object.values(restored.spaces)
      .flatMap((w) => w.invoices)
      .find((x) => x.id === d.id).paid,
    7800,
  )
  assert.throws(() => restore(backup, target))
  assert.throws(() => snapshot(backup))
})
