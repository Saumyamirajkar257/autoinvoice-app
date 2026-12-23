const { z } = require('zod')
const { randomUUID } = require('node:crypto')
const {
  calculate,
  templates,
  currencies,
  gstPattern,
  today,
  fiscal,
  check,
  minor,
  safe,
  balance,
  active,
} = require('../frontend/src/finance.mjs')
const str = z.string().trim().max(500).default('')
const name = z.string().trim().min(1).max(160)
const email = z.union([z.email().max(250), z.literal('')]).default('')
const gstin = z.union([z.string().regex(gstPattern), z.literal('')]).default('')
const date = z.iso.date()
const state = z.union([z.string().regex(/^(0[1-9]|[12]\d|3[0-8])$/), z.literal('')]).default('')
const currency = z.enum(Object.keys(currencies)).default('INR')
const decimal = z.union([z.string().max(20), z.number().nonnegative()])
const discount = {
  discount: decimal.default(0),
  discountType: z.enum(['fixed', 'percent']).default('percent'),
}
function validPng(uri) {
  if (!uri) return true
  try {
    const bytes = Buffer.from(uri.split(',')[1], 'base64')
    if (bytes.length > 190000 || bytes.readUInt32BE(16) > 1500 || bytes.readUInt32BE(20) > 1500)
      return false
    const { width, height } = require('pngjs').PNG.sync.read(bytes, { checkCRC: true })
    return width > 0 && height > 0
  } catch {
    return false
  }
}
const picture = z
  .string()
  .max(260000)
  .regex(/^(data:image\/png;base64,[A-Za-z0-9+/=]+)?$/)
  .refine(validPng, 'Use a valid PNG under 190 KB and 1500 pixels per side.')
  .default('')
