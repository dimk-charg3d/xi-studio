import {
  useState,
  useRef,
  useCallback,
  useEffect,
  MouseEvent as ReactMouseEvent,
} from 'react'
import './SlideStudio.css'

type Theme = 'night' | 'paper' | 'tint' | 'deep' | 'sec-blue' | 'sec-green'

interface Slide {
  id: number
  theme: Theme
  topic: string
  sub: string
  body: string
  sec: string
  fan: boolean
}

interface SnippetPreset {
  id: string
  label: string
  code: string
}

interface ArchetypePreset {
  id: string
  label: string
  theme: Theme
  topic: string
  sub: string
  sec: string
  fan: boolean
  body: string
}

interface Props {
  toast: (msg: string) => void
}

const THEMES: Theme[] = ['night', 'paper', 'tint', 'deep', 'sec-blue', 'sec-green']

let _id = 1
const newSlide = (): Slide => ({
  id: _id++,
  theme: 'night',
  topic: 'SLIDE TITLE',
  sub: 'Subtitle',
  body: "{P('ключевое', 'pa', 32, 140, 200)}\n{GB('Главный вывод слайда одной строкой.')}",
  sec: '',
  fan: false,
})

export default function SlideStudio({ toast }: Props) {
  const [slides, setSlides] = useState<Slide[]>([newSlide()])
  const [activeId, setActiveId] = useState(1)
  const [snippets, setSnippets] = useState<SnippetPreset[]>([])
  const [archetypes, setArchetypes] = useState<ArchetypePreset[]>([])
  const [html, setHtml] = useState<string>('')
  const [coord, setCoord] = useState<{ x: number; y: number } | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const previewWrapRef = useRef<HTMLDivElement>(null)

  const active = slides.find(s => s.id === activeId) ?? slides[0]

  useEffect(() => {
    fetch('/api/presets')
      .then(r => r.json())
      .then((data: { snippets?: SnippetPreset[]; archetypes?: ArchetypePreset[] }) => {
        setSnippets(data.snippets ?? [])
        setArchetypes(data.archetypes ?? [])
      })
      .catch(() => { /* backend not ready yet */ })
  }, [])

  const updateSlide = useCallback((patch: Partial<Slide>) => {
    setSlides(prev => prev.map(s => s.id === activeId ? { ...s, ...patch } : s))
  }, [activeId])

  const addSlide = () => {
    const s = newSlide()
    setSlides(prev => [...prev, s])
    setActiveId(s.id)
  }

  const removeSlide = (id: number) => {
    if (slides.length <= 1) return
    const remaining = slides.filter(s => s.id !== id)
    setSlides(remaining)
    if (activeId === id) setActiveId(remaining[0].id)
  }

  const renderPreview = useCallback(async () => {
    if (!active) return
    setLoadingPreview(true)
    try {
      const r = await fetch('/api/render/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'XI Deck',
          slides: slides.map(s => ({
            theme: s.theme,
            topic: s.topic,
            sub: s.sub,
            body: s.body,
            sec: s.sec,
            fan: s.fan,
          })),
        }),
      })
      if (!r.ok) throw new Error(await r.text())
      const data = await r.json() as { html: string }
      setHtml(data.html)
    } catch (err) {
      toast(`Preview error: ${(err as Error).message}`)
    } finally {
      setLoadingPreview(false)
    }
  }, [active, slides, toast])

  const exportPdf = async () => {
    setExportLoading(true)
    try {
      const r = await fetch('/api/export/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'XI Deck',
          slides: slides.map(s => ({
            theme: s.theme,
            topic: s.topic,
            sub: s.sub,
            body: s.body,
            sec: s.sec,
            fan: s.fan,
          })),
        }),
      })
      if (!r.ok) throw new Error(await r.text())
      const blob = await r.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'xi_deck.pdf'
      a.click()
      URL.revokeObjectURL(url)
      toast('PDF exported')
    } catch (err) {
      toast(`Export error: ${(err as Error).message}`)
    } finally {
      setExportLoading(false)
    }
  }

  const insertSnippet = (code: string) => {
    if (!active) return
    updateSlide({ body: (active.body ? active.body + '\n' : '') + code })
    toast('Snippet inserted')
  }

  const applyArchetype = (arch: ArchetypePreset) => {
    if (!active) return
    updateSlide({
      theme: arch.theme,
      topic: arch.topic,
      sub: arch.sub,
      sec: arch.sec,
      fan: arch.fan,
      body: arch.body,
    })
    toast(`Archetype: ${arch.label}`)
  }

  const SLIDE_W = 1920
  const SLIDE_H = 1080

  const onMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    const wrap = previewWrapRef.current
    if (!wrap) return
    const rect = wrap.getBoundingClientRect()
    const rx = (e.clientX - rect.left) / rect.width
    const ry = (e.clientY - rect.top) / rect.height
    setCoord({
      x: Math.round(rx * SLIDE_W),
      y: Math.round(ry * SLIDE_H),
    })
  }

  const onMouseLeave = () => setCoord(null)

  const onClickPreview = (e: ReactMouseEvent<HTMLDivElement>) => {
    const wrap = previewWrapRef.current
    if (!wrap) return
    const rect = wrap.getBoundingClientRect()
    const rx = (e.clientX - rect.left) / rect.width
    const ry = (e.clientY - rect.top) / rect.height
    const x = Math.round(rx * SLIDE_W)
    const y = Math.round(ry * SLIDE_H)
    navigator.clipboard.writeText(`${x}, ${y}`)
    toast(`Copied: ${x}, ${y}`)
  }

  return (
    <div className="slide-studio">
      <aside className="slide-list xi-panel">
        <div className="xi-section-title">
          Slides
          <button className="xi-btn" style={{ marginLeft: 'auto', padding: '2px 8px' }} onClick={addSlide}>+</button>
        </div>
        {slides.map((s, i) => (
          <div
            key={s.id}
            className={`slide-item${s.id === activeId ? ' active' : ''}`}
            onClick={() => setActiveId(s.id)}
          >
            <span className="slide-idx">{String(i + 1).padStart(2, '0')}</span>
            <span className="slide-topic">{s.topic || '(обложка)'}</span>
            {slides.length > 1 && (
              <button
                className="slide-del"
                onClick={e => { e.stopPropagation(); removeSlide(s.id) }}
              >×</button>
            )}
          </div>
        ))}
      </aside>

      <div className="slide-editor-col">
        <div className="editor-topbar xi-panel">
          <span className="xi-label">Theme</span>
          {THEMES.map(t => (
            <button
              key={t}
              className={`xi-btn theme-btn theme-${t}${active?.theme === t ? ' primary' : ''}`}
              onClick={() => updateSlide({ theme: t })}
            >
              {t.toUpperCase()}
            </button>
          ))}
          <div style={{ flex: 1 }} />
          <button className="xi-btn primary" onClick={renderPreview} disabled={loadingPreview}>
            {loadingPreview ? '◌ RENDERING…' : '▶ PREVIEW'}
          </button>
          <button className="xi-btn" onClick={exportPdf} disabled={exportLoading}>
            {exportLoading ? '…' : '⤓ PDF'}
          </button>
        </div>

        {active && (
          <div className="slide-fields">
            <div className="field-row">
              <div className="field-col">
                <label className="xi-label">Topic</label>
                <input
                  className="xi-input"
                  value={active.topic}
                  onChange={e => updateSlide({ topic: e.target.value })}
                />
              </div>
              <div className="field-col">
                <label className="xi-label">Sub</label>
                <input
                  className="xi-input"
                  value={active.sub}
                  onChange={e => updateSlide({ sub: e.target.value })}
                />
              </div>
              <div className="field-col field-narrow">
                <label className="xi-label">Sec</label>
                <input
                  className="xi-input"
                  value={active.sec}
                  onChange={e => updateSlide({ sec: e.target.value })}
                />
              </div>
              <div className="field-col field-narrow fan-toggle">
                <label className="xi-label">Fan</label>
                <input
                  type="checkbox"
                  checked={active.fan}
                  onChange={e => updateSlide({ fan: e.target.checked })}
                />
              </div>
            </div>
            <div className="field-row body-row">
              <div className="field-col">
                <label className="xi-label">Body (Python DSL · Ctrl+Enter = Preview)</label>
                <textarea
                  className="xi-textarea body-textarea"
                  value={active.body}
                  onChange={e => updateSlide({ body: e.target.value })}
                  onKeyDown={e => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault()
                      renderPreview()
                    }
                  }}
                  spellCheck={false}
                />
              </div>
            </div>
          </div>
        )}

        <div className="presets-panel xi-panel">
          <div className="xi-section-title">Archetypes & Primitives</div>
          <div className="presets-list">
            {archetypes.length === 0 && snippets.length === 0 ? (
              <span className="xi-label" style={{ padding: '8px' }}>Backend not connected</span>
            ) : (
              <>
                {archetypes.map(a => (
                  <button key={a.id} className="preset-btn" onClick={() => applyArchetype(a)}>
                    <span className="preset-kind archetype">A</span>
                    {a.label}
                  </button>
                ))}
                {snippets.map(p => (
                  <button key={p.id} className="preset-btn" onClick={() => insertSnippet(p.code)}>
                    <span className="preset-kind primitive">P</span>
                    {p.label}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="slide-preview-col">
        <div
          className="preview-wrapper"
          ref={previewWrapRef}
          onMouseMove={onMouseMove}
          onMouseLeave={onMouseLeave}
          onClick={onClickPreview}
        >
          {coord && (
            <div className="coord-overlay">{coord.x}, {coord.y}</div>
          )}
          {html ? (
            <iframe
              ref={iframeRef}
              className="slide-iframe"
              srcDoc={html}
              title="slide-preview"
              sandbox="allow-scripts"
            />
          ) : (
            <div className="preview-placeholder xi-label">
              Click ▶ PREVIEW to render (1920×1080)
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
