import { Link } from 'react-router-dom'
import { Inbox, Plus } from 'lucide-react'
import { Empty, Loading, Failure, Panel } from './WorkspaceUI'
import {
  states,
  priorities,
  OPEN,
  PROGRESS,
  WAITING,
  RESOLVED,
  CLOSED,
} from '../../../shared/tickets'
import { useTickets } from '../hooks/useTickets'

export function NewLink() {
  return (
    <Link to="/tickets/new" className="btn primary">
      <Plus size={16} />
      New ticket
    </Link>
  )
}
export function Options({ values }) {
  return values.map((value) => <option key={value}>{value}</option>)
}
export function Result({ request, children }) {
  const { error, retry, data } = request
  return error ? <Failure error={error} retry={retry} /> : !data ? <Loading /> : children(data)
}
export function Badge({ value }) {
  const kind = states.includes(value)
    ? 'state' + states.indexOf(value)
    : 'priority' + priorities.indexOf(value)
  return <span className={'badge ' + kind}>{value}</span>
}
export function date(value) {
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
export function TicketRows({ items, compact = false }) {
  if (!items.length)
    return (
      <Empty icon={Inbox} title="No tickets here">
        New requests matching this view will appear here.
      </Empty>
    )
  return (
    <div className={compact ? 'ticketRows compactRows' : 'ticketRows'}>
      {!compact && (
        <div className="ticketRow labels">
          <span>Request</span>
          <span>Priority</span>
          <span>Status</span>
          <span>Assigned to</span>
          <span>Updated</span>
        </div>
      )}
      {items.map((t) => (
        <Link className="ticketRow" key={t.number} to={'/tickets/' + t.number}>
          <div>
            <small>
              {t.number} · {t.category}
            </small>
            <strong>{t.title}</strong>
          </div>
          {!compact && <Badge value={t.priority} />}
          <Badge value={t.status} />
          {!compact && (
            <>
              <span className="assignee">{t.assignedTo?.fullName || 'Unassigned'}</span>
              <small>{date(t.updatedAt)}</small>
            </>
          )}
        </Link>
      ))}
    </div>
  )
}
export function Totals({ stats, agent = false, admin = false }) {
  const items = agent
    ? [
        ['Assigned active', stats.working],
        ['Available', stats.available],
        ['High or urgent', stats.urgent],
        [WAITING, stats.counts[WAITING]],
      ]
    : [
        ['Total', stats.total],
        ...[OPEN, PROGRESS, WAITING, RESOLVED, CLOSED].map((key) => [key, stats.counts[key]]),
        ...(admin ? [['Unassigned', stats.unassigned]] : []),
      ]
  return (
    <dl className="ticketTotals">
      {items.map(([name, count]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{count}</dd>
        </div>
      ))}
    </dl>
  )
}
export function TicketSummary({ agent = false, admin = false }) {
  const request = useTickets('/stats')
  const path = admin ? '/all-tickets' : agent ? '/assigned' : '/my-tickets'
  return (
    <Result request={request}>
      {(data) => (
        <>
          <Panel
            title={agent ? 'Active workload' : admin ? 'Ticket overview' : 'My tickets'}
            action={
              <Link className="textLink" to={path}>
                View tickets →
              </Link>
            }
          >
            <Totals stats={data} agent={agent} admin={admin} />
          </Panel>
          {admin ? (
            <div className="columns">
              <Panel title="Recent ticket activity">
                {data.activity.length ? (
                  data.activity.map((a, i) => (
                    <Link className="eventLink" key={i} to={'/tickets/' + a.number}>
                      <strong>
                        {a.number} · {a.name}
                      </strong>
                      <p>{a.description}</p>
                      <small>{date(a.at)}</small>
                    </Link>
                  ))
                ) : (
                  <p className="footnote">No changes yet.</p>
                )}
              </Panel>
              <Panel title="Active tickets by agent">
                {data.workload.map((w) => (
                  <Link
                    className="row insetRow textLink"
                    key={w.id}
                    to={'/all-tickets?working=yes&agent=' + w.id}
                  >
                    <span>
                      {w.name}
                      {!w.eligible ? ' · Reassign' : ''}
                    </span>
                    <strong>{w.count}</strong>
                  </Link>
                ))}
                {!data.workload.length && <p className="footnote">No agents available.</p>}
              </Panel>
            </div>
          ) : agent ? (
            <div className="columns">
              <Panel
                title="Recently updated"
                action={
                  <Link className="textLink" to="/all-tickets?assignment=unassigned&status=Open">
                    Unassigned queue
                  </Link>
                }
              >
                <TicketRows items={data.recent} compact />
              </Panel>
              <Panel title="Recently resolved">
                <TicketRows items={data.resolved} compact />
              </Panel>
            </div>
          ) : (
            <Panel title="Recent requests">
              <TicketRows items={data.recent} compact />
            </Panel>
          )}
        </>
      )}
    </Result>
  )
}
