import React, { useState } from 'react'
import { ArrowRight, Minus, Plus } from 'lucide-react'
import { Modal, Mark, fields } from './ui'
import { money } from './finance.mjs'
import { api, apple, google } from './api'
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}
function AppleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
    </svg>
  )
}
export default function Welcome({ login, toggle, error }) {
  const [mode, show] = useState(''),
    [form, set] = useState({}),
    [msg, err] = useState(error),
    [busy, wait] = useState(false),
    [qty, count] = useState(2)
  const f = fields(form, (v) => set({ ...form, ...v }))
  const signup = mode === 'Create account'
  async function enter(provider) {
    wait(true)
    err('')
    try {
      login(
        provider === 'google'
          ? await google()
          : provider === 'apple'
            ? await apple()
            : (await api('/auth/' + (signup ? 'signup' : 'login'), form)).token,
        signup && !provider,
      )
    } catch (e) {
      err(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="home">
      <header className="bar">
        <Mark />
        <div className="row">
          {toggle}
          <button onClick={() => show('Sign in')}>
            Sign in <ArrowRight />
          </button>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      <section className="hero">
        <div>
          <div className="folio">Independent business tools &nbsp; / &nbsp; India</div>
          <h1>
            Good work
            <br />
            deserves a<br />
            <em>clear invoice.</em>
          </h1>
          <p>
            Create itemised invoices, share them privately and track every payment in one business
            ledger.
          </p>
          <button className="primary" onClick={() => show('Create account')}>
            Create account <ArrowRight />
          </button>
        </div>
        <div className="stage">
          <div
            className="sample"
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse') {
                const r = e.currentTarget.getBoundingClientRect()
                e.currentTarget.style.transform =
                  'rotateY(' +
                  (((e.clientX - r.left) / r.width) * 16 - 8) +
                  'deg) rotateX(' +
                  (6 - ((e.clientY - r.top) / r.height) * 12) +
                  'deg)'
              }
            }}
            onPointerLeave={(e) => (e.currentTarget.style.transform = '')}
          >
            <div className="bar">
              <strong>Fieldwork Press</strong>
              <span>Sample / 01</span>
            </div>
            <h2>Invoice</h2>
            <div className="bar">
              <span>For Clay Studio</span>
              <span>INV-001</span>
            </div>
            <div className="bar line">
              <span>Letterpress prints × {qty}</span>
              {money(125000 * qty)}
            </div>
            <div className="bar">
              <span>Packaging</span>
              {money(25000)}
            </div>
            <div className="bar line">
              <b>Total</b>
              <strong>{money(125000 * qty + 25000)}</strong>
            </div>
            <svg className="seal" viewBox="-60 -60 120 120" aria-label="Sample printer's seal">
              {Array.from({ length: 32 }, (_, i) => (
                <ellipse
                  key={i}
                  rx="49"
                  ry="21"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth=".8"
                  transform={'rotate(' + i * 5.625 + ')'}
                />
              ))}
            </svg>
          </div>
          <div className="row demo">
            <span>Try the sample</span>
            <button aria-label="Remove print" disabled={qty <= 1} onClick={() => count(qty - 1)}>
              <Minus />
            </button>
            {qty} {qty === 1 ? 'print' : 'prints'}
            <button aria-label="Add print" onClick={() => count(qty + 1)}>
              <Plus />
            </button>
          </div>
        </div>
      </section>
      <section className="features">
        {[
          [
            '01',
            'Prepare the bill',
            'Pull rates from your catalogue. Choose the place of supply and review the GST breakdown before issuing.',
          ],
          [
            '02',
            'Follow the money',
            'Share a private link, collect payment references and confirm them against your bank records.',
          ],
          [
            '03',
            'Close the month',
            'Compare collections with recorded expenses and export the underlying figures.',
          ],
        ].map(([n, title, copy]) => (
          <article key={n}>
            <span>{n}</span>
            <h2>{title}</h2>
            <p>{copy}</p>
          </article>
        ))}
      </section>
      <footer className="row">
        {['Privacy', 'Terms', 'Support'].map((x) => (
          <button key={x} onClick={() => show(x)}>
            {x}
          </button>
        ))}
      </footer>
      {mode && (
        <Modal
          title={mode}
          close={() => {
            show('')
            err('')
          }}
        >
          {mode === 'Privacy' ? (
            <p>
              The server stores your account, contacts and billing records. Draft recovery uses this
              tab. Anyone with a shared link can see the document until expiry or revocation.
              Optional Google and Apple sign-in, cloud replication and email depend on the host configuration.
            </p>
          ) : mode === 'Terms' ? (
            <p>
              This internship edition produces ordinary billing documents. Check tax treatment and
              payment evidence before recording or sending anything. No government filing or bank
              settlement service is provided. Only enter records you have permission to process.
            </p>
          ) : mode === 'Support' ? (
            <p>
              For access, data removal or recovery, contact the person hosting this installation.
              Include the document number and time of the issue. Keep passwords and private links
              out of support requests.
            </p>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                enter(false)
              }}
            >
              {signup && f('fullName', 'Full name', 'text', { required: true })}
              {f('email', 'Email', 'email', { required: true })}
              {f('password', signup ? 'Password (10+ characters)' : 'Password', 'password', {
                required: true,
                minLength: signup ? 10 : 1,
              })}
              {msg && <p role="alert">{msg}</p>}
              <button disabled={busy} className="primary">
                {mode}
              </button>
              <div className="auth-divider" aria-hidden="true">
                <span>or</span>
              </div>
              <button
                type="button"
                className="social-btn google"
                disabled={busy}
                onClick={() => enter('google')}
              >
                <GoogleMark />
                Continue with Google
              </button>
              <button
                type="button"
                className="social-btn apple"
                disabled={busy}
                onClick={() => enter('apple')}
              >
                <AppleMark />
                Continue with Apple
              </button>
              <button
                type="button"
                onClick={() => {
                  err('')
                  show(signup ? 'Sign in' : 'Create account')
                }}
              >
                {signup ? 'Sign in instead' : 'Create account'}
              </button>
            </form>
          )}
        </Modal>
      )}
    </div>
  )
}
