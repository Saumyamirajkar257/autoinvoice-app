import React, { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { fields, useDesk, Title, Modal, Table, csv } from './ui'
import { money, today, templates, balance, active, currencies, minor } from './finance.mjs'
import { save } from './api'
import Mail from './Mail'
const Preview = React.lazy(() => import('./Preview'))
const branding = [
  'color',
  'font',
  'headerStyle',
  'parties',
  'tableStyle',
  'spacing',
  'logoPosition',
  'signaturePosition',
  'header',
  'footer',
  'showContact',
  'showBank',
  'showSignature',
]
const configs = {
  clients: [
    'Clients',
    'client',
    [
      'company',
      'email',
      'contact',
      'phone',
      'pan',
      'gstin',
      'state',
      'address',
      'shipping',
      'notes',
    ],
  ],
  products: [
    'Products & services',
    'item',
    [
      'description',
      'type',
      'sku',
      'category',
      'unit',
      'currency',
      'rate',
      'hsn',
      'treatment',
      'tax',
    ],
  ],
  expenses: [
    'Expenses',
    'expense',
    ['title', 'category', 'vendor', 'date', 'method', 'currency', 'amount', 'tax', 'notes'],
  ],
  recurring: [
    'Recurring invoices',
    'schedule',
    ['source', 'frequency', 'next', 'end', 'automatic', 'paused'],
  ],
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
      'pan',
      'prefix',
      'currency',
      'termsDays',
      'template',
      'bank',
      'upi',
      'terms',
    ],
  ],
  templates: ['Invoice templates', 'template', branding],
}
const labels = {
  pan: 'PAN',
  end: 'End date',
  automatic: 'Issue automatically',
  termsDays: 'Payment due in days',
  parties: 'Business details order',
  showBank: 'Show bank and UPI',
  showContact: 'Show phone and email',
  showSignature: 'Show signature',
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
  end: 'date',
  automatic: 'checkbox',
  termsDays: 'number',
  showBank: 'checkbox',
  showContact: 'checkbox',
  showSignature: 'checkbox',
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
    type: 'Service',
    prefix: 'INV',
    termsDays: 15,
    presets: [],
    showBank: true,
    showContact: true,
    showSignature: true,
    parties: 'Default',
    headerStyle: 'Default',
    tableStyle: 'Default',
    spacing: 'Standard',
    logoPosition: 'Left',
    signaturePosition: 'Right',
    template: 'Editorial',
    color: '#204c3b',
    font: 'Default',
    currency: studio && k === 'products' ? state.currency : data.profile.currency || 'INR',
    method: 'UPI',
    date: today(),
    next: today(),
    tax: 0,
    treatment: 'Taxable',
    frequency: 'Monthly',
    email: profile ? data.user.email : '',
    ...current,
  })
  const [preset, labelPreset] = useState('')
  const [category, chooseCategory] = useState('')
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
        <Mail />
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
      (!category || x.category === category) &&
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
    if (
      k === 'recurring' &&
      values.automatic &&
      !values.paused &&
      !confirm(
        'Automatically issue on this schedule? Past dates will catch up while the server runs.',
      )
    )
      return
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
      {k === 'templates' && (
        <div className="stack">
          <div className="row">
            {row.presets.map(({ name, ...style }) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  change(style)
                  labelPreset(name)
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="row">
            <input
              aria-label="Preset name"
              placeholder="Preset name"
              value={preset}
              maxLength={80}
              onChange={(e) => labelPreset(e.target.value)}
            />
            <button
              type="button"
              disabled={!preset.trim() || busy}
              onClick={() => {
                const newPreset = {
                  name: preset.trim(),
                  ...Object.fromEntries(['template', ...branding].map((key) => [key, row[key]])),
                }
                const presets = [...row.presets.filter((x) => x.name !== newPreset.name), newPreset]
                if (presets.length > 12)
                  return fail('Choose a saved name to replace one of the 12 presets.')
                change({ presets })
                persist({ ...data.profile, businessName: row.businessName, presets })
              }}
            >
              Save preset
            </button>
            {row.presets.some((x) => x.name === preset) && (
              <button
                type="button"
                onClick={() => {
                  const presets = row.presets.filter((x) => x.name !== preset)
                  change({ presets })
                  persist({ ...data.profile, presets })
                  labelPreset('')
                }}
              >
                Remove preset
              </button>
            )}
          </div>
        </div>
      )}
      {k === 'recurring' && (
        <>
          <p>
            Automatic issue creates locked invoices on the next date in{' '}
            {data.mail?.timezone || 'Asia/Kolkata'}. Recurring email delivery is{' '}
            {data.mail?.autoRecurring ? (
              data.config.email
            ) : (
              <>
                off (<Link to="/settings">enable in Settings</Link>)
              </>
            )}
            .
          </p>
          {current?.failure && <p role="alert">{current.failure}</p>}
          {current &&
            data.invoices
              .filter((x) => x.schedule === id)
              .map((x) => (
                <Link key={x.id} to={'/invoices/' + x.id}>
                  {x.created} · {x.id} · {x.status}
                </Link>
              ))}
        </>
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
                type: ['Product', 'Service'],
                logoPosition: ['Left', 'Center', 'Right'],
                signaturePosition: ['Left', 'Right'],
                parties: ['Default', 'Seller first', 'Buyer first'],
                tableStyle: ['Default', 'Rules', 'Solid', 'Tint'],
                spacing: ['Compact', 'Standard', 'Airy'],
                headerStyle: ['Default', 'Underlined', 'Band'],
                frequency: ['Weekly', 'Monthly', 'Quarterly', 'Yearly'],
                font: ['Default', 'Sans', 'Serif'],
                source: data.invoices
                  .filter((x) => active(x) && (!x.credited || current?.source === x.id))
                  .map((d) => d.id),
              }[key],
              disabled: key === 'source' && !!current,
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
          {k === 'clients' &&
            [...new Set(history.filter(active).map((d) => d.currency))].map((c) => {
              const docs = history.filter((d) => active(d) && d.currency === c)
              return (
                <div className="bar line" key={c}>
                  Billed{' '}
                  {money(
                    docs.reduce((n, d) => n + d.total, 0),
                    c,
                  )}{' '}
                  <b>
                    Open{' '}
                    {money(
                      docs.reduce((n, d) => n + balance(d), 0),
                      c,
                    )}
                  </b>
                </div>
              )
            })}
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
          {k === 'clients' && history.some(active) && (
            <>
              {current.email && data.config.email !== 'Disabled' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !confirm(
                        'Queue a statement for ' +
                          current.email +
                          ' via ' +
                          data.config.email +
                          '?',
                      )
                    )
                      return
                    wait(true)
                    try {
                      await write('/clients/' + id + '/statement', { key: crypto.randomUUID() })
                      tell('Statement queued')
                    } catch (e) {
                      fail(e.message)
                    } finally {
                      wait(false)
                    }
                  }}
                >
                  Email statement
                </button>
              )}
              <details>
                <summary>Communication history</summary>
                {[
                  ...history.flatMap((d) => d.deliveries),
                  ...(data.statements || []).filter((j) => j.clientId === id),
                ].map((j) => (
                  <p key={j.key}>
                    {j.time.slice(0, 10)} · {j.subject || j.kind} · {j.status}
                  </p>
                ))}
              </details>
            </>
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
                ? 'Choose a layout and save a preset or make it your default.'
                : 'These details are copied into new documents.'
          }
        >
          {studio ? (
            <button onClick={close}>Back to Studio</button>
          ) : (
            first && <Link to="/dashboard">Skip for now</Link>
          )}
        </Title>
        <div className="split branding">
          {form}
          <div className="proof">
            <div className="bar">
              <h2>Live preview</h2>
              <small>Sample · A4</small>
            </div>
            <React.Suspense fallback="Preparing sample…">
              <Preview url="/branding/preview" body={{ ...row, presets: [] }} />
            </React.Suspense>
          </div>
        </div>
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
            ? 'Choose manual drafts or automatic issue. Manage scheduled email in Settings.'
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
        {['expenses', 'products'].includes(k) && (
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => chooseCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {[...new Set(data[k].map((x) => x.category).filter(Boolean))].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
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
      {k === 'expenses' && rows.length > 0 && (
        <section className="expense-summary">
          {[...new Set(rows.map((x) => x.currency))].map((c) => {
            const totals = new Map()
            let sum = 0
            for (const x of rows.filter((x) => x.currency === c)) {
              sum += x.total
              totals.set(x.category, (totals.get(x.category) || 0) + x.total)
            }
            return (
              <div key={c}>
                <h2>{money(sum, c)}</h2>
                <div className="row">
                  {Array.from(totals, ([key, n]) => (
                    <span key={key}>
                      {key} · {money(n, c)}
                    </span>
                  ))}
                </div>
              </div>
            )
          })}
          <Link to="/reports">View reports</Link>
        </section>
      )}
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
                    (x.automatic ? 'Automatic · ' : '') + x.frequency,
                    x.paused ? (
                      x.failure || 'Paused'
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
