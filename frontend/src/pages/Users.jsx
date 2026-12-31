import { useEffect, useState } from 'react'
import { Plus, SlidersHorizontal, UsersRound } from 'lucide-react'
import { ADMIN, roles, managedRoles, statuses } from '../../../shared/roles'
import { api, message } from '../services/api'
import { useSearchParams } from 'react-router-dom'
import {
  Dialog,
  Person,
  Role,
  AccountStatus,
  SearchBox,
  PageHeader,
  Loading,
  Failure,
  Empty,
} from '../components/WorkspaceUI'
import { Form, Identity, Password } from '../components/Forms'

function Options({ values }) {
  return values.map((value) => <option key={value}>{value}</option>)
}
function AccountDialog({ user, close, saved }) {
  const [changes, setChanges] = useState(null)
  const [role, setRole] = useState(user?.role)
  const [status, setStatus] = useState(user?.status)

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
    <Dialog
      close={close}
      title={!user ? 'Create user' : changes ? 'Confirm changes' : 'User details'}
    >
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
    </Dialog>
  )
}

export default function Users() {
  const [filter, setFilter] = useState({ page: 1 })
  const [result, setResult] = useState({})
  const [params, setParams] = useSearchParams()
  const [modal, setModal] = useState(params.get('create') === '1' ? {} : null)
  const [expanded, setExpanded] = useState(false)
  function dismiss() {
    setModal(null)
    if (params.has('create')) setParams({}, { replace: true })
  }
  const active = [filter.role, filter.status].filter(Boolean)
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
    dismiss()
    change({ q: undefined, role: undefined, status: undefined })
    setNotice(text)
  }
  const { items, total, page, pages, error } = result
  return (
    <section className="min-w-0 grid gap-4">
      <PageHeader
        title="User management"
        description="Manage workspace accounts, roles and access."
      >
        <button className="btn primary" onClick={() => setModal({})}>
          <Plus size={16} />
          Create user
        </button>
      </PageHeader>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="card">
        <div className="filters">
          <SearchBox
            label="Search name or email"
            maxLength={80}
            value={filter.q || ''}
            onChange={(e) => change({ q: e.target.value || undefined })}
          />
          <button
            className="btn"
            aria-expanded={expanded}
            aria-controls="filterPanel"
            onClick={() => setExpanded(!expanded)}
          >
            <SlidersHorizontal size={15} />
            Filters{active.length ? ' (' + active.length + ')' : ''}
          </button>
        </div>
        <div id="filterPanel" hidden={!expanded}>
          <div className="filterFields">
            <label>
              Role
              <select
                value={filter.role || ''}
                onChange={(e) => change({ role: e.target.value || undefined })}
              >
                <option value="">All roles</option>
                <Options values={roles} />
              </select>
            </label>
            <label>
              Status
              <select
                value={filter.status || ''}
                onChange={(e) => change({ status: e.target.value || undefined })}
              >
                <option value="">All statuses</option>
                <Options values={statuses} />
              </select>
            </label>
          </div>
        </div>
        {(active.length > 0 || filter.q) && (
          <div className="flex items-center flex-wrap gap-2 px-4 pb-3">
            {active.map((value) => (
              <span className="tag" key={value}>
                {value}
              </span>
            ))}
            <button
              className="textLink"
              onClick={() => change({ q: undefined, role: undefined, status: undefined })}
            >
              Reset filters
            </button>
          </div>
        )}
        {error ? (
          <Failure error={error} retry={() => change({})} />
        ) : !items ? (
          <Loading />
        ) : !items.length ? (
          <Empty icon={UsersRound} title="No matching users">
            Change your search or reset the filters.
          </Empty>
        ) : (
          <>
            <table aria-label="Workspace users">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th className="department">Department</th>
                  <th>Account</th>
                </tr>
              </thead>
              <tbody>
                {items.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <Person user={user} />
                    </td>
                    <td>
                      <Role role={user.role} />
                    </td>
                    <td>
                      <AccountStatus status={user.status} />
                    </td>
                    <td className="department">{user.department || '—'}</td>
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
      {modal && <AccountDialog user={modal.user} close={dismiss} saved={saved} />}
    </section>
  )
}
