import { useEffect, useRef, useState } from 'react'
import { Plus, X, Search } from 'lucide-react'
import { ADMIN, roles, managedRoles, statuses } from '../../../shared/roles'
import { api, message } from '../services/api'
import { Avatar, Form, Identity, Password } from '../components/Forms'

function Options({ values }) {
  return values.map((value) => <option key={value}>{value}</option>)
}
function AccountDialog({ user, close, saved }) {
  const dialog = useRef(null)
  const [changes, setChanges] = useState(null)
  const [role, setRole] = useState(user?.role)
  const [status, setStatus] = useState(user?.status)
  useEffect(() => {
    dialog.current.showModal()
  }, [])
  async function create(fields) {
    await api.post('/users', fields)
    saved('Account created.')
  }
  async function update() {
    await api.patch('/users/' + user.id, changes)
    saved('Account updated. Previous sessions have ended.')
  }
  const changed = role !== user?.role || status !== user?.status
  return (
    <dialog ref={dialog} className="guide card" aria-labelledby="modalHeading" onCancel={close}>
      <div className="flex justify-between gap-2 mb-5">
        <h2 id="modalHeading">
          {!user ? 'Create user' : changes ? 'Confirm changes' : 'User details'}
        </h2>
        <button onClick={close} aria-label="Close">
          <X size={20} />
        </button>
      </div>
      {!user ? (
        <Form onSave={create} submit="Create user">
          <Identity />
          <label>
            Role
            <select aria-label="Role" name="role">
              <Options values={managedRoles} />
            </select>
          </label>
          <Password />
          <p className="text-xs">
            Share the initial password privately. Ask the user to change it after signing in.
          </p>
        </Form>
      ) : changes ? (
        <Form onSave={update} submit="Confirm changes">
          <p className="break-all">
            Update access for <strong>{user.email}</strong>?
          </p>
          <p>
            {user.role} → {role}
            <br />
            {user.status} → {status}
          </p>
          <p>This will end all their sessions.</p>
          <button type="button" className="btn" onClick={() => setChanges(null)}>
            Go back
          </button>
        </Form>
      ) : (
        <div className="stack">
          <div className="break-all">
            <strong>{user.fullName}</strong>
            <p>{user.email}</p>
          </div>
          <p>Department · {user.department || 'Unspecified'}</p>
          <p>Created · {new Date(user.createdAt).toLocaleDateString()}</p>
          <p>
            Last sign-in ·{' '}
            {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Never'}
          </p>
          {user.role === ADMIN ? (
            <p>Administrator accounts are protected from changes.</p>
          ) : (
            <>
              <label>
                Role
                <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
                  <Options values={managedRoles} />
                </select>
              </label>
              <label>
                Status
                <select
                  aria-label="Status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <Options values={statuses} />
                </select>
              </label>
              <button
                className="btn primary"
                disabled={!changed}
                onClick={() =>
                  setChanges({
                    ...(role !== user.role ? { role } : {}),
                    ...(status !== user.status ? { status } : {}),
                  })
                }
              >
                Review changes
              </button>
            </>
          )}
        </div>
      )}
    </dialog>
  )
}

export default function Users() {
  const [filter, setFilter] = useState({ page: 1 })
  const [result, setResult] = useState({})
  const [modal, setModal] = useState(null)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      api
        .get('/users', { params: filter, signal: controller.signal })
        .then((res) => {
          if (!controller.signal.aborted) setResult(res.data.data)
        })
        .catch((err) => {
          if (!controller.signal.aborted) setResult({ error: message(err) })
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [filter])
  function change(fields) {
    setNotice('')
    setResult({})
    setFilter({ ...filter, page: 1, ...fields })
  }
  function saved(text) {
    setModal(null)
    change({ q: undefined, role: undefined, status: undefined })
    setNotice(text)
  }
  const { items, total, page, pages, error } = result
  return (
    <section className="min-w-0">
      <div className="flex flex-wrap gap-4 justify-between items-center mb-5">
        <h2>User Management</h2>
        <button className="btn primary" onClick={() => setModal({})}>
          <Plus size={16} />
          Create user
        </button>
      </div>
      {notice && (
        <p className="notice mb-4" role="status">
          {notice}
        </p>
      )}
      <div className="card">
        <div className="filters">
          <div className="relative">
            <Search className="fieldIcon" size={17} />
            <input
              type="search"
              className="withIcon"
              aria-label="Search users"
              placeholder="Search name or email"
              maxLength={80}
              value={filter.q || ''}
              onChange={(e) => change({ q: e.target.value || undefined })}
            />
          </div>
          <select
            aria-label="Filter role"
            value={filter.role || ''}
            onChange={(e) => change({ role: e.target.value || undefined })}
          >
            <option value="">All roles</option>
            <Options values={roles} />
          </select>
          <select
            aria-label="Filter status"
            value={filter.status || ''}
            onChange={(e) => change({ status: e.target.value || undefined })}
          >
            <option value="">All statuses</option>
            <Options values={statuses} />
          </select>
        </div>
        {error ? (
          <div className="alert" role="alert">
            {error}
            <button className="btn" onClick={() => change({})}>
              Retry
            </button>
          </div>
        ) : !items ? (
          <p role="status" className="p-6">
            Loading users…
          </p>
        ) : !items.length ? (
          <p className="p-6">No matching users.</p>
        ) : (
          <>
            <table aria-label="Workspace users">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Account</th>
                </tr>
              </thead>
              <tbody>
                {items.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="flex gap-3 items-center">
                        <Avatar user={user} />
                        <div className="break-all">
                          <strong>{user.fullName}</strong>
                          <p>{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td>{user.role}</td>
                    <td>
                      <span className={'badge ' + (user.status === 'Active' ? 'online' : '')}>
                        <i className="dot" />
                        {user.status}
                      </span>
                    </td>
                    <td>
                      <button
                        className="btn"
                        aria-label={'Details for ' + user.email}
                        onClick={() => setModal({ user })}
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pager">
              <span>
                {total} {total === 1 ? 'user' : 'users'} · Page {page} of {pages}
              </span>
              <button
                disabled={page <= 1}
                className="btn"
                onClick={() => change({ page: page - 1 })}
              >
                Previous
              </button>
              <button
                disabled={page >= pages}
                className="btn"
                onClick={() => change({ page: page + 1 })}
              >
                Next
              </button>
            </div>
          </>
        )}
      </div>
      {modal && <AccountDialog user={modal.user} close={() => setModal(null)} saved={saved} />}
    </section>
  )
}
