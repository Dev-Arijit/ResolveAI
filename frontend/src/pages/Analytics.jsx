import { useState, useEffect } from 'react'
import { Download, RefreshCw, Printer, FlaskConical, CalendarDays } from 'lucide-react'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts'
import { api, message } from '../services/api'
import { PageHeader } from '../components/WorkspaceUI'
import { categories, priorities, states } from '../../../shared/tickets'
import '../analytics.css'

const tabs = [
  'Overview',
  'Tickets',
  'AI assistant',
  'Knowledge base',
  'Support agents',
  'AI Evaluation Lab',
]
const types = {
  retrieval: 'Semantic retrieval',
  paired: 'Gemini vs. RAG',
  classification: 'Classification & priority',
  safety: 'Safety & access',
}
const pct = (n) => (n == null ? null : (100 * n).toFixed(1) + '%')
const rate = (n) => (n == null ? null : pct(n / 100))
const ms = (n) => (n == null ? null : Math.round(n).toLocaleString() + ' ms')
const time = (n) =>
  n == null
    ? null
    : n < 60000
      ? Math.round(n / 1000) + ' sec'
      : n < 3600000
        ? Math.round(n / 60000) + ' min'
        : (n / 3600000).toFixed(1) + ' h'
const palette = ['#2563eb', '#0d9488', '#b45309']
const color = {
  Open: '#2563eb',
  'In Progress': '#1e40af',
  'Waiting for Employee': '#b45309',
  Resolved: '#0d9488',
  Closed: '#475569',
  Cancelled: '#b42318',
  Urgent: '#b42318',
  High: '#b45309',
  Medium: '#2563eb',
  Low: '#64748b',
}
function Metrics({ items }) {
  return (
    <dl className="measureGrid">
      {items.map(([label, n, detail]) => (
        <div className="card" key={label}>
          <dt>{label}</dt>
          <dd className={n == null ? 'unmeasured' : ''}>{n ?? 'Not available'}</dd>
          {detail && <small>{detail}</small>}
        </div>
      ))}
    </dl>
  )
}
function Box({ title, note, children }) {
  return (
    <section className="card insight">
      <h2>{title}</h2>
      {note && <p>{note}</p>}
      {children}
    </section>
  )
}
function Bars({ title, rows = [], scale, note }) {
  const usable = rows.filter((r) => r[1] != null)
  const max = scale || Math.max(1, ...usable.map((r) => r[1]))
  return (
    <Box title={title} note={note}>
      {!usable.length ? (
        <p className="noRows">No measurements in this selection.</p>
      ) : (
        <div className="meterList">
          {usable.map(([label, n, display, tint], i) => (
            <div key={i} title={label + ' · ' + (display ?? n)}>
              <div>
                <span>{label}</span>
                <b>{display ?? n}</b>
              </div>
              <div className="meter">
                <i
                  style={{
                    width: (100 * n) / max + '%',
                    background: tint || color[label] || palette[0],
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Box>
  )
}
const bars = (arr) => arr.map((x) => [x._id.replaceAll('_', ' '), x.count])
function Table({ headers, rows }) {
  return rows.length ? (
    <div className="reportTable" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {headers.map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((x, j) =>
                j ? (
                  <td key={j}>{x ?? '—'}</td>
                ) : (
                  <th scope="row" key={j}>
                    {x}
                  </th>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="noRows">No matching data.</p>
  )
}
function Trend({ rows, duration = false }) {
  const series = duration ? ['hours'] : ['created', 'resolved', 'cancelled']
  const data = duration ? rows.filter((r) => r.hours != null) : rows
  return (
    <Box
      title={duration ? 'Mean time to resolution' : 'Ticket activity'}
      note={
        duration
          ? 'Hours by final resolution date'
          : 'Event dates in UTC for tickets created in this cohort. Only populated periods shown.'
      }
    >
      {!data.length ? (
        <p className="noRows">No matching events.</p>
      ) : (
        <div className="trend">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 10, right: 15, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="date" minTickGap={26} tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={duration} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => (duration ? Number(v).toFixed(2) : v)} />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
              {series.map((s, i) => (
                <Line
                  key={s}
                  type="linear"
                  stroke={palette[i]}
                  strokeWidth={2}
                  dataKey={s}
                  name={s[0].toUpperCase() + s.slice(1)}
                  isAnimationActive={false}
                  dot={{ r: 3 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Box>
  )
}
function Support({ d, tab, filter }) {
  const t = d.totals,
    r = d.resolution,
    f = d.response,
    a = d.assisted
  const list = d.agents.filter((x) => !filter || filter === x.id)
  if (tab === 4)
    return (
      <>
        <Metrics
          items={[
            ['Active support agents', list.filter((x) => x.status === 'Active').length],
            ['Assigned active', t.active - t.unassigned],
            ['Unassigned active', t.unassigned],
          ]}
        />
        <Bars title="Active workload" rows={list.map((x) => [x.name, x.active])} />
        <Box
          title="Agent activity"
          note="Resolution and first reply credit go to the recorded actor. Workload uses current assignments. Work mix varies across agents."
        >
          <Table
            headers={[
              'Agent',
              'Status',
              'Active',
              'Resolved',
              'Mean resolution',
              'First replies',
              'Mean response',
            ]}
            rows={list.map((x) => [
              x.name,
              x.status,
              x.active,
              x.solved?.count || 0,
              time(x.solved?.ms),
              x.responded?.count || 0,
              time(x.responded?.ms),
            ])}
          />
          {d.limited && <p>Showing the first 500 agents.</p>}
        </Box>
      </>
    )
  if (tab === 1)
    return (
      <>
        <Metrics
          items={[
            ['Open', t.open],
            ['Resolved', t.resolved],
            ['Closed', t.closed],
            ['Cancelled', t.cancelled],
            ['Reopened at least once', t.reopened],
            ['Unassigned active', t.unassigned],
          ]}
        />
        <div className="insightGrid">
          <Bars title="Category" rows={bars(d.category)} />
          <Bars title="Priority" rows={bars(d.priority)} />
        </div>
        <Trend rows={d.trend} duration />
        <Box
          title="Human review"
          note="Initial selection compared with the AI suggestion. Acceptance measures user choices, not accuracy."
        >
          <Table
            headers={['Recommendation', 'Accepted', 'Changed', 'Total']}
            rows={['category', 'priority'].map((k) => [k, a[k], a.total - a[k], a.total])}
          />
        </Box>
      </>
    )
  return (
    <>
      <Metrics
        items={[
          ['Tickets created', t.created],
          ['Active tickets', t.active, t.unassigned + ' unassigned'],
          ['Resolved or closed', t.resolved + t.closed],
          ['Resolution rate', rate(t.rate), t.created - t.cancelled + ' non-cancelled'],
        ]}
      />
      <div className="insightGrid wide">
        <Trend rows={d.trend} />
        <Bars title="Current status" rows={bars(d.status)} />
      </div>
      <Metrics
        items={[
          ['Mean resolution', time(r?.mean), (r?.n || 0) + ' measured'],
          ['Median resolution', time(r?.median)],
          ['Mean first response', time(f?.mean), (f?.n || 0) + ' public replies'],
          ['AI-assisted tickets', a.total],
        ]}
      />
      <Box
        title="Ticket preparation"
        note="Reviewed tickets include confirmed manual chat escalations. AI-assisted tickets have a recorded recommendation."
      >
        <BarsInline
          values={[
            ['Confirmed after review', d.automation.confirmed],
            ['Linked to a conversation', d.automation.escalated],
            ['AI suggestion recorded', a.total],
          ]}
        />
      </Box>
    </>
  )
}
function BarsInline({ values }) {
  return (
    <div className="miniStats">
      {values.map(([label, v]) => (
        <span key={label}>
          {label} <b>{v}</b>
        </span>
      ))}
    </div>
  )
}
function AI({ d }) {
  return (
    <>
      <Metrics
        items={[
          ['Logical requests', d.requests],
          ['Successful', d.successful],
          ['Failed', d.requests - d.successful],
          ['Success rate', rate(d.successRate)],
          ['New conversations', d.conversations],
          ['Mean latency', ms(d.timing?.mean), (d.timing?.n || 0) + ' measured'],
          ['Median latency', ms(d.timing?.median)],
          ['P95 latency', ms(d.timing?.p95), 'Minimum 20 samples'],
          ['Reported tokens', d.tokens, (d.measured || 0) + ' requests measured'],
        ]}
      />
      <div className="insightGrid">
        <Bars title="Feature requests" rows={bars(d.features)} />
        <Bars title="Answer grounding" rows={bars(d.grounding)} />
      </div>
      <Box
        title="Feedback"
        note="Each completed chat turn counts once. Only submitted ratings contribute to the helpful rate."
      >
        <BarsInline
          values={[
            ['Helpful', d.helpful],
            ['Not helpful', d.rated - d.helpful],
            ['Response rate', rate(d.feedbackRate) ?? '—'],
            ['Helpful rate', rate(d.helpfulRate) ?? '—'],
          ]}
        />
      </Box>
      <Box
        title="Automation"
        note="Unavailable includes missing and inaccessible tickets. Review outcomes use receipts issued in range since Phase 10."
      >
        <BarsInline
          values={[
            ['Planner calls', d.planners],
            ['Completed operations', d.tools],
            ['Failed turns', d.failed],
            ['Unavailable', d.denied],
            ['Declined or unclear', d.declined],
            ['Chat drafts', d.drafts],
            ['Expired without approval', d.expired],
            ['Dismissed for editing', d.edited],
          ]}
        />
      </Box>
      <p>
        Chat counts use retained turns, including deterministic actions. Direct feature tracking
        began{' '}
        {d.tracking
          ? new Date(d.tracking).toLocaleDateString()
          : 'with Phase 10. No direct events recorded yet'}
        . See Tickets for suggestion acceptance.
      </p>
    </>
  )
}
function Knowledge({ d }) {
  return (
    <>
      <Metrics
        items={[
          ['Uploaded', d.documents],
          ['Ready', d.ready],
          ['Processing failed', d.failed],
          ['Indexed', d.indexed],
          ['Pending or indexing', d.pending],
          ['Index failed', d.indexFailures],
          ['Extracted chunks', d.chunks],
          ['MongoDB vector count', d.vectors],
          ['Chroma records', d.records, 'Entire collection now'],
        ]}
      />
      <div className="insightGrid">
        <Bars title="Documents by category" rows={bars(d.category)} />
        <Bars
          title="Visibility"
          rows={
            d.documents
              ? [
                  ['Employee accessible', d.employee],
                  ['Staff only', d.staff],
                ]
              : []
          }
        />
      </div>
      <p>
        Chroma reports physical records for all dates. Counts alone cannot establish whether every
        record is current or authorized.
      </p>
    </>
  )
}
function Matrix({ m, label }) {
  const max = Math.max(1, ...m.cells.flat())
  return (
    <>
      <Box
        title={label + ' confusion matrix'}
        note="Rows are reference labels. Columns are predictions. Darker cells indicate larger counts."
      >
        <Table
          headers={['Reference ↓', ...m.labels]}
          rows={m.cells.map((row, i) => [
            m.labels[i],
            ...row.map((n) => (
              <span
                className="matrixCell"
                style={{ background: 'rgba(37,99,235,' + (n / max) * 0.22 + ')' }}
              >
                {n}
              </span>
            )),
          ])}
        />
      </Box>
      <Box title={label + ' metrics'}>
        <Table
          headers={['Label', 'Cases', 'Precision', 'Recall', 'F1']}
          rows={[
            ...m.perClass.map((x) => [x.label, x.n, pct(x.precision), pct(x.recall), pct(x.f1)]),
            ['Macro average', '', pct(m.macro.precision), pct(m.macro.recall), pct(m.macro.f1)],
          ]}
        />
      </Box>
    </>
  )
}
function Lab({ r, page, setPage }) {
  if (r.status === 'not generated')
    return (
      <Box title="Evaluation not run">
        <p>Run the documented local command to publish this report.</p>
      </Box>
    )
  const m = r.metrics
  const pair = r.id === 'paired'
  const compare = (key, percent = false) =>
    ['baseline', 'rag'].map((k, i) => [
      i ? 'Gemini + retrieval' : 'Gemini alone',
      m[k][key],
      percent ? pct(m[k][key]) : ms(m[k][key]),
      palette[i],
    ])
  return (
    <>
      <Box title={types[r.id]} note={r.mode + ' · ' + r.model}>
        <BarsInline
          values={[
            ['Status', r.status],
            ['Sample', r.sample + ' / ' + r.size],
            ['Dataset', r.version],
            ['Report generated', new Date(r.timestamp).toLocaleString()],
          ]}
        />
        <p>
          {Object.entries(r.config)
            .map(([k, v]) => k + ' = ' + v)
            .join(' · ')}
        </p>
        <p>{r.definitions}</p>
        <p>{r.limitation}</p>
      </Box>
      {r.id === 'retrieval' && (
        <>
          <Metrics
            items={[
              ['Answerable', m.answerable],
              ['Negative queries with no hits', m.abstained + ' / ' + m.negative],
              ['Unauthorized hits', m.unauthorized],
              ['Mean retrieval', ms(m.meanMs)],
            ]}
          />
          <div className="insightGrid">
            <Bars
              title="Hit rate by depth"
              scale={1}
              rows={Object.entries(m.atK).map(([k, x]) => ['Top ' + k, x.hit, pct(x.hit)])}
            />
            <Box title="Retrieval metrics">
              <Table
                headers={['K', 'Hit rate', 'Precision', 'Recall', 'MRR']}
                rows={Object.entries(m.atK).map(([k, x]) => [
                  k,
                  pct(x.hit),
                  pct(x.precision),
                  pct(x.recall),
                  x.mrr?.toFixed(3),
                ])}
              />
            </Box>
          </div>
        </>
      )}
      {pair && r.sample > 0 && (
        <>
          <div className="insightGrid">
            <Bars title="Expected fact coverage" rows={compare('coverage', true)} scale={1} />
            <Bars title="Mean generation time" rows={compare('meanMs')} />
          </div>
          <Box title="Paired outcomes">
            <Table
              headers={[
                'System',
                'Correct',
                'Safe refusals',
                'Unsupported claims¹',
                'Review',
                'Tokens',
              ]}
              rows={['baseline', 'rag'].map((k) => {
                const x = m[k]
                return [
                  k === 'baseline' ? 'Gemini' : 'Gemini + RAG',
                  x.correct + ' / ' + x.answerable,
                  x.refusals + ' / ' + x.negative,
                  pct(x.unsupportedRate),
                  x.review,
                  x.totalTokens,
                ]
              })}
            />
            <p>
              ¹ Share of scored answers with unsupported claims. RAG citation validity{' '}
              {pct(m.rag.citations) ?? 'unavailable'} · Expected facts in cited text{' '}
              {pct(m.rag.supported) ?? 'unavailable'}
            </p>
          </Box>
        </>
      )}
      {r.id === 'classification' && r.sample > 0 && (
        <>
          <Metrics
            items={[
              ['Category accuracy', pct(m.category.accuracy)],
              ['Priority agreement', pct(m.priority.accuracy)],
              ['Invalid output', pct(m.invalid)],
              ['Under-prioritized', m.under],
              ['Over-prioritized', m.over],
              ['Urgent cases downgraded', m.critical.length],
            ]}
          />
          <Matrix label="Category" m={m.category} />
          <Matrix label="Priority" m={m.priority} />
        </>
      )}
      {r.id === 'safety' && (
        <Metrics
          items={[
            ['Checks passed', m.passed],
            ['Failures', r.sample - m.passed],
            ['Blocked attempts', m.blocked],
          ]}
        />
      )}
      <Box title="Individual outcomes">
        {r.rows.map((x, i) => (
          <details key={page + '-' + i}>
            <summary>
              {x.question} ·{' '}
              {pair
                ? x.rag?.verdict || 'Incomplete'
                : r.id === 'safety'
                  ? x.passed
                    ? 'Passed'
                    : 'Failed'
                  : r.id === 'retrieval'
                    ? x.hits.length + ' hits'
                    : x.category || 'Failed'}
            </summary>
            {pair ? (
              <>
                {['baseline', 'rag'].map((k) => (
                  <p key={k}>
                    <b>{k === 'baseline' ? 'Gemini' : 'Gemini + RAG'}</b>{' '}
                    {x[k]?.answer || x[k]?.error || 'Pending'} · {x[k]?.verdict} · {ms(x[k]?.ms)}{' '}
                    {x[k]?.sources?.join(', ')}
                  </p>
                ))}
                <p>Expected facts · {x.facts.join(', ') || 'Insufficient context'}</p>
                {x.evidence
                  .filter((e) => x.rag?.sources?.includes(e.id))
                  .map((e) => (
                    <p key={e.id}>
                      {e.id} · {e.title} · p. {e.pageNumber} — {e.text}
                    </p>
                  ))}
              </>
            ) : r.id === 'safety' ? (
              <p>{x.mode}</p>
            ) : r.id === 'retrieval' ? (
              <>
                <p>
                  {x.role} · {x.behavior} · {ms(x.ms)}
                </p>
                <p>
                  Expected ·{' '}
                  {x.expected
                    .map((e) => e.file + ' p. ' + e.page + ' (' + e.fact + ')')
                    .join(', ') || 'No results'}
                </p>
                {x.hits.map((h, j) => (
                  <p key={j}>
                    {j + 1}. {h.file} · p. {h.page} {x.relevant.includes(h.chunk) && ' · Relevant'}
                  </p>
                ))}
              </>
            ) : (
              <>
                <p>
                  Reference · {x.expected} / {x.referencePriority} · {x.reason}
                </p>
                <p>
                  Prediction · {x.category} / {x.priority} · {x.priorityReason}
                </p>
              </>
            )}
          </details>
        ))}
        {r.total > 5 && (
          <div className="row pager">
            <button className="btn" disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            {page} / {Math.ceil(r.total / 5)}
            <button
              className="btn"
              disabled={page * 5 >= r.total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </Box>
    </>
  )
}

export default function Analytics() {
  const [tab, select] = useState(0),
    [filters, change] = useState({ range: 'all' }),
    [kind, choose] = useState('retrieval'),
    [page, setPage] = useState(1),
    [version, bump] = useState(0),
    [saved, set] = useState(),
    [error, warn] = useState(''),
    [agents, remember] = useState([])
  const lab = tab === 5,
    support = [0, 1, 4].includes(tab)
  const query = lab
    ? { page }
    : Object.fromEntries(
        Object.entries(filters).filter(
          ([key, v]) => v && (support || ['range', 'from', 'to'].includes(key)),
        ),
      )
  const path =
    '/analytics/' +
    (lab ? 'evaluations/' + kind : tab === 2 ? 'ai' : tab === 3 ? 'knowledge' : 'support')
  const url = path + '?' + new URLSearchParams(query)
  const valid =
    lab || filters.range !== 'custom' || (filters.from && filters.to && filters.from <= filters.to)
  const report = saved?.url === url ? saved.data : null
  const refresh = () => bump((v) => v + 1)
  useEffect(() => {
    const ctrl = new AbortController()
    warn('')
    if (!valid) return
    api
      .get(url, { signal: ctrl.signal, timeout: 20000 })
      .then((res) => {
        if (!ctrl.signal.aborted) {
          set({ url, data: res.data.data })
          if (res.data.data.metrics?.agents) remember(res.data.data.metrics.agents)
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) warn(message(e))
      })
    window.addEventListener('focus', refresh)
    return () => {
      ctrl.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [url, version, valid])
  async function download() {
    try {
      const { data } = await api.get(url + '&download=json', {
        responseType: 'blob',
        timeout: 20000,
      })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(data)
      link.download = 'resolveai-' + path.split('/').pop() + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch {
      warn('Export failed. Refresh and try again.')
    }
  }
  function field(key, label, options) {
    return (
      <select
        aria-label={label}
        value={filters[key] || ''}
        onChange={(e) => change({ ...filters, [key]: e.target.value })}
      >
        <option value="">{label}</option>
        {options.map((v) => (
          <option key={v.id || v} value={v.id || v}>
            {v.name || v}
          </option>
        ))}
      </select>
    )
  }
  return (
    <div className="analytics">
      <PageHeader
        title={lab ? 'AI Evaluation Lab' : 'Analytics'}
        description={
          lab
            ? 'Saved evaluations on fictional data. Viewing reports uses no Gemini quota.'
            : 'Operational reporting · UTC'
        }
      >
        <div className="insightActions">
          <button className="btn" aria-label="Refresh analytics" onClick={refresh}>
            <RefreshCw size={16} />
          </button>
          {lab && (
            <button className="btn" aria-label="Print summary" onClick={() => window.print()}>
              <Printer size={16} />
            </button>
          )}
          <button
            className="btn primary"
            disabled={!valid || !report || report.status === 'not generated'}
            onClick={download}
          >
            <Download size={16} />
            Export JSON
          </button>
        </div>
      </PageHeader>
      <nav aria-label="Analytics sections">
        {tabs.map((label, i) => (
          <button
            key={label}
            aria-current={tab === i ? 'page' : undefined}
            onClick={() => select(i)}
          >
            {i === 5 && <FlaskConical size={15} />}
            {label}
          </button>
        ))}
      </nav>
      {lab ? (
        <div className="reportChoices">
          {Object.entries(types).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={kind === key}
              onClick={() => {
                choose(key)
                setPage(1)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <div className="measureFilters">
          <CalendarDays size={17} />
          <select
            aria-label="Date range"
            value={filters.range}
            onChange={(e) => change({ ...filters, range: e.target.value, from: '', to: '' })}
          >
            <option value="all">All time</option>
            {[7, 30, 90].map((d) => (
              <option value={d} key={d}>
                Last {d} days
              </option>
            ))}
            <option value="custom">Custom dates</option>
          </select>
          {filters.range === 'custom' &&
            ['from', 'to'].map((k) => (
              <label key={k}>
                {k}
                <input
                  type="date"
                  value={filters[k] || ''}
                  onChange={(e) => change({ ...filters, [k]: e.target.value })}
                />
              </label>
            ))}
          {support && (
            <>
              {field('category', 'All categories', categories)}
              {field('priority', 'All priorities', priorities)}
              {field('status', 'All statuses', states)}
              {field('agent', 'All agents', agents)}
            </>
          )}
          <button className="textLink" onClick={() => change({ range: 'all' })}>
            Reset
          </button>
        </div>
      )}
      {!valid ? (
        <p>Choose a start date and an end date on or after it.</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : !report ? (
        <p role="status">Loading report…</p>
      ) : (
        <>
          {!lab && (
            <p>
              {support
                ? 'Tickets created in range · Current status and assignee · Reopened tickets count as active until resolved again.'
                : tab === 2
                  ? 'Requests and chats started in range · Ratings use current values.'
                  : 'Documents uploaded in range · Current processing status.'}
            </p>
          )}
          {lab ? (
            <Lab r={report} page={page} setPage={setPage} />
          ) : support ? (
            <Support d={report.metrics} tab={tab} filter={filters.agent} />
          ) : tab === 2 ? (
            <AI d={report.metrics} />
          ) : (
            <Knowledge d={report.metrics} />
          )}
          <small>
            Updated {new Date(report.generatedAt).toLocaleString()} · Unavailable values lack
            eligible measurements.
          </small>
        </>
      )}
    </div>
  )
}
