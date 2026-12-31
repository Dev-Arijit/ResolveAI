import { useState, useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  ChevronRight,
  PanelLeft,
  Menu,
  X,
  LogOut,
  ChevronDown,
  BookOpen,
  Activity,
} from 'lucide-react'
import { navigation, modules, homes } from '../modules'
import { useAuth } from '../context/Auth'
import { Avatar } from '../components/Forms'
import { Dialog } from '../components/WorkspaceUI'
import Status from '../components/Status'
import { message } from '../services/api'
import { useHealth } from '../hooks/useHealth'

function AccountMenu() {
  const { user, logout } = useAuth()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const menu = useRef(null)
  function close() {
    menu.current.open = false
  }
  async function signOut() {
    setBusy(true)
    try {
      await logout()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <details
      className="accountMenu"
      ref={menu}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          close()
          menu.current.querySelector('summary').focus()
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close()
      }}
    >
      <summary aria-label="Account menu">
        <Avatar user={user} />
        <span className="hidden md:block max-w-32 truncate">{user.fullName}</span>
        <ChevronDown size={15} />
      </summary>
      <div className="card">
        <strong>{user.fullName}</strong>
        <p>{user.role}</p>
        <Link to="/profile" onClick={close}>
          Profile
        </Link>
        <Link to="/password" onClick={close}>
          Change password
        </Link>
        <button disabled={busy} onClick={signOut}>
          <LogOut size={16} />
          Sign out
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  )
}

function Navigation({ close, guide }) {
  const { user } = useAuth()
  const links = navigation(user.role)
  function item({ path, title, icon: Icon }) {
    return (
      <NavLink key={path} to={path} onClick={close} aria-label={title}>
        <Icon size={18} />
        <span>{title}</span>
      </NavLink>
    )
  }
  return (
    <div className="sidebar">
      <div className="brand">
        <img src="/mark.svg" width="29" alt="ResolveAI" />
        <span aria-hidden>ResolveAI</span>
        {close && (
          <button className="ml-auto iconBtn" aria-label="Close menu" onClick={close}>
            <X size={20} />
          </button>
        )}
      </div>
      <nav aria-label="Main">
        <h2>Workspace</h2>
        {item({ path: homes[user.role], title: 'Overview', icon: LayoutDashboard })}
        {links.filter((link) => !['/profile', '/settings'].includes(link.path)).map(item)}
        <h2>Account</h2>
        {links.filter((link) => ['/profile', '/settings'].includes(link.path)).map(item)}
      </nav>
      <button
        className="guideLink"

        aria-label="Workspace guide"
        onClick={() => {
          close?.()
          guide()
        }}
      >
        <BookOpen size={18} />
        <span>Workspace guide</span>
      </button>
      <div className="identity">
        <Avatar user={user} />
        <div className="truncate">
          {user.fullName}
          <p>{user.role}</p>
        </div>
      </div>
    </div>
  )
}
export default function Workspace() {
  const { user } = useAuth()
  const pref = 'resolveai.sidebar.' + user.id
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(pref) === 'compact'
    } catch {
      return false
    }
  })
  const [modal, setModal] = useState('')
  const drawer = useRef(null)
  const { pathname } = useLocation()
  const current = modules.find((item) => item.path === pathname)
  const title =
    current?.title ||
    (pathname.startsWith('/tickets/') ? 'Ticket details' : null) ||
    (pathname === homes[user.role] ? 'Overview' : 'Page not found')
  const health = useHealth()
  const openGuide = () => setModal('Workspace guide')
  function toggle() {
    setCollapsed(!collapsed)
    try {
      localStorage.setItem(pref, collapsed ? 'expanded' : 'compact')
    } catch {
      /* Storage can be unavailable in private browsing. */
    }
  }
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)')
    const hideDrawer = () => {
      if (desktop.matches) drawer.current.close()
    }
    desktop.addEventListener('change', hideDrawer)
    return () => desktop.removeEventListener('change', hideDrawer)
  }, [])
  useEffect(() => {
    document.title = title + ' · ResolveAI'
    window.scrollTo(0, 0)
    drawer.current.close()
  }, [title, pathname])
  return (
    <div className="flex min-h-dvh">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <aside className={'hidden lg:block ' + (collapsed ? 'compact' : '')}>
        <Navigation guide={openGuide} />
      </aside>
      <dialog
        className="drawer"
        ref={drawer}
        aria-label="Navigation"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close()
        }}
      >
        <Navigation guide={openGuide} close={() => drawer.current.close()} />
      </dialog>
      <div className="flex-1 min-w-0">
        <header>
          <button
            className="lg:hidden iconBtn"
            aria-label="Open menu"
            onClick={() => drawer.current.showModal()}
          >
            <Menu size={20} />
          </button>
          <button
            className="hidden lg:block iconBtn"
            aria-label="Toggle sidebar"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            onClick={toggle}
          >
            <PanelLeft size={18} />
          </button>
          <span className="divider hidden sm:inline" />
          <Link className="hidden sm:inline" to={homes[user.role]}>
            {user.role}
          </Link>
          <ChevronRight className="hidden sm:inline" size={14} />
          <strong className="truncate">{title}</strong>
          <button
            className="health"
            aria-label="System status"
            title="System status"
            onClick={() => setModal('System status')}
          >
            <Activity className="sm:hidden" size={18} />
            <i className={'dot ' + (health.data ? 'online' : health.error ? 'error' : '')} />
            <span className="hidden sm:inline">
              {health.data ? 'API online' : health.error ? 'API unavailable' : 'Checking API'}
            </span>
          </button>
          <span className="divider hidden sm:inline" />
          <AccountMenu />
        </header>
        <main id="content" tabIndex={-1} key={pathname}>
          <Outlet />
        </main>
      </div>
      {modal && (
        <Dialog title={modal} close={() => setModal('')}>
          {modal === 'System status' ? (
            <Status health={health} />
          ) : (
            <div className="stack">
              <p>
                Use Overview to see your workspace. Pages marked Preview show planned tools. Open My
                Tickets to submit and track requests.
              </p>
              <p>
                Choose Profile to update your details or change your password. Open the account menu
                at the top right to sign out on all devices.
              </p>
              <p>Open System status in the header to check the API and database connection.</p>
            </div>
          )}
        </Dialog>
      )}
    </div>
  )
}
