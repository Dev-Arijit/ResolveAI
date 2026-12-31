import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  Ticket,
  Plus,
  Clock3,
  CircleCheck,
  Inbox,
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
  ListChecks,
  Flag,
  ClockAlert,
  Files,
} from 'lucide-react'
import { useAuth } from '../context/Auth'
import { useDirectory } from '../hooks/useDirectory'
import { ADMIN, AGENT } from '../../../shared/roles'
import {
  PageHeader,
  Panel,
  Empty,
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
function View({ to, children }) {
  return (
    <Link className="textLink" to={to}>
      {children}
      <ArrowRight size={15} />
    </Link>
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
function Employee({ user }) {
  return (
    <>
      <PageHeader
        title={'Welcome back, ' + user.fullName.split(/\s+/)[0]}
        description="Your IT support overview"
      >
        <Today />
      </PageHeader>
      <section className="assistantBanner">
        <img src={layers} alt="" />
        <div className="flex items-center gap-2">
          <Sparkles size={19} />
          <h2>AI Support Assistant</h2>
          <PreviewTag />
        </div>
        <p>Explore the assistant workspace. Guided fixes and replies are coming soon.</p>
        <Link to="/assistant" className="btn primary">
          Open preview <ArrowRight size={16} />
        </Link>
      </section>
      <div className="columns">
        <Panel title="My requests" action={<View to="/my-tickets">My tickets</View>}>
          <Metrics
            items={[
              [Ticket, 'Open'],
              [Clock3, 'In progress'],
              [CircleCheck, 'Resolved'],
            ]}
          />
          <Empty icon={Inbox} title="Recent requests">
            <span>Ticket history and counts will appear when ticketing is available.</span>
          </Empty>
        </Panel>
        <div className="sideStack">
          <Panel title="New request" action={<PreviewTag />}>
            <div className="inset">
              <p>Ticket creation is coming soon.</p>
              <button disabled className="btn w-full">
                <Plus size={16} />
                Create ticket
              </button>
            </div>
          </Panel>
          <Troubleshooting />
        </div>
      </div>
    </>
  )
}
function Agent() {
  return (
    <>
      <PageHeader title="Support desk" description="Today's workload and team queue">
        <Today />
      </PageHeader>
      <Panel title="Daily workload" action={<PreviewTag />}>
        <Metrics
          items={[
            [ListChecks, 'Assigned to me'],
            [Inbox, 'Unassigned'],
            [Flag, 'High priority'],
            [ClockAlert, 'Needs attention'],
          ]}
        />
        <p className="footnote">Workload counts require ticket assignment and priority tracking.</p>
      </Panel>
      <div className="columns">
        <Panel title="Ticket queue" action={<View to="/all-tickets">All tickets</View>}>
          <div className="tableLabels">
            <span>Request</span>
            <span>Priority</span>
            <span>Status</span>
          </div>
          <Empty icon={Inbox} title="Queue preview">
            Incoming requests and ownership will appear here once ticketing is available.
          </Empty>
        </Panel>
        <Panel title="Desk shortcuts">
          <Shortcut
            icon={ListChecks}
            to="/assigned"
            title="Assigned tickets"
            description="Preview your personal queue"
          />
          <Shortcut
            icon={Files}
            to="/all-tickets"
            title="All tickets"
            description="Preview the team queue"
          />
          <Shortcut
            icon={BookOpen}
            to="/knowledge"
            title="Knowledge base"
            description="Preview the document library"
          />
        </Panel>
      </div>
      <Panel title="Recently resolved" action={<PreviewTag />}>
        <p className="footnote">
          Resolution history will be available after ticket tracking launches.
        </p>
      </Panel>
    </>
  )
}
export function Reports() {
  return (
    <Panel title="Service insights" action={<PreviewTag />}>
      <div className="insights">
        {[
          [ChartColumn, 'Ticket resolution', 'Requires resolution history'],
          [BookOpen, 'Knowledge base', 'Requires indexed documents'],
          [Sparkles, 'AI effectiveness', 'Requires assistant feedback'],
        ].map(([Icon, name, text]) => (
          <div key={name}>
            <Icon size={18} />
            <div>
              <strong>{name}</strong>
              <p>{text}</p>
            </div>
          </div>
        ))}
      </div>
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
        <Panel title="Recent accounts" action={<View to="/users">View all</View>}>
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
              description="Document library preview"
            />
            <Shortcut
              to="/analytics"
              title="Analytics"
              icon={ChartColumn}
              description="Reports preview"
            />
          </Panel>
          <Panel title="System activity" action={<PreviewTag />}>
            <p className="footnote">
              An activity log is planned. Recent accounts reflect actual registrations.
            </p>
          </Panel>
        </div>
      </div>
      <Reports />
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
