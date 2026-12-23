import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Title, Table, Modal, fields, useDesk } from './ui'
import { today, money, active, status, balance, currencies } from './finance.mjs'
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
    amount: (
      (label === 'Refund' ? doc.paid : balance(doc)) /
      10 ** currencies[doc.currency]
    ).toFixed(currencies[doc.currency]),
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
        {f('reference', 'Unique reference', 'text', { minLength: 3, required: true })}
      </div>
      <button className="primary" disabled={busy}>
        {label}
      </button>
    </form>
  )
}
export default function Sales() {
  const { data, id, section, write, refresh, go, tell } = useDesk()
  const [date, schedule] = useState(today())
  const [filter, select] = useState('')
  const [q, find] = useState(''),
    [modal, show] = useState(''),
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
    const list = data.invoices.filter(
      (x) =>
        (invoice
          ? !['Quotation', 'Credit note'].includes(x.kind)
          : payments
            ? x.payments.length
            : x.kind === (section === 'credits' ? 'Credit note' : 'Quotation')) &&
        (!filter || status(x) === filter || x.status === filter) &&
        (payments ||
          [x.id, x.client, status(x), ...x.payments.map((p) => p.reference)]
            .join(' ')
            .toLowerCase()
            .includes(q.toLowerCase())),
    )
    const rows = list.flatMap((x) => {
      const link = <Link to={'/invoices/' + x.id}>{x.id}</Link>
      return payments
        ? x.payments
            .filter((p) =>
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
              link,
              x.client,
              x.created,
              x.due,
              status(x),
              money(x.total, x.currency),
              active(x) ? money(balance(x), x.currency) : '',
            ],
          ]
    })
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
                ? 'Create a full credit from an unpaid invoice.'
                : rows.length + (rows.length === 1 ? ' document' : ' documents')
          }
        >
          <button onClick={refresh}>Refresh</button>
          {(invoice || section === 'quotations') && (
            <Link className="primary" to={'/' + section + '/create'}>
              {invoice ? 'New invoice' : 'New quotation'}
            </Link>
          )}
        </Title>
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
        </div>
        <Table
          headers={
            payments
              ? ['Number', 'Client', 'Date', 'Method', 'Reference', 'Review', 'Amount']
              : ['Number', 'Client', 'Date', 'Due', 'Status', 'Total', 'Open']
          }
          rows={rows.slice(page * 30, page * 30 + 30)}
        />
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
  const url = d.link?.expires > Date.now() && location.origin + '/pay/' + d.link.token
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
                {p.method} · {p.reference} · {p.date}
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
                      {p.status === 'Verified' && d.clientEmail && (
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
                {d.clientEmail && (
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
          {d.converted ? (
            <Link to={'/invoices/' + d.converted}>View {d.converted}</Link>
          ) : (
            (d.status === 'Approved' ||
              (d.kind === 'Proforma' && ['Issued', 'Sent'].includes(d.status))) && (
              <button onClick={() => act('convert')}>Convert to invoice</button>
            )
          )}
          {payable && !d.payments.some((x) => x.status === 'Pending') && !d.paid && (
            <button
              onClick={() => {
                const reason = prompt('Issue a full credit note? Enter the reason.')
                if (reason) act('credit', { reason })
              }}
            >
              Issue credit note
            </button>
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
          {modal === 'Email preview' ? (
            <div className="stack">
              <p>
                To {d.clientEmail} · {data.config.email} transport
              </p>
              <textarea
                rows="8"
                value={mail.message}
                onChange={(e) => setMail({ ...mail, message: e.target.value })}
              />
              <button className="primary" disabled={busy} onClick={() => act('send', mail)}>
                {data.config.email === 'Mock' ? 'Send mock email' : 'Send email'}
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
