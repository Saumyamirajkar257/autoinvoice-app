import React, { useState, useEffect, useRef } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { Undo2, Redo2, Copy, Trash2, ArrowUp, ArrowDown } from 'lucide-react'
import { useDesk, fields, Title, options } from './ui'
import { calculate, money, today, gstPattern } from './finance.mjs'
import Preview from './Preview'
const blank = () => ({
  quantity: 1,
  description: '',
  unit: '',
  rate: '',
  tax: 0,
  treatment: 'Taxable',
  discount: 0,
  discountType: 'percent',
})
function days(n) {
  return today(new Date(Date.now() + 86400000 * n))
}
export default function Studio() {
  const { data, section, id, go, tell, write } = useDesk(),
    p = data.profile
  const [params] = useSearchParams()
  const { pathname, search: query, state } = useLocation()
  const studio = pathname + query
  const returnHere = { studio }
  const source = data.invoices.find((d) => d.id === (params.get('copy') || params.get('id')))
  const editing = id === 'edit'
  const saved = editing ? source : null
  const recovery = ['draft', data.user.uid, section, params.get('copy') || saved?.id || 'new'].join(
    ':',
  )
  const [d, set] = useState(() => {
    const cached = JSON.parse(sessionStorage.getItem(recovery) || 'null')
    if (cached && cached.version === saved?.version) return cached
    const { history, business, payments, deliveries, link, ...sample } = source || {}
    return {
      clientId: '',
      kind: section === 'quotations' ? 'Quotation' : 'Invoice',
      currency: p.currency || 'INR',
      template: p.template || 'Editorial',
      terms: p.terms,
      items: [blank()],
      discountType: 'percent',
      ...sample,
      requestKey: saved?.requestKey || crypto.randomUUID(),
      number: saved?.id || '',
      version: saved?.version,
      created: saved?.created || today(),
      due: saved?.due ?? days(p.termsDays ?? 15),
      ...(params.has('copy')
        ? { kind: source?.kind === 'Credit note' ? 'Invoice' : source?.kind }
        : {}),
    }
  })
  const [proofOnly, view] = useState(false)
  const [error, fail] = useState(''),
    [search, find] = useState(''),
    [prompt, describe] = useState(''),
    [busy, wait] = useState(false)
  const past = useRef([]),
    future = useRef([]),
    drag = useRef()
  function change(patch) {
    past.current = [d, ...past.current].slice(0, 40)
    future.current = []
    set({ ...d, ...patch })
    fail('')
  }
  function undo(a, b) {
    if (a.current.length) {
      b.current.unshift(d)
      set(a.current.shift())
    }
  }
  const f = fields(d, change)
  const similar = data.invoices.find(
    (x) =>
      x.id !== saved?.id &&
      x.clientId === d.clientId &&
      x.created === d.created &&
      x.kind === d.kind &&
      x.currency === d.currency &&
      x.status !== 'Cancelled' &&
      x.items.length === d.items.length &&
      x.items.every(
        (i, n) =>
          i.description === d.items[n].description &&
          String(i.rate) === String(d.items[n].rate) &&
          String(i.quantity) === String(d.items[n].quantity),
      ),
  )
  const clients = data.clients.filter((c) => !c.archived)
  function select(c) {
    return {
      clientId: c.id,
      client: c.company,
      clientEmail: c.email,
      clientGstin: c.gstin,
      address: c.address,
      shipping: c.shipping,
      place: c.state,
    }
  }
  function items(list) {
    change({ items: list })
  }
  function addProduct(product) {
    if (product.currency !== d.currency) {
      fail('The saved item uses a different currency. Select its currency before adding it.')
      return
    }
    items([
      ...d.items.filter((i) => i.description || i.rate),
      { ...blank(), ...product, productId: product.id },
    ])
    find('')
  }
  const consumed = useRef(false)
  useEffect(() => {
    const added = state?.added
    if (!added || consumed.current) return
    consumed.current = true
    const row = data[added.collection]?.find?.((x) => x.id === added.id)
    if (row && added.collection === 'clients') change(select(row))
    if (row && added.collection === 'products') addProduct(row)
    go(studio, { replace: true, state: null })
  }, [state])
  function move(i, j) {
    const list = [...d.items]
    list.splice(j, 0, list.splice(i, 1)[0])
    items(list)
  }
  let calc,
    problem = ''
  try {
    if (d.items.some((x) => x.rate === ''))
      throw Error(
        !d.clientId
          ? 'Select a client, then add your first item.'
          : 'Enter a unit price or select a catalogue item.',
      )
    calc = calculate({ ...d, state: p.state, registered: p.registered })
    if (!d.clientId) problem = 'Choose a client.'
    else if (d.items.some((x) => !x.description.trim())) problem = 'Add an item description.'
    else if (d.clientGstin && !gstPattern.test(d.clientGstin)) problem = 'Check the client GSTIN.'
    else if (d.kind === 'Quotation' && !d.due) problem = 'Choose a validity date.'
    else if (!d.created || (d.due && d.created > d.due)) problem = 'Check the document dates.'
  } catch (e) {
    problem = e.message
  }
  if (!p.businessName) problem = 'Add a business name to preview, save or issue this document.'
  async function submit(issue) {
    if (problem || busy) return
    if (
      issue &&
      !confirm(
        'Issue this document? It will be locked for editing.' +
          (d.kind === 'Invoice' &&
          d.clientEmail &&
          (saved?.schedule ? data.mail?.autoRecurring : data.mail?.autoInvoice) &&
          data.config.email !== 'Disabled'
            ? ' Queue email to ' + d.clientEmail + ' via ' + data.config.email + '.'
            : ''),
      )
    )
      return
    wait(true)
    try {
      const w = await write(
        '/invoices' + (saved ? '/' + saved.id : ''),
        { ...d, issue },
        saved ? 'PUT' : 'POST',
      )
      sessionStorage.removeItem(recovery)
      go('/invoices/' + (saved?.id || w.invoices[0].id))
      tell(issue ? 'Document issued' : 'Draft saved')
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (past.current.length || future.current.length) {
      try {
        sessionStorage.setItem(recovery, JSON.stringify(d))
      } catch {
        fail('Recovery storage full. Save this draft before leaving.')
      }
    }
  }, [d])
  useEffect(() => {
    function keys(e) {
      if (!e.ctrlKey && !e.metaKey) return
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        submit(false)
      }
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        e.shiftKey ? undo(future, past) : undo(past, future)
      }
    }
    function guard(e) {
      if (sessionStorage.getItem(recovery)) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    addEventListener('beforeunload', guard)
    addEventListener('keydown', keys)
    return () => {
      removeEventListener('keydown', keys)
      removeEventListener('beforeunload', guard)
    }
  })
  function parse() {
    const amount = prompt.match(/(?:₹|INR|Rs\.?)\s*([\d,]+(?:\.\d+)?)/i)
    const tax = prompt.match(/(\d+(?:\.\d+)?)\s*%/)
    const client = clients.find((c) => prompt.toLowerCase().includes(c.company.toLowerCase()))
    const due = prompt.match(/due in (\d{1,3}) days/i)
    const description = prompt
      .split(/\s+for\s+/i)
      .at(-1)
      .split(/[,₹]|INR|Rs\./i)[0]
      .trim()
    if (!amount) return fail('Include an amount marked ₹ or INR.')
    change({
      ...(client ? select(client) : {}),
      ...(due ? { due: days(+due[1]) } : {}),
      items: [{ ...blank(), description, rate: amount[1].replaceAll(',', ''), tax: tax?.[1] || 0 }],
    })
    tell('Review the draft. Only explicit percentages are applied.')
  }
  if (editing && saved?.status !== 'Draft') return <p>This document is locked or unavailable.</p>
  return (
    <>
      <Title
        title="Invoice Studio"
        sub={
          (p.businessName || 'Draft workspace') +
          ' · ' +
          (saved ? 'Revision ' + saved.version : 'New document')
        }
      >
        <button
          aria-label="Undo"
          disabled={!past.current.length}
          onClick={() => undo(past, future)}
        >
          <Undo2 />
        </button>
        <button
          aria-label="Redo"
          disabled={!future.current.length}
          onClick={() => undo(future, past)}
        >
          <Redo2 />
        </button>
        <button disabled={!!problem || busy} onClick={() => submit(false)}>
          Save draft
        </button>
        <button className="primary" disabled={!!problem || busy} onClick={() => submit(true)}>
          Issue {d.kind.toLowerCase()}
        </button>
      </Title>
      {!p.businessName && (
        <div className="setup-note">
          <span>{problem} Your edits will stay in this tab.</span>
          <Link to="/profile" state={returnHere}>
            Add business name
          </Link>
        </div>
      )}
      {similar && (
        <p role="status">
          Check for a duplicate. <Link to={'/invoices/' + similar.id}>{similar.id}</Link> has
          matching items, date and client.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="switcher">
        <button aria-pressed={!proofOnly} onClick={() => view(false)}>
          Edit
        </button>
        <button aria-pressed={proofOnly} onClick={() => view(true)}>
          Preview {calc && money(calc.total, d.currency)}
        </button>
      </div>
      <div className={'split studio ' + (proofOnly ? 'viewing' : '')}>
        <div className="stack editor">
          <details>
            <summary>Draft from a sentence</summary>
            <p>Local text rules. Review all details, including tax. This replaces current items.</p>
            <textarea
              aria-label="Draft text"
              value={prompt}
              onChange={(e) => describe(e.target.value)}
              placeholder="Invoice for Clay Studio for design, ₹25,000, due in 15 days"
            />
            <button onClick={parse}>Prepare draft</button>
          </details>
          <div className="formgrid">
            {f('kind', 'Document', null, {
              choices: ['Invoice', 'Quotation', 'Proforma', 'Delivery challan'],
              disabled: editing,
            })}
            {f('number', 'Number', null, { placeholder: 'Auto on save', disabled: editing })}
            {f('created', 'Date', 'date')}
            {f('due', d.kind === 'Quotation' ? 'Valid until' : 'Due date', 'date')}
            {f('currency')}
            {f('template')}
          </div>
          <div className="bar">
            <h2>Bill to</h2>
            <Link to="/clients/new" state={returnHere}>
              Add client
            </Link>
          </div>
          <select
            aria-label="Choose client"
            value={d.clientId}
            onChange={(e) => {
              const c = clients.find((c) => c.id === e.target.value)
              if (c) change(select(c))
              else
                change({
                  clientId: '',
                  client: '',
                  clientEmail: '',
                  clientGstin: '',
                  address: '',
                  shipping: '',
                  place: '',
                })
            }}
          >
            <option value="">Choose client</option>
            {clients.map((c) => (
              <option value={c.id} key={c.id}>
                {c.company}
              </option>
            ))}
          </select>
          <div className="formgrid">
            {f('place', 'Place of supply', 'text', { choices: options.state })}
            {f('clientGstin', 'Client GSTIN')}
          </div>
          <details>
            <summary>Addresses and references</summary>
            <div className="formgrid">
              {f('client', 'Bill to')}
              {f('clientEmail', 'Email', 'email')}
              {f('address', 'Billing address', 'area')}
              {f('shipping', 'Shipping address', 'area')}
              {f('po', 'Purchase order')}
              {f('custom', 'Custom field')}
            </div>
          </details>
          <div className="bar">
            <h2>Line items</h2>
            {f('inclusive', 'Tax inclusive', 'checkbox')}
          </div>
          <input
            placeholder="Search products or services"
            aria-label="Catalogue search"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          {search && (
            <div className="stack">
              {data.products
                .filter(
                  (x) =>
                    !x.archived &&
                    x.currency === d.currency &&
                    (x.description + x.sku).toLowerCase().includes(search.toLowerCase()),
                )
                .slice(0, 8)
                .map((x) => (
                  <button key={x.id} onClick={() => addProduct(x)}>
                    {x.description} · {x.rate}
                  </button>
                ))}
              <Link to="/products/new" state={{ studio, currency: d.currency }}>
                Add to catalogue
              </Link>
            </div>
          )}
          {d.items.map((item, i) => {
            const edit = fields(item, (v) =>
              items(d.items.map((x, j) => (i === j ? { ...x, ...v } : x))),
            )
            return (
              <section
                className="item"
                key={i}
                draggable
                onDragStart={() => (drag.current = i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (Number.isInteger(drag.current)) move(drag.current, i)
                }}
              >
                <div className="bar">
                  <b>
                    {i + 1} &nbsp; {calc && money(calc.items[i].total, d.currency)}
                  </b>
                  <div className="row">
                    <button aria-label="Move up" disabled={!i} onClick={() => move(i, i - 1)}>
                      <ArrowUp />
                    </button>
                    <button
                      aria-label="Move down"
                      disabled={i === d.items.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown />
                    </button>
                    <button
                      aria-label="Duplicate item"
                      onClick={() => items([...d.items, { ...item }])}
                    >
                      <Copy />
                    </button>
                    <button
                      aria-label="Remove item"
                      disabled={d.items.length === 1}
                      onClick={() => items(d.items.filter((_, j) => j !== i))}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
                {edit('description')}
                <div className="formgrid four">
                  {edit('quantity', 'Qty')}
                  {edit('unit')}
                  {edit('rate', 'Unit price')}
                  {edit('tax', 'GST %')}
                </div>
                <details>
                  <summary>HSN, tax treatment and discount</summary>
                  <div className="formgrid">
                    {edit('hsn', 'HSN / SAC')}
                    {edit('treatment')}
                    {edit('discount')}
                    {edit('discountType')}
                  </div>
                </details>
              </section>
            )
          })}
          <div className="row">
            <button onClick={() => items([...d.items, blank()])}>+ Add item</button>
            <button onClick={() => items([...d.items, { ...blank(), description: 'Shipping' }])}>
              + Shipping
            </button>
          </div>
          <div className="formgrid">
            {f('discount', 'Overall discount')}
            {f('discountType')}
            {f('roundOff', 'Round to whole unit', 'checkbox')}
          </div>
          {calc && (
            <section className="totals">
              {[
                ['Subtotal', calc.subtotal],
                ['Discounts', -calc.discountMinor],
                ['Taxable value', calc.taxable],
                ['Exempt', calc.exempt],
                ['CGST', calc.cgst],
                ['SGST', calc.sgst],
                ['IGST', calc.igst],
                ['Round-off', calc.adjustment],
                ['Total', calc.total],
              ]
                .filter(([key, n]) => n || key === 'Total')
                .map(([key, n]) => (
                  <div className="bar" key={key}>
                    {key}
                    <b>{money(n, d.currency)}</b>
                  </div>
                ))}
            </section>
          )}
          {f('notes', 'Notes', 'area')}
          {f('instructions', 'Payment instructions', 'area')}
          {f('terms', 'Terms and conditions', 'area')}
          {problem && <p role="status">{problem}</p>}
          <div className="row bottomActions">
            <button disabled={!!problem || busy} onClick={() => submit(false)}>
              Save draft
            </button>
            <button disabled={!!problem || busy} className="primary" onClick={() => submit(true)}>
              Issue {d.kind.toLowerCase()}
            </button>
          </div>
          <p>
            Changes recover in this tab. Ctrl + S saves a version.{' '}
            <Link to="/profile" state={returnHere}>
              Business and bank details
            </Link>
          </p>
          {saved?.history.map((x) => (
            <button key={x.version} onClick={() => change({ ...x, version: saved.version })}>
              Load revision {x.version} · {x.updated.slice(0, 10)}
            </button>
          ))}
          <button
            onClick={() => {
              if (confirm('Discard the local changes?')) {
                sessionStorage.removeItem(recovery)
                go(d.kind === 'Quotation' ? '/quotations' : '/invoices')
              }
            }}
          >
            Discard local changes
          </button>
        </div>
        <div className="proof">
          <div className="bar">
            <h2>Live proof</h2>
            <strong>{calc && money(calc.total, d.currency)}</strong>
          </div>
          {problem ? (
            <div className="outline" role="status">
              <h2>{d.kind}</h2>
              <div className="bar">
                <b>{p.businessName}</b>
                <span>{d.created}</span>
              </div>
              <p>{d.client || 'Choose a client'}</p>
              <div className="line">{problem}</div>
              <small>Complete the details for an exact A4 proof.</small>
            </div>
          ) : (
            <Preview body={d} />
          )}
        </div>
      </div>
    </>
  )
}
