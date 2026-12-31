import { useEffect, useRef } from 'react'
import { X, Search, AlertCircle, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar } from './Forms'

export function Dialog({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const modal = ref.current
    modal.showModal()
    return () => modal.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="guide card"
      aria-labelledby="modalHeading"
      onCancel={close}
      onClick={(event) => {
        if (event.target === ref.current && event.clientX !== 0) {
          const { left, right, top, bottom } = ref.current.getBoundingClientRect()
          if (
            event.clientX < left ||
            event.clientX > right ||
            event.clientY < top ||
            event.clientY > bottom
          )
            close()
        }
      }}
    >
      <div className="row mb-4">
        <h2 id="modalHeading">{title}</h2>
        <button className="iconBtn" onClick={close} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function PageHeader({ title, description, children }) {
  return (
    <div className="pageHeading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  )
}
export function Panel({ title, action, children }) {
  return (
    <section className="card">
      <div className="panelTitle">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
export function PreviewTag() {
  return <span className="tag">Preview</span>
}
export function Empty({ icon: Icon, title, children }) {
  return (
    <div className="empty">
      <span>
        <Icon size={23} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  )
}
export function Loading() {
  return (
    <div role="status" className="p-5 grid gap-4">
      <span className="sr-only">Loading…</span>
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-6 rounded-md bg-slate-100 motion-safe:animate-pulse" />
      ))}
    </div>
  )
}
export function Failure({ error, retry }) {
  return (
    <div className="alert" role="alert">
      <AlertCircle size={17} />
      {error}
      <button className="btn" onClick={retry}>
        Retry
      </button>
    </div>
  )
}
export function SearchBox({ label, ...props }) {
  return (
    <div className="relative min-w-0">
      <Search className="fieldIcon" size={17} />
      <input type="search" className="withIcon" aria-label={label} placeholder={label} {...props} />
    </div>
  )
}
export function Shortcut({ icon: Icon, to, title, description }) {
  return (
    <Link to={to} className="shortcut">
      <Icon size={18} />
      <div>
        <strong>{title}</strong>
        {description && <p>{description}</p>}
      </div>
      <ChevronRight size={16} />
    </Link>
  )
}
export function Person({ user }) {
  return (
    <div className="person">
      <Avatar user={user} />
      <div>
        <strong>{user.fullName}</strong>
        <p>{user.email}</p>
      </div>
    </div>
  )
}
export function Role({ role }) {
  return <span className="tag">{role}</span>
}
export function AccountStatus({ status }) {
  return (
    <span className={'badge ' + (status === 'Active' ? 'online' : '')}>
      <i className="dot" />
      {status}
    </span>
  )
}
