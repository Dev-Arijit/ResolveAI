import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, ArrowUpRight } from 'lucide-react'
import { api, message } from '../services/api'
import { Badge } from './TicketUI'
import { useAuth } from '../context/Auth'
import '../automation.css'

const specialties = {
  'Network and Connectivity': 'Network support',
  Hardware: 'Hardware support',
  Software: 'Application support',
  'Account and Access': 'Identity and access support',
  'Email and Communication': 'Communication support',
  Security: 'Security support',
  Database: 'Database support',
  Other: 'General IT support',
}
export function Recommendation({ draft: d, children }) {
  return (
    <section className="recommendation">
      <div className="recLabel">
        <ClipboardList size={16} />
        AI suggestion · Review required
      </div>
      <h3>{d.title}</h3>
      <p>{d.description}</p>
      <dl>
        <dt>{d.category}</dt>
        <dd>{d.categoryReason}</dd>
        <dt>
          <Badge value={d.priority} /> priority
        </dt>
        <dd>{d.priorityReason}</dd>
        <dt>Suggested routing</dt>
        <dd>{specialties[d.category]}</dd>
        {d.impact && (
          <>
            <dt>Reported impact</dt>
            <dd>{d.impact}</dd>
          </>
        )}
        {d.attemptedSteps.length > 0 && (
          <>
            <dt>Reported attempts</dt>
            <dd>{d.attemptedSteps.join(' · ')}</dd>
          </>
        )}
        {d.missingInformation.length > 0 && (
          <>
            <dt>Details to check</dt>
            <dd>{d.missingInformation.join(' · ')}</dd>
          </>
        )}
        <dt>Suggested next step</dt>
        <dd>{d.nextAction}</dd>
      </dl>
      {d.needsClarification && <small>Clarify missing details before submitting.</small>}
      {children}
    </section>
  )
}
export function ToolResult({ operation, id, messageId, number }) {
  const { user } = useAuth()
  if (operation?.proposal) {
    const draft = operation.proposal.draft
    return (
      <Recommendation draft={draft}>
        {number ? (
          <Link className="btn" to={'/tickets/' + number}>
            View {number}
          </Link>
        ) : (
          <Link
            className="btn primary"
            to="/tickets/new"
            state={{
              supportDraft: { id, messageId, owner: user.id, proposal: operation.proposal },
            }}
          >
            Edit and review ticket <ArrowUpRight />
          </Link>
        )}
      </Recommendation>
    )
  }
  return operation?.tickets?.map((t) => (
    <Link className="ticketRead" key={t.number} to={'/tickets/' + t.number}>
      <strong>{t.number}</strong>
      <Badge value={t.status} />
      <Badge value={t.priority} />
      <span>{t.title}</span>
      <small>{t.assigned ? 'Assigned to ' + t.assigned : 'Unassigned'}</small>
      <ArrowUpRight />
    </Link>
  ))
}
export function AgentAssist({ ticket }) {
  const [draft, set] = useState(),
    [busy, start] = useState(false),
    [error, warn] = useState('')
  async function review() {
    start(true)
    warn('')
    set(null)
    try {
      set(
        (
          await api.post(
            '/automation/tickets/' + ticket.number + '/assist',
            {},
            { timeout: 105000 },
          )
        ).data.data.draft,
      )
    } catch (e) {
      warn(message(e))
    } finally {
      start(false)
    }
  }
  return (
    <section className="card agentAssist">
      <strong>Issue review</strong>
      <p>
        Send the title and description to Gemini for a summary and triage suggestions. Ticket fields
        stay unchanged.
      </p>
      <button className="btn" disabled={busy} onClick={review}>
        {busy ? 'Reviewing…' : 'Generate issue summary'}
      </button>
      {error && <p role="alert">{error}</p>}
      {draft && <Recommendation draft={draft} />}
    </section>
  )
}
