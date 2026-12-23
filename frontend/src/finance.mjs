export const currencies = { INR: 2, USD: 2, EUR: 2, GBP: 2, AED: 2, JPY: 0, KWD: 3 }
export const templates = [
  'Editorial',
  'Corporate',
  'Swiss Minimal',
  'Modern Ledger',
  'Classic Business',
  'Executive',
  'Precision',
  'Atelier',
]
export const today = (date = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(date)
export const fiscal = (date) => Number(date.slice(0, 4)) - (date.slice(5, 7) < '04')
export function check(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { safe: true, status: 422 })
}
export function minor(value, digits = 2) {
  const [whole, fraction = ''] = String(value).split('.')
  check(
    /^\d{1,12}(\.\d+)?$/.test(String(value)) && fraction.length <= digits,
    'Use a positive number or zero with up to ' + digits + ' decimal places.',
  )
  return BigInt(whole + fraction.padEnd(digits, '0'))
}
const round = (a, b) => (a + b / 2n) / b
export function safe(n) {
  check(n >= -900000000000000n && n <= 900000000000000n, 'Amount exceeds the supported limit.')
  return Number(n)
}
export function money(n, c = 'INR') {
  const value = n ? n : 0
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: c }).format(
    value / 10 ** currencies[c],
  )
}
function percent(n) {
  const p = minor(n)
  check(p <= 10000n, 'Percentage exceeds 100.')
  return p
}
function rebate(n, v, type, digits) {
  const d = type === 'fixed' ? minor(v || 0, digits) : round(n * percent(v || 0), 10000n)
  check(d <= n, 'Discount cannot exceed the price.')
  return d
}
export function calculate(doc) {
  const digits = currencies[doc.currency]
  check(typeof digits === 'number', 'Unsupported currency.')
  check(doc.items?.length > 0 && doc.items.length <= 200, 'Include 1 to 200 items.')
  const gstType = doc.state && doc.place ? (doc.state === doc.place ? 'intra' : 'inter') : ''
  let subtotal = 0n,
    base = 0n,
    taxable = 0n,
    tax = 0n,
    exempt = 0n
  const rows = doc.items.map((i) => {
    const qty = minor(i.quantity, 4)
    check(qty > 0n, 'Quantity must be greater than zero.')
    const gross = round(qty * minor(i.rate, digits), 10000n)
    const net = gross - rebate(gross, i.discount, i.discountType, digits)
    subtotal += gross
    base += net
    return { i, net, gross }
  })
  const discount = rebate(base, doc.discount, doc.discountType, digits)
  // Allocate the rounded discount by cumulative weight so no paise disappear.
  let weight = 0n,
    used = 0n
  const items = rows.map(({ i, net, gross }) => {
    weight += net
    const share = base ? round(discount * weight, base) : 0n
    const after = net - (share - used)
    used = share
    const rate = i.treatment && i.treatment !== 'Taxable' ? 0n : percent(i.tax || 0)
    check(
      !rate || (doc.registered && gstType && doc.currency === 'INR'),
      'For GST select registered, INR, supplier state and place of supply.',
    )
    const t = round(after * rate, doc.inclusive ? 10000n + rate : 10000n)
    const value = doc.inclusive ? after - t : after
    tax += t
    if (i.treatment && i.treatment !== 'Taxable') exempt += value
    else taxable += value
    return {
      ...i,
      tax: Number(rate) / 100,
      gross: safe(gross),
      rebate: safe(gross - after),
      value: safe(value),
      taxMinor: safe(t),
      total: safe(value + t),
    }
  })
  const before = taxable + exempt + tax
  const scale = 10n ** BigInt(digits)
  const total = doc.roundOff ? round(before, scale) * scale : before
  return {
    items,
    subtotal: safe(subtotal),
    discountMinor: safe(subtotal - base + discount),
    taxable: safe(taxable),
    exempt: safe(exempt),
    taxMinor: safe(tax),
    gstType,
    cgst: gstType === 'intra' ? safe(tax / 2n) : 0,
    sgst: gstType === 'intra' ? safe(tax - tax / 2n) : 0,
    igst: gstType === 'inter' ? safe(tax) : 0,
    adjustment: safe(total - before),
    total: safe(total),
  }
}
export const balance = (d) => d.total - (d.paid || 0) - (d.credited || 0)
export const active = (d) => d.kind === 'Invoice' && !['Draft', 'Cancelled'].includes(d.status)
export const status = (d) =>
  active(d) && balance(d) > 0 && d.due && d.due < today() ? 'Overdue' : d.status
export const gstPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
export function decimalString(n, c) {
  const digits = currencies[c]
  const v = String(Math.abs(n)).padStart(digits + 1, '0')
  return (n < 0 ? '-' : '') + (digits ? v.slice(0, -digits) + '.' + v.slice(-digits) : v)
}
// Refund proportional GST cumulatively so repeated credits cannot lose a minor unit.
export function creditAmounts(d, notes, lines) {
  const prior = notes.filter((x) => x.kind === 'Credit note' && x.source === d.id)
  check(
    active(d) && balance(d) > 0 && !d.payments.some((p) => p.status === 'Pending'),
    'Resolve pending payments or check the balance.',
  )
  check(!lines || lines.length === d.items.length, 'Check the number of credit lines.')
  const items = []
  let tax = 0,
    taxable = 0,
    exempt = 0
  d.items.forEach((i, index) => {
    const previously = prior.reduce(
      (n, x) => n + (x.items.find((a) => a.sourceIndex === index)?.total || 0),
      0,
    )
    const remaining = i.total - previously
    const amount = lines ? safe(minor(lines[index] || '0', currencies[d.currency])) : remaining
    check(amount <= remaining, 'Credit exceeds line ' + (index + 1) + ' balance.')
    if (!amount) return
    const share = (n) => safe(round(BigInt(n) * BigInt(i.taxMinor), BigInt(i.total)))
    const taxMinor = share(previously + amount) - share(previously)
    const value = amount - taxMinor
    tax += taxMinor
    if (i.treatment && i.treatment !== 'Taxable') exempt += value
    else taxable += value
    items.push({
      ...i,
      sourceIndex: index,
      quantity: 1,
      unit: 'adjustment',
      rate: decimalString(value, d.currency),
      discount: 0,
      gross: value,
      rebate: 0,
      value,
      taxMinor,
      total: amount,
    })
  })
  const subtotal = taxable + exempt
  const total = subtotal + tax + d.adjustment
  check(!d.adjustment || total === d.total, 'Rounded invoices require full credit.')
  check(
    total > 0 && total <= balance(d),
    'Credit must be positive and within the outstanding amount.',
  )
  const prev = prior.reduce((n, x) => n + x.taxMinor, 0)
  const intra = d.gstType === 'intra'
  const cgst = intra ? Math.floor((prev + tax) / 2) - Math.floor(prev / 2) : 0
  return {
    items,
    subtotal,
    discountMinor: 0,
    discount: 0,
    inclusive: false,
    taxable,
    exempt,
    taxMinor: tax,
    total,
    cgst,
    sgst: intra ? tax - cgst : 0,
    igst: intra ? 0 : tax,
  }
}
