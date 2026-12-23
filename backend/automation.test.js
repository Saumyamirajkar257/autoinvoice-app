const test = require('node:test')
const assert = require('node:assert/strict')
Object.assign(process.env, {
  DATA_DIR: require('fs').mkdtempSync(
    require('path').join(require('os').tmpdir(), 'billing-jobs-'),
  ),
  FIRESTORE_MIRROR: 'false',
  FIREBASE_SERVICE_ACCOUNT_PATH: 'disabled',
  EMAIL_MODE: 'capture',
  SESSION_SIGNING_KEY: require('crypto').randomBytes(48).toString('hex'),
})
const db = require('./database')
const { make, record, credit, saveRecord } = require('./documents')
const { today, balance, decimalString } = require('../frontend/src/finance.mjs')
const worker = require('./worker')
const { startCapture } = require('./capture')
const { localDay } = require('./schedules')
function seed(w, options = {}) {
  w.profile = {
    businessName: 'Maple & Co',
    state: '27',
    registered: true,
    gstin: '27ABCDE1234F1Z5',
  }
  w.clients = [{ id: 'a', company: 'Sample', email: 'client@example.invalid' }]
  w.mail = worker.preferences.parse(options.mail || {})
  return make(
    w,
    {
      created: today(),
      due: today(),
      client: 'Sample',
      clientId: 'a',
      clientEmail: w.clients[0].email,
      place: '27',
      template: 'Editorial',
      items: [
        { description: 'Editing', quantity: '1', rate: '100.15', tax: '18' },
        { description: 'Paper', quantity: '1', rate: '11.02', tax: 5 },
      ],
      ...options,
    },
    null,
    true,
  )
}
test('partial line credits reconcile all tax components and reject excess adjustments', () => {
  const w = db.workspace(),
    d = seed(w)
  assert.throws(() => credit(w, d, 'Test', ['999', '0']))
  for (let i = 0; i < 5; i++) credit(w, d, 'Return', ['0.39', '0.10'])
  assert.equal(balance(d), d.total - 245)
  assert.equal(d.status, 'Partially credited')
  credit(w, d, 'Remaining')
  assert.equal(balance(d), 0)
  assert.throws(() => credit(w, d, 'Duplicate'))
  for (const k of ['total', 'taxable', 'taxMinor', 'cgst', 'sgst'])
    assert.equal(
      w.invoices.slice(0, -1).reduce((n, c) => n + c[k], 0),
      d[k],
    )
  const v = db.workspace(),
    p = seed(v)
  credit(v, p, 'Return', ['1', '0'])
  record(
    v,
    p,
    {
      amount: decimalString(balance(p), 'INR'),
      reference: 'Transfer 123',
      method: 'Cash',
      date: today(),
    },
    'record-payment',
  )
  assert.equal(p.status, 'Paid')
  assert.throws(() => credit(v, p, 'Overcredit'))
})
test('SMTP multipart attachments, throttled retry, interrupted claim and restart', async (t) => {
  const messages = []
  const server = await startCapture((raw, done) => {
    messages.push(raw)
    if (messages.length === 1) done(Object.assign(Error('Temporary'), { responseCode: 451 }))
    else done(null, 'Stored locally')
  })
  t.after(() => server.close())
  await require('./services/emailService').verify()
  const now = Date.now()
  db.change('one', 'seed', (w) => {
    const d = seed(w, { mail: { autoInvoice: true } })
    worker.onIssue(w, d, now)
    assert.throws(() => worker.onIssue(w, d, now))
    assert.throws(() => worker.queue(d, 'Document', 'dup'))
  })
  const job = () => db.get('one').invoices[0].deliveries[0]
  await Promise.all([worker.tick(now), worker.tick(now)])
  assert.equal(job().status, 'Retry scheduled')
  assert.equal(messages.length, 1)
  await worker.tick(now + 59000)
  assert.equal(messages.length, 1)
  delete require.cache[require.resolve('./worker')]
  await require('./worker').tick(now + 60000)
  assert.equal(job().status, 'Captured locally')
  assert.equal(messages.length, 2)
  assert.equal(job().attempts, 2)
  for (const re of [
    /Content-Type: text\/plain/i,
    /Content-Type: text\/html/i,
    /application\/pdf/i,
    /JVBERi0/,
    /Message-ID:/i,
  ])
    assert.match(messages[1], re)
  db.change('one', 'interrupted', (w) =>
    Object.assign(w.invoices[0].deliveries[0], { status: 'Sending', started: now }),
  )
  await worker.tick(now + 301000)
  assert.equal(job().status, 'Check provider')
  assert.equal(messages.length, 2)
  db.change('one', 'review', (w) => worker.retry(w, job().id))
  await worker.tick(now + 302000)
  assert.equal(job().status, 'Captured locally')
})
test('weekly automatic issue, time zones, statement, reminders and payment acknowledgments', async (t) => {
  const sent = []
  const server = await startCapture((raw, done) => {
    sent.push(raw)
    done(null, 'Saved')
  })
  t.after(() => server.close())
  const now = Date.parse('2025-01-20T19:00Z')
  assert.equal(localDay({ mail: { timezone: 'America/New_York' } }, now), '2025-01-20')
  db.change('two', 'calendar', (w) => {
    const d = seed(w, {
      created: '2025-01-01',
      due: '2025-01-04',
      mail: { autoRecurring: true, upcoming: true, overdue: true, acknowledge: true },
    })
    saveRecord(w, 'recurring', {
      source: d.id,
      next: '2025-01-21',
      frequency: 'Weekly',
      automatic: true,
      end: '2025-01-21',
    })
  })
  await Promise.all([worker.tick(now), worker.tick(now)])
  await worker.tick(now)
  const w = db.get('two')
  assert.equal(w.invoices.length, 2)
  assert.equal(w.recurring[0].next, '2025-01-28')
  assert.equal(w.recurring[0].paused, true)
  assert.equal(sent.length, 3)
  assert.equal(w.invoices[0].deliveries.length, 2)
  assert.equal(w.invoices[1].deliveries[0].kind, 'Reminder')
  db.change('two', 'pay', (w) => {
    const d = w.invoices[0]
    worker.queue(d, 'Reminder', 'manual')
    record(
      w,
      d,
      { amount: decimalString(d.total, 'INR'), method: 'Cash', date: today(), reference: 'REF123' },
      'record-payment',
    )
    worker.onPayment(w, d, d.payments[0])
    worker.statement(w, 'a', 'statement')
  })
  await worker.tick()
  assert.equal(sent.length, 5)
  assert.equal(db.get('two').statements[0].status, 'Captured locally')
  assert.equal(db.get('two').invoices[0].deliveries[1].status, 'Skipped')
})
test('a fresh process drains durable jobs, permanent SMTP rejection and stale reminders stay unsent', async (t) => {
  let accepted = 0
  const server = await startCapture((raw, done) => {
    if (raw.includes('fail@example.invalid'))
      return done(Object.assign(Error('Declined'), { responseCode: 550 }))
    accepted++
    done(null, 'ok')
  })
  t.after(() => server.close())
  for (const key of ['normal', 'failed', 'cancelled', 'changed']) {
    db.change(key, 'issue', (w) => {
      const d = seed(w, key === 'failed' ? { clientEmail: 'fail@example.invalid' } : {})
      worker.queue(d, key === 'changed' || key === 'cancelled' ? 'Reminder' : 'Document', key)
      if (key === 'cancelled') d.status = 'Cancelled'
      if (key === 'changed')
        record(
          w,
          d,
          { amount: '7', method: 'Cash', date: today(), reference: 'Changed' },
          'record-payment',
        )
    })
  }
  const restart = () =>
    new Promise((resolve, reject) => {
      require('node:child_process').execFile(
        process.execPath,
        ['-e', "require('./worker').tick().then(()=>process.exit(0))"],
        { cwd: __dirname, timeout: 20000 },
        (err) => (err ? reject(err) : resolve()),
      )
    })
  await restart()
  await restart()
  const status = (key) => db.get(key).invoices[0].deliveries[0].status
  assert.equal(accepted, 1)
  assert.equal(status('normal'), 'Captured locally')
  assert.equal(status('failed'), 'Failed')
  assert.equal(status('cancelled'), 'Skipped')
  assert.equal(status('changed'), 'Skipped')
})
