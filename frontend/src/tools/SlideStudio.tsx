import {
  useState,
  useRef,
  useCallback,
  useEffect,
  MouseEvent as ReactMouseEvent,
} from 'react'
import './SlideStudio.css'

type Theme = 'night' | 'paper' | 'tint' | 'deep' | 'sec-blue' | 'sec-green'

type ToolId =
  | 'cursor'
  | 'P'
  | 'T'
  | 'C'
  | 'N'
  | 'ARROWS'
  | 'VDIM'
  | 'RINGS'
  | 'BARS'
  | 'LINE_CHART'
  | 'TIMELINE'
  | 'TABLE'
  | 'IMG'
  | 'GLYPH'
  | 'HLINE'
  | 'GB'
  | 'SRC'
  | 'NOISE'

interface ToolDef {
  id: ToolId
  icon: string
  label: string
  hotkey: string
  hint: string
}

const TOOLS: ToolDef[] = [
  { id: 'cursor',     icon: '⌖', label: 'Курсор',      hotkey: 'V', hint: 'Клик по холсту копирует (x, y)' },
  { id: 'P',          icon: '▬', label: 'Плашка P',    hotkey: 'P', hint: 'Клик ставит плашку в (x, y)' },
  { id: 'T',          icon: 'T', label: 'Текст T',     hotkey: 'T', hint: 'Клик ставит заголовок в (x, y)' },
  { id: 'C',          icon: '▢', label: 'Карточка C',  hotkey: 'C', hint: 'Клик ставит карточку в (x, y)' },
  { id: 'N',          icon: '①', label: 'Номер N',     hotkey: 'N', hint: 'Клик ставит маркер номера в (x, y)' },
  { id: 'ARROWS',     icon: '↳', label: 'Шина',        hotkey: 'A', hint: '2 клика: начало → конец ортогональной шины' },
  { id: 'VDIM',       icon: '↕', label: 'Размер',      hotkey: 'D', hint: 'Клик ставит размерную линию в (x, y)' },
  { id: 'HLINE',      icon: '—', label: 'Линия',       hotkey: 'H', hint: 'Клик ставит горизонтальную линию на y' },
  { id: 'RINGS',      icon: '◎', label: 'Кольца',      hotkey: 'R', hint: 'Клик ставит кольца-доли в (x, y)' },
  { id: 'BARS',       icon: '▊', label: 'Бары',        hotkey: 'B', hint: 'Клик ставит спектр-бары на y' },
  { id: 'LINE_CHART', icon: '📈', label: 'График',     hotkey: 'L', hint: 'Клик ставит линейный график в (x, y)' },
  { id: 'TIMELINE',   icon: '⊶', label: 'Таймлайн',    hotkey: 'M', hint: 'Клик ставит таймлайн на y' },
  { id: 'TABLE',      icon: '⊞', label: 'Таблица',     hotkey: 'G', hint: 'Клик ставит таблицу в (x, y)' },
  { id: 'IMG',        icon: '▣', label: 'Картинка',    hotkey: 'I', hint: 'Клик ставит IMG(...) в (x, y)' },
  { id: 'GLYPH',      icon: '◈', label: 'Глиф',        hotkey: 'Y', hint: 'Клик ставит векторный GLYPH в (x, y)' },
  { id: 'GB',         icon: '▄', label: 'Вывод GB',    hotkey: 'S', hint: 'Добавляет нижний вывод GB(...)' },
  { id: 'SRC',        icon: '§', label: 'Источник',    hotkey: 'Q', hint: 'Добавляет подпись SRC(...)' },
  { id: 'NOISE',      icon: '░', label: 'Пыльца',      hotkey: 'X', hint: 'Добавляет фоновый шум NOISE(...)' },
]

