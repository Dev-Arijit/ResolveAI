import { useState, useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUp,
  History,
  Plus,
  Pencil,
  Trash2,
  X,
  BookOpen,
  Sparkles,
  ThumbsUp,
  ThumbsDown,
  Copy,
  Ticket,
  LoaderCircle,
  Wifi,
  ShieldCheck,
  Mail,
  KeyRound,
  ArrowUpRight,
  Search,
} from 'lucide-react'
import { api, message } from '../services/api'
import { useAuth } from '../context/Auth'
import '../assistant.css'
import { ToolResult } from '../components/Automation'
import { looksSensitive, secretWarning } from '../../../shared/conversations'

const root = '/conversations'
const suggestions = [
  [Wifi, 'My internet connection is not working.'],
  [ShieldCheck, 'How do I troubleshoot VPN connectivity?'],
  [KeyRound, 'I cannot access my employee account.'],
  [Mail, 'My Outlook email is not syncing.'],
]

function HistoryPanel({ id, close, select, refresh, version }) {
  const [q, search] = useState(''),
    [page, setPage] = useState(1),
    [list, setList] = useState(),
    [error, warn] = useState('')
  useEffect(() => {
    let active = true
    const timer = setTimeout(
      () =>
        api
          .get(root, { params: { page, q } })
          .then((r) => {
            if (active) {
              setList(r.data.data)
              warn('')
            }
          })
          .catch((e) => {
            if (active) warn(message(e))
          }),
      150,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [page, q, version])
  async function edit(row, remove) {
    const url = root + '/' + row._id
    try {
      if (remove) {
        if (!confirm('Delete this conversation and its feedback? Submitted tickets will remain.'))
          return
        await api.delete(url, { data: {} })
        if (row._id === id) select('')
        setPage(1)
      } else {
        const title = prompt('Conversation title', row.title)?.trim()
        if (!title) return
        if (looksSensitive(title)) return warn(secretWarning)
        await api.patch(url, { title })
      }
      refresh()
    } catch (e) {
      warn(message(e))
    }
  }
  return (
    <div className="aiHistory">
      <div className="aiRow">
        <strong>Conversation history</strong>
        <button aria-label="Close history" onClick={close}>
          <X />
        </button>
      </div>
      <button className="btn primary" onClick={() => select('')}>
        <Plus />
        New conversation
      </button>
      <label>
        <Search />
        <input
          placeholder="Search conversations"
          aria-label="Search conversations"
          maxLength={80}
          value={q}
          onChange={(e) => {
            search(e.target.value)
            setPage(1)
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="aiList">
        {!list
          ? 'Loading…'
          : !list.total
            ? 'No conversations found.'
            : list.items.map((row) => (
                <div key={row._id} className={row._id === id ? 'current' : ''}>
                  <button onClick={() => select(row._id)}>
                    <b>{row.title}</b>
                    <small>
                      {new Date(row.lastMessageAt).toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </small>
                  </button>
                  <button aria-label={'Rename ' + row.title} onClick={() => edit(row, false)}>
                    <Pencil />
                  </button>
                  <button aria-label={'Delete ' + row.title} onClick={() => edit(row, true)}>
                    <Trash2 />
                  </button>
                </div>
              ))}
      </div>
      {list?.total > 15 && (
        <div className="aiRow">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          {page}
          <button disabled={page * 15 >= list.total} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  )
}

// Render a small Markdown subset as React text nodes. URLs stay inert.
function inline(text) {
  return text
    .split(/(\x60[^\x60]+\x60|\*\*[^*]+\*\*)/g)
    .map((s, i) =>
      i % 2 ? (
        s.startsWith('*') ? (
          <strong key={i}>{s.slice(2, -2)}</strong>
        ) : (
          <code key={i}>{s.slice(1, -1)}</code>
        )
      ) : (
        s
      ),
    )
}
function Rich({ text }) {
  return text.split(/\x60{3}/).map((block, i) =>
    i % 2 ? (
      <pre key={i}>{block}</pre>
    ) : (
      <div key={i}>
        {block.split('\n').map((line, j) => {
          if (/^#{1,4} /.test(line)) return <h3 key={j}>{inline(line.replace(/^#+ /, ''))}</h3>
          if (/^[-*] /.test(line)) return <div key={j}>• {inline(line.slice(2))}</div>
          return <p key={j}>{inline(line)}</p>
        })}
      </div>
    ),
  )
}
function Source({ item, url, reload }) {
  const [open, toggle] = useState(false),
    [data, show] = useState()
  async function click() {
    if (open) {
      toggle(false)
      show(null)
      return
    }
    toggle(true)
    try {
      show((await api.get(url)).data.data)
    } catch {
      show({ text: 'Source unavailable.' })
      reload()
    }
  }
  const source = useRef()
  useEffect(() => {
    if (open && data) source.current.scrollIntoView({ block: 'nearest' })
  }, [open, data])
  return (
    <div className="aiSource" ref={source}>
      <button aria-expanded={open} onClick={click}>
        <BookOpen />
        {item.title} · p. {item.page}
      </button>
      {open && (
        <div>
          <small>{data?.category}</small>
          <p>{data?.text || 'Loading passage…'}</p>
        </div>
      )}
    </div>
  )
}
function Turn({ t, id, retry, reload, number }) {
  const [notice, setNotice] = useState('')
  const url = root + '/' + id + '/messages/' + t._id
  async function rate(value) {
    const reason =
      value === 'unhelpful'
        ? prompt('What could improve? Optional, up to 300 characters.', t.feedback?.reason || '')
        : undefined
    if (reason === null) return
    if (reason && looksSensitive(reason)) return setNotice(secretWarning)
    try {
      await api.post(url + '/feedback', { value, reason })
      setNotice('Feedback saved')
      reload()
    } catch (e) {
      setNotice(message(e))
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        [t.answer, ...t.troubleshootingSteps, t.followUpQuestion].filter(Boolean).join('\n'),
      )
      setNotice('Copied')
    } catch {
      setNotice('Select the text to copy it.')
    }
  }
  return (
    <article>
      <div className="aiQuestion">{t.question}</div>
      {t.status === 'pending' ? (
        <Processing />
      ) : (
        <div className="aiAnswer">
          <strong>
            <Sparkles />
            ResolveAI
          </strong>
          {t.grounding === 'general_knowledge' && <small>General guidance</small>}
          <Rich
            text={
              number && t.operation?.proposal
                ? 'Original suggestion for the linked ticket'
                : t.answer
            }
          />
          <ToolResult operation={t.operation} id={id} messageId={t._id} number={number} />
          {t.troubleshootingSteps?.length > 0 && (
            <ol>
              {t.troubleshootingSteps.map((s, i) => (
                <li key={i}>{inline(s)}</li>
              ))}
            </ol>
          )}
          {t.followUpQuestion && <p>{inline(t.followUpQuestion)}</p>}
          {t.suggestEscalation && t.grounding === 'knowledge_base' && (
            <p>Contact IT support if the issue persists.</p>
          )}
          {t.citations?.map((c, i) => (
            <Source key={i} item={c} url={url + '/sources/' + i} reload={reload} />
          ))}
          {t.status === 'complete' && (
            <div className="aiActions">
              <button aria-label="Copy answer" title="Copy answer" onClick={copy}>
                <Copy />
              </button>
              {['helpful', 'unhelpful'].map((value, i) => (
                <button
                  key={value}
                  aria-label={i ? 'Not helpful' : 'Helpful'}
                  title={i ? 'Not helpful' : 'Helpful'}
                  aria-pressed={t.feedback?.value === value}
                  onClick={() => rate(value)}
                >
                  {i ? <ThumbsDown /> : <ThumbsUp />}
                </button>
              ))}
              <small role="status">{notice}</small>
            </div>
          )}
          {t.status === 'failed' && retry && (
            <button className="btn" onClick={() => retry(t)}>
              Retry
            </button>
          )}
        </div>
      )}
    </article>
  )
}
function Processing() {
  return (
    <p role="status" className="aiBusy">
      <LoaderCircle className="animate-spin" />
      Preparing a response…
    </p>
  )
}

export default function Assistant() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const id = /^[a-f0-9]{24}$/.test(params.get('id')) ? params.get('id') : ''
  const [version, bump] = useState(0),
    [pages, more] = useState(1)
  const [chat, setChat] = useState(),
    [error, warn] = useState(''),
    [request, busy] = useState(null),
    [drafts, setDrafts] = useState({})
  const dialog = useRef(),
    input = useRef(),
    feed = useRef(),
    lock = useRef(false),
    attempt = useRef()
  const draft = drafts[id] || ''
  const write = (value) => setDrafts((prev) => ({ ...prev, [id]: value }))
  const sending = request?.id === id ? request : null
  const current = chat?._id === id ? chat : null
  const turns = current?.items || [],
    last = turns.at(-1)
  const pending = last?.status === 'pending'
  const waiting = !!request || pending
  const refresh = () => bump((v) => v + 1)
  function select(next) {
    if (!id && !next) write('')
    warn('')
    more(1)
    setChat(null)
    setParams(next ? { id: next } : {})
    dialog.current.close()
    refresh()
  }
  useEffect(() => {
    if (!id) return
    let active = true
    async function load() {
      try {
        const rows = []
        for (let p = 1; p <= pages; p++) {
          const { data } = await api.get(root + '/' + id + '/messages', { params: { page: p } })
          rows.push(data.data)
          if (!data.data.more) break
        }
        if (active)
          setChat({
            ...rows[0],
            more: rows.at(-1).more,
            items: rows.reverse().flatMap((r) => r.items),
          })
      } catch (e) {
        if (active) {
          setChat(null)
          warn(message(e))
        }
      }
    }
    load()
    const timer = setInterval(load, pending ? 2500 : 45000)
    window.addEventListener('focus', load)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', load)
    }
  }, [id, version, pending, pages])
  useEffect(() => {
    const el = feed.current
    el.scrollTop = el.scrollHeight
  }, [id, last?._id, last?.status, sending])
  useEffect(() => {
    const el = input.current
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 124) + 'px'
  }, [draft])
  async function send(retry, quick) {
    const question = quick || retry?.question || draft.trim()
    if (lock.current || pending || question.length < 3) return
    if (looksSensitive(question)) return warn(secretWarning)
    let target = id
    lock.current = true
    busy({ id, question, retry: !!retry })
    warn('')
    try {
      if (!target) {
        target = (await api.post(root, {})).data.data._id
        setDrafts((prev) => ({ ...prev, '': '', [target]: question }))
        busy({ id: target, question, retry: false })
        setParams({ id: target }, { replace: true })
      }
      const requestId =
        retry?.requestId ||
        (attempt.current?.id === target && attempt.current.question === question
          ? attempt.current.requestId
          : crypto.randomUUID())
      attempt.current = { id: target, question, requestId }
      const response = await api.post(
        root + '/' + target + '/messages',
        { requestId, question },
        { timeout: 245000 },
      )
      setChat(response.data.data)
      more(1)
      if (!retry) setDrafts((prev) => ({ ...prev, [target]: '' }))
      attempt.current = null
    } catch (e) {
      warn(message(e))
    } finally {
      busy(null)
      lock.current = false
      refresh()
    }
  }
  const full = current?.status === 'full'
  return (
    <section className="aiSpace">
      <div className="aiBar">
        <button className="btn" disabled={!!sending} onClick={() => dialog.current.showModal()}>
          <History />
          History
        </button>
        <h1>{current?.title || (id ? 'Conversation' : 'New conversation')}</h1>
        <button
          className="btn"
          aria-label="New conversation"
          disabled={!!sending}
          onClick={() => select('')}
        >
          <Plus />
          <span>New chat</span>
        </button>
      </div>
      <dialog ref={dialog} aria-label="Conversation history">
        <HistoryPanel {...{ id, select, version, refresh }} close={() => dialog.current.close()} />
      </dialog>
      <div className="aiFeed" ref={feed}>
        <div className="aiColumn">
          {!turns.length && !sending && (!id || current) && (
            <div className="aiWelcome">
              <div className="aiMark">
                <Sparkles />
              </div>
              <h2>How can I help, {user.fullName.split(' ')[0]}?</h2>
              <p>Describe an IT issue. I’ll look for guidance in your company’s knowledge base.</p>
              <div>
                {suggestions.map(([Icon, label]) => (
                  <button
                    key={label}
                    onClick={() => {
                      write(label)
                      input.current.focus()
                    }}
                  >
                    <Icon />
                    {label}
                    <ArrowUpRight />
                  </button>
                ))}
              </div>
            </div>
          )}
          {id && !current && !error && !sending && <p>Loading conversation…</p>}
          {current?.more && (
            <button className="btn" onClick={() => more((p) => p + 1)}>
              Earlier messages
            </button>
          )}
          {turns.map((t) => (
            <Turn
              key={t._id}
              id={id}
              t={t}
              number={current.ticketNumber}
              retry={t === last && !waiting ? send : null}
              reload={refresh}
            />
          ))}
          {sending && !pending && (
            <>
              {!sending.retry && <div className="aiQuestion">{sending.question}</div>}
              <Processing />
            </>
          )}
        </div>
      </div>
      <div className="aiColumn aiBottom">
        {last && (!last.operation?.proposal || current.ticketNumber) && (
          <div className="aiEscalate">
            {!current.ticketNumber &&
              last.operation?.name === 'search_knowledge_base' &&
              !draft && (
                <button
                  disabled={waiting}
                  onClick={() => send(null, 'Prepare a ticket draft for this issue.')}
                >
                  Prepare AI draft
                </button>
              )}
            {current.ticketNumber ? (
              <Link to={'/tickets/' + current.ticketNumber}>
                View ticket · {current.ticketNumber}
              </Link>
            ) : (
              <Link
                to="/tickets/new"
                state={{
                  supportDraft: {
                    id,
                    owner: user.id,
                    title: current.title,
                    question: current.initialQuestion,
                  },
                }}
              >
                <Ticket />
                Manual ticket
              </Link>
            )}
          </div>
        )}
        {error && (
          <p role="alert">
            {error}{' '}
            <button
              onClick={() => {
                warn('')
                refresh()
              }}
            >
              Refresh
            </button>
          </p>
        )}
        {full ? (
          <button className="btn" onClick={() => select('')}>
            Conversation full · Start a new chat
          </button>
        ) : null}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <textarea
            ref={input}
            rows={1}
            aria-label="Ask ResolveAI"
            placeholder="Describe your IT issue…"
            value={sending && !sending.retry ? '' : draft}
            maxLength={600}
            disabled={waiting || full || !!(id && !current)}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              }
            }}
          />
          <button
            className="btn primary"
            aria-label="Send message"
            disabled={waiting || full || draft.trim().length < 3 || !!(id && !current)}
          >
            <ArrowUp />
          </button>
        </form>
        <small>
          <span>Keep passwords and codes private. Verify advice before acting.</span>
          <span>{draft.length}/600</span>
        </small>
      </div>
    </section>
  )
}
