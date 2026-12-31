import { useState, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { LayoutDashboard, ChevronRight, PanelLeft, Menu, X, Box } from 'lucide-react'
import { management, modules, settings, support } from '../modules'
import { useHealth } from '../hooks/useHealth'

function Navigation({ close }) {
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
        {item({ path: '/', title: 'Overview', icon: LayoutDashboard })}
        {support.map(item)}
        <h2>Management</h2>
        {management.map(item)}
      </nav>
      <div className="mt-auto">
        {item(settings)}
        <div className="version">
          <Box size={17} /> ResolveAI <span>v0.1.0</span>
        </div>
      </div>
    </div>
  )
}

export default function Workspace() {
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
          <Link className="hidden sm:inline" to="/">
            Workspace
          </Link>
          <ChevronRight className="hidden sm:inline" size={15} />
          <strong>{current?.title || 'Overview'}</strong>
          <span className="ml-auto flex items-center gap-2 whitespace-nowrap">
            <i className={health.data ? 'dot online' : health.error ? 'dot error' : 'dot'} />
            {health.data ? 'API online' : health.error ? 'API unavailable' : 'Checking API'}
          </span>
        </header>
        <main id="content" key={pathname}>
          <Outlet context={health} />
        </main>
      </div>
    </div>
  )
}
