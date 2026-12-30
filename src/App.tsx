import { useEffect, useState } from 'react'
import {
  Activity, CalendarDays, CircleDollarSign, ClipboardList,
  CreditCard, FileBarChart, History, LayoutDashboard, LogOut,
  Menu, Package, Plus, Search, Settings,
  ShoppingCart, UserCog, Users, X,
  type LucideIcon,
} from 'lucide-react'
import { screenComponents, type Screen } from './screens'
import { api, SESSION_TIMEOUT_MS, type ApiUser } from './api'
import logoUrl from '../Logo2.png'

const nav: { label: Screen; icon: LucideIcon }[] = [
  { label: 'Dashboard', icon: LayoutDashboard }, { label: 'Orders', icon: ClipboardList },
  { label: 'New Order', icon: Plus }, { label: 'Payments', icon: CircleDollarSign },
  { label: 'Customers', icon: Users }, { label: 'Purchases', icon: ShoppingCart },
  { label: 'Products', icon: Package },
  { label: 'Expenses', icon: CreditCard },
  { label: 'Partners', icon: UserCog }, { label: 'Staff', icon: Users },
  { label: 'Attendance', icon: CalendarDays }, { label: 'Reports', icon: FileBarChart },
  { label: 'Settings', icon: Settings },
  { label: 'Users & Roles', icon: UserCog }, { label: 'Daily Closing', icon: Activity },
]

const screenSlugs: Record<Screen, string> = {
  Dashboard: 'dashboard',
  Orders: 'orders',
  'New Order': 'new-order',
  Billing: 'billing',
  Payments: 'payments',
  Udharo: 'udharo',
  Customers: 'customers',
  Purchases: 'purchases',
  Sales: 'sales',
  Products: 'products',
  Inventory: 'inventory',
  Expenses: 'expenses',
  Vendors: 'vendors',
  Partners: 'partners',
  Staff: 'staff',
  Attendance: 'attendance',
  Reports: 'reports',
  Import: 'import',
  Backup: 'backup',
  Settings: 'settings',
  'Users & Roles': 'users-roles',
  'Audit Log': 'audit-log',
  'Sync Status': 'sync-status',
  'Daily Closing': 'daily-closing',
}

const slugScreens = Object.fromEntries(
  Object.entries(screenSlugs).map(([screen, slug]) => [slug, screen]),
) as Record<string, Screen>

const screenPermissions: Record<Screen, string> = {
  Dashboard: 'dashboard',
  Orders: 'orders',
  'New Order': 'orders',
  Billing: 'billing',
  Payments: 'payments',
  Udharo: 'udharo',
  Customers: 'customers',
  Purchases: 'purchases',
  Sales: 'sales',
  Products: 'products',
  Inventory: 'inventory',
  Expenses: 'expenses',
  Vendors: 'vendors',
  Partners: 'partners',
  Staff: 'staff',
  Attendance: 'attendance',
  Reports: 'reports',
  Import: 'import',
  Backup: 'backup',
  Settings: 'settings',
  'Users & Roles': 'users',
  'Audit Log': 'audit',
  'Sync Status': 'sync',
  'Daily Closing': 'closing',
}

const rolePermissions: Record<string, string[]> = {
  Manager: ['dashboard', 'orders', 'billing', 'payments', 'udharo', 'customers', 'purchases', 'sales', 'products', 'inventory', 'expenses', 'vendors', 'staff', 'attendance', 'reports', 'import', 'backup', 'settings', 'sync', 'closing', 'audit'],
  Counter: ['dashboard', 'orders', 'billing', 'payments', 'udharo', 'customers', 'attendance', 'closing'],
  Designer: ['orders', 'attendance'],
  Delivery: ['orders', 'payments', 'attendance'],
}

const underDevelopmentScreens = new Set<Screen>(['Attendance', 'Users & Roles'])

function canAccessScreen(user: ApiUser, screen: Screen) {
  return user.role === 'CEO' || rolePermissions[user.role]?.includes(screenPermissions[screen]) === true
}

