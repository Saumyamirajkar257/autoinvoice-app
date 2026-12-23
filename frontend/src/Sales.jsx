import React, { useState } from 'react'
import { Eye } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { Title, Table, Modal, fields, useDesk, csv } from './ui'
import {
  today,
  money,
  active,
  status,
  balance,
  currencies,
  decimalString,
  creditAmounts,
} from './finance.mjs'
import { api, save } from './api'
import Preview from './Preview'
export function Download({ path, name, receipt }) {
  const [error, fail] = useState('')
  return (
    <>
      <button
        onClick={async () => {
          try {
            save(
              await api(path + '/pdf' + (receipt ? '?receipt=' + receipt : '')),
              (receipt ? 'Receipt-' + receipt : name) + '.pdf',
            )
          } catch (e) {
            fail(e.message)
          }
        }}
      >
        {receipt ? 'Receipt' : 'Download PDF'}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
export function PaymentForm({ doc, submit, busy, label }) {
  const [row, set] = useState({
    date: today(),
    method: 'UPI',
    amount: decimalString(label === 'Refund' ? doc.paid : balance(doc), doc.currency),
  })
  const f = fields(row, (v) => set({ ...row, ...v }))
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        submit(row)
      }}
    >
      <div className="formgrid">
        {f('amount', 'Amount (' + doc.currency + ')')}
        {f('date', 'Date', 'date')}
        {f('method')}
        {f('notes', 'Payment notes')}
        {f('reference', 'Unique reference', 'text', { minLength: 3, required: true })}
      </div>
      <button className="primary" disabled={busy}>
        {label}
      </button>
    </form>
  )
}
function CreditForm({ d, data, submit, busy }) {
  const [lines, set] = useState(() => {
    let remainingBudget = balance(d)
    return d.items.map((item, index) => {
      const used = data.invoices
        .filter((x) => x.kind === 'Credit note' && x.source === d.id)
        .reduce((n, x) => n + (x.items.find((a) => a.sourceIndex === index)?.total || 0), 0)
      const amount = Math.max(0, Math.min(item.total - used, remainingBudget))
      remainingBudget -= amount
      return decimalString(amount, d.currency)
    })
  })
  const [reason, note] = useState('')
  let totals, error
  try {
    totals = creditAmounts(d, data.invoices, lines)
  } catch (e) {
    error = e.message
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (totals) submit({ lines, reason })
      }}
    >
      <p>
        Enter a tax-inclusive amount for each line. Use zero to skip a line. Open balance{' '}
        {money(balance(d), d.currency)}.
      </p>
      {d.items.map((i, n) => (
        <label key={n}>
          {n + 1} · {i.description}
          <input
            aria-label={'Credit line ' + (n + 1)}
            inputMode="decimal"
            value={lines[n]}
            onChange={(e) => set(lines.map((v, j) => (n === j ? e.target.value : v)))}
          />
        </label>
      ))}
      <label>
        Credit reason
        <input value={reason} maxLength={160} required onChange={(e) => note(e.target.value)} />
      </label>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="bar">
          <b>{money(totals.total, d.currency)}</b>Includes tax of{' '}
          {money(totals.taxMinor, d.currency)}
        </div>
      )}
      <button className="primary" disabled={busy || !totals || !reason.trim()}>
        Confirm credit
      </button>
    </form>
  )
}
export default function Sales() {
  const { data, id, section, write, refresh, go, tell } = useDesk()
  const location = useLocation()
  const [choosing, choose] = useState(false)
  const [date, schedule] = useState(today())
  const [filter, select] = useState('')
  const [from, after] = useState(''),
    [to, before] = useState(''),
    [order, sort] = useState('Newest'),
    [chosen, pick] = useState([])
  const canSend = data.config.email !== 'Disabled'
  const [q, find] = useState(''),
    [modal, show] = useState(() =>
      id && location.state?.start === 'payment'
        ? 'Record payment'
        : id && location.state?.start === 'credit'
          ? 'Review credit'
          : '',
    ),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [mail, setMail] = useState({}),
    [page, turn] = useState(0)
  const d = data.invoices.find((x) => x.id === id)
  const path = '/invoices/' + id
  const invoice = section === 'invoices'
  const payments = section === 'payments'
  async function act(action, body = {}) {
    if (busy) return
    fail('')
    wait(true)
    try {
      const w = await write(path + '/' + action, body)
      show('')
      if (['convert', 'credit'].includes(action)) go('/invoices/' + w.invoices[0].id)
      tell(
        action === 'send'
          ? w.invoices.find((x) => x.id === id).deliveries[0].status
          : 'Updated ' + id,
      )
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  function compose(kind, receipt) {
    setMail({
      kind,
      receipt,
      key: crypto.randomUUID(),
      message:
        'Hello ' +
        d.client +
        ',\n\n' +
        (kind === 'Reminder'
          ? 'A reminder that ' + money(balance(d), d.currency) + ' is outstanding for ' + id + '.'
          : 'Please find your ' +
            (kind === 'Receipt' ? 'payment receipt' : d.kind.toLowerCase()) +
            ' for ' +
            id +
            ' attached.') +
        '\n\n' +
        d.business.businessName,
    })
    show('Email preview')
  }
  if (!id) {
    const targets = data.invoices.filter(
      (x) =>
        active(x) &&
        balance(x) > 0 &&
        (payments || !x.payments.some((p) => p.status === 'Pending')),
    )
    const within = (date) => (!from || date >= from) && (!to || date <= to)
    const list = data.invoices.filter(
      (x) =>
        (invoice
          ? !['Quotation', 'Credit note'].includes(x.kind)
          : payments
            ? x.payments.length
            : x.kind === (section === 'credits' ? 'Credit note' : 'Quotation')) &&
        (payments || within(x.created)) &&
        (!filter || status(x) === filter || x.status === filter) &&
        (payments ||
          [x.id, x.client, status(x), ...x.payments.map((p) => p.reference)]
            .join(' ')
            .toLowerCase()
            .includes(q.toLowerCase())),
    )
    if (!payments)
      list.sort((a, b) =>
        order === 'Client'
          ? a.client.localeCompare(b.client)
          : order === 'Number'
            ? a.id.localeCompare(b.id)
            : order === 'Oldest'
              ? a.created.localeCompare(b.created)
              : b.created.localeCompare(a.created),
      )
    const rows = list.flatMap((x) => {
      const link = <Link to={'/invoices/' + x.id}>{x.id}</Link>
      return payments
        ? x.payments
            .filter(
              (p) =>
                within(p.date) &&
                [x.id, x.client, p.date, p.method, p.reference, p.status]
                  .join(' ')
                  .toLowerCase()
                  .includes(q.toLowerCase()),
            )
            .map((p) => [
              link,
              x.client,
              p.date,
              p.method,
              p.reference,
              p.status,
              money(p.amount, x.currency),
            ])
        : [
            [
              <div className="row">
                <input
                  type="checkbox"
                  aria-label={'Select ' + x.id}
                  checked={chosen.includes(x.id)}
                  onChange={(e) =>
                    pick(e.target.checked ? [...chosen, x.id] : chosen.filter((v) => v !== x.id))
                  }
                />
                {link}
                <button
                  className="eye"
                  title="Quick preview"
                  aria-label={'Preview ' + x.id}
                  onClick={() => show(x.id)}
                >
                  <Eye />
                </button>
              </div>,
              x.client,
              x.created,
              x.due,
              <span className={'state ' + status(x).split(' ')[0]}>{status(x)}</span>,
              money(x.total, x.currency),
              active(x) ? money(balance(x), x.currency) : '',
            ],
          ]
    })
    if (payments) rows.sort((a, b) => b[2].localeCompare(a[2]))
    const selected = list.filter((x) => chosen.includes(x.id))
    const scope = selected.length ? selected : list
    const totals = new Map()
    for (const x of list.filter(active))
      totals.set(x.currency, (totals.get(x.currency) || 0) + balance(x))
    return (
      <>
        <Title
          title={
            {
              invoices: 'Invoices',
              credits: 'Credit notes',
              quotations: 'Quotations',
              payments: 'Payments',
            }[section]
          }
          sub={
            payments
              ? 'Open a document to record or review a payment.'
              : section === 'credits'
                ? 'Open an invoice to credit some or all of its unpaid balance.'
                : rows.length + (rows.length === 1 ? ' document' : ' documents')
          }
        >
          <button onClick={refresh}>Refresh</button>
          {(payments || section === 'credits') && (
            <button className="primary" onClick={() => choose(true)}>
              {payments ? 'Record payment' : 'New credit note'}
            </button>
          )}
          {(invoice || section === 'quotations') && (
            <Link className="primary" to={'/' + section + '/create'}>
              {invoice ? 'New invoice' : 'New quotation'}
            </Link>
          )}
        </Title>
        {choosing && (
          <Modal title="Choose an open invoice" close={() => choose(false)}>
            {targets.length ? (
              <div className="stack">
                {targets.map((x) => (
                  <Link
                    className="bar line"
                    key={x.id}
                    to={'/invoices/' + x.id}
                    state={{ start: payments ? 'payment' : 'credit' }}
                  >
                    <span>
                      {x.id} · {x.client}
                    </span>
                    {money(balance(x), x.currency)}
                  </Link>
                ))}
              </div>
            ) : (
              <>
                <p>No eligible open invoices. Check pending references and balances.</p>
                <Link to="/invoices">View invoices</Link>
              </>
            )}
          </Modal>
        )}
        <div className="row controls">
          {!payments && (
            <select
              style={{ width: 'auto' }}
              aria-label="Document status"
              value={filter}
              onChange={(e) => {
                select(e.target.value)
                turn(0)
              }}
            >
              <option value="">All statuses</option>
              {[
                'Draft',
                'Issued',
                'Sent',
                'Partially paid',
                'Paid',
                'Overdue',
                'Cancelled',
                'Approved',
                'Credited',
                'Partially credited',
                'Declined',
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          )}
          <input
            placeholder="Search records"
            aria-label="Filter documents"
            onChange={(e) => {
              find(e.target.value)
              turn(0)
            }}
          />
          <input
            aria-label="From date"
            type="date"
            onChange={(e) => {
              after(e.target.value)
              turn(0)
            }}
          />
          <input
            aria-label="Through date"
            type="date"
            onChange={(e) => {
              before(e.target.value)
              turn(0)
            }}
          />
          {!payments && (
            <select
              aria-label="Sort documents"
              value={order}
              onChange={(e) => {
                sort(e.target.value)
                turn(0)
              }}
            >
              {['Newest', 'Oldest', 'Client', 'Number'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          )}
          {!payments && list.length > 0 && (
            <button
              onClick={() => pick(selected.length === list.length ? [] : list.map((x) => x.id))}
            >
              {selected.length === list.length ? 'Clear selection' : 'Select filtered'}
            </button>
          )}
          <button
            disabled={!rows.length}
            onClick={() =>
              csv(
                payments
                  ? [
                      ['Number', 'Client', 'Date', 'Method', 'Reference', 'Review', 'Amount'],
                      ...rows.map(([link, ...row]) => [link.props.children, ...row]),
                    ]
                  : scope.map((x) => ({
                      number: x.id,
                      client: x.client,
                      date: x.created,
                      due: x.due,
                      status: status(x),
                      currency: x.currency,
                      total: decimalString(x.total, x.currency),
                      outstanding: active(x) ? decimalString(balance(x), x.currency) : '',
                    })),
                section,
              )
            }
          >
            Export {selected.length ? selected.length + ' selected' : 'CSV'}
          </button>
        </div>
        {invoice && totals.size > 0 && (
          <div className="row outstanding">
            {Array.from(totals, ([c, n]) => (
              <b key={c}>{money(n, c)} open</b>
            ))}
          </div>
        )}
        <Table
          headers={
            payments
              ? ['Number', 'Client', 'Date', 'Method', 'Reference', 'Review', 'Amount']
              : ['Number', 'Client', 'Date', 'Due', 'Status', 'Total', 'Open']
          }
          rows={rows.slice(page * 30, page * 30 + 30)}
        />
        {modal && (
          <Modal title={'Preview ' + modal} close={() => show('')} wide>
            <div className="stack">
              <div className="bar">
                <Link to={'/invoices/' + modal}>Open details</Link>
                <Download path={'/invoices/' + modal} name={modal} />
              </div>
              <Preview url={'/invoices/' + modal + '/pdf'} />
            </div>
          </Modal>
        )}
        {rows.length > 30 && (
          <div className="row">
            <button disabled={!page} onClick={() => turn(page - 1)}>
              Previous
            </button>
            {page + 1}
            <button disabled={(page + 1) * 30 >= rows.length} onClick={() => turn(page + 1)}>
              Next
            </button>
          </div>
        )}
      </>
    )
  }
  if (!d) return <p>Document unavailable.</p>
  const draft = d.status === 'Draft',
    open = !['Cancelled', 'Draft', 'Credited'].includes(d.status)
  const url = d.link?.expires > Date.now() && window.location.origin + '/pay/' + d.link.token
  const payable = active(d) && balance(d) > 0
  return (
    <>
      <Title title={id} sub={d.kind + ' · ' + d.client + ' · ' + status(d)}>
        <button onClick={refresh}>Refresh</button>
        {draft && (
          <Link className="primary" to={'/invoices/edit?id=' + id}>
            Edit draft
          </Link>
        )}
        <Link to={'/invoices/create?copy=' + id}>Duplicate</Link>
        <Download path={path} name={id} />
      </Title>
      <div className="split detail">
        <div className="stack">
          {error && !modal && <p role="alert">{error}</p>}
          {active(d) && (
            <section className="block">
              <p>Outstanding</p>
              <h1>{money(balance(d), d.currency)}</h1>
              <p>{money(d.paid, d.currency)} collected, net of refunds</p>
              <div className="row">
                {payable && (
                  <button className="primary" onClick={() => show('Record payment')}>
                    Record payment
                  </button>
                )}
                {d.paid > 0 && <button onClick={() => show('Refund')}>Refund</button>}
              </div>
            </section>
          )}
          {d.payments.map((p) => (
            <div className="line" key={p.id}>
              <b>
                {p.status} · {money(p.amount, d.currency)}
              </b>
              <p>
                {p.method} · {p.reference} · {p.date} {p.notes}
              </p>
              <div className="row">
                {p.status === 'Pending' ? (
                  <>
                    <button
                      onClick={() =>
                        confirm(
                          'Have you checked the amount and reference in your bank records?',
                        ) && act('verify', { id: p.id })
                      }
                    >
                      Verify payment
                    </button>
                    <button onClick={() => act('reject', { id: p.id })}>Reject</button>
                  </>
                ) : (
                  p.status !== 'Rejected' && (
                    <>
                      <Download path={path} receipt={p.id} />
                      {p.status === 'Verified' && canSend && d.clientEmail && (
                        <button onClick={() => compose('Receipt', p.id)}>Email receipt</button>
                      )}
                    </>
                  )
                )}
              </div>
            </div>
          ))}
          {open && (
            <section className="stack block">
              <h2>Delivery</h2>
              {url && (
                <>
                  <a href={url} target="_blank" rel="noreferrer">
                    Open customer link
                  </a>
                  <p>Expires {today(new Date(d.link.expires))}</p>
                  <div className="row">
                    <button
                      onClick={() =>
                        Promise.resolve()
                          .then(() => navigator.clipboard.writeText(url))
                          .then(() => tell('Copied link'))
                          .catch(() => fail('Copy the customer link manually.'))
                      }
                    >
                      Copy link
                    </button>
                    <button onClick={() => act('revoke')}>Revoke</button>
                  </div>
                </>
              )}
              <div className="row">
                <button onClick={() => act('share')}>
                  {url ? 'Replace link' : 'Create private link'}
                </button>
                {!canSend && <Link to="/settings">Configure email</Link>}
                {canSend && d.clientEmail && (
                  <>
                    <button onClick={() => compose('Document')}>Email PDF</button>
                    {payable && <button onClick={() => compose('Reminder')}>Reminder</button>}
                  </>
                )}
              </div>
              {payable && d.clientEmail && (
                <details>
                  <summary>
                    {d.remindOn ? 'Review reminder on ' + d.remindOn : 'Schedule reminder review'}
                  </summary>
                  <p>Get an in-app notification on this date. You review and send the email.</p>
                  <input
                    type="date"
                    aria-label="Reminder date"
                    value={date}
                    onChange={(e) => schedule(e.target.value)}
                  />
                  <button disabled={!date} onClick={() => act('reminder', { date })}>
                    Set reminder
                  </button>
                  {d.remindOn && (
                    <button onClick={() => act('reminder', { date: '' })}>Clear reminder</button>
                  )}
                </details>
              )}
              {d.deliveries.map((x) => (
                <p key={x.key}>
                  {x.kind} · {x.status} · {new Date(x.time).toLocaleString()}
                </p>
              ))}
            </section>
          )}
          {d.source && <Link to={'/invoices/' + d.source}>Source · {d.source}</Link>}
          <Link to={'/clients/' + d.clientId}>Client profile · {d.client}</Link>
          <details>
            <summary>Activity timeline</summary>
            <p>
              {d.created} · {d.kind} created
            </p>
            {data.events
              .filter((x) => x.action.endsWith(' · ' + d.id) || x.action === 'Revised ' + d.id)
              .map((x, i) => (
                <p key={i}>
                  {new Date(x.time).toLocaleString()} · {x.action}
                </p>
              ))}
          </details>
          {d.converted ? (
            <Link to={'/invoices/' + d.converted}>View {d.converted}</Link>
          ) : (
            (d.status === 'Approved' ||
              (d.kind === 'Proforma' && ['Issued', 'Sent'].includes(d.status))) && (
              <button onClick={() => act('convert')}>Convert to invoice</button>
            )
          )}
          {payable && !d.payments.some((x) => x.status === 'Pending') && (
            <button onClick={() => show('Review credit')}>Issue credit note</button>
          )}
          {!d.converted &&
            !d.payments.length &&
            ['Issued', 'Sent', 'Draft'].includes(d.status) &&
            d.kind !== 'Credit note' && (
              <button onClick={() => confirm('Cancel this document permanently?') && act('cancel')}>
                Cancel document
              </button>
            )}
          {d.history.length > 0 && (
            <details>
              <summary>Version history</summary>
              {d.history.map((h) => (
                <p key={h.version}>
                  {h.updated} · {money(h.total, h.currency)} · {h.client}
                </p>
              ))}
            </details>
          )}
        </div>
        <Preview url={path + '/pdf?version=' + data.version} />
      </div>
      {modal && (
        <Modal title={modal} close={() => show('')}>
          {error && <p role="alert">{error}</p>}
          {modal === 'Review credit' ? (
            <CreditForm {...{ d, data, busy }} submit={(body) => act('credit', body)} />
          ) : modal === 'Email preview' ? (
            <div className="stack">
              <p>
                To {d.clientEmail} · {data.config.email} transport
              </p>
              <textarea
                aria-label="Email message"
                rows="8"
                value={mail.message}
                onChange={(e) => setMail({ ...mail, message: e.target.value })}
              />
              <button className="primary" disabled={busy} onClick={() => act('send', mail)}>
                {data.config.email === 'Local capture' ? 'Send to test inbox' : 'Queue email'}
              </button>
            </div>
          ) : (
            <PaymentForm
              doc={d}
              busy={busy}
              label={modal}
              submit={(row) => act(modal === 'Refund' ? 'refund' : 'record-payment', row)}
            />
          )}
        </Modal>
      )}
    </>
  )
}
