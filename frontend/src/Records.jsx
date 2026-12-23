import React, { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { fields, useDesk, Title, Modal, Table, csv } from './ui'
import { money, today, templates, balance, active, currencies, minor } from './finance.mjs'
import { save } from './api'
const configs = {
  clients: [
    'Clients',
    'client',
    ['company', 'email', 'contact', 'phone', 'gstin', 'state', 'address', 'shipping', 'notes'],
  ],
  products: [
    'Products & services',
    'item',
    ['description', 'sku', 'category', 'unit', 'currency', 'rate', 'hsn', 'treatment', 'tax'],
  ],
  expenses: [
    'Expenses',
    'expense',
    ['title', 'category', 'vendor', 'date', 'method', 'currency', 'amount', 'tax', 'notes'],
  ],
  recurring: ['Recurring invoices', 'schedule', ['source', 'frequency', 'next', 'paused']],
  profile: [
    'Business profile',
    'business',
    [
      'businessName',
      'businessType',
      'email',
      'phone',
      'address',
      'state',
      'registered',
      'gstin',
      'prefix',
      'template',
      'bank',
      'upi',
      'terms',
    ],
  ],
  templates: ['Invoice templates', 'template', ['color', 'font', 'header', 'footer']],
}
const labels = {
  hsn: 'HSN / SAC',
  gstin: 'GSTIN',
  upi: 'UPI ID',
  sku: 'SKU',
  bank: 'Bank and IFSC details',
  prefix: 'Number prefix',
  registered: 'GST registered',
  next: 'Next review',
  source: 'Source invoice',
  rate: 'Unit price',
  shipping: 'Shipping address',
}
const types = {
  email: 'email',
  date: 'date',
  next: 'date',
  paused: 'checkbox',
  registered: 'checkbox',
  color: 'color',
  notes: 'area',
  address: 'area',
  terms: 'area',
}
function Logo({ field, row, change, fail }) {
  return (
    <label>
      {field === 'logo'
        ? 'Business logo'
        : field === 'receipt'
          ? 'Receipt attachment'
          : 'Signature'}
      {row[field] && <img width="90" src={row[field]} alt={field} />}
      <input
        type="file"
        accept="image/png"
        onChange={async (e) => {
          const file = e.target.files[0]
          if (!file) return
          try {
            if (file.size > 190000 || file.type !== 'image/png') throw Error()
            const bitmap = await createImageBitmap(file)
            if (bitmap.width > 1500 || bitmap.height > 1500) throw Error()
            const reader = new FileReader()
            reader.onload = () => change({ [field]: reader.result })
            reader.readAsDataURL(file)
          } catch {
            fail('Choose a PNG up to 190 KB and 1500 pixels per side.')
          }
        }}
      />
      {row[field] && (
        <button type="button" onClick={() => change({ [field]: '' })}>
          Remove image
        </button>
      )}
    </label>
  )
}
export default function Records() {
  const { section: k, data, write, tell, id, go, login } = useDesk()
  const [query, search] = useState(''),
    [from, after] = useState(''),
    [to, before] = useState(''),
    [archived, archive] = useState(false)
  const profile = k === 'profile' || k === 'templates',
    first = k === 'profile' && !data.profile.businessName
  const { state } = useLocation()
  const studio = /^\/(invoices|quotations)\/(create|edit)(\?|$)/.test(state?.studio)
    ? state.studio
    : null
  const current = profile ? data.profile : data[k]?.find?.((x) => x.id === id)
  const [row, set] = useState({
    prefix: 'INV',
    template: 'Editorial',
    color: '#204c3b',
    font: 'Default',
    currency: studio && k === 'products' ? state.currency : 'INR',
    method: 'UPI',
    date: today(),
    next: today(),
    tax: 0,
    treatment: 'Taxable',
    frequency: 'Monthly',
    email: profile ? data.user.email : '',
    ...current,
  })
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const change = (v) => set((prev) => ({ ...prev, ...v })),
    f = fields(row, change)
  const history = data.invoices.filter((d) =>
    k === 'clients' ? d.clientId === id : d.items.some((i) => i.productId === id),
  )
  if (k === 'settings')
    return (
      <>
        <Title title="Settings" />
        <section className="block">
          <h2>Connections</h2>
          {Object.entries(data.config).map(([k, v]) => (
            <div className="bar line" key={k}>
              {k.toUpperCase()}
              <b>{v}</b>
            </div>
          ))}
          <p>
            Manual collection only. Verify all payment references with your bank. Mock email never
            leaves this server.
          </p>
        </section>
        <section className="block">
          <h2>Workspace export</h2>
          <p>
            Includes personal and financial data. Keep this file private. Active share tokens are
            excluded.
          </p>
          <button
            onClick={() =>
              save(
                new Blob([JSON.stringify(data, (k, v) => (k === 'link' ? undefined : v), 2)], {
                  type: 'application/json',
                }),
                'workspace-' + today() + '.json',
              )
            }
          >
            Export JSON
          </button>
        </section>
        <button onClick={() => login(null)}>Sign out</button>
      </>
    )
  const [title, single, keys] = configs[k]
  const rows = (data[k] instanceof Array ? data[k] : []).filter(
    (x) =>
      !!x.archived === archived &&
      keys.some((key) =>
        String(x[key] ?? '')
          .toLowerCase()
          .includes(query.toLowerCase()),
      ) &&
      (!from || x.date >= from) &&
      (!to || x.date <= to),
  )
  const directory = ['clients', 'products'].includes(k)
  const close = () => go(studio || '/' + k, { replace: true })
  async function persist(values) {
    wait(true)
    fail('')
    try {
      const updated = await write(
        profile ? '/profile' : '/' + k + (current ? '/' + id : ''),
        values,
        current ? 'PUT' : 'POST',
      )
      tell('Saved ' + single)
      if (studio) {
        const added = !current && directory ? { collection: k, id: updated[k][0].id } : null
        go(studio, { replace: true, state: { added } })
      } else if (profile) {
        if (first) go('/dashboard')
      } else close()
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  const suggestion =
    k === 'expenses' &&
    [
      ['Travel', /taxi|flight|train|cab/i],
      ['Software', /hosting|licen[sc]e|subscription/i],
      ['Office', /rent|stationery|printer/i],
    ].find(([, pattern]) => pattern.test(row.title))
  const form = (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        persist(row)
      }}
    >
      {k === 'templates' && (
        <div className="gallery">
          {templates.map((t, i) => (
            <button
              type="button"
              key={t}
              aria-pressed={row.template === t}
              onClick={() => change({ template: t })}
            >
              <div className={'mini m' + i} style={{ '--brand': row.color }}>
                <b>Invoice</b>
                <small>{row.businessName}</small>
                <hr />
                <p>Services &nbsp; ₹</p>
                <hr />
                <strong>Total</strong>
              </div>
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="formgrid">
        {k === 'templates' &&
          !data.profile.businessName &&
          f('businessName', 'Business Name', 'text', { required: true })}
        {keys.map((key) =>
          f(
            key,
            key === 'tax' ? (k === 'expenses' ? 'Included tax amount' : 'GST %') : labels[key],
            types[key],
            {
              choices: {
                frequency: ['Monthly', 'Quarterly', 'Yearly'],
                font: ['Default', 'Sans', 'Serif'],
                source: data.invoices.filter(active).map((d) => d.id),
              }[key],
              required: [
                'businessName',
                'company',
                'title',
                'rate',
                'amount',
                'description',
                'source',
              ].includes(key),
            },
          ),
        )}
        {k === 'expenses' && (
          <>
            <Logo field="receipt" {...{ row, change, fail }} />
            {row.receipt && (
              <a href={row.receipt} download="receipt.png">
                Download attachment
              </a>
            )}
          </>
        )}
        {k === 'profile' &&
          ['logo', 'signature'].map((field) => (
            <Logo key={field} {...{ field, row, change, fail }} />
          ))}
      </div>
      {suggestion && !row.category && (
        <button type="button" onClick={() => change({ category: suggestion[0] })}>
          Use suggested category · {suggestion[0]}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button disabled={busy} className="primary">
          {k === 'templates'
            ? 'Save default template'
            : profile && studio
              ? 'Save and return to Studio'
              : first
                ? 'Open workspace'
                : 'Save ' + single}
        </button>
        {current && directory && (
          <button type="button" onClick={() => persist({ ...row, archived: !row.archived })}>
            {row.archived ? 'Reactivate' : 'Archive'}
          </button>
        )}
      </div>
      {current && directory && (
        <section className="statement">
          <div className="print-only">
            <h2>{data.profile.businessName}</h2>
            <p>{current.company || current.description}</p>
            <p>As of {today()}</p>
          </div>
          <h3>{k === 'clients' ? 'Client statement' : 'Usage history'}</h3>
          <Table
            headers={['Document', 'Type', 'Date', 'Status', 'Total', 'Open']}
            rows={history.map((d) => [
              <Link to={'/invoices/' + d.id}>{d.id}</Link>,
              d.kind,
              d.created,
              d.status,
              money(d.total, d.currency),
              active(d) ? money(balance(d), d.currency) : '',
            ])}
          />
          {k === 'clients' &&
            history.map((d) =>
              d.payments.map((p) => (
                <p key={p.id}>
                  {d.id} · {p.date} · {p.status} · {money(p.amount, d.currency)}
                </p>
              )),
            )}
          {history.length > 0 && (
            <button type="button" onClick={() => window.print()}>
              Print statement
            </button>
          )}
        </section>
      )}
    </form>
  )
  if (profile)
    return (
      <>
        <Title
          title={first ? 'Set up your business' : title}
          sub={
            first
              ? 'Only a business name is needed to save documents. You can explore first.'
              : k === 'templates'
                ? 'Select the default for new documents. Check the full layout in Studio.'
                : 'These details are copied into new documents.'
          }
        >
          {studio ? (
            <button onClick={close}>Back to Studio</button>
          ) : (
            first && <Link to="/dashboard">Skip for now</Link>
          )}
        </Title>
        {form}
      </>
    )
  async function generate(x) {
    try {
      const w = await write('/recurring/' + x.id + '/generate', { occurrence: x.next })
      go('/invoices/edit?id=' + w.invoices[0].id)
    } catch (e) {
      fail(e.message)
    }
  }
  async function upload(file) {
    if (!file) return
    try {
      if (file.size > 500000) throw Error('CSV too large.')
      const { default: Papa } = await import('papaparse')
      const parsed = Papa.parse(await file.text(), { header: true, skipEmptyLines: 'greedy' })
      if (parsed.errors.length) throw Error('Check CSV headers and row lengths.')
      await write('/' + k + '/import', parsed.data)
      tell('Imported ' + parsed.data.length + ' records')
    } catch (e) {
      fail(e.message)
    }
  }
  return (
    <>
      <Title
        title={title}
        sub={
          k === 'recurring'
            ? 'Review schedules manually and start a draft. No automatic delivery.'
            : rows.length + (rows.length === 1 ? ' record' : ' records')
        }
      >
        <button className="primary" onClick={() => go('/' + k + '/new')}>
          Add {single}
        </button>
      </Title>
      <div className="row controls">
        <input
          aria-label="Search records"
          placeholder={'Search ' + title.toLowerCase()}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        {directory && (
          <>
            <button onClick={() => archive(!archived)}>
              {archived ? 'Show active' : 'Archived'}
            </button>
            <label className="upload">
              Import CSV
              <input type="file" accept=".csv" onChange={(e) => upload(e.target.files[0])} />
            </label>
          </>
        )}
        {k === 'expenses' && (
          <>
            <input aria-label="From" type="date" onChange={(e) => after(e.target.value)} />
            <input aria-label="Through" type="date" onChange={(e) => before(e.target.value)} />
          </>
        )}
        <button
          onClick={() =>
            csv(
              rows.length
                ? rows.map((x) => Object.fromEntries(keys.map((key) => [key, x[key]])))
                : [keys],
              k,
            )
          }
        >
          {rows.length ? 'Export CSV' : 'CSV template'}
        </button>
      </div>
      {error && !id && <p role="alert">{error}</p>}
      <Table
        headers={
          k === 'clients'
            ? ['Company', 'Email', 'Phone', 'State']
            : k === 'products'
              ? ['Item', 'SKU', 'Category', 'Unit price']
              : k === 'expenses'
                ? ['Expense', 'Date', 'Vendor', 'Amount']
                : ['Invoice', 'Next review', 'Frequency', 'Action']
        }
        rows={rows.map((x) => [
          <Link to={'/' + k + '/' + x.id}>
            {x.company || x.description || x.title || x.source}
          </Link>,
          ...(k === 'clients'
            ? [x.email, x.phone, x.state]
            : k === 'products'
              ? [
                  x.sku,
                  x.category,
                  money(Number(minor(x.rate, currencies[x.currency])), x.currency),
                ]
              : k === 'expenses'
                ? [x.date, x.vendor, money(x.total, x.currency)]
                : [
                    x.next,
                    x.frequency,
                    x.paused ? (
                      'Paused'
                    ) : (
                      <button disabled={x.next > today()} onClick={() => generate(x)}>
                        Prepare draft
                      </button>
                    ),
                  ]),
        ])}
      />
      {id && (
        <Modal title={(current ? 'Edit ' : 'Add ') + single} close={close} wide>
          {form}
        </Modal>
      )}
    </>
  )
}
