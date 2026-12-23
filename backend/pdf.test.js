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
          businessName:
            n === 10
              ? 'Fieldwork Press and the Independent Lettering, Publishing and Decorative Paper Collective of Western Maharashtra Private Limited'
              : 'Fieldwork Press',
          address:
            n === 10
              ? 'Studio 407, Fourth floor, Building Two, '.repeat(9) + 'Pune, Maharashtra'
              : 'Pune, Maharashtra',
          font: 'Default',
          color: '#204c3b',
          upi: 'test@example',
        },
        kind: 'Invoice',
        client:
          n === 10
            ? 'Clay Studio – Design Research and Conservation of Handmade Paper, Archive Editions and Public Collections'
            : 'Clay Studio',
        address:
          n === 10
            ? 'Unit 101, Botanical Conservatory and Historical Archives, '.repeat(6) +
              'Mumbai, Maharashtra'
            : '',
        instructions: n === 10 ? 'Please include the invoice number with your transfer.' : '',
        status: 'Issued',
        id: 'INV-26-0001',
        created: '2026-11-02',
        due: '2026-11-30',
        template,
      }
      fs.writeFileSync(path.join(dir, template + n + '.pdf'), await render(d))
    }
  })