interface Slide {
  id: number
  theme: Theme
  topic: string
  sub: string
  body: string
  sec: string
  fan: boolean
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

function parseLayerLabel(line: string): { tag: string; summary: string } {
  const m = line.match(/^\{([A-Z_]+)\((.*)\)\}$/)
  if (!m) return { tag: 'RAW', summary: line.slice(0, 32) }
  return { tag: m[1], summary: m[2].slice(0, 30) }
}

export default function SlideStudio({ toast }: Props) {
  const [slides, setSlides] = useState<Slide[]>(() => [newSlide()])
  const [activeId, setActiveId] = useState<number>(() => slides[0].id)
  const [archetypes, setArchetypes] = useState<ArchetypePreset[]>([])
  const [html, setHtml] = useState<string>('')
  const [coord, setCoord] = useState<{ x: number; y: number } | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const [autoPreview, setAutoPreview] = useState(true)
  const [inspectorTab, setInspectorTab] = useState<'layers' | 'code' | 'archetypes'>('layers')

  // Photoshop-like active tool & options
  const [tool, setTool] = useState<ToolId>('cursor')
  const [optText, setOptText] = useState('ключевое')
  const [optStyle, setOptStyle] = useState<'pa' | 'pk' | 'pw' | 'po'>('pa')
  const [optSize, setOptSize] = useState(32)
  const [optNum, setOptNum] = useState(1)
  const [optImgPath, setOptImgPath] = useState('assets/earth.png')
  const [arrowStart, setArrowStart] = useState<{ x: number; y: number } | null>(null)

  const previewColRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [stageScale, setStageScale] = useState(0.5)

  const active = slides.find(s => s.id === activeId) ?? slides[0]

  useEffect(() => {
    if (active && active.id !== activeId) {
      setActiveId(active.id)
    }
  }, [active, activeId])
  const activeToolDef = TOOLS.find(t => t.id === tool) ?? TOOLS[0]

  useEffect(() => {
    fetch('/api/presets')
      .then(r => r.json())
      .then((data: { archetypes?: ArchetypePreset[] }) => {
        setArchetypes(data.archetypes ?? [])
      })
      .catch(() => {})
  }, [])

  // ResizeObserver for crisp 1920x1080 scaling
  useEffect(() => {
    const el = previewColRef.current
    if (!el) return
    const updateScale = () => {
      const w = el.clientWidth - 24
      const h = el.clientHeight - 44
      if (w > 0 && h > 0) {
        setStageScale(Math.min(w / 1920, h / 1080))
      }
    }
    updateScale()
    const ro = new ResizeObserver(updateScale)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Hotkeys for tools when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const key = e.key.toUpperCase()
      const found = TOOLS.find(t => t.hotkey === key)
      if (found) {
        e.preventDefault()
        setTool(found.id)
        setArrowStart(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const updateSlide = useCallback((patch: Partial<Slide>) => {
    const targetId = active?.id ?? activeId
    setSlides(prev => prev.map(s => s.id === targetId ? { ...s, ...patch } : s))
  }, [active?.id, activeId])

  const addSlide = () => {
    const s = newSlide()
    setSlides(prev => [...prev, s])
    setActiveId(s.id)
  }

  const duplicateSlide = (s: Slide) => {
    const copy: Slide = { ...s, id: _id++, topic: s.topic ? `${s.topic} (копия)` : '' }
    setSlides(prev => [...prev, copy])
    setActiveId(copy.id)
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
      const idx = slides.findIndex(s => s.id === active.id)
      const slideNo = active.topic ? String((idx >= 0 ? idx : 0) + 1).padStart(2, '0') : undefined
      const r = await fetch('/api/render/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'XI Deck',
          slides: [{
            theme: active.theme,
            topic: active.topic,
            sub: active.sub,
            body: active.body,
            sec: active.sec,
            fan: active.fan,
            no: slideNo,
          }],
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

  // Auto-preview debounce
  useEffect(() => {
    if (!autoPreview) return
    const timer = setTimeout(() => {
      renderPreview()
    }, 350)
    return () => clearTimeout(timer)
  }, [autoPreview, slides, renderPreview])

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

  const appendLine = (line: string) => {
    if (!active) return
    const next = active.body.trim() ? `${active.body.trim()}\n${line}` : line
    updateSlide({ body: next })
  }

  const buildToolSnippet = (t: ToolId, x: number, y: number): string | null => {
    const safeText = optText.replace(/'/g, "\\'") || 'элемент'
    const baseTheme = active.theme.startsWith('sec-') ? 'paper' : active.theme
    switch (t) {
      case 'P':
        return `{P('${safeText}', '${optStyle}', ${optSize}, ${x}, ${y})}`
      case 'T':
        return `{T(${x}, ${y}, '${safeText}', ${optSize}, cls='w')}`
      case 'C':
        return `{C(${y}, '${safeText}', ${optSize})}`
      case 'N': {
        const n = optNum
        setOptNum(v => v + 1)
        return `{N(${x}, ${y}, ${n})}`
      }
      case 'ARROWS': {
        if (!arrowStart) {
          setArrowStart({ x, y })
          toast(`Старт шины: (${x}, ${y}) — кликни конечную точку`)
          return null
        }
        const sx = arrowStart.x
        const sy = arrowStart.y
        setArrowStart(null)
        return `{ARROWS(['M${sx} ${sy} H${x} V${y}'], ACC)}`
      }
      case 'VDIM':
        return `{VDIM(${x}, ${y}, ${Math.min(1000, y + 360)}, '×10', ACC, lx=${x + 25}, ly=${y + 160})}`
      case 'HLINE':
        return `{HLINE(140, ${y}, 1640, 0.25)}`
      case 'RINGS':
        return `{RINGS()}`
      case 'BARS':
        return `{BARS([('A', [25]), ('B', [65]), ('C', [92])], y=${y}, h=380, theme='${baseTheme}', hi=2)}`
      case 'LINE_CHART':
        return `{LINE_CHART([([10, 28, 62, 120], 'main'), ([8, 12, 16, 22], 'ref')], ['Q1', 'Q2', 'Q3', 'Q4'], x=${x}, y=${y}, w=900, h=420, vmax=140, theme='${baseTheme}')}`
      case 'TIMELINE':
        return `{TIMELINE(['Поиск', 'Патч', 'Тест'], [[(4, True)], [(12, True)], [(22, False)]], 1, y0=${y}, theme='${baseTheme}', tag='фокус')}`
      case 'TABLE':
        return `{TABLE(['Мы', 'База', 'Цель'], [('Скорость', ['да', 'нет', 'да']), ('Точность', ['да', 'нет', '96%'])], y0=${y}, theme='${baseTheme}')}`
      case 'IMG':
        return `{IMG('${optImgPath}', ${x}, ${y}, 420, 420, 'opacity:.9')}`
      case 'GLYPH':
        return `{GLYPH('M 10 80 L 50 15 L 90 80 Z', ${x}, ${y}, 96, 'fill', ACC)}`
      case 'GB':
        return `{GB('${safeText}')}`
      case 'SRC':
        return `{SRC('Источник: ${safeText}, 2026', 965)}`
      case 'NOISE':
        return `{NOISE(1800)}`
      default:
        return null
    }
  }

  const getCanvasCoords = (e: ReactMouseEvent<HTMLDivElement>) => {
    const stage = stageRef.current
    if (!stage) return { x: 140, y: 200 }
    const rect = stage.getBoundingClientRect()
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    return {
      x: Math.round(rx * 1920),
      y: Math.round(ry * 1080),
    }
  }

  const onMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    setCoord(getCanvasCoords(e))
  }

  const onClickCanvas = (e: ReactMouseEvent<HTMLDivElement>) => {
    const { x, y } = getCanvasCoords(e)
    if (tool === 'cursor') {
      navigator.clipboard.writeText(`${x}, ${y}`)
      toast(`Copied: ${x}, ${y}`)
      return
    }
    const line = buildToolSnippet(tool, x, y)
    if (line) {
      appendLine(line)
      toast(`+ ${tool} @ (${x}, ${y})`)
    }
  }

  const quickPlaceTool = (t: ToolId) => {
    setArrowStart(null)
    // Immediate tools OR second click on already-active placement tool -> insert right away
    if (t === 'GB' || t === 'SRC' || t === 'NOISE' || (tool === t && t !== 'cursor' && t !== 'ARROWS')) {
      const offsetY = 200 + (bodyLines.length % 7) * 90
      const line = buildToolSnippet(t, 180, offsetY)
      if (line) {
        appendLine(line)
        toast(`+ ${t} @ (180, ${offsetY})`)
      }
      setTool(t)
      return
    }
    setTool(t)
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

  // Layers manipulation
  const bodyLines = (active?.body || '').split('\n').filter(l => l.trim().length > 0)

  const updateLines = (next: string[]) => {
    updateSlide({ body: next.join('\n') })
  }

  const moveLayer = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= bodyLines.length) return
    const next = [...bodyLines]
    const [item] = next.splice(idx, 1)
    next.splice(target, 0, item)
    updateLines(next)
  }

  const duplicateLayer = (idx: number) => {
    const next = [...bodyLines]
    next.splice(idx + 1, 0, next[idx])
    updateLines(next)
  }

  const deleteLayer = (idx: number) => {
    updateLines(bodyLines.filter((_, i) => i !== idx))
  }

  return (
    <div className="slide-studio">
      {/* ── Top Photoshop-like Options Bar ── */}
      <div className="studio-options-bar xi-panel">
        <div className="opt-group">
          <span className="xi-label">Тема</span>
          {THEMES.map(t => (
            <button
              key={t}
              className={`xi-btn theme-btn theme-${t}${active?.theme === t ? ' primary' : ''}`}
              onClick={() => updateSlide({ theme: t })}
            >
              {t.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="opt-sep" />

        {active && (
          <div className="opt-group">
            <label className="xi-label">Topic</label>
            <input
              className="xi-input opt-input-md"
              value={active.topic}
              onChange={e => updateSlide({ topic: e.target.value })}
            />
            <label className="xi-label">Sub</label>
            <input
              className="xi-input opt-input-sm"
              value={active.sub}
              onChange={e => updateSlide({ sub: e.target.value })}
            />
            <label className="xi-label">Fan</label>
            <input
              type="checkbox"
              checked={active.fan}
              onChange={e => updateSlide({ fan: e.target.checked })}
            />
          </div>
        )}

        <div className="opt-sep" />

        {/* Active Tool Options */}
        <div className="opt-group">
          <span className="xi-label opt-tool-badge">{activeToolDef.icon} {activeToolDef.label}</span>
          {(tool === 'P' || tool === 'T' || tool === 'C' || tool === 'GB' || tool === 'SRC') && (
            <input
              className="xi-input opt-input-md"
              value={optText}
              onChange={e => setOptText(e.target.value)}
              placeholder="Текст..."
            />
          )}
          {tool === 'P' && (
            <select
              className="xi-input opt-select"
              value={optStyle}
              onChange={e => setOptStyle(e.target.value as 'pa' | 'pk' | 'pw' | 'po')}
            >
              <option value="pa">pa (акцент)</option>
              <option value="pk">pk (чёрная)</option>
              <option value="pw">pw (белая)</option>
              <option value="po">po (обводка)</option>
            </select>
          )}
          {(tool === 'P' || tool === 'T') && (
            <select
              className="xi-input opt-select"
              value={optSize}
              onChange={e => setOptSize(+e.target.value)}
            >
              {[24, 28, 32, 40, 48, 64, 84, 132].map(sz => (
                <option key={sz} value={sz}>{sz}px</option>
              ))}
            </select>
          )}
          {tool === 'N' && (
            <input
              type="number"
              className="xi-input opt-input-xs"
              value={optNum}
              min={1}
              max={99}
              onChange={e => setOptNum(+e.target.value || 1)}
            />
          )}
          {tool === 'IMG' && (
            <input
              className="xi-input opt-input-md"
              value={optImgPath}
              onChange={e => setOptImgPath(e.target.value)}
              placeholder="assets/..."
            />
          )}
          {tool !== 'cursor' && tool !== 'ARROWS' && (
            <button
              className="xi-btn"
              onClick={() => {
                const line = buildToolSnippet(tool, 200, 300)
                if (line) { appendLine(line); toast(`+ ${tool}`) }
              }}
              title="Вставить элемент сразу без клика по холсту"
            >
              + ВСТАВИТЬ
            </button>
          )}
        </div>

        <div style={{ flex: 1 }} />

        <div className="opt-group">
          <button
            className={`xi-btn${autoPreview ? ' primary' : ''}`}
            onClick={() => setAutoPreview(v => !v)}
            title="Автоматический рендер при правках"
          >
            AUTO
          </button>
          <button className="xi-btn primary" onClick={renderPreview} disabled={loadingPreview}>
            {loadingPreview ? '◌' : '▶'} PREVIEW
          </button>
          <button className="xi-btn" onClick={exportPdf} disabled={exportLoading}>
            {exportLoading ? '…' : '⤓ PDF'}
          </button>
        </div>
      </div>

      {/* ── Main Workspace: Left Dock + Canvas + Right Inspector ── */}
      <div className="studio-workspace">
        {/* Left Vertical Tool Dock */}
        <aside className="tool-dock xi-panel">
          {TOOLS.map(t => (
            <button
              key={t.id}
              className={`dock-btn${tool === t.id ? ' active' : ''}`}
              onClick={() => quickPlaceTool(t.id)}
              title={`${t.label} [${t.hotkey}] — ${t.hint}`}
            >
              <span className="dock-icon">{t.icon}</span>
              <span className="dock-key">{t.hotkey}</span>
            </button>
          ))}
        </aside>

        {/* Center 1920x1080 Canvas */}
        <div className="slide-preview-col" ref={previewColRef}>
          <div className={`canvas-statusbar${tool !== 'cursor' ? ' tool-armed' : ''}`}>
            <span className="xi-label">
              {arrowStart
                ? `ARROWS: старт (${arrowStart.x}, ${arrowStart.y}) → кликни конечную точку на слайде`
                : tool !== 'cursor'
                  ? `АКТИВЕН [${activeToolDef.label.toUpperCase()}]: кликни по слайду чтобы поставить (или нажми иконку ещё раз)`
                  : `${activeToolDef.label.toUpperCase()} — ${activeToolDef.hint}`}
            </span>
            <span className="xi-label coord-readout">
              {coord ? `X:${coord.x}  Y:${coord.y}` : '1920 × 1080'}
            </span>
          </div>

          <div className="canvas-viewport">
            <div
              ref={stageRef}
              className="canvas-stage"
              style={{
                width: Math.round(1920 * stageScale),
                height: Math.round(1080 * stageScale),
              }}
              onMouseMove={onMouseMove}
              onMouseLeave={() => setCoord(null)}
              onClick={onClickCanvas}
            >
              {html ? (
                <>
                  <iframe
                    className="slide-iframe"
                    srcDoc={html}
                    title="slide-preview"
                    sandbox="allow-scripts"
                    style={{ transform: `scale(${stageScale})` }}
                  />
                  <div className="canvas-click-shield" />
                </>
              ) : (
                <div className="preview-placeholder xi-label">
                  Нажмите ▶ PREVIEW или выберите инструмент слева и кликните по холсту
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Inspector: Slides + Layers / Code / Archetypes */}
        <aside className="studio-inspector xi-panel">
          <div className="inspector-slides">
            <div className="xi-section-title">
              Slides ({slides.length})
              <button className="xi-btn" style={{ marginLeft: 'auto', padding: '2px 8px' }} onClick={addSlide}>+</button>
            </div>
            <div className="slides-scroll">
              {slides.map((s, i) => (
                <div
                  key={s.id}
                  className={`slide-item${s.id === activeId ? ' active' : ''}`}
                  onClick={() => setActiveId(s.id)}
                >
                  <span className="slide-idx">{String(i + 1).padStart(2, '0')}</span>
                  <span className="slide-topic">{s.topic || '(обложка)'}</span>
                  <button
                    className="layer-act"
                    title="Дублировать"
                    onClick={e => { e.stopPropagation(); duplicateSlide(s) }}
                  >⧉</button>
                  {slides.length > 1 && (
                    <button
                      className="slide-del"
                      title="Удалить"
                      onClick={e => { e.stopPropagation(); removeSlide(s.id) }}
                    >×</button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Inspector Tabs */}
          <div className="inspector-tabs">
            <button
              className={`insp-tab${inspectorTab === 'layers' ? ' active' : ''}`}
              onClick={() => setInspectorTab('layers')}
            >
              СЛОИ ({bodyLines.length})
            </button>
            <button
              className={`insp-tab${inspectorTab === 'code' ? ' active' : ''}`}
              onClick={() => setInspectorTab('code')}
            >
              DSL КОД
            </button>
            <button
              className={`insp-tab${inspectorTab === 'archetypes' ? ' active' : ''}`}
              onClick={() => setInspectorTab('archetypes')}
            >
              АРХЕТИПЫ
            </button>
          </div>

          <div className="inspector-body">
            {inspectorTab === 'layers' && (
              <div className="layers-list">
                {bodyLines.length === 0 ? (
                  <div className="xi-label" style={{ padding: 12 }}>
                    Нет элементов. Выбери инструмент слева и кликни по холсту.
                  </div>
                ) : (
                  bodyLines.map((line, idx) => {
                    const { tag, summary } = parseLayerLabel(line)
                    return (
                      <div key={idx} className="layer-row">
                        <span className="layer-tag">{tag}</span>
                        <span className="layer-summary" title={line}>{summary}</span>
                        <button className="layer-act" onClick={() => moveLayer(idx, -1)} title="Вверх">▲</button>
                        <button className="layer-act" onClick={() => moveLayer(idx, 1)} title="Вниз">▼</button>
                        <button className="layer-act" onClick={() => duplicateLayer(idx)} title="Дублировать">⧉</button>
                        <button className="layer-act del" onClick={() => deleteLayer(idx)} title="Удалить">×</button>
                      </div>
                    )
                  })
                )}
              </div>
            )}

            {inspectorTab === 'code' && active && (
              <textarea
                className="xi-textarea code-full"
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
            )}

            {inspectorTab === 'archetypes' && (
              <div className="archetypes-list">
                {archetypes.map(a => (
                  <button key={a.id} className="arch-card" onClick={() => applyArchetype(a)}>
                    <span className="arch-badge">{a.theme.toUpperCase()}</span>
                    <span className="arch-title">{a.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
