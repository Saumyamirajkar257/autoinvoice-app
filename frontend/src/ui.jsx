import React, { createContext, useContext, useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { GST_STATES } from './utils/gstStates'
import { currencies, templates } from './finance.mjs'
import { save } from './api'
export const Context = createContext()
export const useDesk = () => useContext(Context)
export const options = {
  state: GST_STATES.map((s) => [s.code, s.name]),
  currency: Object.keys(currencies),
  template: templates,
  method: ['UPI', 'Bank transfer', 'Cash', 'Cheque', 'Other'],
  treatment: ['Taxable', 'Exempt', 'Non-GST'],
  discountType: ['percent', 'fixed'],
}
export function Field({ data, change, k, label, type = 'text', choices = options[k], ...props }) {
  const bind = {
    ...props,
    value: data[k] ?? '',
    onChange: (e) => change({ [k]: type === 'checkbox' ? e.target.checked : e.target.value }),
  }
  return (
    <label className={type === 'checkbox' ? 'check' : ''}>
      {label || k.replace(/[A-Z]/g, (c) => ' ' + c).replace(/^./, (c) => c.toUpperCase())}
      {choices ? (
        <select {...bind}>
          <option value="">Select</option>
          {choices.map((c) =>
            Array.isArray(c) ? (
              <option key={c[0]} value={c[0]}>
                {c[1]}
              </option>
            ) : (
              <option key={c}>{c}</option>
            ),
          )}
        </select>
      ) : type === 'area' ? (
        <textarea rows="3" {...bind} />
      ) : (
        <input type={type} {...bind} checked={type === 'checkbox' ? !!data[k] : undefined} />
      )}
    </label>
  )
}
export function fields(data, change) {
  return (k, label, type, props = {}) => (
    <Field key={k} {...{ data, change, k, label, type }} {...props} />
  )
}
export function Modal({ title, close, children, wide }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-label={title}
    >
      <div className="bar">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Title({ title, sub, children }) {
  return (
    <header className="bar pageTitle">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="row">{children}</div>
    </header>
  )
}
export function Table({ headers, rows, empty = 'No records yet.' }) {
  return rows.length ? (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td data-field={headers[j]} key={j}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="empty">{empty}</p>
  )
}
export async function csv(rows, title) {
  const { default: Papa } = await import('papaparse')
  save(
    new Blob(['\uFEFF' + Papa.unparse(rows, { escapeFormulae: true })], { type: 'text/csv' }),
    title + '.csv',
  )
}
export function Mark() {
  return (
    <span className="mark">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <path fill="currentColor" d="M2 35 17 4h7L9 35zm11 0L26 8l12 27h-8l-4-10-5 10z" />
      </svg>
      AutoInvoice
    </span>
  )
}