function screenFromUrl(): Screen {
  const slug = window.location.pathname.replace(/^\/|\/$/g, '').toLowerCase()
  if (slug === 'whatsapp') return 'Orders'
  if (slug === 'vendors' || slug === 'inventory') return 'Purchases'
  if (slug === 'import') return 'Settings'
  if (slug === 'backup') return 'Settings'
  if (slug === 'audit-log') return 'Settings'
  if (slug === 'sync-status') return 'Settings'
  if (slug === 'billing' || slug === 'udharo' || slug === 'sales') return 'Payments'
  return slugScreens[slug] || 'Dashboard'
}

function Logo({ className }: { className: string }) {
  return <img src={logoUrl} alt="Vyapar ERP logo" className={className} />
}

function Brand() {
  return <div className="flex items-center gap-3">
    <Logo className="h-11 w-11 object-contain" />
    <div><p className="font-bold leading-tight text-slate-900">Vyapar ERP</p><p className="text-[11px] text-slate-500">OM Digital Media</p></div>
  </div>
}

function Login({ onLogin }: { onLogin: (user: ApiUser) => void }) {
  const [show, setShow] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const user = await api.login(username, password)
      setError('')
      onLogin(user)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return <div className="grid min-h-screen place-items-center bg-gradient-to-br from-blue-50 via-white to-slate-100 p-6">
    <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-soft">
      <div className="mb-8 text-center"><Logo className="mx-auto mb-4 h-16 w-16 object-contain" /><h1 className="text-2xl font-bold text-slate-900">Welcome back</h1><p className="mt-1 text-sm text-slate-500">Sign in to Vyapar ERP</p></div>
      <form onSubmit={submit}>
        <label className="label">Username</label><input className="field mb-4" type="text" value={username} onChange={e => setUsername(e.target.value)} placeholder="Enter username" required />
        <label className="label">Password</label><div className="relative"><input className="field pr-16" value={password} onChange={e => setPassword(e.target.value)} type={show ? 'text' : 'password'} placeholder="Enter password" required /><button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-2 text-xs font-semibold text-brand-600">{show ? 'Hide' : 'Show'}</button></div>
        {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
        <button disabled={loading} className="btn-primary mt-6 w-full">{loading ? 'Signing in...' : 'Sign in'}</button>
      </form>
      <p className="mt-6 text-center text-xs text-slate-400">Secure local session</p>
    </div>
  </div>
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false)
  const [checkingSession, setCheckingSession] = useState(Boolean(api.getToken()))
  const [user, setUser] = useState<ApiUser | null>(null)
  const [screen, setScreen] = useState<Screen>(screenFromUrl)
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const currentSlug = window.location.pathname.replace(/^\/|\/$/g, '').toLowerCase()
    if (currentSlug === 'whatsapp') {
      window.history.replaceState({}, '', '/orders')
    }
    if (currentSlug === 'vendors' || currentSlug === 'inventory') {
      window.history.replaceState({}, '', `/purchases?tab=${currentSlug}`)
    }
    const legacyPaymentSlug = ['billing', 'udharo', 'sales'].includes(currentSlug)
    const legacySettingsSlug = ['import', 'backup', 'audit-log', 'sync-status'].includes(currentSlug)
    if (!slugScreens[currentSlug] && currentSlug !== 'whatsapp' && !legacyPaymentSlug && !legacySettingsSlug) {
      window.history.replaceState({}, '', `/${screenSlugs.Dashboard}`)
    }

    const syncFromUrl = () => setScreen(screenFromUrl())
    window.addEventListener('popstate', syncFromUrl)

    let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!favicon) {
      favicon = document.createElement('link')
      favicon.rel = 'icon'
      document.head.appendChild(favicon)
    }
    favicon.type = 'image/png'
    favicon.href = logoUrl

    const expire = () => {
      api.clearSession()
      setUser(null)
      setLoggedIn(false)
    }
    const expired = () => expire()
    window.addEventListener('vyapar-auth-expired', expired)
    const storageChanged = (event: StorageEvent) => {
      if (event.key === 'vyapar_token' && !event.newValue) expire()
      if (event.key === 'vyapar_token' && event.newValue) {
        setCheckingSession(true)
        api.me().then(currentUser => { setUser(currentUser); setLoggedIn(true) }).catch(expire).finally(() => setCheckingSession(false))
      }
    }
    window.addEventListener('storage', storageChanged)
    if (api.getToken()) {
      const lastActivity = Number(localStorage.getItem('vyapar_last_activity'))
      if (!Number.isFinite(lastActivity) || Date.now() - lastActivity >= SESSION_TIMEOUT_MS) {
        expire()
        setCheckingSession(false)
      } else {
        api.me().then(currentUser => { setUser(currentUser); setLoggedIn(true) }).catch(expire).finally(() => setCheckingSession(false))
      }
    }
    return () => {
      window.removeEventListener('popstate', syncFromUrl)
      window.removeEventListener('vyapar-auth-expired', expired)
      window.removeEventListener('storage', storageChanged)
    }
  }, [])

  useEffect(() => {
    document.title = `${screen} | Vyapar ERP`
  }, [screen])

  function navigate(nextScreen: Screen) {
    if (underDevelopmentScreens.has(nextScreen)) return
    if (user && !canAccessScreen(user, nextScreen)) return
    if (nextScreen === 'Billing' || nextScreen === 'Udharo' || nextScreen === 'Sales') {
      const tab = nextScreen === 'Billing' ? 'billing'
        : nextScreen === 'Udharo' ? 'udharo'
          : 'sales'
      const url = `/payments?tab=${tab}`
      if (`${window.location.pathname}${window.location.search}` !== url) window.history.pushState({}, '', url)
      setScreen('Payments')
      setMenuOpen(false)
      window.dispatchEvent(new PopStateEvent('popstate'))
      return
    }
    if (nextScreen === 'Import' || nextScreen === 'Backup' || nextScreen === 'Audit Log' || nextScreen === 'Sync Status') {
      const tab = nextScreen === 'Import' ? 'import'
        : nextScreen === 'Backup' ? 'backup'
          : nextScreen === 'Audit Log' ? 'audit-log'
            : 'sync-status'
      const url = `/settings?tab=${tab}`
      if (`${window.location.pathname}${window.location.search}` !== url) window.history.pushState({}, '', url)
      setScreen('Settings')
      setMenuOpen(false)
      window.dispatchEvent(new PopStateEvent('popstate'))
      return
    }
    const slug = screenSlugs[nextScreen]
    if (window.location.pathname !== `/${slug}`) {
      window.history.pushState({}, '', `/${slug}`)
    }
    setScreen(nextScreen)
    setMenuOpen(false)
  }

  useEffect(() => {
    if (!loggedIn) return
    let timer: number
    let lastSaved = Number(localStorage.getItem('vyapar_last_activity')) || Date.now()
    const endIfExpired = () => {
      const lastActivity = Number(localStorage.getItem('vyapar_last_activity')) || lastSaved
      const remaining = SESSION_TIMEOUT_MS - (Date.now() - lastActivity)
      if (remaining <= 0) {
        api.clearSession()
        window.dispatchEvent(new Event('vyapar-auth-expired'))
        return
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(endIfExpired, remaining)
    }
    const recordActivity = () => {
      const now = Date.now()
      if (now - lastSaved < 1000) return
      lastSaved = now
      localStorage.setItem('vyapar_last_activity', String(now))
      endIfExpired()
    }
    const checkOnReturn = () => endIfExpired()
    const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'scroll']
    activityEvents.forEach(name => window.addEventListener(name, recordActivity, { passive: true }))
    window.addEventListener('focus', checkOnReturn)
    document.addEventListener('visibilitychange', checkOnReturn)
    window.addEventListener('storage', checkOnReturn)
    endIfExpired()
    return () => {
      window.clearTimeout(timer)
      activityEvents.forEach(name => window.removeEventListener(name, recordActivity))
      window.removeEventListener('focus', checkOnReturn)
      document.removeEventListener('visibilitychange', checkOnReturn)
      window.removeEventListener('storage', checkOnReturn)
    }
  }, [loggedIn])

  useEffect(() => {
    if (!loggedIn || !user || canAccessScreen(user, screen)) return
    const fallback = nav.find(({ label }) => canAccessScreen(user, label))?.label || 'Dashboard'
    window.history.replaceState({}, '', `/${screenSlugs[fallback]}`)
    setScreen(fallback)
  }, [loggedIn, user, screen])

  async function logout() {
    setUser(null)
    setLoggedIn(false)
    await api.logout().catch(() => undefined)
  }

  if (checkingSession) return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Checking secure session...</div>
  if (!loggedIn) return <Login onLogin={u => { setUser(u); setLoggedIn(true) }} />

  const visibleNav = user ? nav.filter(({ label }) => canAccessScreen(user, label)) : []
  const searchResults = visibleNav
    .filter(({ label }) => label.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 5)
  function chooseSearchResult(nextScreen: Screen) {
    navigate(nextScreen)
    setQuery('')
  }

  const ScreenComponent = screenComponents[screen]
  return <div className="min-h-screen bg-slate-50">
    <aside className={`fixed inset-y-0 left-0 z-30 w-[250px] border-r border-slate-200 bg-white transition lg:translate-x-0 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex h-20 items-center justify-between px-5"><Brand /><button className="lg:hidden" onClick={() => setMenuOpen(false)}><X /></button></div>
      <nav className="h-[calc(100vh-80px)] overflow-y-auto px-3 pb-5">{visibleNav.map(({ label, icon: Icon }) => {
        const disabled = underDevelopmentScreens.has(label)
        return <a key={label} href={`/${screenSlugs[label]}`} onClick={event => { event.preventDefault(); if (!disabled) navigate(label) }} aria-disabled={disabled} tabIndex={disabled ? -1 : undefined} title={disabled ? 'Under development' : undefined} className={`nav-item mb-1 ${screen === label ? 'active' : ''} ${disabled ? 'cursor-not-allowed opacity-45' : ''}`}><Icon size={18} /><span>{label}</span></a>
      })}</nav>
    </aside>
    <div className="lg:pl-[250px]">
      <header className="sticky top-0 z-20 flex h-20 items-center gap-4 border-b border-slate-200 bg-white/95 px-5 backdrop-blur">
        <button className="lg:hidden" onClick={() => setMenuOpen(true)}><Menu /></button>
        <div className="hidden sm:block"><p className="text-xs text-slate-400">OM Digital Media</p><p className="font-bold text-slate-900">{screen}</p></div>
        <div className="relative mx-auto hidden max-w-xl flex-1 md:block"><Search className="absolute left-3 top-2.5 text-slate-400" size={18} /><input type="search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { const result = searchResults.find(({ label }) => !underDevelopmentScreens.has(label)); if (result) chooseSearchResult(result.label) } if (e.key === 'Escape') setQuery('') }} className="field pl-10" placeholder="Find a screen..." aria-label="Find a screen" />
          {query.trim() && <div className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-lg" role="listbox" aria-label="Screen search results">
            {searchResults.length ? searchResults.map(({ label, icon: Icon }) => {
              const disabled = underDevelopmentScreens.has(label)
              return <button key={label} type="button" role="option" aria-selected={screen === label} disabled={disabled} title={disabled ? 'Under development' : undefined} onClick={() => chooseSearchResult(label)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"><Icon size={16} />{label}</button>
            }) : <p className="px-3 py-2 text-sm text-slate-500">No matching screens.</p>}
          </div>}
        </div>
        {user && canAccessScreen(user, 'Audit Log') && <button onClick={() => navigate('Audit Log')} aria-label="View activity log" title="View activity log" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><History size={20} /></button>}
        <button onClick={logout} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm"><div className="grid h-8 w-8 place-items-center rounded-lg bg-brand-100 font-bold text-brand-700">{user?.name?.[0] || 'A'}</div><div className="hidden text-left xl:block"><p className="font-semibold text-slate-800">{user?.name || 'Admin'}</p><p className="text-[10px] text-slate-400">{user?.role || 'CEO'}</p></div><LogOut size={15} /></button>
      </header>
      <main className="p-5 lg:p-7"><div className="mb-6 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-wider text-brand-600">Vyapar ERP</p><h1 className="mt-1 text-2xl font-bold text-slate-900">{screen}</h1></div>{screen === 'Dashboard' && <button onClick={() => navigate('New Order')} className="btn-primary"><Plus size={17} /> New order</button>}</div><ScreenComponent onNavigate={navigate} /></main>
    </div>
  </div>
}
