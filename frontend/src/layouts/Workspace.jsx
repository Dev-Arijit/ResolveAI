import { useState, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  ChevronRight,
  PanelLeft,
  Menu,
  X,
  LogOut,
  ChevronDown,
} from 'lucide-react'
import { navigation, modules, homes } from '../modules'

import { useAuth } from '../context/Auth'
import { Avatar } from '../components/Forms'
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
        if (e.key === 'Escape') close()
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close()
      }}
    >
      <summary aria-label="Account menu">
        <Avatar user={user} />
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
function Navigation({ close }) {
  const { user } = useAuth()
  const links = navigation(user.role)
  function item({ path, title, icon: Icon }) {
    return (
      <NavLink key={path} to={path} onClick={close}>
        <Icon size={19} />
        {title}
      </NavLink>
    )
  }
  return (
    <div className="sidebar">
      <div className="brand">
        <img src="/mark.svg" alt="" width="32" />
        ResolveAI
        {close && (
          <button aria-label="Close menu" onClick={close} className="ml-auto">
            <X />
          </button>
        )}
      </div>
      <nav aria-label="Main">
        <h2>Workspace</h2>
        {item({ path: homes[user.role], title: 'Overview', icon: LayoutDashboard })}
        {links.filter((link) => !['/profile', '/settings'].includes(link.path)).map(item)}
      </nav>
      <div className="mt-auto">
        {links.filter((link) => ['/profile', '/settings'].includes(link.path)).map(item)}
        <div className="version">
          <Avatar user={user} />
          <div className="truncate">
            {user.fullName}
            <p>{user.role}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Workspace() {
  const { user } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const drawer = useRef(null)
  const { pathname } = useLocation()
  const current = modules.find((item) => item.path === pathname)
  const health = useHealth()
  return (
    <div className="flex min-h-dvh">
      <a className="skip" href="#content">
        Skip to content
      </a>
      {!collapsed && (
        <aside className="hidden lg:block">
          <Navigation />
        </aside>
      )}
      <dialog
        className="drawer"
        ref={drawer}
        aria-label="Navigation"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close()
        }}
      >
        <Navigation close={() => drawer.current.close()} />
      </dialog>
      <div className="flex-1 min-w-0">
        <header>
          <button
            className="lg:hidden"
            aria-label="Open menu"
            onClick={() => drawer.current.showModal()}
          >
            <Menu size={21} />
          </button>
          <button
            className="hidden lg:block"
            aria-label="Toggle sidebar"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            <PanelLeft size={19} />
          </button>
          <span className="divider" />
          <Link className="hidden sm:inline" to={homes[user.role]}>
            Workspace
          </Link>
          <ChevronRight className="hidden sm:inline" size={15} />
          <strong>{current?.title || 'Overview'}</strong>
          <div className="ml-auto" />
          <span className="hidden sm:flex items-center gap-2 whitespace-nowrap">
            <i className={health.data ? 'dot online' : health.error ? 'dot error' : 'dot'} />
            {health.data ? 'API online' : health.error ? 'API unavailable' : 'Checking API'}
          </span>
          <AccountMenu />
        </header>
        <main id="content" key={pathname}>
          <Outlet context={health} />
        </main>
      </div>
    </div>
  )
}