const profile = z
  .object({
    businessName: name,
    email,
    address: str,
    phone: str,
    businessType: str,
    state,
    registered: z.boolean().default(false),
    gstin,
    logo: picture,
    signature: picture,
    bank: str,
    upi: z
      .string()
      .regex(/^([\w.-]+@[\w.-]+)?$/)
      .default(''),
    prefix: z
      .string()
      .regex(/^[A-Z0-9-]{1,6}$/)
      .default('INV'),
    template: z.enum(templates).default('Editorial'),
    color: z
      .string()
      .regex(/^#[a-f0-9]{6}$/i)
      .default('#204c3b'),
    header: str,
    footer: str,
    terms: str,
    font: z.enum(['Default', 'Sans', 'Serif']).default('Default'),
  })
  .refine((p) => !p.registered || (p.gstin && p.gstin.startsWith(p.state) && p.state), {
    message: 'Registered businesses need a GSTIN matching their state.',
  })
const item = {
  description: z.string().trim().max(1800).min(1),
  unit: str,
  hsn: str,
  rate: decimal,
  tax: decimal.default(0),
  treatment: z.enum(['Taxable', 'Exempt', 'Non-GST']).default('Taxable'),
}
const schemas = {
  clients: z.object({
    company: name,
    email,
    contact: str,
    phone: str,
    address: str,
    shipping: str,
    notes: str,
    gstin,
    state,
    archived: z.boolean().default(false),
  }),
  products: z.object({
    ...item,
    sku: str,
    category: str,
    currency,
    archived: z.boolean().default(false),
  }),
  expenses: z.object({
    title: name,
    category: name,
    vendor: str,
    receipt: picture,
    date,
    method: str,
    amount: decimal,
    tax: decimal.default(0),
    notes: str,
    currency,
  }),
  recurring: z.object({
    source: name,
    next: date,
    frequency: z.enum(['Monthly', 'Quarterly', 'Yearly']),
    paused: z.boolean().default(false),
  }),
}
const document = z.object({
  kind: z.enum(['Invoice', 'Quotation', 'Proforma', 'Delivery challan']).default('Invoice'),
  number: z
    .string()
    .regex(/^[A-Za-z0-9-]{0,16}$/)
    .default(''),
  clientId: name,
  client: name,
  clientEmail: email,
  clientGstin: gstin,
  address: str,
  shipping: str,
  place: state,
  created: date,
  due: date.or(z.literal('')).default(''),
  po: str,
  custom: str,
  terms: str,
  notes: str,
  template: z.enum(templates),
  currency,
  inclusive: z.boolean().default(false),
  roundOff: z.boolean().default(false),
  items: z
    .array(z.object({ ...item, ...discount, quantity: decimal, productId: str }))
    .min(1)
    .max(200),
  ...discount,
})
function lookup(rows, id) {
  const row = rows.find((x) => x.id === id)
  if (!row) throw Object.assign(Error('Record unavailable.'), { status: 404, safe: true })
  return row
}
function saveRecord(w, key, data, id) {
  const parsed = schemas[key].parse(data)
  const old = id ? lookup(w[key], id) : null
  const row = { ...parsed, id: id || randomUUID() }
  const match = w[key].filter((x) => x.id !== row.id)
  const same = (a, b) => a && a.toLowerCase() === b?.toLowerCase()
  if (key === 'clients')
    check(
      !match.some(
        (x) => same(row.company, x.company) || same(row.email, x.email) || same(row.gstin, x.gstin),
      ),
      'Client already exists.',
    )
  if (key === 'products') {
    minor(row.rate, currencies[row.currency])
    check(minor(row.tax || 0) <= 10000n, 'Invalid tax rate.')
    check(
      !match.some((x) => same(row.sku, x.sku) || same(row.description, x.description)),
      'Product already exists.',
    )
  }
  if (key === 'expenses') {
    row.total = safe(minor(row.amount, currencies[row.currency]))
    check(
      row.total > 0 && minor(row.tax || 0, currencies[row.currency]) <= row.total,
      'Check expense and included tax.',
    )
    check(
      !match.some(
        (x) =>
          x.vendor === row.vendor &&
          same(x.title, row.title) &&
          x.date === row.date &&
          row.total === x.total &&
          row.currency === x.currency,
      ),
      'Matching expense already recorded.',
    )
  }
  if (key === 'recurring')
    check(active(lookup(w.invoices, row.source)), 'Choose an issued invoice.')
  if (old && key === 'recurring' && row.next !== old.next) delete old.anchor
  if (old) Object.assign(old, row)
  else w[key].unshift(row)
}
function number(w, prefix, created) {
  const stem = prefix + '-' + String(fiscal(created)).slice(-2) + '-'
  let i = 1
  const used = new Set(w.invoices.map((d) => d.id.toUpperCase()))
  while (used.has(stem + String(i).padStart(4, '0'))) i++
  return stem + String(i).padStart(4, '0')
}
function make(w, data, old, issue = false) {
  const p = profile.parse(w.profile)
  const fields = document.parse(data)
  const c = lookup(w.clients, fields.clientId)
  check(
    !fields.clientGstin || !c.gstin || fields.clientGstin === c.gstin,
    'Check the selected client GSTIN.',
  )
  for (const i of fields.items) if (i.productId) lookup(w.products, i.productId)
  check(!c.archived || old?.clientId === c.id, 'Select an active client.')
  check(!fields.due || fields.due >= fields.created, 'Due date precedes document date.')
  check(fields.kind !== 'Quotation' || fields.due, 'Enter a quotation validity date.')
  const d = { ...fields, business: p, state: p.state, registered: p.registered }
  const id =
    old?.id ||
    d.number ||
    number(
      w,
      { Invoice: p.prefix, Quotation: 'QT', Proforma: 'PF', 'Delivery challan': 'DC' }[d.kind],
      d.created,
    )
  check(
    !['create', 'edit'].includes(id.toLowerCase()) &&
      !w.invoices.some((x) => x !== old && x.id.toLowerCase() === id.toLowerCase()),
    'Number reserved or already used.',
  )
  check(
    !old || (old.status === 'Draft' && old.version === data.version && d.kind === old.kind),
    'Draft changed or document locked. Reload.',
  )
  const next = {
    ...d,
    ...calculate(d),
    id,
    number: id,
    status: issue ? 'Issued' : 'Draft',
    paid: 0,
    credited: 0,
    payments: [],
    deliveries: [],
    version: (old?.version || 0) + 1,
    updated: new Date().toISOString(),
    history: [],
  }
  if (old) {
    const { history, ...previous } = old
    next.history = [previous, ...history].slice(0, 10)
    Object.assign(old, next)
  } else w.invoices.unshift(next)
  return old || next
}
function convert(w, d) {
  check(
    ((d.kind === 'Quotation' && d.status === 'Approved') ||
      (d.kind === 'Proforma' && ['Issued', 'Sent'].includes(d.status))) &&
      !d.converted,
    'Document cannot be converted.',
  )
  const next = make(w, { ...d, kind: 'Invoice', number: '', created: today(), due: '' })
  check(
    next.total === d.total && next.gstType === d.gstType,
    'Business tax settings changed. Review quotation.',
  )
  d.converted = next.id
  next.source = d.id
}
function credit(w, d, reason) {
  check(
    active(d) &&
      balance(d) === d.total &&
      d.total > 0 &&
      !d.payments.some((p) => p.status === 'Pending'),
    'Only fully unpaid invoices can be credited. Resolve pending payments first.',
  )
  const id = number(w, 'CN', today())
  const { link, remindOn, ...original } = d
  w.invoices.unshift({
    ...original,
    number: id,
    id,
    source: d.id,
    kind: 'Credit note',
    status: 'Issued',
    notes: name.parse(reason),
    created: today(),
    due: '',
    payments: [],
    deliveries: [],
    history: [],
  })
  d.credited = d.total
  d.status = 'Credited'
  delete d.link
}
const payment = z.object({
  reference: z.string().trim().min(3).max(80),
  amount: decimal,
  date,
  method: z.enum(['Cash', 'Bank transfer', 'UPI', 'Cheque', 'Other']),
})
function record(w, d, body, action) {
  check(active(d) && !d.credited, 'Invoice is not open.')
  const pending = action === 'submit'
  const refund = action === 'refund'
  let p
  if (['verify', 'reject'].includes(action)) {
    p = lookup(d.payments, body.id)
    check(p.status === 'Pending', 'Already reviewed.')
    if (action === 'reject') {
      p.status = 'Rejected'
      return
    }
  } else {
    const input = payment.parse(body)
    check(input.date <= today(), 'Payment date is in the future.')
    const amount = safe(minor(input.amount, currencies[d.currency]))
    check(input.date >= d.created, 'Payment predates the invoice.')
    check(amount > 0, 'Enter a positive amount.')
    check(
      !w.invoices.some((x) =>
        x.payments.some(
          (y) =>
            y.status !== 'Rejected' && y.reference.toLowerCase() === input.reference.toLowerCase(),
        ),
      ),
      'Reference unavailable.',
    )
    p = { ...input, id: randomUUID(), amount, status: 'Pending' }
    d.payments.unshift(p)
  }
  check(p.amount <= (refund ? d.paid : balance(d)), 'Amount exceeds available balance.')
  if (pending) return
  p.status = refund ? 'Refunded' : 'Verified'
  p.reviewed = new Date().toISOString()
  d.paid += refund ? -p.amount : p.amount
  p.remaining = balance(d)
  d.status = !balance(d) ? 'Paid' : d.paid ? 'Partially paid' : 'Issued'
}
module.exports = {
  make,
  convert,
  credit,
  lookup,
  record,
  schemas,
  profile,
  saveRecord,
  name,
  email,
}
