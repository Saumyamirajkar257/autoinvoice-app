import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { fields, useDesk } from './ui'
import { api } from './api'
const flags = [
  ['autoInvoice', 'Newly issued invoices'],
  ['autoRecurring', 'Automatically issued recurring invoices'],
  ['acknowledge', 'Receipts for verified payments'],
  ['upcoming', 'Upcoming due dates'],
  ['overdue', 'Overdue balances'],
]
export default function Mail() {
  const { data, write, tell } = useDesk()
  const [prefs, set] = useState({
    timezone: 'Asia/Kolkata',
    before: 3,
    after: 7,
    retries: 3,
    ...data.mail,
  })
  const [error, fail] = useState(''),
    [pending, busy] = useState(false)
  const f = fields(prefs, (v) => set({ ...prefs, ...v }))
  const mode = data.config.email,
    disabled = mode === 'Disabled'
  const jobs = [...(data.statements || []), ...data.invoices.flatMap((d) => d.deliveries)].sort(
    (a, b) => b.time.localeCompare(a.time),
  )
  async function run(path, body = {}, method = 'POST') {
    busy(true)
    fail('')
    try {
      if (path === '/mail/test') {
        const { mode } = await api(path, body)
        tell(mode + ' connection verified')
      } else {
        if (
          path === '/mail' &&
          mode !== 'Disabled' &&
          mode !== 'Local capture' &&
          flags.some(([k]) => prefs[k] && !data.mail?.[k]) &&
          !confirm(
            'Activate live emails? Existing overdue invoices can trigger reminders immediately.',
          )
        )
          return
        await write(path, body, method)
        tell(path === '/mail' ? 'Email preferences saved' : 'Retry queued')
      }
    } catch (e) {
      fail(e.message)
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <div className="settingsgrid">
        <form
          className="block stack"
          onSubmit={(e) => {
            e.preventDefault()
            run('/mail', prefs, 'PUT')
          }}
        >
          <div className="bar">
            <h2>Email delivery</h2>
            <b className="state">{mode}</b>
          </div>
          {disabled ? (
            <p>
              Set EMAIL_MODE to api or smtp and configure the sender on the server. Restart the API
              to connect.
            </p>
          ) : (
            <div className="bar">
              <p>
                {mode === 'Local capture'
                  ? 'Test inbox only. Messages stay on this computer.'
                  : 'Provider acceptance does not confirm delivery to an inbox.'}
              </p>
              <button type="button" disabled={pending} onClick={() => run('/mail/test')}>
                Test connection
              </button>
            </div>
          )}
          <div className="formgrid">
            {f('sender', 'Sender name', 'text', { placeholder: data.profile.businessName })}
            {f('replyTo', 'Reply-to address', 'email')}
            {f('timezone', 'Business timezone', 'text', { required: true, list: 'timezones' })}
            <datalist id="timezones">
              {(Intl.supportedValuesOf?.('timeZone') || []).map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            {f('retries', 'Retry limit', 'number', { required: true, min: 0, max: 5 })}
          </div>
          <h3>Send automatically</h3>
          <div className="settingsflags">
            {flags.map(([k, label]) =>
              f(k, label, 'checkbox', { disabled: disabled && !prefs[k] }),
            )}
          </div>
          <div className="formgrid">
            {f('before', 'Days before due date', 'number', { min: 1, max: 30, required: true })}
            {f('after', 'Days past due', 'number', { min: 1, max: 90, required: true })}
          </div>
          <p>
            One email per reminder stage. Overdue reminders include existing open invoices. Keep the
            server running for scheduled tasks.
          </p>
          <button className="primary" disabled={pending}>
            Save email preferences
          </button>
        </form>
        <div className="stack">
          <section className="block stack">
            <small>Signed in as</small>
            <h3>{data.user.email}</h3>
            <Link to="/profile">Business, tax and numbering</Link>
            <Link to="/templates">Brand and invoice templates</Link>
            <Link to="/recurring">Recurring schedules</Link>
            <p>Draft suggestions use local text rules. You review every change.</p>
          </section>
          <section className="block">
            <h2>Outbox</h2>
            {!jobs.length && <p>No emails requested yet.</p>}
            <div className="outbox">
              {jobs.map((j) => (
                <div className="line" key={j.key}>
                  <b>
                    {j.subject || j.kind} · {j.status}
                  </b>
                  <p>
                    {j.to} · {new Date(j.time).toLocaleString()}
                  </p>
                  {j.reason && <p>{j.reason}</p>}
                  {j.status === 'Retry scheduled' && (
                    <p>Next attempt {new Date(j.next).toLocaleString()}</p>
                  )}
                  {j.messageId && <small>{j.messageId}</small>}
                  {j.id && ['Failed', 'Check provider'].includes(j.status) && (
                    <button
                      disabled={pending || j.transport !== mode}
                      onClick={() => {
                        if (
                          j.status === 'Failed' ||
                          confirm('Have you checked that the provider did not accept this message?')
                        )
                          run('/mail/' + j.id + '/retry')
                      }}
                    >
                      Retry email
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
