import { useState, useEffect } from 'react'
import { Search, Layers3, RefreshCw, BookOpenCheck } from 'lucide-react'
import { api, message } from '../services/api'
import { Panel, Dialog, Failure, Loading } from './WorkspaceUI'
import { INDEXED, INDEXING, INDEX_FAILED, PENDING } from '../../../shared/knowledge'
import '../rag.css'

function changed() {
  window.dispatchEvent(new Event('documents-changed'))
}
export function VectorStatus() {
  const [status, set] = useState(),
    [error, fail] = useState('')
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const response = await api.get('/rag/status', { timeout: 65000 })
        if (active) {
          set(response.data.data)
          fail('')
        }
      } catch (e) {
        if (active) fail(message(e))
      }
    }
    load()
    window.addEventListener('documents-changed', load)
    return () => {
      active = false
      window.removeEventListener('documents-changed', load)
    }
  }, [])
  return (
    <Panel
      title="Local vector search"
      action={
        <button className="btn" onClick={changed}>
          <RefreshCw size={15} />
          Refresh
        </button>
      }
    >
      <div className="inset ragBox">
        {error ? (
          <Failure error={error} retry={changed} />
        ) : !status ? (
          <Loading />
        ) : (
          <>
            <strong>{status.model}</strong>
            <p>
              {status.loaded
                ? 'Loaded on CPU'
                : status.downloaded
                  ? 'Downloaded · Loads on first use'
                  : 'Model files unavailable'}{' '}
              · {status.dimensions} dimensions
            </p>
            <p>ChromaDB online · {status.records} vectors</p>
            <p>
              MongoDB · {status.indexed} indexed · {status.indexing} indexing · {status.pending}{' '}
              pending ({status.failed} failed)
            </p>
          </>
        )}
      </div>
    </Panel>
  )
}

export function IndexAction({ doc }) {
  const [busy, setBusy] = useState(false),
    [note, setNote] = useState('')
  const state = doc?.indexStatus || PENDING
  const label = !doc
    ? 'Index pending documents'
    : state === INDEXED
      ? 'Re-index document'
      : state === INDEX_FAILED
        ? 'Retry indexing'
        : 'Index document'
  async function run() {
    setBusy(true)
    setNote('')
    try {
      const {
        data: { data },
      } = await api.post(
        doc ? '/rag/index/' + doc._id : '/rag/index-pending',
        doc ? { force: state === INDEXED } : {},
        { timeout: doc ? 190000 : 1850000 },
      )
      if (doc) setNote(data.indexError || data.vectorCount + ' vectors verified.')
      else
        setNote(
          !data.length
            ? 'No pending documents.'
            : data.filter((r) => r.status === INDEXED).length +
                ' of ' +
                data.length +
                ' indexed. ' +
                (data.find((r) => r.error)?.error || ''),
        )
    } catch (e) {
      setNote(message(e))
    } finally {
      setBusy(false)
      changed()
    }
  }
  return (
    <div className="ragBox">
      {doc && (
        <>
          <strong>Vector index · {state}</strong>
          {state === INDEXED && (
            <p>
              {doc.vectorCount} vectors · {doc.embeddingModel} ·{' '}
              {new Date(doc.indexedAt).toLocaleString()}
            </p>
          )}
          {doc.indexError && <p role="alert">{doc.indexError}</p>}
        </>
      )}
      <button className="btn" disabled={busy || state === INDEXING} onClick={run}>
        <Layers3 size={16} />
        {busy || state === INDEXING ? 'Indexing…' : label}
      </button>
      {note && <p role="status">{note}</p>}
    </div>
  )
}

const samples = [
  'When should staff switch to Pier-West?',
  'What is the Amber Bay rule?',
  'How do I request a Lantern Freeze?',
  'How long should Parcel Shelf links remain active?',
  'Who approves a Willow Loan extension?',
]
export function Playground() {
  const [open, show] = useState(false)
  return (
    <>
      <button className="btn" onClick={() => show(true)}>
        <BookOpenCheck size={16} />
        RAG Playground
      </button>
      {open && (
        <Dialog title="RAG Playground" close={() => show(false)}>
          <Tester />
        </Dialog>
      )}
    </>
  )
}
function Tester() {
  const [mode, select] = useState('search'),
    [q, set] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [result, display] = useState()
  function clear() {
    display(null)
    fail('')
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    clear()
    wait(true)
    try {
      const res = await api.post('/rag/' + mode, { question: q.trim() }, { timeout: 170000 })
      display(res.data.data)
    } catch (e) {
      fail(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <div className="ragBox ragTest">
      <div className="kbButtons">
        {['search', 'generate'].map((m) => (
          <button
            className={'btn ' + (mode === m ? 'primary' : '')}
            key={m}
            aria-pressed={mode === m}
            disabled={busy}
            onClick={() => {
              clear()
              select(m)
            }}
          >
            {m === 'search' ? 'Semantic search' : 'RAG answer'}
          </button>
        ))}
      </div>
      <form className="kbForm" onSubmit={submit}>
        <select
          aria-label="Sample question"
          value=""
          disabled={busy}
          onChange={(e) => {
            clear()
            set(e.target.value)
          }}
        >
          <option disabled value="">
            Try a sample question
          </option>
          {samples.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <label>
          Question
          <textarea
            rows={2}
            required
            minLength={3}
            maxLength={600}
            disabled={busy}
            value={q}
            onChange={(e) => {
              clear()
              set(e.target.value)
            }}
          />
        </label>
        <p>
          {mode === 'search'
            ? 'Local search only. Higher cosine similarity means closer wording or meaning.'
            : 'Uses Gemini quota. Only ask about content approved for external processing.'}
        </p>
        <button className="btn primary" disabled={busy || q.trim().length < 3}>
          <Search size={16} />
          {busy ? 'Working…' : mode === 'search' ? 'Search documents' : 'Generate answer'}
        </button>
      </form>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {result && (
        <section aria-live="polite" className="kbChunks">
          {result.answer && (
            <>
              <strong>
                {result.grounding === 'knowledge_base' ? 'Knowledge base' : 'Insufficient evidence'}
              </strong>
              <p>{result.answer}</p>
              <ol className="list-decimal pl-5">
                {result.troubleshootingSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              {result.followUpQuestion && <p>{result.followUpQuestion}</p>}
              {result.suggestEscalation && <p>Contact human support.</p>}
              {result.citations.map((c) => (
                <strong key={c.ref}>
                  {c.ref} · {c.title} · Page {c.pageNumber}
                </strong>
              ))}
              <small>
                {result.generated
                  ? 'Gemini ' + result.generationMs + ' ms · Total ' + result.totalMs + ' ms'
                  : 'Gemini skipped'}
                {result.usage?.total != null ? ' · ' + result.usage.total + ' tokens' : ''}
              </small>
            </>
          )}
          <h3>
            {result.answer ? 'Context' : 'Results'} · {result.sources.length} · Retrieval{' '}
            {result.retrievalMs} ms
          </h3>
          {!result.sources.length && (
            <p>No matching indexed passages. Check the index or rephrase the question.</p>
          )}
          {result.sources.map((s, i) => (
            <article key={s.ref}>
              <strong>
                #{i + 1} · {s.title} · Page {s.pageNumber}
              </strong>
              <div>
                {s.ref} · Cosine similarity {s.similarity.toFixed(3)}
              </div>
              <details open={i === 0}>
                <summary>Chunk {s.chunkIndex + 1}</summary>
                <p>{s.text}</p>
              </details>
            </article>
          ))}
        </section>
      )}
    </div>
  )
}
