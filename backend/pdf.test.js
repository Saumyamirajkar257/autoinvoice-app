const test = require('node:test')
const { render } = require('./services/pdfService')
const { calculate, templates } = require('../frontend/src/finance.mjs')
const fs = require('fs')
const path = require('path')
const dir = path.resolve(__dirname, '../tmp/pdfs')
fs.mkdirSync(dir, { recursive: true })
for (const template of templates)
  test(template, async () => {
    for (const n of [1, 10, 50, 100]) {
      const fields = {
        currency: 'INR',
        state: '27',
        place: '27',
        registered: true,
        items: Array.from({ length: n }, (_, i) => ({
          quantity: 2,
          rate: 500,
          tax: 18,
          description:
            'Service ' +
            (i + 1) +
            '  /  ' +
            (i % 7 ? 'Lettering' : 'Long description of custom stationery and design. '.repeat(5)),
          unit: 'hours',
          treatment: 'Taxable',
        })),
      }
      const d = {
        ...fields,
        ...calculate(fields),
        business: {
          businessName: 'Fieldwork Press',
          address: 'Pune, Maharashtra',
          font: 'Default',
          color: '#204c3b',
          upi: 'test@example',
        },
        kind: 'Invoice',
        client: 'Clay Studio',
        status: 'Issued',
        id: 'INV-26-0001',
        created: '2026-11-02',
        due: '2026-11-30',
        template,
      }
      fs.writeFileSync(path.join(dir, template + n + '.pdf'), await render(d))
    }
  })
