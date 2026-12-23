const { randomUUID } = require('node:crypto')
const { z } = require('zod')
const db = require('./database')
const mail = require('./services/emailService')
const { active, balance, money, check } = require('../frontend/src/finance.mjs')
const { lookup } = require('./documents')
const { generate, localDay } = require('./schedules')
const preferences = z.object({
  sender: z
    .string()
    .trim()
    .max(100)
    .regex(/^[^\r\n]*$/)
    .default(''),
  replyTo: z.email().or(z.literal('')).default(''),
  timezone: z
    .string()
    .max(64)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: zone })
        return true
      } catch {
        return false
      }
    }, 'Use a valid time zone.')
    .default('Asia/Kolkata'),
  autoInvoice: z.boolean().default(false),
  acknowledge: z.boolean().default(false),
  autoRecurring: z.boolean().default(false),
  upcoming: z.boolean().default(false),
  overdue: z.boolean().default(false),
  before: z.coerce.number().int().min(1).max(30).default(3),
  after: z.coerce.number().int().min(1).max(90).default(7),
  retries: z.coerce.number().int().min(0).max(5).default(3),
})
function mayRemind(d) {
  return active(d) && balance(d) > 0 && !!d.clientEmail
}
function queue(d, kind, key, { message = '', receipt, auto = false, now = Date.now() } = {}) {
  check(mail.mode() !== 'Disabled', 'Configure server email before sending.')
  check(
    !['Draft', 'Cancelled'].includes(d.status) && z.email().safeParse(d.clientEmail).success,
    'Check the recipient and issue first.',
  )
  check(kind !== 'Reminder' || mayRemind(d), 'No outstanding balance.')
  if (kind === 'Receipt')
    check(lookup(d.payments, receipt).status === 'Verified', 'Verify payment first.')
  check(!d.deliveries.some((x) => x.key === key), 'Already requested.')
  if (!auto)
    check(
      !d.deliveries.some(
        (x) =>
          ['Queued', 'Sending', 'Retry scheduled'].includes(x.status) &&
          x.kind === kind &&
          (x.receipt || '') === (receipt || ''),
      ),
      'Delivery already pending.',
    )
  const job = {
    id: randomUUID(),
    key,
    auto,
    kind,
    subject: (kind === 'Document' ? d.kind : kind) + ' · ' + d.id,
    time: new Date(now).toISOString(),
    attempts: 0,
    next: now,
    to: d.clientEmail,
    message,
    ...(kind === 'Reminder' && !auto ? { expectedBalance: balance(d) } : {}),
    receipt: receipt || '',
    status: 'Queued',
    transport: mail.mode(),
  }
  d.deliveries.unshift(job)
  return job
}
function onIssue(w, d, now = Date.now()) {
  if (d.kind !== 'Invoice' || d.status !== 'Issued' || !d.clientEmail || mail.mode() === 'Disabled')
    return
  if (d.schedule ? w.mail?.autoRecurring : w.mail?.autoInvoice)
    queue(d, 'Document', 'issue:' + d.id, { auto: true, now })
}
function onPayment(w, d, p) {
  if (
    p?.status === 'Verified' &&
    w.mail?.acknowledge &&
    d.clientEmail &&
    mail.mode() !== 'Disabled'
  )
    queue(d, 'Receipt', 'ack:' + p.id, { auto: true, receipt: p.id })
}
function jobs(w) {
  return [
    ...(w.statements || []).map((job) => ({ job })),
    ...w.invoices.flatMap((d) => d.deliveries.filter((x) => x.id).map((job) => ({ job, d }))),
  ]
}
function retry(w, id) {
  const job = jobs(w).find((x) => x.job.id === id)?.job
  check(
    job && ['Failed', 'Check provider'].includes(job.status) && job.transport === mail.mode(),
    'Review this delivery before retrying.',
  )
  job.status = 'Queued'
  job.next = Date.now()
  job.attempts = 0
  delete job.reason
}
function statement(w, id, key) {
  const c = lookup(w.clients, id)
  check(
    mail.mode() !== 'Disabled' && z.email().safeParse(c.email).success,
    'Check client email and server settings.',
  )
  const docs = w.invoices.filter(
    (d) => d.clientId === id && (active(d) || d.kind === 'Credit note'),
  )
  check(docs.length, 'No issued invoice history.')
  w.statements ??= []
  check(
    !w.statements.some(
      (j) =>
        j.key === key ||
        (j.clientId === id && ['Queued', 'Sending', 'Retry scheduled'].includes(j.status)),
    ),
    'Statement already requested.',
  )
  w.statements.unshift({
    id: randomUUID(),
    key,
    clientId: id,
    to: c.email,
    subject: 'Client statement',
    kind: 'Statement',
    transport: mail.mode(),
    attempts: 0,
    next: Date.now(),
    status: 'Queued',
    time: new Date().toISOString(),
  })
}
const due = (j, now) => ['Queued', 'Retry scheduled'].includes(j.status) && j.next <= now
function reminderKey(w, d, now) {
  if (!mayRemind(d) || !d.due || !w.mail || mail.mode() === 'Disabled') return
  const days = (Date.parse(d.due) - Date.parse(localDay(w, now))) / 86400000
  const key =
    w.mail.upcoming && days === w.mail.before
      ? 'before:' + d.due
      : w.mail.overdue && days <= -w.mail.after
        ? 'overdue:' + d.due
        : null
  if (
    key &&
    !d.deliveries.some(
      (x) =>
        x.key === key ||
        (x.kind === 'Reminder' &&
          ['Queued', 'Sending', 'Retry scheduled', 'Check provider'].includes(x.status)) ||
        (x.kind === 'Reminder' &&
          ['Captured locally', 'Provider accepted'].includes(x.status) &&
          localDay(w, Date.parse(x.finished || x.time)) === localDay(w, now)),
    )
  )
    return key
}
function ready(w, s, now) {
  return s.automatic && !s.paused && s.next <= localDay(w, now)
}
function processCalendar(uid, view, now) {
  for (const row of view.recurring.filter((x) => ready(view, x, now))) {
    try {
      db.change(uid, 'Recurring issue · ' + row.source, (w) => {
        const s = lookup(w.recurring, row.id)
        check(ready(w, s, now), 'Schedule changed.')
        const d = generate(w, row.id, row.next, now, true)
        onIssue(w, d, now)
      })
    } catch (e) {
      if (e.safe || e.name === 'ZodError')
        db.change(uid, 'Review recurring schedule', (w) => {
          const s = lookup(w.recurring, row.id)
          if (s.next === row.next && s.automatic) {
            s.paused = true
            s.failure = e.safe ? e.message : 'Review schedule fields.'
          }
        })
      else throw e
    }
  }
  const reminders = view.invoices.filter((d) => reminderKey(view, d, now))
  if (reminders.length)
    db.change(uid, 'Scheduled reminder review', (w) => {
      for (const { id } of reminders) {
        const d = lookup(w.invoices, id)
        const key = reminderKey(w, d, now)
        if (key) queue(d, 'Reminder', key, { auto: true, now })
      }
    })
  return reminders.length || view.recurring.some((x) => ready(view, x, now))
}
function eligible(w, job, d, now) {
  if (job.transport !== mail.mode() || mail.mode() === 'Disabled') return false
  if (job.kind === 'Statement')
    return w.clients.some((c) => c.id === job.clientId && c.email === job.to)
  if (!d || d.clientEmail !== job.to || ['Draft', 'Cancelled'].includes(d.status)) return false
  if (
    job.kind === 'Receipt' &&
    !d.payments.some((p) => p.id === job.receipt && p.status === 'Verified')
  )
    return false
  if (job.kind === 'Reminder') {
    if (!mayRemind(d) || (job.expectedBalance !== undefined && balance(d) !== job.expectedBalance))
      return false
    if (job.auto)
      return job.key.startsWith('before:')
        ? w.mail?.upcoming && d.due > localDay(w, now)
        : w.mail?.overdue && d.due < localDay(w, now)
  }
  if (job.auto && job.kind === 'Document')
    return d.status !== 'Credited' && (d.schedule ? w.mail?.autoRecurring : w.mail?.autoInvoice)
  if (job.auto && job.kind === 'Receipt') return w.mail?.acknowledge
  return true
}
async function prepare(w, d, j) {
  const pdf = require('./services/pdfService')
  if (j.kind === 'Statement') {
    const client = lookup(w.clients, j.clientId)
    return [
      w.profile,
      'Hello ' + client.company + ',\n\nYour account statement is attached.',
      { filename: 'Statement.pdf', content: pdf.statement(w, client) },
    ]
  }
  const p = j.receipt ? lookup(d.payments, j.receipt) : null
  const text =
    j.message ||
    'Hello ' +
      d.client +
      ',\n\n' +
      (p
        ? 'We recorded your payment of ' +
          money(p.amount, d.currency) +
          ' for ' +
          d.id +
          '. Your receipt is attached.'
        : j.kind === 'Reminder'
          ? money(balance(d), d.currency) +
            ' remains outstanding on ' +
            d.id +
            ', due ' +
            d.due +
            '. Please contact us if you have already paid.'
          : 'Your ' +
            d.kind.toLowerCase() +
            ' ' +
            d.id +
            ' for ' +
            money(d.total, d.currency) +
            ' is attached.') +
      '\n\n' +
      d.business.businessName
  return [
    d.business,
    text,
    { filename: (p ? 'Receipt-' : '') + d.id + '.pdf', content: await pdf.render(d, p) },
  ]
}
async function deliver(uid, id, now = Date.now()) {
  const claim = randomUUID()
  const w = db.change(uid, 'Mail queue review', (w) => {
    const row = jobs(w).find((x) => x.job.id === id)
    if (!row || !due(row.job, now)) return
    const { job, d } = row
    if (!eligible(w, job, d, now)) {
      job.status = 'Skipped'
      return
    }
    delete job.reason
    Object.assign(job, { status: 'Sending', claim, started: now, attempts: job.attempts + 1 })
  })
  const row = jobs(w).find((x) => x.job.claim === claim)
  if (!row) return
  const { job, d } = row
  let update
  try {
    const [brand, text, file] = await prepare(w, d, job)
    // Check the current balance and cancellation state again after PDF generation.
    const live = db.get(uid)
    const current = jobs(live).find((x) => x.job.claim === claim)
    if (
      !current ||
      !eligible(live, job, current.d, now) ||
      (job.kind === 'Reminder' && balance(d) !== balance(current.d))
    )
      update = { status: 'Skipped' }
    else update = await mail.dispatch(job, brand, w.mail || {}, text, file)
  } catch (e) {
    const transient =
      (e.responseCode >= 400 && e.responseCode < 500) ||
      (['ECONNECTION', 'EDNS', 'ESOCKET', 'ETIMEDOUT'].includes(e.code) &&
        ['CONN', 'EHLO', 'STARTTLS'].includes(e.command))
    const uncertain =
      !e.responseCode &&
      ['ESOCKET', 'ETIMEDOUT', 'ECONNECTION', 'ECONNRESET'].includes(e.code) &&
      !transient
    const again = transient && job.attempts <= (w.mail?.retries ?? 3)
    update = {
      status: again ? 'Retry scheduled' : uncertain ? 'Check provider' : 'Failed',
      reason: e.responseCode
        ? 'SMTP ' + e.responseCode
        : 'Check server configuration and recipient',
      next: now + 60000 * 2 ** (job.attempts - 1),
    }
  }
  db.change(uid, update.status + ' · ' + job.subject, (w) => {
    const current = jobs(w).find((x) => x.job.claim === claim)
    if (!current) return
    current.job.history ??= []
    current.job.history.push({
      attempt: job.attempts,
      time: new Date(now).toISOString(),
      status: update.status,
      reason: update.reason,
    })
    Object.assign(current.job, update, { finished: new Date(now).toISOString() })
    delete current.job.claim
    if (
      update.status === 'Provider accepted' &&
      job.kind === 'Document' &&
      current.d.status === 'Issued'
    )
      current.d.status = 'Sent'
    if (
      ['Provider accepted', 'Captured locally'].includes(update.status) &&
      job.kind === 'Reminder'
    )
      delete current.d.remindOn
  })
}
async function runTick(now = Date.now()) {
  const { spaces } = db.load()
  for (const [uid, w] of Object.entries(spaces)) {
    try {
      const changed = processCalendar(uid, w, now)
      const pending = jobs(changed ? db.get(uid) : w)
      if (pending.some(({ job: j }) => j.status === 'Sending' && now - j.started > 300000)) {
        db.change(uid, 'Interrupted delivery requires review', (w) => {
          for (const { job } of jobs(w))
            if (job.status === 'Sending' && now - job.started > 300000) {
              job.status = 'Check provider'
              delete job.claim
            }
        })
      }
      const recent = pending.filter(({ job }) => job.started > now - 60000).length
      for (const { job } of pending
        .filter((x) => due(x.job, now))
        .reverse()
        .slice(0, Math.max(0, 20 - recent))) {
        await deliver(uid, job.id, now)
      }
    } catch {
      console.error('Billing worker tick failed for one workspace. Will retry.')
    }
  }
}
let activeRun = null
let rerun = false
async function tick(now = Date.now()) {
  if (activeRun) await activeRun
  return runTick(now)
}
function kick() {
  if (activeRun) {
    rerun = true
    return activeRun
  }
  activeRun = new Promise((resolve) => {
    setImmediate(async () => {
      try {
        do {
          rerun = false
          await runTick()
        } while (rerun)
      } catch {
        console.error('Worker could not read the billing store.')
      } finally {
        activeRun = null
        resolve()
      }
    })
  })
  return activeRun
}
function start(ms = 15000) {
  const timer = setInterval(kick, ms)
  timer.unref()
  kick()
  return timer
}
module.exports = {
  preferences,
  queue,
  onIssue,
  onPayment,
  jobs,
  retry,
  statement,
  tick,
  kick,
  start,
  deliver,
}
