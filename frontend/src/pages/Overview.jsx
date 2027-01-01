import { KnowledgeSummary } from './Knowledge'
import { useEffect, useState } from 'react'
import { api } from '../services/api'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  Monitor,
  Wifi,
  KeyRound,
  Users,
  UserCheck,
  Headset,
  UserPlus,
  BookOpen,
  ChartColumn,
  ChevronDown,
  Sparkles,
} from 'lucide-react'
import { NewLink, TicketSummary } from '../components/TicketUI'
import { useAuth } from '../context/Auth'
import { useDirectory } from '../hooks/useDirectory'
import { ADMIN, AGENT } from '../../../shared/roles'
import {
  PageHeader,
  Panel,
  PreviewTag,
  Shortcut,
  Person,
  Role,
  AccountStatus,
  Failure,
  Loading,
} from '../components/WorkspaceUI'
import layers from '../assets/layers.svg'

function Today() {
  return (
    <span className="date">
      <CalendarDays size={16} />
      {new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}
    </span>
  )
}
function Metrics({ items, counts }) {
  return (
    <dl className={'metrics ' + (counts ? 'live' : '')} data-size={items.length}>
      {items.map(([Icon, name], index) => (
        <div key={name}>
          <dt>
            <Icon size={17} />
            {name}
          </dt>
          <dd>{counts ? counts[index] : <span aria-label="Unavailable">—</span>}</dd>
        </div>
      ))}
    </dl>
  )
}
function Troubleshooting() {
  const topics = [
    [
      Wifi,
      'Network connection',
      'Check whether other sites load and whether another device can connect. Note the network name and when the problem started.',
    ],
    [
      KeyRound,
      'Sign-in problems',
      'Check the email address and Caps Lock. For a ResolveAI password change, open Profile while signed in.',
    ],
    [
      Monitor,
      'App or device issues',
      'Save your work, reopen the affected app and record any error message. Keep passwords and private information out of screenshots.',
    ],
  ]
  return (
    <Panel title="Troubleshooting">
      <div className="topics">
        {topics.map(([Icon, title, body]) => (
          <details key={title}>
            <summary>
              <Icon size={17} />
              {title}
              <ChevronDown size={15} />
            </summary>
            <p>{body}</p>
          </details>
        ))}
      </div>
    </Panel>
  )
}
function RecentChats() {
  const [data, set] = useState()
  useEffect(() => {
    const controller = new AbortController()
    api
      .get('/conversations', { signal: controller.signal })
      .then((r) => set(r.data.data))
      .catch(() => {
        if (!controller.signal.aborted) set(null)
      })
    return () => controller.abort()
  }, [])
  return (
    <Panel
      title={'My conversations' + (data ? ' · ' + data.total : '')}
      action={
        <Link to="/assistant" className="btn">
          <Sparkles size={16} />
          AI Support
        </Link>
      }
    >
      <div className="aiRecent">
        {data?.items.length ? (
          data.items.slice(0, 3).map((c) => (
            <Link key={c._id} to={'/assistant?id=' + c._id}>
              <ArrowRight />
              {c.title}
            </Link>
          ))
        ) : (
          <p className="footnote">
            {data === null
              ? 'History unavailable.'
              : data
                ? 'No saved conversations yet.'
                : 'Loading conversations…'}
          </p>
        )}
      </div>
    </Panel>
  )
}
function Employee({ user }) {
  return (
    <>
      <PageHeader
        title={'Welcome back, ' + user.fullName.split(/\s+/)[0]}
        description="Your IT support overview"
      >
        <NewLink />
      </PageHeader>
      <section className="assistantBanner">
        <img src={layers} alt="" />
        <div className="flex items-center gap-2">
          <Sparkles size={19} />
          <h2>AI Support Assistant</h2>
        </div>
        <p>Get troubleshooting guidance and check the company guides behind each answer.</p>
        <Link to="/assistant" className="btn primary">
          Start AI Support <ArrowRight size={16} />
        </Link>
      </section>
      <TicketSummary />
      <RecentChats />
      <Troubleshooting />
    </>
  )
}
function Agent() {
  return (
    <>
      <PageHeader title="Support desk" description="Assigned requests and the team queue">
        <Today />
      </PageHeader>
      <TicketSummary agent />
      <RecentChats />
      <KnowledgeSummary />
    </>
  )
}
export function Reports() {
  return (
    <Panel title="Reporting" action={<PreviewTag />}>
      <p className="footnote">
        Historical reports are planned. Current ticket totals are available in the overview.
      </p>
    </Panel>
  )
}
function Administrator() {
  const { counts, recent, error, retry } = useDirectory()
  return (
    <>
      <PageHeader title="Administration" description="People, access and support operations">
        <Link to="/users?create=1" className="btn primary">
          <UserPlus size={16} />
          Create user
        </Link>
      </PageHeader>
      {error ? (
        <Failure error={error} retry={retry} />
      ) : !counts ? (
        <div className="card">
          <Loading />
        </div>
      ) : (
        <section aria-label="User counts" className="card">
          <Metrics
            counts={counts}
            items={[
              [Users, 'Total users'],
              [UserCheck, 'Active employees'],
              [Headset, 'Support agents'],
            ]}
          />
        </section>
      )}
      <div className="columns">
        <Panel
          title="Recent accounts"
          action={
            <Link className="textLink" to="/users">
              View all →
            </Link>
          }
        >
          {recent ? (
            <>
              {recent.map((user) => (
                <div className="recent" key={user.id}>
                  <Person user={user} />
                  <Role role={user.role} />
                  <AccountStatus status={user.status} />
                </div>
              ))}
            </>
          ) : error ? (
            <p className="footnote">Directory unavailable.</p>
          ) : (
            <Loading />
          )}
        </Panel>
        <div className="sideStack">
          <Panel title="Quick access">
            <Shortcut
              to="/users"
              title="User management"
              icon={Users}
              description="Manage roles and access"
            />
            <Shortcut
              to="/knowledge"
              title="Knowledge base"
              icon={BookOpen}
              description="Manage support documents"
            />
            <Shortcut
              to="/analytics"
              title="Analytics"
              icon={ChartColumn}
              description="Reports preview"
            />
          </Panel>
        </div>
      </div>
      <TicketSummary admin />
      <RecentChats />
      <KnowledgeSummary />
    </>
  )
}
export default function Overview() {
  const { user } = useAuth()
  return user.role === ADMIN ? (
    <Administrator />
  ) : user.role === AGENT ? (
    <Agent />
  ) : (
    <Employee user={user} />
  )
}
