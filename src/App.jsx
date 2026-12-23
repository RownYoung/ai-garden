import { useEffect, useState } from 'react'
import {
  Sprout,
  Search,
  NotebookPen,
  Boxes,
  ExternalLink,
  SquareCode,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react'
import './App.css'

const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'note', label: '笔记' },
  { key: 'demo', label: '示例' },
]

const TYPE_TEXT = { note: '笔记', demo: '示例' }

function formatDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
}

function App() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState('all')
  const [keyword, setKeyword] = useState('')

  useEffect(() => {
    let alive = true

    fetch('/api/v1/items')
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data) => {
        if (!alive) return
        if (Array.isArray(data.items)) {
          setItems(data.items)
        }
      })
      .catch(() => {
        // 接口未就绪或离线时，继续使用本地缓存/示例数据
        if (alive) setFailed(true)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })

    return () => {
      alive = false
    }
  }, [])

  const counts = {
    all: items.length,
    note: items.filter((it) => it.type === 'note').length,
    demo: items.filter((it) => it.type === 'demo').length,
  }

  const kw = keyword.trim().toLowerCase()
  const visible = items.filter((it) => {
    if (filter !== 'all' && it.type !== filter) return false
    if (!kw) return true
    const haystack = [it.title, it.summary, it.content_md, ...(it.tags || [])]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return haystack.includes(kw)
  })

  return (
    <div className="page">
      <header className="masthead">
        <div className="brand">
          <span className="brand-mark">
            <Sprout size={20} strokeWidth={2.2} />
          </span>
          <div>
            <h1>AI Garden</h1>
            <p className="brand-sub">Agent 自动浇灌的笔记与示例花园</p>
          </div>
        </div>
        <div className="counts">
          <span>
            <strong>{counts.all}</strong> 条目
          </span>
          <span>
            <strong>{counts.note}</strong> 笔记
          </span>
          <span>
            <strong>{counts.demo}</strong> 示例
          </span>
        </div>
      </header>

      {failed && (
        <div className="banner">
          <TriangleAlert size={16} />
          <span>接口暂时不可用，当前展示的是本地数据。</span>
        </div>
      )}

      <div className="toolbar">
        <div className="segments" role="tablist" aria-label="按类型筛选">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              className={filter === f.key ? 'segment active' : 'segment'}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <em>{counts[f.key]}</em>
            </button>
          ))}
        </div>

        <label className="search">
          <Search size={16} />
          <input
            type="search"
            value={keyword}
            placeholder="搜索标题、摘要或标签"
            onChange={(e) => setKeyword(e.target.value)}
          />
        </label>

        <button type="button" className="icon-btn" onClick={() => window.location.reload()}>
          <RefreshCw size={16} />
          <span>刷新</span>
        </button>
      </div>

      {loading ? (
        <div className="grid">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card skeleton" aria-hidden="true" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="empty">
          <Sprout size={26} />
          <h2>{items.length === 0 ? '花园里还没有东西' : '没有匹配的条目'}</h2>
          <p>
            {items.length === 0
              ? '通过 POST /api/v1/items 让 Agent 写入第一条笔记。'
              : '换个关键词或切回「全部」看看。'}
          </p>
        </div>
      ) : (
        <div className="grid">
          {visible.map((it) => {
            const Icon = it.type === 'demo' ? Boxes : NotebookPen
            const demoUrl = it.meta?.demo_url
            const repoUrl = it.meta?.repo_url
            return (
              <article key={it.id || it.slug} className={`card ${it.type}`}>
                <div className="card-top">
                  <span className={`badge ${it.type}`}>
                    <Icon size={13} />
                    {TYPE_TEXT[it.type] || it.type}
                  </span>
                  <span className="version">v{it.version}</span>
                </div>

                <h2 className="title">{it.title}</h2>
                <p className="summary">{it.summary || it.content_md || '暂无摘要'}</p>

                {it.tags?.length > 0 && (
                  <ul className="tags">
                    {it.tags.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                )}

                <div className="card-foot">
                  <span className="meta">
                    {it.agent_name || it.source} · {formatDate(it.updated_at)}
                  </span>
                  <div className="links">
                    {demoUrl && (
                      <a href={demoUrl} target="_blank" rel="noreferrer">
                        <ExternalLink size={14} /> 演示
                      </a>
                    )}
                    {repoUrl && (
                      <a href={repoUrl} target="_blank" rel="noreferrer">
                        <SquareCode size={14} /> 源码
                      </a>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <footer className="foot">
        <span>GET /api/v1/items</span>
        <span className="dot">·</span>
        <span>{items.length} 条 published</span>
      </footer>
    </div>
  )
}

export default App
