import { Plus, Send, Ticket, KeyRound, UserRound, Sparkles } from 'lucide-react'
import { Empty, Panel, PageHeader, PreviewTag, Shortcut } from '../components/WorkspaceUI'
import { Reports } from './Overview'
import Knowledge from './Knowledge'
import { VectorStatus } from '../components/Rag'
import AIStatus from '../components/AIStatus'
import { useAuth } from '../context/Auth'
import { ADMIN } from '../../../shared/roles'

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
export default function Preview({ item }) {
  const { user } = useAuth()
  if (item.path === '/knowledge') return <Knowledge />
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
        {user.role === ADMIN && (
          <>
            <AIStatus />
            <VectorStatus />
          </>
        )}
      </>
    )
  return (
    <>
      <PageHeader title={item.title} description={item.detail} />
      {item.path === '/assistant' ? <Assistant /> : <Reports />}
    </>
  )
}
