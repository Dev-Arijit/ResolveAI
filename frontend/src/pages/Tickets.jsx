import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { SlidersHorizontal } from 'lucide-react'
import { useAuth } from '../context/Auth'
import { useTickets, mutate } from '../hooks/useTickets'
import { Form, Field } from '../components/Forms'
import { Panel, PageHeader, SearchBox } from '../components/WorkspaceUI'
import { NewLink, Options, Result, TicketRows, Totals } from '../components/TicketUI'
import {
  categories,
  states,
  priorities,
  limits,
  WAITING,
  RESOLVED,
  OPEN,
} from '../../../shared/tickets'
import { ADMIN } from '../../../shared/roles'

export function Classification({ ticket }) {
  return (
    <div className="ticketFields">
      <label>
        Category
        <select name="category" required defaultValue={ticket?.category || ''}>
          <option value="" disabled>
            Select a category
          </option>
          <Options values={categories} />
        </select>
      </label>
      <label>
        Priority
        <select name="priority" defaultValue={ticket?.priority || 'Medium'}>
          <Options values={priorities} />
        </select>
      </label>
    </div>
  )
}
export function CreateTicket() {
  const navigate = useNavigate()
  const [requestId] = useState(() => crypto.randomUUID())
  async function save(fields) {
    const { number } = await mutate('', { ...fields, requestId })
    navigate('/tickets/' + number, { replace: true, state: { created: true } })
  }
  return (
    <section className="card ticketForm">
      <PageHeader
        title="New ticket"
        description="Describe the problem and how it affects your work."
      />
      <Form onSave={save} submit="Submit ticket">
        <Field
          name="title"
          label="Ticket title"
          placeholder="VPN disconnects after sign-in"
          minLength={4}
          maxLength={limits.title}
          hint="4–140 characters"
        />
        <Classification />
        <label>
          Problem description
          <textarea
            name="description"
            placeholder="When did this start? What did you try? Include the exact error if available."
            required
            minLength={10}
            maxLength={limits.description}
            rows={7}
          />
        </label>
        <small>10–5,000 characters. Leave out passwords and sensitive data.</small>
      </Form>
      <Link to="/my-tickets" className="btn">
        Cancel
      </Link>
    </section>
  )
}
export default function Tickets({ item }) {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState(false)
  const scope =
    item.path === '/assigned' ? 'assigned' : item.path === '/my-tickets' ? 'mine' : 'queue'
  const query = new URLSearchParams(params)
  query.set('scope', scope)
  const list = useTickets('?' + query)
  const stats = useTickets(scope === 'mine' ? '/stats?scope=mine' : null)
  const agents = useTickets(user.role === ADMIN && scope === 'queue' ? '/agents' : null)
  function update(key, value) {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (key === 'agent' || key === 'assignment') {
      next.delete('agent')
      next.delete('assignment')
    }
    if (key === 'status' || key === 'priority') next.delete('important')
    if (key === 'status') next.delete('working')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const selected = [...params.entries()].filter(([key]) => !['page', 'sort'].includes(key))
  const options = { status: states, priority: priorities, category: categories }
  if (scope !== 'assigned') options.assignment = ['assigned', 'unassigned']
  return (
    <>
      <PageHeader
        title={item.title}
        description={
          scope === 'mine'
            ? 'Requests you submitted'
            : scope === 'assigned'
              ? 'Requests assigned to you'
              : 'Review and triage support requests'
        }
      >
        <NewLink />
      </PageHeader>
      {scope === 'mine' && (
        <Panel title="Personal overview">
          <Result request={stats}>{(data) => <Totals stats={data} />}</Result>
        </Panel>
      )}
      <section className="card ticketList">
        <div className="filters">
          <SearchBox
            label="Search tickets"
            maxLength={100}
            value={params.get('q') || ''}
            onChange={(e) => update('q', e.target.value)}
          />
          <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
            <SlidersHorizontal size={15} />
            Filters
          </button>
          <select
            aria-label="Sort tickets"
            value={params.get('sort') || 'recent'}
            onChange={(e) => update('sort', e.target.value)}
          >
            {Object.entries({
              recent: 'Last updated',
              newest: 'Newest first',
              oldest: 'Oldest first',
              priority: 'Highest priority',
              resolved: 'Recently resolved',
            }).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {open && (
          <div className="filterFields">
            {Object.entries(options).map(([key, values]) => (
              <label key={key} className="capitalize">
                {key}
                <select value={params.get(key) || ''} onChange={(e) => update(key, e.target.value)}>
                  <option value="">Any</option>
                  <Options values={values} />
                </select>
              </label>
            ))}
            {scope === 'queue' && user.role === ADMIN && (
              <Result request={agents}>
                {(people) => (
                  <label>
                    Agent
                    <select
                      value={params.get('agent') || ''}
                      onChange={(e) => update('agent', e.target.value)}
                    >
                      <option value="">All agents</option>
                      {people.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.fullName}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </Result>
            )}
            {['from', 'to'].map((key) => (
              <label key={key}>
                Created {key} (UTC)
                <input
                  type="date"
                  value={params.get(key) || ''}
                  onChange={(e) => update(key, e.target.value)}
                />
              </label>
            ))}
          </div>
        )}
        <div className="ticketChips">
          {scope !== 'mine' && (
            <>
              <button className="btn" onClick={() => setParams({ important: 'yes' })}>
                High & urgent
              </button>
              <button className="btn" onClick={() => setParams({ status: WAITING })}>
                Waiting
              </button>
              <button
                className="btn"
                onClick={() => setParams({ status: RESOLVED, sort: 'resolved' })}
              >
                Resolved
              </button>
              {scope === 'queue' && (
                <button
                  className="btn"
                  onClick={() => setParams({ assignment: 'unassigned', status: OPEN })}
                >
                  Unassigned
                </button>
              )}
            </>
          )}
          {selected.map(([key, value]) => (
            <button className="tag" key={key} onClick={() => update(key, '')}>
              {key} ·{' '}
              {key === 'agent'
                ? agents.data?.find((a) => a._id === value)?.fullName || 'Unavailable agent'
                : value}{' '}
              ×
            </button>
          ))}
          {params.size > 0 && (
            <button className="textLink" onClick={() => setParams({})}>
              Clear all
            </button>
          )}
        </div>
        <Result request={list}>
          {({ items, total, page, pages }) => (
            <>
              <TicketRows items={items} />
              <div className="pager">
                <span>
                  {total} tickets · Page {page} of {pages || 1}
                </span>
                <button
                  className="btn"
                  disabled={page <= 1}
                  onClick={() => update('page', page - 1)}
                >
                  Previous
                </button>
                <button
                  className="btn"
                  disabled={page >= pages}
                  onClick={() => update('page', page + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </Result>
      </section>
    </>
  )
}
