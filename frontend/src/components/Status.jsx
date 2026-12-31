import { Monitor, Server, Database, RefreshCw, AlertCircle } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'

const labels = {
  unconfigured: 'Not configured',
  connected: 'Connected',
  disconnected: 'Disconnected',
  connecting: 'Connecting',
  disconnecting: 'Disconnecting',
}
export default function Status() {
  const { loading, error, data, refresh } = useOutletContext()
  const db = data?.database
  const rows = [
    [Monitor, 'Web application', 'React + Vite', 'Running', 'online'],
    [
      Server,
      'Backend API',
      'Node.js + Express',
      loading ? 'Checking' : error ? 'Unavailable' : 'Online',
      error ? 'error' : data ? 'online' : '',
    ],
    [
      Database,
      'Database',
      'MongoDB',
      loading ? 'Checking' : labels[db] || 'Unknown',
      db === 'connected'
        ? 'online'
        : db === 'disconnected'
          ? 'error'
          : db === 'unconfigured'
            ? 'warning'
            : '',
    ],
  ]
  return (
    <section aria-labelledby="status">
      <div className="flex items-center justify-between mb-4">
        <h2 id="status">System status</h2>
        <div className="flex items-center gap-4">
          {data && (
            <span className="hidden sm:inline text-xs">
              Last checked {new Date(data.timestamp).toLocaleTimeString()}
            </span>
          )}
          <button className="btn" disabled={loading} onClick={refresh}>
            <RefreshCw className={loading ? 'motion-safe:animate-spin' : ''} size={15} />
            {loading ? 'Checking' : 'Refresh'}
          </button>
        </div>
      </div>
      <div aria-live="polite" className="card">
        {error && (
          <p className="alert">
            <AlertCircle size={18} />
            Couldn’t reach the API. Check the server and API URL, then refresh.
          </p>
        )}
        {rows.map(([Icon, name, tech, label, tone]) => (
          <div className="service" key={name}>
            <Icon size={19} />
            <strong>{name}</strong>
            <span>{tech}</span>
            <span className={'badge ' + tone}>
              <i className="dot" />
              {label}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}
