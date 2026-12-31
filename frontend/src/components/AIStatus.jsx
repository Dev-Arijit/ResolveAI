import { useState, useEffect } from 'react'
import { RefreshCw, Plug } from 'lucide-react'
import { api, message } from '../services/api'
import { Panel } from './WorkspaceUI'

export default function AIStatus() {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState('status')
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState(null)
  async function check(operation, signal) {
    setBusy(operation)
    setError('')
    setAnswer(null)
    try {
      if (operation === 'test') {
        const { data } = await api.post('/ai/test', {}, { signal, timeout: 105000 })
        setAnswer(data.data)
      }
      const res = await api.get('/ai/status', { signal })
      if (!signal?.aborted) setStatus(res.data.data)
    } catch (err) {
      if (!signal?.aborted) {
        setStatus(null)
        setError(message(err))
      }
    } finally {
      if (!signal?.aborted) setBusy('')
    }
  }
  useEffect(() => {
    const controller = new AbortController()
    check('status', controller.signal)
    return () => controller.abort()
  }, [])
  return (
    <Panel
      title="AI service"
      action={
        <button className="btn" disabled={!!busy} onClick={() => check('status')}>
          <RefreshCw size={15} />
          Refresh
        </button>
      }
    >
      <div className="inset" aria-live="polite">
        {busy === 'status' ? (
          <p>Checking Python service…</p>
        ) : (
          status && (
            <>
              <div className="flex flex-wrap gap-2 items-center">
                <span className="badge online">
                  <i className="dot" />
                  Python online
                </span>
                <span className="tag">
                  {status.configured ? 'Gemini key configured' : 'Gemini key missing'}
                </span>
                <span className="break-all">{status.model}</span>
              </div>
              <p>
                {status.lastSuccess
                  ? 'Last successful Gemini request · ' +
                    new Date(status.lastSuccess).toLocaleString() +
                    ' · ' +
                    status.latencyMs +
                    ' ms'
                  : 'No successful Gemini request since service startup.'}
              </p>
              {!status.ready && (
                <p>Add the Gemini key to the Python service, restart it and refresh this status.</p>
              )}
            </>
          )
        )}
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        <div className="flex gap-3 items-center flex-wrap">
          <button
            className="btn primary"
            disabled={!!busy || !status?.ready}
            onClick={() => check('test')}
          >
            <Plug size={16} />
            {busy === 'test' ? 'Testing…' : 'Test AI connection'}
          </button>
          <span>Uses Gemini quota for a sample Wi-Fi issue.</span>
        </div>
        {answer && (
          <div className="notice grid gap-2 [overflow-wrap:anywhere]">
            <strong>Gemini responded in {answer.latencyMs} ms</strong>
            <p>AI suggestions based on general knowledge. Verify before use.</p>
            <p>{answer.answer}</p>
            <ol className="list-decimal pl-5">
              {answer.troubleshootingSteps.map((step, i) => (
                <li key={i} className="break-words">
                  {step}
                </li>
              ))}
            </ol>
            {answer.followUpQuestion && <p>{answer.followUpQuestion}</p>}
            {answer.suggestEscalation && <p>Human support recommended.</p>}
            {answer.usage?.total != null && (
              <small>{answer.usage.total} tokens reported by Gemini</small>
            )}
          </div>
        )}
      </div>
    </Panel>
  )
}
