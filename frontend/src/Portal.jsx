import React, { useEffect, useState } from 'react'
import Preview from './Preview'
import { Download, PaymentForm } from './Sales'
import { api } from './api'
import { balance, money, active, today } from './finance.mjs'
export default function Portal({ token }) {
  const path = '/public/invoices/' + token
  const [d, set] = useState(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  async function load(action = '', body) {
    fail('')
    wait(true)
    try {
      set(await api(path + action, body))
    } catch (e) {
      if (e.status === 404) set(null)
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    set(null)
    load()
  }, [token])
  if (!d) return <main>{error || 'Opening private link…'}</main>
  return (
    <main>
      <header className="bar">
        <h1>{d.business.businessName}</h1>
        <Download path={path} name={d.id} />
      </header>
      <div className="split detail">
        <div className="stack">
          <h2>
            {d.kind} {d.id}
          </h2>
          <p>
            {d.client} · {d.status}
          </p>
          {error && <p role="alert">{error}</p>}
          {d.kind === 'Quotation' &&
            ['Sent', 'Issued'].includes(d.status) &&
            (d.due < today() ? (
              <p>This quotation has expired. Ask for an updated quotation.</p>
            ) : (
              <div className="row">
                <button disabled={busy} className="primary" onClick={() => load('/approve', {})}>
                  Approve quotation
                </button>
                <button
                  disabled={busy}
                  onClick={() => confirm('Decline this quotation?') && load('/decline', {})}
                >
                  Decline quotation
                </button>
              </div>
            ))}
          {active(d) && (
            <>
              <p>Outstanding</p>
              <h1>{money(balance(d), d.currency)}</h1>
              {balance(d) > 0 && (
                <>
                  <p>{d.business.bank}</p>
                  {d.currency === 'INR' && d.business.upi && (
                    <p>UPI · {d.business.upi} · QR on invoice</p>
                  )}
                  <p>
                    Already paid? Submit your transaction for review. This form does not move funds.
                  </p>
                  <PaymentForm
                    key={balance(d) + ':' + d.payments.length}
                    doc={d}
                    label="Submit reference"
                    busy={busy}
                    submit={(row) => load('/confirm-payment', row)}
                  />
                </>
              )}
            </>
          )}
          {d.payments.map((p) => (
            <div key={p.id} className="bar line">
              {p.status} · {money(p.amount, d.currency)}
              {p.status !== 'Pending' && <Download path={path} receipt={p.id} />}
            </div>
          ))}
          <button disabled={busy} onClick={() => load()}>
            Refresh status
          </button>
        </div>
        <Preview
          url={path + '/pdf?balance=' + balance(d) + '&status=' + encodeURIComponent(d.status)}
        />
      </div>
    </main>
  )
}
