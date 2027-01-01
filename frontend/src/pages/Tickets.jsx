import { useState, useRef } from 'react'
import { api, message } from '../services/api'
import { looksSensitive, secretWarning } from '../../../shared/conversations'
import { Recommendation } from '../components/Automation'
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { SlidersHorizontal } from 'lucide-react'
import { useAuth } from '../context/Auth'
import { useTickets, mutate } from '../hooks/useTickets'
import { Field } from '../components/Forms'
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
  const { user } = useAuth()
  const saved = useLocation().state?.supportDraft
  const chat = saved?.owner === user.id ? saved : null
  const navigate = useNavigate()
  const form = useRef(),
    dialog = useRef()
  const [requestId] = useState(() => crypto.randomUUID())
  const [proposal, suggest] = useState(chat?.proposal),
    [review, setReview] = useState(),
    [busy, start] = useState(''),
    [error, warn] = useState('')
  const [applied, mark] = useState(!!chat?.proposal)
  const [usedAI, requireReview] = useState(false)
  const initial = chat?.proposal?.draft
  const values = () => Object.fromEntries(new FormData(form.current))
  async function analyze() {
    const { title, description } = values()
    if (description.trim().length < 10) return warn('Describe the issue in at least 10 characters.')
    if (looksSensitive(title + ' ' + description)) return warn(secretWarning)
    start('analysis')
    warn('')
    try {
      const res = await api.post('/automation/analyze', { title, description }, { timeout: 105000 })
      suggest(res.data.data)
      mark(false)
    } catch (e) {
      warn(message(e) + ' You can still submit manually.')
    } finally {
      start('')
    }
  }
  function apply() {
    for (const key of ['title', 'description', 'category', 'priority'])
      form.current.elements.namedItem(key).value = proposal.draft[key]
    mark(true)
    requireReview(true)
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const ticket = values()
    if (looksSensitive(ticket.title + ' ' + ticket.description)) return warn(secretWarning)
    start('review')
    warn('')
    try {
      if (!proposal && !chat && !usedAI) {
        const { number } = await mutate('', { ...ticket, requestId })
        navigate('/tickets/' + number, { replace: true, state: { created: true } })
        return
      }
      const r = await api.post('/automation/review', {
        requestId,
        ticket,
        analysisId: proposal?.analysisId,
        conversationId: chat?.id,
        messageId: chat?.messageId,
      })
      setReview(r.data.data)
      dialog.current.showModal()
    } catch (e) {
      warn(message(e))
    } finally {
      start('')
    }
  }
  async function confirm() {
    if (busy) return
    start('confirm')
    warn('')
    try {
      const r = await api.post('/automation/approve', {
        reviewId: review.reviewId,
        ticket: review.ticket,
        confirmed: true,
      })
      window.dispatchEvent(new Event('tickets-changed'))
      navigate('/tickets/' + r.data.data.number, { replace: true, state: { created: true } })
    } catch (e) {
      warn(message(e))
    } finally {
      start('')
    }
  }
  return (
    <section className="card ticketForm">
      <PageHeader
        title="New ticket"
        description="Describe the problem and how it affects your work."
      />
      {chat && (
        <Link className="textLink" to={'/assistant?id=' + chat.id}>
          ← Back to conversation
        </Link>
      )}
      <form className="stack" onSubmit={submit} ref={form}>
        <fieldset className="stack" disabled={!!busy}>
          <label>
            Problem description
            <textarea
              required
              name="description"
              rows={5}
              minLength={10}
              maxLength={limits.description}
              defaultValue={initial?.description || chat?.question}
              placeholder="What happened? What did you try? Who is affected?"
            />
          </label>
          <small>
            Leave out passwords and private information. Analyze issue sends the title and
            description to Gemini.
          </small>
          <button type="button" className="btn" onClick={analyze}>
            {busy === 'analysis' ? 'Analyzing…' : 'Analyze issue'}
          </button>
          {proposal && (
            <Recommendation draft={proposal.draft}>
              {!applied && (
                <button type="button" className="btn" onClick={apply}>
                  Replace fields with suggestion
                </button>
              )}
              <small>
                {applied
                  ? 'Suggested fields applied. Edit them below or revise the description above.'
                  : 'Your existing entries are unchanged.'}
              </small>
              {proposal.analysisId && (
                <button
                  type="button"
                  className="textLink"
                  onClick={() => {
                    suggest(null)
                    warn('')
                  }}
                >
                  Dismiss analysis
                </button>
              )}
            </Recommendation>
          )}
          <Field
            name="title"
            label="Ticket title"
            minLength={4}
            maxLength={limits.title}
            defaultValue={initial?.title || chat?.title}
            placeholder="VPN disconnects after sign-in"
          />
          <Classification ticket={initial} />
        </fieldset>
        {error && !review && <p role="alert">{error}</p>}
        <button type="submit" className="btn primary" disabled={!!busy}>
          {proposal || chat || usedAI ? 'Review ticket' : 'Submit ticket'}
        </button>
      </form>
      <Link to="/my-tickets" className="btn">
        Cancel
      </Link>
      <dialog
        ref={dialog}
        className="ticketReview"
        aria-labelledby="reviewTitle"
        onCancel={(e) => {
          if (busy) e.preventDefault()
        }}
        onClose={() => {
          if (review) api.post('/automation/dismiss', { reviewId: review.reviewId }).catch(() => {})
          setReview(null)
          warn('')
        }}
      >
        {review && (
          <>
            <h2 id="reviewTitle">Confirm ticket creation</h2>
            <p>
              Support will receive these four fields. Your conversation and AI explanations stay
              private.
            </p>
            <h3>{review.ticket.title}</h3>
            <p>{review.ticket.description}</p>
            <strong>
              {review.ticket.category} · {review.ticket.priority} priority
            </strong>
            <p>Review expires at {new Date(review.expiresAt).toLocaleTimeString()}.</p>
            {error && <p role="alert">{error}</p>}
            <div className="reviewActions">
              <button className="btn" disabled={!!busy} onClick={() => dialog.current.close()}>
                Edit ticket
              </button>
              <button className="btn primary" disabled={!!busy} onClick={confirm}>
                {busy ? 'Submitting…' : 'Confirm and create'}
              </button>
            </div>
          </>
        )}
      </dialog>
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
