import { useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  Files,
  Upload,
  CircleCheck,
  CircleAlert,
  Layers3,
  FileText,
  SlidersHorizontal,
  ChevronRight,
  LoaderCircle,
} from 'lucide-react'
import {
  categories,
  statuses,
  visibilities,
  STAFF,
  FAILED,
  READY,
  PROCESSING,
} from '../../../shared/knowledge'
import { ADMIN } from '../../../shared/roles'
import { useAuth } from '../context/Auth'
import { useDocuments } from '../hooks/useDocuments'
import {
  Dialog,
  PageHeader,
  SearchBox,
  Empty,
  Loading,
  Failure,
  Panel,
} from '../components/WorkspaceUI'
import { api, message } from '../services/api'
import { Playground, IndexAction } from '../components/Rag'
import '../knowledge.css'

const date = (s) =>
  new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const bytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB')
function Options({ values }) {
  return values.map((v) => <option key={v}>{v}</option>)
}
function State({ doc }) {
  return (
    <span className={'kbState ' + doc.status}>
      <i className="dot" />
      {doc.status}
    </span>
  )
}
function Pager({ data, change }) {
  if (data.pages <= 1 && data.page === 1) return null
  return (
    <div className="kbPager">
      <button className="btn" disabled={data.page === 1} onClick={() => change(data.page - 1)}>
        Previous
      </button>
      <span>
        {data.page} / {data.pages}
      </span>
      <button
        className="btn"
        disabled={data.page >= data.pages}
        onClick={() => change(data.page + 1)}
      >
        Next
      </button>
    </div>
  )
}
function Counts({ stats, admin }) {
  if (stats.error) return <Failure {...stats} />
  if (!stats.data) return <Loading />
  const entries = admin
    ? [
        [Files, 'Documents', 'total'],
        [CircleCheck, 'Ready', 'ready'],
        [CircleAlert, 'Failed', 'failed'],
        [Layers3, 'Text chunks', 'chunks'],
      ]
    : [
        [Files, 'Available documents', 'ready'],
        [Layers3, 'Text chunks', 'chunks'],
      ]
  return (
    <dl className="kbCounts">
      {entries.map(([Icon, name, key]) => (
        <div key={key}>
          <dt>
            <Icon size={16} />
            {name}
          </dt>
          <dd>{stats.data[key].toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  )
}
export function KnowledgeSummary() {
  const stats = useDocuments('/stats')
  return (
    <Panel
      title="Knowledge base"
      action={
        <Link className="blue" to="/knowledge">
          View library
        </Link>
      }
    >
      <Counts stats={stats} admin={useAuth().user.role === ADMIN} />
    </Panel>
  )
}

function Editor({ doc, mode, close, done, settings }) {
  const retry = mode === 'Retry processing',
    remove = mode === 'Delete document',
    upload = retry || !doc
  const input = useRef()
  const [file, setFile] = useState(null)
  const [title, setTitle] = useState(doc?.title || '')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const limit = settings?.maxBytes || 10485760
  function choose(f) {
    if (!f || busy) return
    setFile(null)
    setError('')
    if (!f.size || !f.name.toLowerCase().endsWith('.pdf') || f.size > limit)
      return setError('Select a non-empty PDF up to ' + bytes(limit) + '.')
    setFile(f)
    if (!retry) setTitle(f.name.slice(0, -4).replace(/[-_]+/g, ' ').slice(0, 150))
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    const url = '/documents' + (doc ? '/' + doc._id : '')
    setError('')
    try {
      if (upload) {
        if (!file) return setError('Choose a PDF first.')
        form.append('file', file)
        setBusy('Uploading PDF…')
        const res = await api.post(url + (retry ? '/retry' : ''), form, {
          timeout: ((settings?.timeout || 120) + 235) * 1000,
          onUploadProgress: (event) => {
            if (event.total && event.loaded === event.total) setBusy('Processing document…')
          },
        })
        if (input.current)
          done(
            'Document ready · ' +
              res.data.data.chunkCount +
              ' text chunks prepared. Index status · ' +
              (res.data.data.indexStatus || 'Not Indexed'),
          )
      } else {
        setBusy('Saving…')
        if (remove) {
          const deletion = await api.delete(url, { data: {} })
          if (!deletion.data.data.vectorsRemoved) {
            done(
              'Document removed. Vector cleanup unavailable. Its content is excluded from search.',
            )
            return
          }
        } else await api.patch(url, Object.fromEntries(form))
        done(remove ? 'Document and chunks deleted.' : 'Document updated.')
      }
    } catch (error) {
      setError(message(error))
      setBusy('')
    } finally {
      window.dispatchEvent(new Event('documents-changed'))
    }
  }
  return (
    <Dialog close={close} title={mode}>
      <form className="kbForm" onSubmit={submit}>
        {remove ? (
          <p>
            Delete <strong>{doc.title}</strong> and all its text chunks? This cannot be undone.
          </p>
        ) : (
          <>
            {upload && (
              <>
                {retry && (
                  <p>
                    Select the same PDF as {doc.filename}. For a revised file, start a new upload.
                  </p>
                )}
                <div
                  className="kbDrop"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    choose(e.dataTransfer.files[0])
                  }}
                >
                  <Upload size={21} className="text-accent" />
                  <strong>{file ? file.name : 'Drop a PDF here'}</strong>
                  <span>{file ? bytes(file.size) : 'Text PDF only · Up to ' + bytes(limit)}</span>
                  <input
                    hidden
                    ref={input}
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(e) => {
                      choose(e.target.files[0])
                      e.target.value = ''
                    }}
                  />
                  <button
                    type="button"
                    className="btn"
                    disabled={!!busy}
                    onClick={() => input.current.click()}
                  >
                    {file ? 'Change file' : 'Browse files'}
                  </button>
                </div>
              </>
            )}
            {!retry && (
              <>
                <label>
                  Document title
                  <input
                    required
                    maxLength={150}
                    name="title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label>
                  Description (optional)
                  <textarea
                    rows={2}
                    maxLength={1000}
                    name="description"
                    defaultValue={doc?.description}
                  />
                </label>
                <label>
                  Category
                  <select name="category" required defaultValue={doc?.category || ''}>
                    <option disabled value="">
                      Choose a category
                    </option>
                    <Options values={categories} />
                  </select>
                </label>
                <label>
                  Visibility
                  <select name="visibility" defaultValue={doc?.visibility || STAFF}>
                    <Options values={visibilities} />
                  </select>
                </label>
                <p className="text-xs">
                  Employee access sets eligibility for future retrieval. Employee browsing is
                  unavailable.
                </p>
              </>
            )}
            {upload && (
              <p className="text-xs">
                Keep your original. ResolveAI stores extracted text and metadata only.
              </p>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        <div className="kbButtons">
          <button type="button" className="btn" onClick={close}>
            {busy ? 'Close' : 'Cancel'}
          </button>
          <button
            className={'btn ' + (remove ? 'kbDelete' : 'primary')}
            disabled={!!busy}
            aria-live="polite"
          >
            {busy && <LoaderCircle className="animate-spin" size={16} />}
            {busy || (remove ? 'Delete permanently' : upload ? mode : 'Save changes')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function Chunks({ id }) {
  const [page, setPage] = useState(1)
  const result = useDocuments('/' + id + '/chunks?page=' + page)
  if (result.error) return <Failure {...result} />
  if (!result.data) return <Loading />
  return (
    <section className="kbChunks">
      <h3>Extracted text</h3>
      <p>Each chunk belongs to one page. Adjacent chunks overlap to preserve context.</p>
      {result.data.items.map((c) => (
        <article key={c.chunkId}>
          <strong>
            Chunk {c.chunkIndex + 1} · Page {c.pageNumber} · {c.characterCount} characters
          </strong>
          <p>{c.text}</p>
        </article>
      ))}
      <Pager data={result.data} change={setPage} />
    </section>
  )
}
function Details({ id, close, admin, edit }) {
  const result = useDocuments('/' + id)
  const d = result.data
  return (
    <Dialog title="Document details" close={close}>
      {result.error ? (
        <Failure {...result} />
      ) : !d ? (
        <Loading />
      ) : (
        <div className="kbDetail">
          <div>
            <State doc={d} />
            <h3>{d.title}</h3>
            {d.description && <p>{d.description}</p>}
          </div>
          <dl>
            {[
              ['Category', d.category],
              ['Visibility', d.visibility],
              ['File', d.filename],
              ['File size', bytes(d.fileSize)],
              ['Uploaded by', d.uploadedBy?.fullName],
              ['Uploaded', date(d.createdAt)],
              ['Readable pages', d.pageCount ? d.readablePageCount + ' of ' + d.pageCount : null],
              ['Characters', d.characterCount?.toLocaleString()],
              ['Text chunks', d.chunkCount],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v ?? '—'}</dd>
              </div>
            ))}
          </dl>
          {d.processingError && <p className="alert">{d.processingError}</p>}
          {d.warnings.map((w) => (
            <p className="notice" key={w}>
              {w}
            </p>
          ))}
          {admin && d.status !== PROCESSING && (
            <div className="kbButtons">
              <button className="btn" onClick={() => edit('Edit document', d)}>
                Edit
              </button>
              {d.status === FAILED && (
                <button className="btn primary" onClick={() => edit('Retry processing', d)}>
                  Retry processing
                </button>
              )}
              <button className="btn text-red-700" onClick={() => edit('Delete document', d)}>
                Delete
              </button>
            </div>
          )}
          {admin && d.status === READY && <IndexAction doc={d} />}
          {d.status === READY && <Chunks id={id} />}
        </div>
      )}
    </Dialog>
  )
}

export default function Knowledge() {
  const admin = useAuth().user.role === ADMIN
  const [q, search] = useState('')
  const [filters, setFilters] = useState({})
  const [page, setPage] = useState(1)
  const [modal, show] = useState(null)
  const [notice, setNotice] = useState('')
  const stats = useDocuments('/stats')
  const result = useDocuments('?' + new URLSearchParams({ q, page, ...filters }))
  const count = Object.keys(filters).length
  function close() {
    show(null)
  }
  function edit(mode, doc) {
    setNotice('')
    show({ mode, doc })
  }
  function reset() {
    search('')
    setPage(1)
    setFilters({})
    close()
  }
  function apply(e) {
    e.preventDefault()
    setFilters(Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v)))
    setPage(1)
    close()
  }
  return (
    <>
      <PageHeader title="Knowledge Base" description="Support documents and extracted text">
        {admin && (
          <button className="btn primary" onClick={() => edit('Upload document')}>
            <Upload size={16} />
            Upload document
          </button>
        )}
      </PageHeader>
      {admin && (
        <div className="ragControls">
          <Playground />
          <IndexAction />
        </div>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <section className="card">
        <Counts stats={stats} admin={admin} />
      </section>
      <section className="card kbList">
        <div className="kbBar">
          <SearchBox
            label="Search title or filename"
            maxLength={100}
            value={q}
            onChange={(e) => {
              search(e.target.value)
              setPage(1)
            }}
          />
          <button className="btn" onClick={() => show({ filters: true })}>
            <SlidersHorizontal size={15} />
            Filters{count ? ' (' + count + ')' : ''}
          </button>
          {(count > 0 || q) && (
            <button className="blue" onClick={reset}>
              Clear all
            </button>
          )}
        </div>
        {result.error ? (
          <Failure {...result} />
        ) : !result.data ? (
          <Loading />
        ) : (
          <>
            {!result.data.items.length ? (
              <Empty
                icon={Files}
                title={q || count ? 'No matching documents' : 'No documents on this page'}
              >
                {q || count
                  ? 'Try a different search or clear the filters.'
                  : admin
                    ? 'Upload a text PDF to prepare the first support guide.'
                    : 'Prepared support documents will appear here.'}
              </Empty>
            ) : (
              <div className="kbGrid">
                <div className="kbRow kbHead">
                  <span>Document</span>
                  <span>Category</span>
                  <span>Pages / chunks</span>
                  <span>Visibility</span>
                  <span>Status</span>
                  <span>Uploaded</span>
                  <span />
                </div>
                {result.data.items.map((d) => (
                  <button key={d._id} className="kbRow" onClick={() => show({ id: d._id })}>
                    <span className="kbTitle">
                      <FileText size={18} />
                      <span>
                        <strong>{d.title}</strong>
                        <small>{d.filename}</small>
                      </span>
                    </span>
                    <span>{d.category}</span>
                    <span>
                      {d.pageCount ? d.pageCount + ' pp · ' + d.chunkCount + ' chunks' : '—'}
                    </span>
                    <span>{d.visibility}</span>
                    <span className="ragLabel">
                      <State doc={d} />
                      {d.status === READY && (
                        <span>
                          {d.indexStatus === 'Failed'
                            ? 'Index failed'
                            : d.indexStatus || 'Not Indexed'}
                        </span>
                      )}
                    </span>
                    <span>
                      {d.uploadedBy?.fullName}
                      <small>{date(d.createdAt)}</small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
            )}
            <Pager data={result.data} change={setPage} />
          </>
        )}
      </section>
      {modal?.filters && (
        <Dialog title="Filter documents" close={close}>
          <form className="kbForm" onSubmit={apply}>
            {Object.entries({
              category: categories,
              ...(admin ? { status: statuses } : {}),
              visibility: visibilities,
            }).map(([k, values]) => (
              <label key={k}>
                {k[0].toUpperCase() + k.slice(1)}
                <select name={k} defaultValue={filters[k] || ''}>
                  <option value="">All</option>
                  <Options values={values} />
                </select>
              </label>
            ))}
            <label>
              Sort by
              <select name="sort" defaultValue={filters.sort || ''}>
                <option value="">Newest first</option>
                <option value="title">Document title</option>
              </select>
            </label>
            <div className="kbButtons">
              <button type="button" className="btn" onClick={reset}>
                Clear all
              </button>
              <button className="btn primary">Apply filters</button>
            </div>
          </form>
        </Dialog>
      )}
      {modal?.id && <Details id={modal.id} admin={admin} close={close} edit={edit} />}
      {modal?.mode && (
        <Editor
          {...modal}
          settings={stats.data}
          close={close}
          done={(msg) => {
            reset()
            setNotice(msg)
          }}
        />
      )}
    </>
  )
}
