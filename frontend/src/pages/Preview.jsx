import { KeyRound, UserRound } from 'lucide-react'
import { Panel, PageHeader, Shortcut } from '../components/WorkspaceUI'
import { lazy, Suspense } from 'react'
const Analytics = lazy(() => import('./Analytics'))
import Assistant from './Assistant'
import Knowledge from './Knowledge'
import { VectorStatus } from '../components/Rag'
import AIStatus from '../components/AIStatus'
import { useAuth } from '../context/Auth'
import { ADMIN } from '../../../shared/roles'

export default function Preview({ item }) {
  const { user } = useAuth()
  if (item.path === '/assistant') return <Assistant />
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
  return user.role === ADMIN && item.path === '/analytics' ? (
    <Suspense fallback={<p>Loading analytics…</p>}>
      <Analytics />
    </Suspense>
  ) : null
}
