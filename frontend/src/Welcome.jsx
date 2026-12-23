import React, { useState } from 'react'
import { ArrowRight, Minus, Plus } from 'lucide-react'
import { Modal, Mark, fields } from './ui'
import { money } from './finance.mjs'
import { api, google } from './api'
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
    try {
      login(
        provider
          ? await google()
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
            {qty} prints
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
              Optional Google sign-in, cloud replication and email depend on the host configuration.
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
              {import.meta.env.VITE_FIREBASE_API_KEY && (
                <button type="button" onClick={() => enter(true)}>
                  Continue with Google
                </button>
              )}
              <button type="button" onClick={() => show(signup ? 'Sign in' : 'Create account')}>
                {signup ? 'Sign in instead' : 'Create account'}
              </button>
            </form>
          )}
        </Modal>
      )}
    </div>
  )
}
