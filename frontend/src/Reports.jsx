import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Title, Table, csv, useDesk, fields } from './ui'
import { today, active, money, fiscal, status, balance } from './finance.mjs'
const sum = (rows, fn) => rows.reduce((n, r) => n + fn(r), 0)
const signed = (d) => (d.kind === 'Credit note' ? -1 : 1)
function groups(rows, key, value) {
  const totals = new Map()
  for (const x of rows) totals.set(key(x), (totals.get(key(x)) || 0) + value(x))
  return [...totals].sort((a, b) => b[1] - a[1])
}
export function analyse(data, { currency, from, to }) {
  const inside = (date) => date >= from && date <= to
  const docs = data.invoices.filter((d) => d.currency === currency)
  const all = docs.filter(active)
  const open = all
    .filter((d) => balance(d) > 0)
    .sort((a, b) => (a.due || a.created).localeCompare(b.due || b.created))
  const sales = docs.filter((d) => (active(d) || d.kind === 'Credit note') && inside(d.created))
  const payments = all.flatMap((d) =>
    d.payments
      .filter((p) => inside(p.date) && ['Verified', 'Refunded'].includes(p.status))
      .map((p) => ({
        ...p,
        id: d.id,
        client: d.client,
        value: p.status === 'Refunded' ? -p.amount : p.amount,
      })),
  )
  const expenses = data.expenses.filter((x) => x.currency === currency && inside(x.date))
  const gross = sum(sales, (d) => d.total * signed(d))
  const collected = sum(payments, (x) => x.value),
    spent = sum(expenses, (x) => x.total)
  const ledger = [
    ...payments.map((p) => [p.date, p.id, p.client, p.status, p.value]),
    ...expenses.map((e) => [e.date, e.title, e.vendor, 'Expense', -e.total]),
  ].sort((a, b) => b[0].localeCompare(a[0]))
  const months = {}
  function accumulate(date, pos, n) {
    const month = date.slice(0, 7)
    months[month] ??= [0, 0, 0]
    months[month][pos] += n
  }
  for (const d of sales) accumulate(d.created, 0, d.total * signed(d))
  for (const p of payments) accumulate(p.date, 1, p.value)
  for (const x of expenses) accumulate(x.date, 2, x.total)
  return { docs, all, open, sales, payments, expenses, gross, collected, spent, ledger, months }
}
export default function Reports() {
  const { data, section, refresh } = useDesk()
  const year = fiscal(today())
  const [filter, set] = useState({
    from: year + '-04-01',
    to: year + 1 + '-03-31',
    currency: 'INR',
  })
  const { from, to, currency } = filter
  const f = fields(filter, (v) => set({ ...filter, ...v }))
  const { docs, all, open, sales, expenses, gross, collected, spent, ledger, months } = analyse(
    data,
    filter,
  )
  const fmt = (n) => money(n, currency)
  const amount = (x) => x.total * signed(x)
  const overdue = open.filter((x) => status(x) === 'Overdue')
  const max = Math.max(1, ...Object.values(months).flat().map(Math.abs))
  const monthly = Object.keys(months)
    .sort()
    .map((m) => [m, ...months[m]])
  const comparison = groups(
    docs.filter((d) => active(d) || d.kind === 'Credit note'),
    (d) => fiscal(d.created),
    amount,
  ).sort((a, b) => b[0] - a[0])
  const cash = section === 'ledger',
    report = section === 'reports'
  const metrics = [
    ['Invoiced less credits', gross],
    ['Collections less refunds', collected],
    ['Recorded expenses', spent],
    ['Net cash movement', collected - spent],
  ]
  const dataSets = [
    ['Cash ledger', ['Date', 'Reference', 'Counterparty', 'Type', 'Cash movement'], ledger, 4],
    ['Monthly totals', ['Period', 'Invoiced', 'Collected', 'Expenses'], monthly, 1],
    [
      'GST by document',
      ['Number', 'Date', 'Taxable', 'Exempt / non-GST', 'CGST', 'SGST', 'IGST', 'Total'],
      sales.map((d) => [
        d.id,
        d.created,
        ...['taxable', 'exempt', 'cgst', 'sgst', 'igst', 'total'].map((k) => d[k] * signed(d)),
      ]),
      2,
    ],
    ['Client sales', ['Client', 'Net billed'], groups(sales, (d) => d.client, amount), 1],
    [
      'Items and services',
      ['Description', 'After discounts and GST'],
      groups(
        sales.flatMap((d) => d.items.map((i) => ({ ...i, sign: signed(d) }))),
        (i) => i.description,
        (i) => i.sign * i.total,
      ),
      1,
    ],
    [
      'Expense breakdown',
      ['Category', 'Amount'],
      groups(
        expenses,
        (e) => e.category,
        (e) => e.total,
      ),
      1,
    ],
    ['Financial years · all dates', ['April start year', 'Net billed'], comparison, 1],
    [
      'Aging today · all dates',
      ['Days overdue', 'Balance'],
      groups(
        open,
        (d) => {
          const days = (Date.parse(today()) - Date.parse(d.due || today())) / 86400000
          return days <= 0
            ? 'Current'
            : days <= 30
              ? '1 to 30'
              : days <= 60
                ? '31 to 60'
                : days <= 90
                  ? '61 to 90'
                  : 'Over 90'
        },
        balance,
      ),
      1,
    ],
    [
      'Current receivables · all dates',
      ['Number', 'Client', 'Due', 'Age past due', 'Open'],
      open.map((d) => [
        d.id,
        d.client,
        d.due,
        Math.max(0, (Date.parse(today()) - Date.parse(d.due || today())) / 86400000) + ' days',
        balance(d),
      ]),
      4,
    ],
  ]
  function dataset([title, heads, rows, start], limit) {
    const values = rows.map((row) => row.map((v, i) => (i >= start ? fmt(v) : v)))
    return (
      <section className="block" key={title}>
        <div className="bar">
          <h2>{title}</h2>
          {!!rows.length && <button onClick={() => csv([heads, ...values], title)}>CSV</button>}
        </div>
        <Table headers={heads} rows={limit ? values.slice(0, limit) : values} />
      </section>
    )
  }
  return (
    <>
      <Title
        title={cash ? 'Ledger' : report ? 'Financial reports' : 'Overview'}
        sub={data.profile.businessName}
      >
        <button onClick={refresh}>Refresh</button>
        {cash || report ? (
          <button onClick={() => window.print()}>Print / PDF</button>
        ) : (
          <Link className="primary" to="/invoices/create">
            New invoice
          </Link>
        )}
      </Title>
      <p className="print-only">
        {currency} · {from || 'Beginning'} to {to || 'Present'}
      </p>
      <div className="row controls">
        {f('from', 'From', 'date')}
        {f('to', 'To', 'date')}
        {f('currency')}
        <button onClick={() => set({ ...filter, from: year - 1 + '-04-01', to: year + '-03-31' })}>
          Last FY
        </button>
      </div>
      {to < from && <p role="alert">End date precedes start.</p>}
      {cash ? (
        <>
          <p>Verified receipts less refunds and expenses by transaction date.</p>
          {dataset(dataSets[0])}
        </>
      ) : (
        <>
          <section className="metrics">
            {metrics.map(([label, n]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{fmt(n)}</strong>
              </div>
            ))}
          </section>
          <p>
            Sales use document dates including GST. Cash uses transaction dates. Net movement
            excludes unrecorded costs and is not audited profit.
          </p>
          {report ? (
            dataSets.map((x) => dataset(x))
          ) : (
            <>
              <div className="overview">
                <section className="block">
                  <h2>Monthly movement</h2>
                  <div className="legend row">
                    <span>Invoiced</span>
                    <span>Collected</span>
                    <span>Expenses</span>
                  </div>
                  {monthly.length ? (
                    monthly.map(([key, ...points]) => (
                      <div className="chart" key={key}>
                        <span>{key}</span>
                        <div>
                          {points.map((n, i) => (
                            <div key={i} className={'series series' + i}>
                              <div style={{ width: (Math.abs(n) / max) * 100 + '%' }} />
                              <small>{fmt(n)}</small>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="empty">
                      <h3>Start your ledger</h3>
                      <p>Issue an invoice or record an expense to see monthly movement.</p>
                      <Link to="/clients/new">Add a client</Link> ·{' '}
                      <Link to="/expenses/new">Record an expense</Link>
                    </div>
                  )}
                </section>
                <section className="block">
                  <h2>Receivables today</h2>
                  <strong className="large">{fmt(sum(open, balance))}</strong>
                  <p>
                    All issue dates · {overdue.length} overdue · {fmt(sum(overdue, balance))}
                  </p>
                  {open.slice(0, 6).map((d) => (
                    <Link className="bar line" key={d.id} to={'/invoices/' + d.id}>
                      <span>
                        {d.client}
                        <small>{d.due || 'On receipt'}</small>
                      </span>
                      {fmt(balance(d))}
                    </Link>
                  ))}
                  {overdue.length > 0 && (
                    <Link to={'/invoices/' + overdue[0].id}>Review oldest overdue invoice</Link>
                  )}
                  <h3>Invoice status · all dates</h3>
                  {groups(
                    docs.filter((d) => d.kind === 'Invoice'),
                    status,
                    () => 1,
                  ).map(([s, n]) => (
                    <div className="bar line" key={s}>
                      {s}
                      <b>{n}</b>
                    </div>
                  ))}
                </section>
              </div>
              <div className="overview">
                {dataset(dataSets[3], 5)}
                {dataset(dataSets[4], 5)}
              </div>
              <div className="overview">
                {dataset(dataSets[6], 3)}
                {dataset(dataSets[7])}
              </div>
              <section className="block">
                <h2>Recent activity</h2>
                {data.events.slice(0, 6).map((e, i) => (
                  <div className="bar line" key={i}>
                    {e.action}
                    <small>{new Date(e.time).toLocaleString()}</small>
                  </div>
                ))}
              </section>
            </>
          )}
        </>
      )}
    </>
  )
}
