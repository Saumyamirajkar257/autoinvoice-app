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
const { dispatch } = require('./services/emailService')
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
const pdf = async (d, p) => require('./services/pdfService').render(d, p)
const mock = process.env.EMAIL_MODE !== 'smtp'
const config = {
  email: mock ? 'Mock' : 'SMTP',
  gateway: require('./services/gateway').sandbox(process.env).label,
  ai: 'Local rules',
}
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
    if (action === 'approve') approve(current)
    else {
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
router.get('/workspace', (req, res) => res.json({ ...db.get(req.uid), config, user: req.user }))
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
router.get('/invoices', (req, res) => res.json(db.get(req.uid).invoices))
router.post('/invoices', (req, res) =>
  req.write('Created document', (w) => {
    const key = z.uuid().optional().parse(req.body.requestKey)
    if (key)
      check(
        !w.invoices.some((d) => d.requestKey === key),
        'Already saved. Refresh the document list.',
      )
    const d = make(w, req.body, null, req.body.issue === true)
    if (key) d.requestKey = key
  }),
)
router.put('/invoices/:id', (req, res) =>
  req.write('Revised ' + req.params.id, (w) =>
    make(w, req.body, lookup(w.invoices, req.params.id), req.body.issue === true),
  ),
)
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
router.post(
  '/invoices/:id/send',
  emailLimiter,
  asyncRoute(async (req, res) => {
    const id = req.params.id
    const kind = z.enum(['Document', 'Reminder', 'Receipt']).parse(req.body.kind)
    const key = z.uuid().parse(req.body.key)
    const w = db.change(req.uid, 'Queued ' + kind + ' · ' + id, (w) => {
      const d = lookup(w.invoices, id)
      check(
        !['Draft', 'Cancelled'].includes(d.status) && d.clientEmail,
        'Check recipient and issue first.',
      )
      check(kind !== 'Reminder' || (active(d) && balance(d) > 0), 'No outstanding balance.')
      check(
        !d.deliveries.some((x) => x.key === key || x.status === 'Queued'),
        'Delivery already requested.',
      )
      if (kind === 'Receipt')
        check(lookup(d.payments, req.body.receipt).status === 'Verified', 'Verify payment first.')
      d.deliveries.unshift({ kind, key, time: new Date().toISOString(), status: 'Queued' })
    })
    const d = lookup(w.invoices, id)
    let status = 'Failed'
    try {
      const p = kind === 'Receipt' ? lookup(d.payments, req.body.receipt) : null
      const content = await pdf(d, p)
      status = await dispatch(
        d.clientEmail,
        kind + ' · ' + id,
        z.string().max(2000).parse(req.body.message),
        { filename: id + '.pdf', content },
      )
    } catch {
      console.error('Delivery failed')
    }
    req.write(status + ' · ' + id, (w) => {
      const current = lookup(w.invoices, id)
      current.deliveries.find((x) => x.key === key).status = status
      if (status !== 'Failed' && kind === 'Reminder') delete current.remindOn
      if (status === 'Sent' && kind === 'Document' && current.status === 'Issued')
        current.status = 'Sent'
    })
  }),
)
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
        return credit(w, d, req.body.reason)
      case 'cancel':
        check(
          ['Issued', 'Sent', 'Draft'].includes(d.status) &&
            !d.payments.length &&
            !d.converted &&
            d.kind !== 'Credit note' &&
            !d.deliveries.some((x) => x.status === 'Queued'),
          'Cannot cancel this document.',
        )
        d.status = 'Cancelled'
        delete d.link
        return
      case 'record-payment':
      case 'refund':
      case 'verify':
      case 'reject':
        return record(w, d, req.body, action)
      default:
        check(false, 'Unsupported operation.')
    }
  })
})
module.exports = router
