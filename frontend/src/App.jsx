import React, { useState, useEffect, lazy, Suspense } from 'react'
import { Link, NavLink, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  PanelLeft,
  Search,
  Bell,
  Sun,
  Moon,
  Menu,
  Plus,
  LayoutDashboard,
  Files,
  BookOpen,
  Wallet,
  Users,
  Boxes,
  FileMinus,
  FileCheck,
  ChartColumn,
  Building2,
  Settings,
  SwatchBook,
  Receipt,
  RefreshCw,
  LogOut,
} from 'lucide-react'
import { Context, Modal, Mark } from './ui'
import { api } from './api'
import { status, balance, today, active } from './finance.mjs'
import Welcome from './Welcome'
const Reports = lazy(() => import('./Reports'))
const Records = lazy(() => import('./Records'))
const Studio = lazy(() => import('./Studio'))
const Sales = lazy(() => import('./Sales'))
const Portal = lazy(() => import('./Portal'))
const nav = [
  ['dashboard', 'Dashboard', LayoutDashboard, 'Overview'],
  ['invoices', 'Invoices', Files, 'Sales'],
  ['quotations', 'Quotations', FileCheck],
  ['credits', 'Credit notes', FileMinus],
  ['clients', 'Clients', Users],
  ['products', 'Products & services', Boxes],
  ['payments', 'Payments', Wallet, 'Finance'],
  ['expenses', 'Expenses', Receipt],
  ['ledger', 'Ledger', BookOpen],
  ['reports', 'Reports', ChartColumn],
  ['profile', 'Business profile', Building2, 'Workspace'],
  ['templates', 'Invoice templates', SwatchBook],
  ['recurring', 'Recurring', RefreshCw],
  ['settings', 'Settings', Settings],
]
export default function App() {
  const { pathname, search: locationSearch } = useLocation(),
    go = useNavigate()
  const [key, id] = pathname.slice(1).split('/')
  const [dark, theme] = useState(localStorage.theme === 'dark')
  const [token, setToken] = useState(sessionStorage.getItem('invoice.session'))
  const [data, set] = useState(),
    [error, err] = useState(''),
    [notice, tell] = useState('')
  const [panel, open] = useState(''),
    [query, search] = useState(''),
    [collapsed, fold] = useState(false)
  function login(t, signup = false) {
    if (!t)
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith('draft:'))
        .forEach((k) => sessionStorage.removeItem(k))
    if (t) sessionStorage.setItem('invoice.session', t)
    else sessionStorage.removeItem('invoice.session')
    setToken(t)
    set(null)
    open('')
    err('')
    go(t ? (signup ? '/profile' : '/dashboard') : '/', { replace: true })
  }
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.theme = dark ? 'dark' : 'light'
  }, [dark])
  useEffect(() => {
    if (!token || key === 'pay') return
    const abort = new AbortController()
    const expired = () => {
      abort.abort()
      sessionStorage.removeItem('invoice.session')
      setToken(null)
      set(null)
      err('Session expired. Sign in again.')
    }
    addEventListener('expired', expired)
    api('/workspace', null, 'GET', abort.signal)
      .then(set)
      .catch((e) => {
        if (!abort.signal.aborted) err(e.message)
      })
    return () => {
      abort.abort()
      removeEventListener('expired', expired)
    }
  }, [token, key === 'pay'])
  useEffect(() => {
    if (!data || !token || key === 'pay') return
    const jobs = [...(data.statements || []), ...data.invoices.flatMap((d) => d.deliveries)]
    const fast = jobs.some((j) => j.id && ['Queued', 'Sending'].includes(j.status))
    const slow =
      jobs.some((j) => j.status === 'Retry scheduled') ||
      data.recurring.some((r) => r.automatic && !r.paused) ||
      data.mail?.overdue ||
      data.mail?.upcoming
    if (!fast && !slow) return
    const abort = new AbortController()
    let timer,
      interval = fast ? 1400 : ['settings', 'recurring'].includes(key) ? 5000 : 30000
    async function poll() {
      try {
        if (!document.hidden) {
          const next = await api('/workspace?since=' + data.version, null, 'GET', abort.signal)
          if (!abort.signal.aborted)
            set((prev) => (prev && next.version > prev.version ? next : prev))
        }
      } catch {
        interval = 30000
      } finally {
        if (!abort.signal.aborted) timer = setTimeout(poll, interval)
      }
    }
    timer = setTimeout(poll, interval)
    return () => {
      abort.abort()
      clearTimeout(timer)
    }
  }, [data, token, key])
  useEffect(() => {
    open('')
    search('')
    window.scrollTo(0, 0)
  }, [pathname, locationSearch])
  useEffect(() => {
    function keys(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        open('Search')
      }
      if (e.key === 'Escape') open('')
    }
    addEventListener('keydown', keys)
    return () => removeEventListener('keydown', keys)
  }, [])
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => tell(''), 4000)
      return () => clearTimeout(t)
    }
  }, [notice])
  const toggle = (
    <button title="Toggle theme" aria-label="Toggle theme" onClick={() => theme(!dark)}>
      {dark ? <Sun /> : <Moon />}
    </button>
  )
  if (key === 'pay')
    return (
      <Suspense fallback="Opening document…">
        <Portal token={id} />
      </Suspense>
    )
  if (!token) return <Welcome {...{ login, toggle, error }} />
  if (!data)
    return (
      <main>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={() => location.reload()}>Retry</button>
            <button onClick={() => login(null)}>Sign out</button>
          </>
        ) : (
          <div className="skeleton">Opening workspace…</div>
        )}
      </main>
    )
  async function write(url, body, method) {
    const next = await api(url, body, method)
    set((prev) => (prev && next.version >= prev.version ? { ...prev, ...next } : prev))
    return next
  }
  const refresh = async () => {
    try {
      set(await api('/workspace'))
      tell('Records refreshed')
    } catch (e) {
      tell(e.message)
    }
  }
  const alerts = data.invoices.filter(
    (d) =>
      (active(d) && balance(d) > 0 && d.remindOn <= today()) ||
      status(d) === 'Overdue' ||
      d.payments.some((p) => p.status === 'Pending'),
  )
  const due = data.recurring.filter((r) => !r.paused && r.next <= today())
  const tasks = [
    ['New invoice', '/invoices/create'],
    ['New quotation', '/quotations/create'],
    ['Add client', '/clients/new'],
    ['New expense', '/expenses/new'],
    ['Add product', '/products/new'],
  ]
  const results = [
    ...tasks,
    ...nav.map(([k, l]) => [l, '/' + k]),
    ...data.invoices.map((d) => [d.id + ' · ' + d.client, '/invoices/' + d.id]),
    ...['clients', 'expenses', 'products'].flatMap((k) =>
      data[k].map((x) => [x.company || x.title || x.description, '/' + k + '/' + x.id]),
    ),
  ].filter(([s]) => s.toLowerCase().includes(query.toLowerCase()))
  const links = nav.map(([k, title, Icon, group]) => (
    <React.Fragment key={k}>
      {group && <small>{group}</small>}
      <NavLink title={title} to={'/' + k} onClick={() => open('')}>
        <Icon />
        <span>{title}</span>
      </NavLink>
    </React.Fragment>
  ))
  const brand = data.profile.businessName || 'Set up your business'
  return (
    <Context.Provider value={{ data, write, tell, login, go, id, section: key, refresh }}>
      <div className={'shell ' + (collapsed ? 'collapsed' : '')}>
        <aside>
          <Link to="/dashboard">
            <Mark />
          </Link>
          <nav>{links}</nav>
          <Link className="business-id" title={brand} to="/profile">
            <Building2 />
            <span>{brand}</span>
          </Link>
        </aside>
        <div className="workspace">
          <div className="top bar">
            <div className="row">
              <button
                className="desktop"
                title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
                aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
                onClick={() => fold(!collapsed)}
              >
                <PanelLeft />
              </button>
              <button className="mobile" aria-label="Open menu" onClick={() => open('Menu')}>
                <Menu />
              </button>
              <span className="crumb">
                {nav.find((x) => x[0] === key)?.[1] || 'Overview'}{' '}
                {id &&
                  ' / ' +
                    (id === 'create'
                      ? 'Studio'
                      : (() => {
                          const rec = Array.isArray(data[key])
                            ? data[key].find((x) => x.id === id)
                            : null
                          return (
                            (key === 'invoices'
                              ? id
                              : rec?.company ||
                                rec?.title ||
                                rec?.description ||
                                (key === 'recurring' ? rec?.source : null)) || id.slice(0, 14)
                          )
                        })())}
              </span>
            </div>
            <div className="row">
              <button title="Search" aria-label="Search" onClick={() => open('Search')}>
                <Search />
                <span className="desktop">Search · Ctrl K</span>
              </button>
              <button title="Quick create" aria-label="Quick create" onClick={() => open('Create')}>
                <Plus />
              </button>
              <button
                title="Notifications"
                aria-label="Notifications"
                onClick={() => open('Notifications')}
              >
                <Bell />
                {alerts.length + due.length || ''}
              </button>
              {toggle}
              <button className="avatar" aria-label="Account" onClick={() => open('Account')}>
                {(data.profile.businessName || data.user.name || data.user.email || 'A')[0].toUpperCase()}
              </button>
            </div>
          </div>
          <main key={pathname + locationSearch}>
            <Suspense fallback={<div className="skeleton">Loading…</div>}>
              {key === 'dashboard' && !data.profile.businessName && (
                <div className="setup-note">
                  <span>Add a business name before saving your first document.</span>
                  <Link to="/profile">Set up business</Link>
                </div>
              )}
              <Routes>
                {nav.map(([k]) => (
                  <Route
                    key={k}
                    path={'/' + k + '/:id?'}
                    element={
                      ['invoices', 'quotations', 'credits', 'payments'].includes(k) ? (
                        id === 'create' || id === 'edit' ? (
                          <Studio />
                        ) : (
                          <Sales />
                        )
                      ) : ['dashboard', 'reports', 'ledger'].includes(k) ? (
                        <Reports />
                      ) : (
                        <Records />
                      )
                    }
                  />
                ))}
                <Route path="*" element={<Navigate replace to="/dashboard" />} />
              </Routes>
            </Suspense>
          </main>
        </div>
        {panel && (
          <Modal title={panel} close={() => open('')}>
            {panel === 'Menu' ? (
              <nav>{links}</nav>
            ) : panel === 'Account' ? (
              <div className="stack">
                <h3>{brand}</h3>
                {data.user.email}
                <Link to="/profile" onClick={() => open('')}>
                  Business profile
                </Link>
                <button onClick={() => login(null)}>
                  <LogOut /> Sign out
                </button>
              </div>
            ) : panel === 'Notifications' ? (
              <div className="stack">
                <button onClick={refresh}>Refresh records</button>
                {alerts.map((d) => (
                  <Link key={d.id} to={'/invoices/' + d.id} onClick={() => open('')}>
                    {d.id} ·{' '}
                    {d.payments.some((p) => p.status === 'Pending')
                      ? 'Review payment'
                      : d.remindOn <= today()
                        ? 'Reminder due'
                        : 'Overdue'}
                  </Link>
                ))}
                {due.map((r) => (
                  <Link key={r.id} to="/recurring" onClick={() => open('')}>
                    {r.automatic ? 'Scheduled issue' : 'Prepare recurring draft'} · {r.source}
                  </Link>
                ))}
                {!alerts.length && !due.length && 'No payments need attention.'}
              </div>
            ) : (
              <>
                {panel === 'Search' && (
                  <input
                    autoFocus
                    aria-label="Find records"
                    placeholder="Search records and actions"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && results.length) {
                        open('')
                        go(results[0][1])
                      }
                    }}
                  />
                )}
                <nav>
                  {(panel === 'Search' ? results.slice(0, 40) : tasks).map(([s, u]) => (
                    <Link key={u} to={u} onClick={() => open('')}>
                      {s}
                    </Link>
                  ))}
                  {!results.length && 'No matches'}
                </nav>
              </>
            )}
          </Modal>
        )}
        {notice && (
          <div role="status" className="toast">
            {notice}
          </div>
        )}
      </div>
    </Context.Provider>
  )
}
