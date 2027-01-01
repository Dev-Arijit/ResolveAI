import { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Dialog, Panel } from '../components/WorkspaceUI'
import { Form } from '../components/Forms'
import { Badge, date, Result } from '../components/TicketUI'
import { Classification } from './Tickets'
import { useTickets, mutate } from '../hooks/useTickets'
import { useAuth } from '../context/Auth'
import { AgentAssist } from '../components/Automation'
import { EMPLOYEE, AGENT } from '../../../shared/roles'
import { PROGRESS, RESOLVED, WAITING, CLOSED, CANCELLED, limits } from '../../../shared/tickets'

const labels = {
  [PROGRESS]: 'Start work',
  [WAITING]: 'Request information',
  [RESOLVED]: 'Resolve ticket',
  [CLOSED]: 'Confirm and close',
  [CANCELLED]: 'Cancel ticket',
}
function Actions({ ticket, done }) {
  const [action, setAction] = useState(null)
  const agents = useTickets(action?.path === '/assignment' ? '/agents' : null)
  function option(path, title, status) {
    return (
      <button
        key={title}
        className="btn"
        onClick={() => setAction({ path, title, status, version: ticket.version })}
      >
        {title}
      </button>
    )
  }
  const { access, number } = ticket
  const reopen = ticket.status === RESOLVED && action?.status === PROGRESS
  const prompt = reopen
    ? 'Reason for reopening'
    : action?.status === WAITING
      ? 'Question for requester'
      : action?.status === RESOLVED
        ? 'Resolution summary'
        : null
  async function save(fields) {
    await mutate(
      '/' + number + action.path,
      { version: action.version, status: action.status, ...fields },
      action.path === '/claim' ? 'post' : 'patch',
    )
    setAction(null)
    done('Ticket updated.')
  }
  return (
    <>
      <div className="ticketActions">
        {access.claim && option('/claim', 'Claim ticket')}
        {access.assign &&
          option('/assignment', ticket.assignedTo ? 'Reassign agent' : 'Assign agent')}
        {access.classify && option('', 'Edit classification')}
        {access.allowed.map((status) =>
          option(
            '/status',
            status === PROGRESS && ticket.status === RESOLVED
              ? 'Reopen ticket'
              : status === PROGRESS && ticket.status === WAITING
                ? 'Resume work'
                : labels[status],
            status,
          ),
        )}
      </div>
      {action && (
        <Dialog title={action.title} close={() => setAction(null)}>
          {action.version !== ticket.version ? (
            <p role="alert">Ticket changed. Close this dialog and review the current details.</p>
          ) : action.path === '/assignment' &&
            (!agents.data ||
              !agents.data.some(
                (p) => p._id !== ticket.createdBy._id && p._id !== ticket.assignedTo?._id,
              )) ? (
            <Result request={agents}>
              {() => (
                <p>No other eligible agents. Activate or create an agent in User Management.</p>
              )}
            </Result>
          ) : (
            <Form onSave={save} submit="Confirm">
              <p>
                {number} · {ticket.title}
              </p>
              {action.path === '/assignment' && (
                <Result request={agents}>
                  {(people) => (
                    <label>
                      Support agent
                      <select required name="agent" defaultValue="">
                        <option disabled value="">
                          Choose an active agent
                        </option>
                        {people
                          .filter(
                            (p) =>
                              p._id !== ticket.createdBy._id && p._id !== ticket.assignedTo?._id,
                          )
                          .map((p) => (
                            <option key={p._id} value={p._id}>
                              {p.fullName}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                </Result>
              )}
              {action.path === '' && <Classification ticket={ticket} />}
              {prompt && (
                <label>
                  {prompt}
                  <textarea name="body" required maxLength={limits.message} rows={4} />
                </label>
              )}
              {[CLOSED, CANCELLED].includes(action.status) && (
                <p>This action ends the conversation and makes the ticket read-only.</p>
              )}
            </Form>
          )}
        </Dialog>
      )}
    </>
  )
}
function Thread({ ticket, done }) {
  const [timeline, setTimeline] = useState(false)
  const [internal, setInternal] = useState(false)
  const [draft, setDraft] = useState('')
  const [start, setStart] = useState(null)
  const history = ticket.history.filter((e) => timeline || e.body)
  async function send() {
    await mutate('/' + ticket.number + '/messages', {
      version: start ?? ticket.version,
      internal,
      body: draft,
    })
    setDraft('')
    setInternal(false)
    setStart(null)
    done(internal ? 'Internal note saved.' : 'Reply posted.')
  }
  return (
    <Panel
      title={timeline ? 'Activity history' : 'Conversation'}
      action={
        <button className="textLink" onClick={() => setTimeline(!timeline)}>
          {timeline ? 'Conversation' : 'View activity'}
        </button>
      }
    >
      {!history.length && <p className="footnote">No replies yet.</p>}
      {history.map((e, index) => (
        <article key={index} className={'entry ' + (e.internal ? 'private' : '')}>
          <div className="row">
            <strong>
              {e.name} · {e.role}
            </strong>
            <small>{date(e.at)}</small>
          </div>
          <b>{e.description}</b>
          {e.body && <p className="proseText">{e.body}</p>}
        </article>
      ))}
      {ticket.access.reply && !timeline && (
        <div className={'inset ' + (internal ? 'private' : '')}>
          <Form onSave={send} submit={internal ? 'Save internal note' : 'Send reply'}>
            {ticket.access.staff && (
              <label className="noteToggle">
                <input
                  type="checkbox"
                  checked={internal}
                  onChange={(e) => setInternal(e.target.checked)}
                />{' '}
                Internal note · visible to authorized staff only
              </label>
            )}
            <label>
              {internal ? 'Internal note' : 'Public reply'}
              <textarea
                required
                rows={4}
                maxLength={limits.message}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value)
                  setStart(start ?? ticket.version)
                }}
              />
            </label>
            {start !== null && start !== ticket.version && (
              <button type="button" className="textLink" onClick={() => setStart(ticket.version)}>
                Ticket changed. Review the thread and keep this draft
              </button>
            )}
          </Form>
        </div>
      )}
    </Panel>
  )
}
function Details({ ticket }) {
  const { user } = useAuth()
  const { state } = useLocation()
  const navigate = useNavigate()
  const [notice, setNotice] = useState(state?.created ? 'Ticket created.' : '')
  useEffect(() => {
    if (state?.created) navigate('.', { replace: true, state: null })
  }, [state, navigate])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3500)
    return () => clearTimeout(timer)
  }, [notice])
  const t = ticket
  const assigned = t.assignedTo
  const info = [
    ['Category', t.category],
    ['Created by', t.createdBy?.fullName],
    ['Assigned to', assigned?.fullName || 'Unassigned'],
    ['Created', date(t.createdAt)],
    ['Updated', date(t.updatedAt)],
  ]
  for (const [key, label] of [
    ['assignedAt', 'Assigned'],
    ['reopenedAt', 'Reopened'],
    ['resolvedAt', 'Resolved'],
    ['closedAt', 'Closed'],
    ['cancelledAt', 'Cancelled'],
  ])
    if (t[key]) info.push([label, date(t[key])])
  return (
    <>
      <div className="ticketHeading">
        <Link
          className="textLink"
          to={
            user.role === EMPLOYEE || t.createdBy?._id === user.id ? '/my-tickets' : '/all-tickets'
          }
        >
          ← Tickets
        </Link>
        <div className="ticketChips">
          <strong>{t.number}</strong>
          <Badge value={t.status} />
          <Badge value={t.priority} />
        </div>
        <h1>{t.title}</h1>
      </div>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <div className="columns ticketDetail">
        <div className="sideStack">
          <Panel title="Problem description">
            <p className="inset proseText">
              {t.access.full
                ? t.description
                : 'Only the assigned agent and administrators can view the full support thread.'}
            </p>
          </Panel>
          {t.access.staff && <AgentAssist key={t.number + t.version} ticket={t} />}
          {t.resolution && (
            <Panel title="Resolution">
              <p className="inset proseText">{t.resolution}</p>
            </Panel>
          )}
          {t.access.full && <Thread ticket={t} done={setNotice} />}
        </div>
        <Panel title="Ticket details">
          <Actions ticket={t} done={setNotice} />
          {t.access.full &&
            assigned &&
            (assigned.status !== 'Active' || assigned.role !== AGENT) && (
              <p className="alert">Agent unavailable. Ask an administrator to reassign.</p>
            )}
          <dl className="ticketInfo">
            {info
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
        </Panel>
      </div>
    </>
  )
}
export default function TicketDetail() {
  const { number } = useParams()
  const valid = /^RES-[1-9]\d{3,15}$/.test(number)
  const request = useTickets(valid ? '/' + number : null)
  return valid ? (
    <Result request={request}>{(ticket) => <Details ticket={ticket} />}</Result>
  ) : (
    <p className="alert">Invalid ticket number.</p>
  )
}
