const { jsPDF } = require('jspdf')
const QR = require('qrcode')
const fs = require('node:fs')
const { money, balance, templates, currencies, minor } = require('../../frontend/src/finance.mjs')
const fonts = {}
function font(pdf, style) {
  const file = 'DejaVu' + style + '.ttf'
  fonts[file] ??= fs.readFileSync(require.resolve('dejavu-fonts-ttf/ttf/' + file), 'base64')
  pdf.addFileToVFS(file, fonts[file])
  pdf.addFont(file, style, 'normal')
}
async function render(d, receipt) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true, putOnlyUsedFonts: true })
  const p = d.business,
    variant = templates.indexOf(d.template)
  const title = receipt
    ? receipt.status === 'Refunded'
      ? 'Refund receipt'
      : 'Payment receipt'
    : d.kind
  const display =
    p.font !== 'Default'
      ? p.font
      : ['Serif', 'Sans-Bold', 'Sans', 'SansMono', 'Serif', 'Serif'][variant]
  for (const f of new Set(['Sans', display])) font(pdf, f)
  const ink = '#202a26',
    muted = '#52645f',
    accent =
      parseInt(p.color.slice(1, 3), 16) * 0.299 +
        parseInt(p.color.slice(3, 5), 16) * 0.587 +
        parseInt(p.color.slice(5), 16) * 0.114 >
      165
        ? '#204c3b'
        : p.color
  const amt = (n) => money(n, d.currency)
  const right = 553,
    left = 42
  let y = 46
  function write(text, x, yy, size = 10, color = ink, align = 'left', face = 'Sans', width = 510) {
    pdf.setTextColor(color).setFont(face, 'normal').setFontSize(size)
    const s = String(text)
    if (pdf.getTextWidth(s) > width) pdf.setFontSize((size * width) / pdf.getTextWidth(s))
    pdf.text(s, x, yy, { align })
  }
  function line(yy, color = '#ced7d1', weight = 0.6) {
    pdf.setLineWidth(weight).setDrawColor(color).line(left, yy, right, yy)
  }
  function wrap(text, width = 507, size = 10) {
    return pdf.setFont('Sans', 'normal').setFontSize(size).splitTextToSize(String(text), width)
  }
  function room(height, table = false) {
    if (y + height <= 780) return
    pdf.addPage()
    write(title + '   /   ' + d.id, left, 44, 12, accent)
    write(p.businessName, right, 44, 10, muted, 'right', 'Sans', 245)
    line(56)
    y = 78
    if (table) head()
  }
  function block(text, size = 10, color = ink) {
    if (!text) return
    for (const s of wrap(text, 500, size)) {
      room(size + 7)
      write(s, left, y, size, color)
      y += size + 5
    }
  }
  function image(uri, x, yy, w, h) {
    const info = pdf.getImageProperties(uri)
    const scale = Math.min(w / info.width, h / info.height)
    pdf.addImage(uri, x, yy, info.width * scale, info.height * scale)
  }
  if (variant === 0) {
    line(42, accent, 2)
    write(title, left, 93, 40, accent, 'left', display, 330)
    write(d.id, right, 91, 14, ink, 'right', 'Sans', 162)
    y = 128
  } else if (variant === 1) {
    pdf.setFillColor(accent).rect(0, 0, 596, 98, 'F')
    write(title.toUpperCase(), left, 65, 26, '#ffffff', 'left', display, 330)
    write(d.id, right, 64, 13, '#ffffff', 'right', 'Sans', 160)
    y = 133
  } else if (variant === 2) {
    write(d.id, left, 52, 12, accent)
    write(title, right, 104, 52, ink, 'right', display, 510)
    y = 148
  } else if (variant === 3) {
    write(title + '  /  ' + d.id, left, 55, 16, accent, 'left', display)
    line(70, accent)
    write(receipt ? 'Transaction' : 'Document total', left, 103, 12)
    write(amt(receipt?.amount ?? d.total), right, 105, 22, ink, 'right', display, 300)
    line(120, accent)
    y = 148
  } else if (variant === 4) {
    pdf.setDrawColor(accent).rect(24, 25, 547, 790)
    write(title, 298, 69, 28, ink, 'center', display)
    write(d.id, 298, 94, 12, muted, 'center')
    line(111, accent)
    line(114, accent)
    y = 144
  } else {
    pdf.setFillColor(accent).rect(0, 0, 22, 842, 'F')
    write(p.businessName, left, 56, 16, accent, 'left', display)
    line(76, accent)
    write(title, left, 120, 32, ink, 'left', display, 330)
    write(d.id, right, 119, 12, muted, 'right', 'Sans', 162)
    y = 158
  }
  if (p.logo) {
    image(p.logo, left, y - 12, 100, 36)
    y += 44
  }
  if (p.header) block(p.header, 10, accent)
  const pair = (a, b, size = 10, color = ink) => {
    const l = wrap(a, 235, size),
      r = wrap(b, 248, size)
    for (let i = 0; i < Math.max(l.length, r.length); i++) {
      room(size + 6)
      write(l[i] || '', left, y, size, color)
      write(r[i] || '', 305, y, size, color)
      y += size + 5
    }
  }
  const seller = [p.address, p.email, p.phone, p.gstin].filter(Boolean).join('\n')
  const buyer = [d.address, d.clientEmail, d.clientGstin].filter(Boolean).join('\n')
  const date = 'Date   ' + d.created
  const due = (d.kind === 'Quotation' ? 'Valid until   ' : 'Due   ') + (d.due || 'On receipt')
  const status = 'Status   ' + d.status
  const place = 'Place of supply   ' + (d.place || 'Unspecified')
  function divider() {
    y += 12
    room(48)
    line(y - 6)
    y += 12
  }
  if (variant === 2) {
    pair(date, 'Bill to', 10, muted)
    pair(due, d.client, 13, ink)
    pair([place, status].join('\n'), buyer, 9)
    divider()
    pair(p.businessName, seller, 10, muted)
  } else if (variant === 4) {
    for (const text of [p.businessName, seller].filter(Boolean)) {
      for (const row of wrap(text, 480, 11)) {
        room(18)
        write(row, 298, y, 11, ink, 'center')
        y += 16
      }
    }
    divider()
    pair('Bill to', date, 10, muted)
    pair(d.client, due, 12, accent)
    pair(buyer, status + '\n' + place, 9)
  } else if (variant === 5) {
    pair('Prepared for', date, 10, muted)
    pair(d.client, due, 14, accent)
    pair(buyer, status + '\n' + place, 9)
    divider()
    block(seller.split('\n').join('   /   '), 9, muted)
  } else {
    if (variant === 1) {
      pair(date, due)
      pair(status, place)
      divider()
    }
    pair('From', 'Bill to', 9, muted)
    pair(p.businessName, d.client, 13, accent)
    pair(seller, buyer, 9)
    if (variant !== 1) {
      divider()
      pair(date, due)
      pair(status, place)
    }
  }
  if (d.source) block('Reference   ' + d.source)
  if (d.po) block('Purchase order   ' + d.po)
  if (d.shipping) block('Ship to   ' + d.shipping)
  block(d.custom)
  y += 18
  function head() {
    const headerInk = variant === 1 ? '#ffffff' : ink
    if (variant === 2 || variant === 4) {
      line(y - 15, accent)
      line(y + 7, accent)
    } else pdf.setFillColor(variant === 1 ? accent : '#edf1ed').rect(left, y - 15, 511, 24, 'F')
    write('Description / HSN', 49, y, 9, headerInk)
    for (const [s, x] of [
      ['Qty', 260],
      ['Rate', 350],
      ['GST', 398],
      ['Total', 546],
    ])
      write(s, x, y, 9, headerInk, 'right')
    y += 28
  }
  if (receipt) {
    block(receipt.id, 10, muted)
    block(receipt.method + '   /   ' + receipt.date)
    if (receipt.reference) block('Reference   ' + receipt.reference)
    summary('Transaction amount', receipt.amount, true)
    summary('Balance after payment', receipt.remaining)
  } else {
    room(65)
    head()
    for (const i of d.items) {
      const label = [
        i.description,
        i.hsn && 'HSN/SAC ' + i.hsn,
        i.unit && 'Unit: ' + i.unit,
        i.rebate && 'Discount ' + amt(i.rebate),
        i.treatment !== 'Taxable' && i.treatment,
      ]
        .filter(Boolean)
        .join('\n')
      const lines = wrap(label, 156, 9)
      room(Math.min(620, lines.length * 13 + 14), true)
      write(i.quantity, 260, y, 9, ink, 'right', 'Sans', 48)
      write(amt(Number(minor(i.rate, currencies[d.currency]))), 350, y, 9, ink, 'right', 'Sans', 85)
      write(i.tax + '%', 398, y, 9, ink, 'right', 'Sans', 44)
      write(amt(i.total), 546, y, 10, ink, 'right', 'Sans', 143)
      for (const s of lines) {
        room(16, true)
        write(s, 49, y, 9)
        y += 13
      }
      line(y - 2)
      y += 14
    }
    room(226)
    summary(d.inclusive ? 'Subtotal incl. tax' : 'Subtotal', d.subtotal)
    if (d.discountMinor) summary('Discounts', -d.discountMinor)
    summary('Taxable value', d.taxable)
    if (d.exempt) summary('Exempt / Non-GST', d.exempt)
    for (const k of ['cgst', 'sgst', 'igst', 'adjustment'])
      if (d[k]) summary(k === 'adjustment' ? 'Round-off' : k.toUpperCase(), d[k])
    summary('Total · ' + d.currency, d.total, true)
    if (d.paid) summary('Payments, net', d.paid)
    if (d.credited) summary('Credit applied', d.credited)
    if (d.kind === 'Invoice' && !['Cancelled', 'Draft'].includes(d.status))
      summary('Outstanding', balance(d))
  }
  function summary(label, value, strong) {
    room(27)
    if (strong && [1, 3, 5].includes(variant))
      pdf.setFillColor('#edf1ed').rect(left, y - 15, 511, 22, 'F')
    write(
      label,
      [2, 3, 5].includes(variant) ? left : 268,
      y,
      strong ? 13 : 10,
      strong ? accent : muted,
    )
    write(amt(value), right, y, strong ? 14 : 10, ink, 'right', strong ? display : 'Sans', 155)
    y += strong ? 26 : 19
  }
  y += 16
  block(d.notes)
  block(d.terms, 9, muted)
  if (
    !receipt &&
    d.kind === 'Invoice' &&
    !['Draft', 'Cancelled'].includes(d.status) &&
    balance(d) > 0
  ) {
    if (p.bank) block('Bank   ' + p.bank)
    if (p.upi && d.currency === 'INR') {
      room(94)
      const uri =
        'upi://pay?' +
        new URLSearchParams({
          pa: p.upi,
          pn: p.businessName,
          am: (balance(d) / 100).toFixed(2),
          cu: 'INR',
          tn: d.id,
        })
      image(await QR.toDataURL(uri.toString(), { width: 480 }), left, y - 6, 82, 82)
      write('UPI   ' + p.upi, 140, y + 36, 10, ink, 'left', 'Sans', 400)
      y += 90
    }
  }
  if (p.signature) {
    room(75)
    image(p.signature, 430, y, 110, 42)
    write('Authorised signature', 430, y + 57, 9)
    y += 72
  }
  block(p.footer, 9, muted)
  const count = pdf.getNumberOfPages()
  for (let n = 1; n <= count; n++) {
    pdf.setPage(n)
    line(790)
    write(d.id + '   /   ' + title, left, 806, 8, muted)
    write(n + '   /   ' + count, right, 806, 8, muted, 'right')
  }
  return Buffer.from(pdf.output('arraybuffer'))
}
module.exports = { render }
