import { Plus, Upload, Send, BookOpen, Ticket, KeyRound, UserRound, Sparkles } from 'lucide-react'
import {
  Empty,
  Panel,
  PageHeader,
  PreviewTag,
  SearchBox,
  Shortcut,
} from '../components/WorkspaceUI'
import { Reports } from './Overview'

function Assistant() {
  return (
    <div className="chat">
      <Panel title="History">
        <div className="inset">
          <button className="btn w-full" disabled>
            <Plus size={16} />
            New conversation
          </button>
          <p>Conversation history is unavailable.</p>
        </div>
      </Panel>
      <Panel title="Conversation" action={<PreviewTag />}>
        <Empty icon={Sparkles} title="What would you like to troubleshoot?">
          The assistant will cite company guides in its answers. Messaging is unavailable in this
          preview.
        </Empty>
        <div className="inset">
          <strong>Example questions</strong>
          <p>How do I connect to the company VPN?</p>
          <p>Why won’t my laptop detect an external display?</p>
          <div className="flex gap-2">
            <input disabled aria-label="Message" placeholder="Messaging unavailable" />
            <button disabled className="btn" aria-label="Send">
              <Send size={17} />
            </button>
          </div>
          <button className="btn justify-self-start" disabled>
            <Ticket size={16} />
            Escalate to ticket
          </button>
        </div>
      </Panel>
    </div>
  )
}
function Library({ knowledge, title }) {
  const columns = knowledge
    ? ['Document', 'Category', 'File size', 'Processing']
    : ['Request', 'Priority', 'Status', 'Updated']
  return (
    <div className="card">
      <div className="filters">
        <SearchBox disabled label={knowledge ? 'Search documents' : 'Search tickets'} />
        {(knowledge ? ['Category'] : ['Status', 'Priority']).map((name) => (
          <select key={name} disabled aria-label={name}>
            <option>{name}</option>
          </select>
        ))}
      </div>
      <div className="tableLabels">
        {columns.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <Empty icon={knowledge ? BookOpen : Ticket} title={title + ' preview'}>
        {knowledge
          ? 'Document uploads, indexing and search are planned.'
          : 'Search, filters and request details will be available when ticketing launches.'}
      </Empty>
    </div>
  )
}
export default function Preview({ item }) {
  const knowledge = item.path === '/knowledge'
  const tickets = ['/assigned', '/all-tickets', '/my-tickets'].includes(item.path)
  if (item.path === '/settings')
    return (
      <>
        <PageHeader title="Settings" description="Account preferences and security" />
        <Panel title="Personal settings">
          <Shortcut
            icon={UserRound}
            to="/profile"
            title="Profile"
            description="Name, department and avatar"
          />
          <Shortcut
            icon={KeyRound}
            to="/password"
            title="Change password"
            description="Update your sign-in credentials"
          />
        </Panel>
        <p>Additional workspace preferences are planned.</p>
      </>
    )
  return (
    <>
      <PageHeader title={item.title} description={item.detail}>
        {knowledge ? (
          <button className="btn" disabled>
            <Upload size={16} />
            Upload document
          </button>
        ) : item.path === '/my-tickets' ? (
          <button className="btn" disabled>
            <Plus size={16} />
            Create ticket
          </button>
        ) : tickets ? (
          <PreviewTag />
        ) : null}
      </PageHeader>
      {knowledge || tickets ? (
        <Library knowledge={knowledge} title={item.title} />
      ) : item.path === '/assistant' ? (
        <Assistant />
      ) : (
        <Reports />
      )}
    </>
  )
}
