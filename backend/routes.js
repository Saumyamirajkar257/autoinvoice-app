const router = require('express').Router()
const crypto = require('node:crypto')
const bcrypt = require('bcryptjs')
const { z } = require('zod')
const db = require('./database')
const { requireAuth, generateToken, requireAdmin } = require('./middleware/auth')
const { emailLimiter, authLimiter } = require('./middleware/rateLimiter')
const {
  lookup,
  record,
  make,
  convert,
  credit,
  profile,
  schemas,
  saveRecord,
  name,
} = require('./documents')
const { check, today, balance, active } = require('../frontend/src/finance.mjs')
const worker = require('./worker')
const mail = require('./services/emailService')
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
const pdf = async (d, p) => require('./services/pdfService').render(d, p)
router.post(
  '/auth/:mode',
  authLimiter,
  asyncRoute(async (req, res) => {
    const { mode } = req.params
    const input = z
      .object({ email: z.email().max(250), password: z.string().min(1).max(128) })
      .parse(req.body)
    const key = input.email.toLowerCase()
    let user = db.load().users.find((x) => x.email.toLowerCase() === key)
    if (mode === 'signup') {
      const fullName = name.parse(req.body.fullName)
      check(
        input.password.length >= 10 && Buffer.byteLength(input.password) <= 72,
        'Use at least 10 characters and at most 72 bytes.',
      )
      const passwordHash = await bcrypt.hash(input.password, 12)
      user = {
        id: 'usr_' + crypto.randomUUID(),
        email: key,
        fullName,
        passwordHash,
        createdAt: new Date().toISOString(),
      }
      db.transaction((data) => {
        check(!data.users.some((x) => x.email.toLowerCase() === key), 'Account already registered.')
        data.users.push(user)
      })
    } else if (
      mode !== 'login' ||
      !user ||
      !(await bcrypt.compare(input.password, user.passwordHash))
    ) {
      return res.status(401).json({ error: 'Check your email and password.' })
    }
    res.json({ token: generateToken(user) })
  }),
)
function findLink(token) {
  if (/^[a-f0-9]{64}$/.test(token)) {
    for (const [uid, w] of Object.entries(db.load().spaces)) {
      const d = w.invoices.find((x) => x.link?.token === token && x.link.expires > Date.now())
      if (d) return { uid, d }
    }
  }
  throw Object.assign(Error('Link unavailable or expired.'), { safe: true, status: 404 })
}
function publicView(d) {
  const {
    history,
    link,
    deliveries,
    requestKey,
    clientId,
    remindOn,
    schedule,
    converted,
    payments,
    ...doc
  } = d
  const { prefix, registered, businessType, ...business } = doc.business
  if (business.showBank === false || !active(d) || balance(d) <= 0) {
    delete business.bank
    delete business.upi
  }
  if (business.showContact === false) {
    delete business.email
    delete business.phone
  }
  if (business.showSignature === false) delete business.signature
  return {
    ...doc,
    business,
    items: d.items.map(({ productId, ...item }) => item),
    payments: payments
      .filter((p) => p.status !== 'Rejected')
      .map(({ id, status, date, amount, remaining, method }) => ({
        id,
        status,
        date,
        amount,
        remaining,
        method,
      })),
  }
}
function share(d) {
  check(!['Draft', 'Cancelled', 'Credited'].includes(d.status), 'Issue this document first.')
  d.link = { token: crypto.randomBytes(32).toString('hex'), expires: Date.now() + 30 * 86400000 }
}
function approve(d) {
  check(
    d.kind === 'Quotation' && ['Issued', 'Sent'].includes(d.status) && d.due >= today(),
    'Quotation unavailable or expired.',
  )
  d.status = 'Approved'
}
function download(res, d, pid) {
  const p = pid ? lookup(d.payments, pid) : null
  check(!p || ['Verified', 'Refunded'].includes(p.status), 'Receipt unavailable.')
  return pdf(d, p).then((bytes) =>
    res
      .type('pdf')
      .attachment((p ? 'Receipt-' + p.id : 'Document-' + d.id) + '.pdf')
      .send(bytes),
  )
}
router.get('/public/invoices/:token', (req, res) =>
  res.json(publicView(findLink(req.params.token).d)),
)
router.get(
  '/public/invoices/:token/pdf',
  asyncRoute(async (req, res) =>
    download(res, publicView(findLink(req.params.token).d), req.query.receipt),
  ),
)
router.post('/public/invoices/:token/:action', (req, res) => {
  const { token, action } = req.params
  const { uid, d } = findLink(token)
  const w = db.change(uid, 'Customer ' + action + ' · ' + d.id, (w) => {
    const current = lookup(w.invoices, d.id)
    check(current.link?.token === token && current.link.expires > Date.now(), 'Link expired.')
    if (action === 'approve' || action === 'decline') {
      approve(current)
      if (action === 'decline') current.status = 'Declined'
    } else {
      check(action === 'confirm-payment', 'Invalid action.')
      record(w, current, req.body, 'submit')
    }
  })
  res.json(publicView(lookup(w.invoices, d.id)))
})
router.use(requireAuth)
router.use((req, res, next) => {
  req.uid = req.user.uid
  req.write = (label, fn) => res.json(db.change(req.uid, label, fn))
  next()
})
router.get(
  '/workspace',
  (req, res, next) => {
    if (req.query.since !== undefined && String(db.get(req.uid).version) === req.query.since)
      return res.json({ version: Number(req.query.since) })
    next()
  },
  (req, res) =>
    res.json({
      ...db.get(req.uid),
      config: { email: mail.mode(), ai: 'Local rules' },
      user: req.user,
    }),
)
router.get('/admin/overview', requireAdmin, (req, res) => res.json({ status: 'online' }))
router.get('/profile', (req, res) => res.json(db.get(req.uid).profile))
router.put('/profile', (req, res) =>
  req.write('Updated business profile', (w) => {
    w.profile = profile.parse(req.body)
  }),
)
for (const key of Object.keys(schemas)) {
  const url = '/' + key
  router.get(url, (req, res) => res.json(db.get(req.uid)[key]))
  router.post(url, (req, res) => req.write('Added ' + key, (w) => saveRecord(w, key, req.body)))
  router.put(url + '/:id', (req, res) =>
    req.write('Updated ' + key, (w) => saveRecord(w, key, req.body, req.params.id)),
  )
  if (['products', 'clients'].includes(key))
    router.post(url + '/import', (req, res) =>
      req.write('Imported ' + key, (w) => {
        for (const row of z.array(z.object({}).passthrough()).max(500).parse(req.body))
          saveRecord(w, key, row)
      }),
    )
}
router.post('/recurring/:id/generate', (req, res) =>
  req.write('Prepared recurring draft', (w) => {
    require('./schedules').generate(w, req.params.id, req.body.occurrence)
  }),
)
router.post(
  '/branding/preview',
  asyncRoute(async (req, res) => {
    const branding = profile.parse({
      ...req.body,
      businessName: req.body.businessName || 'Your business',
    })
    const d = make(
      { profile: branding, invoices: [], clients: [{ id: 'preview' }] },
      {
        clientId: 'preview',
        client: 'Sample client',
        address: 'Pune, Maharashtra',
        currency: branding.currency,
        number: 'SAMPLE-01',
        template: branding.template,
        created: today(),
        due: today(),
        place: branding.state,
        terms: branding.terms,
        items: ['Brand identity', 'Printed stationery'].map((description, i) => ({
          description,
          rate: i ? 500 : 12000,
          quantity: i ? 4 : 1,
          tax: branding.registered && branding.currency === 'INR' ? 18 : 0,
        })),
      },
      null,
      true,
    )
    d.status = 'Sample'
    res.type('pdf').send(await pdf(d))
  }),
)
router.get('/invoices', (req, res) => res.json(db.get(req.uid).invoices))
router.post('/invoices', (req, res) => {
  req.write('Created document', (w) => {
    const key = z.uuid().optional().parse(req.body.requestKey)
    if (key)
      check(
        !w.invoices.some((d) => d.requestKey === key),
        'Already saved. Refresh the document list.',
      )
    const d = make(w, req.body, null, req.body.issue === true)
    if (key) d.requestKey = key
    worker.onIssue(w, d)
  })
  if (req.body.issue === true) worker.kick()
})
router.put('/invoices/:id', (req, res) => {
  req.write('Revised ' + req.params.id, (w) =>
    worker.onIssue(
      w,
      make(w, req.body, lookup(w.invoices, req.params.id), req.body.issue === true),
    ),
  )
  if (req.body.issue === true) worker.kick()
})
router.post(
  '/preview',
  asyncRoute(async (req, res) => {
    const w = db.get(req.uid)
    const doc = make({ ...w, invoices: [] }, { ...req.body, number: req.body.number || 'DRAFT' })
    res.type('pdf').send(await pdf(doc))
  }),
)
router.get(
  '/invoices/:id/pdf',
  asyncRoute(async (req, res) =>
    download(res, lookup(db.get(req.uid).invoices, req.params.id), req.query.receipt),
  ),
)
router.put('/mail', (req, res) => {
  req.write('Updated email settings', (w) => {
    w.mail = worker.preferences.parse(req.body)
    check(
      mail.mode() !== 'Disabled' || !Object.values(w.mail).includes(true),
      'Configure the email server first.',
    )
  })
  worker.kick()
})
router.post(
  '/mail/test',
  emailLimiter,
  asyncRoute(async (req, res) => {
    try {
      await mail.verify()
      res.json({ mode: mail.mode() })
    } catch (e) {
      const code = e?.code || (e?.responseCode ? 'SMTP_' + e.responseCode : '')
      const hint =
        code === 'EAUTH' || code === 'SMTP_535' || code === 'HTTP_401' || code === 'HTTP_403'
          ? ' Authentication rejected — check EMAIL_FROM and your email API key/password.'
          : ['ETIMEDOUT', 'ECONNECTION', 'ENETUNREACH', 'EHOSTUNREACH'].includes(code)
            ? ' Outbound SMTP port unreachable — set EMAIL_MODE=api with Brevo or Resend over HTTPS.'
            : ''
      res
        .status(422)
        .json({ error: 'Connection failed.' + hint + (code ? ' (' + code + ')' : '') })
    }
  }),
)
router.post('/mail/:id/retry', emailLimiter, (req, res) => {
  req.write('Requested manual retry', (w) => worker.retry(w, req.params.id))
  worker.kick()
})
router.post('/clients/:id/statement', emailLimiter, (req, res) => {
  req.write('Requested client statement', (w) =>
    worker.statement(w, req.params.id, z.uuid().parse(req.body.key)),
  )
  worker.kick()
})
router.post('/invoices/:id/send', emailLimiter, (req, res) => {
  const kind = z.enum(['Document', 'Reminder', 'Receipt']).parse(req.body.kind)
  req.write('Queued ' + kind + ' · ' + req.params.id, (w) =>
    worker.queue(lookup(w.invoices, req.params.id), kind, z.uuid().parse(req.body.key), {
      message: z.string().trim().max(2000).default('').parse(req.body.message),
      receipt: kind === 'Receipt' ? z.uuid().parse(req.body.receipt) : undefined,
    }),
  )
  worker.kick()
})
router.post('/invoices/:id/:action', (req, res) => {
  const { id, action } = req.params
  req.write(action + ' · ' + id, (w) => {
    const d = lookup(w.invoices, id)
    switch (action) {
      case 'reminder':
        return require('./schedules').scheduleReminder(
          d,
          z.iso.date().or(z.literal('')).parse(req.body.date),
        )
      case 'share':
        return share(d)
      case 'revoke':
        delete d.link
        return
      case 'convert':
        return convert(w, d)
      case 'credit':
        return credit(w, d, req.body.reason, req.body.lines)
      case 'cancel':
        check(
          ['Issued', 'Sent', 'Draft'].includes(d.status) &&
            !d.payments.length &&
            !d.converted &&
            d.kind !== 'Credit note' &&
            !d.deliveries.some((x) => x.status === 'Sending'),
          'Cannot cancel this document.',
        )
        d.status = 'Cancelled'
        delete d.link
        return
      case 'record-payment':
      case 'refund':
      case 'verify':
      case 'reject':
        record(w, d, req.body, action)
        if (action === 'verify' || action === 'record-payment')
          worker.onPayment(
            w,
            d,
            action === 'verify' ? lookup(d.payments, req.body.id) : d.payments[0],
          )
        return
      default:
        check(false, 'Unsupported operation.')
    }
  })
  if (action === 'verify' || action === 'record-payment') worker.kick()
})
module.exports = router
