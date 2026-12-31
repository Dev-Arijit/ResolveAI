import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, BookOpen, X, ArrowRight } from 'lucide-react'
import { tools } from '../modules'
import { useAuth } from '../context/Auth'
import Status from '../components/Status'
import layers from '../assets/layers.svg'

function Guide() {
  const modal = useRef(null)
  return (
    <>
      <button className="btn primary" onClick={() => modal.current.showModal()}>
        <BookOpen size={17} />
        Workspace guide
        <ArrowRight size={16} />
      </button>
      <dialog className="guide card" ref={modal} aria-labelledby="guide">
        <div className="flex justify-between items-center">
          <h2 id="guide">Workspace guide</h2>
          <button aria-label="Close guide" onClick={() => modal.current.close()}>
            <X size={20} />
          </button>
        </div>
        <h3>Explore support tools</h3>
        <p>
          Open Profile to manage your account. Items labeled Coming soon are previews. You can’t
          submit tickets or ask the assistant for help yet.
        </p>
        <h3>Check your connection</h3>
        <p>
          Refresh system status to contact the Express API. The web app and API can run without
          MongoDB. Until it’s connected, the workspace can’t save records.
        </p>
      </dialog>
    </>
  )
}
export default function Overview() {
  const { user } = useAuth()
  const support = tools[user.role].slice(0, 3)
  return (
    <>
      <section className="hero">
        <img src={layers} alt="" />
        <h1>
          Welcome to <span>ResolveAI</span>
        </h1>
        <p>{user.role} workspace</p>
        <Guide />
      </section>
      <section>
        <h2 className="mb-4">Support tools</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {support.map(({ path, title, description, icon: Icon, tone = 'blue', live }) => (
            <Link className="card tool" to={path} key={path}>
              <div className="flex items-center justify-between">
                <span className={'tile ' + tone}>
                  <Icon size={22} />
                </span>
                {!live && <span className="tag">Coming soon</span>}
              </div>
              <h3>
                {title}
                <ArrowUpRight size={17} />
              </h3>
              <p>{description}</p>
            </Link>
          ))}
        </div>
      </section>
      <Status />
    </>
  )
}
