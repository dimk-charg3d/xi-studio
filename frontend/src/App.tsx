import { useEffect, useMemo, useRef, useState } from 'react'

type Tool = 'select' | 'P' | 'T' | 'IMG' | 'ARROWS' | 'N'
type El = { id: string; type: Exclude<Tool, 'select'>; text: string; x: number; y: number; size: number; style: string; w: number; h: number }
type Bg = { enabled: boolean; kind: string; intensity: number; opacity: number; seed: number; color: 'accent' | 'fg' }
type Slide = { id: string; title: string; sub: string; theme: 'night' | 'paper'; sec: string; fan: boolean; elements: El[]; bg: Bg }
type Deck = { title: string; settings: Record<string, string>; slides: Slide[] }

const q = (s: string) => JSON.stringify(s)
const uid = () => Math.random().toString(36).slice(2, 9)

const DEFAULT_SETTINGS: Record<string, string> = {
  accent: '#8B9CFF', accent_d: '#4B55D6', ink: '#0A0A10', paper: '#F4F5F1',
  night: '#07080D', deep: '#15183D', fg_n: '#ECECF2',
}
const bg0 = (): Bg => ({ enabled: false, kind: 'none', intensity: 0.5, opacity: 1, seed: 7, color: 'accent' })

function newEl(type: El['type'], x: number, y: number): El {
  const base: El = { id: uid(), type, text: '', x, y, size: 32, style: 'pa', w: 420, h: 260 }
  if (type === 'P') return { ...base, text: 'ключевое', size: 32 }
  if (type === 'T') return { ...base, text: 'Главный тезис', size: 56 }
  if (type === 'IMG') return { ...base, text: 'assets/earth.png', w: 480, h: 300 }
  if (type === 'ARROWS') return { ...base, text: 'M 200 500 H 800', w: 700, h: 2 }
  return { ...base, text: '1', size: 24, w: 46, h: 46 }
}

function newSlide(n: number): Slide {
  return {
    id: uid(), title: `Слайд ${n}`, sub: 'подзаголовок', theme: n % 2 ? 'night' : 'paper',
    sec: '', fan: false, bg: bg0(),
    elements: [newEl('P', 140, 200), newEl('T', 140, 320)],
  }
}

function defaultDeck(): Deck {
  return { title: 'Новая колода', settings: { ...DEFAULT_SETTINGS }, slides: [newSlide(1)] }
}

function loadDeck(): Deck {
  try {
    const raw = localStorage.getItem('xi-studio-v2')
    if (raw) {
      const d = JSON.parse(raw) as Deck
      if (d?.slides?.length) {
        d.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) }
        d.slides = d.slides.map(s => ({ ...s, bg: { ...bg0(), ...(s.bg || {}) }, elements: s.elements || [] }))
        return d
      }
    }
  } catch { /* ignore */ }
  return defaultDeck()
}

function elToDsl(e: El): string {
  if (e.type === 'P') return `{P(${q(e.text)}, '${e.style}', ${e.size}, ${e.x}, ${e.y})}`
  if (e.type === 'T') return `{T(${e.x}, ${e.y}, ${q(e.text)}, ${e.size}, cls="w")}`
  if (e.type === 'IMG') return `{IMG(${q(e.text)}, ${e.x}, ${e.y}, w=${e.w}, h=${e.h})}`
  if (e.type === 'ARROWS') return `{ARROWS([${q(e.text)}], col=ACC)}`
  return `{N(${e.x}, ${e.y}, ${q(e.text)})}`
}

function bodyOf(s: Slide): string {
  return s.elements.map(elToDsl).join('\n')
}

function elBox(e: El) {
  if (e.type === 'IMG') return { w: e.w, h: e.h }
  if (e.type === 'N') return { w: 46, h: 46 }
  if (e.type === 'ARROWS') return { w: Math.max(80, e.w), h: 4 }
  return { w: Math.max(90, e.text.length * e.size * 0.62), h: Math.max(28, e.size * 1.35) }
}

const TEXTURES: [string, string][] = [
  ['none', 'НЕТ'], ['noise', 'ШУМ'], ['halftone', 'ПОЛУТОН'],
  ['waves', 'ВОЛНЫ'], ['orbit', 'ОРБИТЫ'], ['wash', 'ЗАЛИВКА'],
]
const PARTICLES: [string, string][] = [
  ['particles', 'ЧАСТИЦЫ'], ['stars', 'ЗВЁЗДЫ'], ['twinkle', 'МЕРЦАНИЕ'],
]
const isParticle = (k: string) => PARTICLES.some(([v]) => v === k)

const TOOLS: [Tool, string, string][] = [
  ['select', '⌖', 'ВЫБРАТЬ'], ['P', '▬', 'ПЛАШКА'], ['T', 'T', 'ТЕКСТ'],
  ['IMG', '▣', 'КАРТИНКА'], ['ARROWS', '→', 'СТРЕЛКА'], ['N', '1', 'НОМЕР'],
]
const SIZES: [number, string][] = [[24, 'S'], [40, 'M'], [64, 'L'], [120, 'XL'], [200, 'XXL']]
const PALETTE: [string, string, string][] = [
  ['СИНИЙ', '#8B9CFF', '#4B55D6'],
  ['ЗЕЛЁНЫЙ', '#7FE0B5', '#1E8E5A'],
  ['ЯНТАРЬ', '#E8A33D', '#B26F1B'],
  ['БЕЛЫЙ', '#ECECF2', '#9A9AA6'],
  ['ЧЁРНЫЙ', '#0A0A10', '#3A3A44'],
]

const TOOL_HINT: Record<Tool, string> = {
  select: 'Клик по элементу — выбрать. Перетащить — двигать. Двойной клик — редактировать текст справа.',
  P: 'Клик по слайду поставит плашку. Текст и стиль — в панели справа.',
  T: 'Клик по слайду поставит крупный текст.',
  IMG: 'Клик по слайду поставит картинку. Путь — в панели справа.',
  ARROWS: 'Первый клик — откуда, второй — куда. Между кликами видно линию построения.',
  N: 'Клик по слайду поставит пронумерованный кружок.',
}

export default function App() {
  const [deck, setDeck] = useState<Deck>(loadDeck)
  const [past, setPast] = useState<Deck[]>([])
  const [future, setFuture] = useState<Deck[]>([])
  const [activeId, setActiveId] = useState(() => loadDeck().slides[0]?.id || '')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [sizePreset, setSizePreset] = useState(64)
  const [arrowStart, setArrowStart] = useState<{ x: number; y: number } | null>(null)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [html, setHtml] = useState('')
  const [scale, setScale] = useState(0.5)
  const [serverId, setServerId] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const stageRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ id: string; sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null)
  const provRef = useRef<{ id: string; x: number; y: number } | null>(null)
  const [prov, setProv] = useState<{ id: string; x: number; y: number } | null>(null)

  const active = deck.slides.find(s => s.id === activeId) || deck.slides[0]
  const selected = active?.elements.find(e => e.id === selectedId) || null

  const commit = (next: Deck) => {
    setPast(p => [...p.slice(-49), deck])
    setFuture([])
    setDeck(next)
  }
  const undo = () => {
    if (!past.length) return
    setFuture(f => [deck, ...f])
    setDeck(past[past.length - 1])
    setPast(p => p.slice(0, -1))
  }
  const redo = () => {
    if (!future.length) return
    setPast(p => [...p, deck])
    setDeck(future[0])
    setFuture(f => f.slice(1))
  }

  const patchSlide = (patch: Partial<Slide>) => {
    if (!active) return
    commit({ ...deck, slides: deck.slides.map(s => s.id === active.id ? { ...s, ...patch } : s) })
  }
  const baseTheme = active?.theme === 'paper' ? 'paper' : 'night'
  const bgHex = active?.sec === 'blue'
    ? (baseTheme === 'night' ? '#0F1440' : '#F1F2F9')
    : active?.sec === 'green'
      ? (baseTheme === 'night' ? '#09211A' : '#F0F5F1')
      : (baseTheme === 'night' ? '#07080D' : '#F4F5F1')
  const patchEl = (id: string, patch: Partial<El>) => {
    if (!active) return
    commit({ ...deck, slides: deck.slides.map(s => s.id === active.id
      ? { ...s, elements: s.elements.map(e => e.id === id ? { ...e, ...patch } : e) } : s) })
  }
  const patchBg = (patch: Partial<Bg>) => {
    if (!active) return
    commit({ ...deck, slides: deck.slides.map(s => s.id === active.id ? { ...s, bg: { ...s.bg, ...patch } } : s) })
  }
  const addEl = (type: El['type'], x: number, y: number) => {
    if (!active) return
    const base = newEl(type, x, y)
    const el = type === 'P' || type === 'T' ? { ...base, size: sizePreset } : base
    commit({ ...deck, slides: deck.slides.map(s => s.id === active.id ? { ...s, elements: [...s.elements, el] } : s) })
    setSelectedId(el.id)
    setTool('select')
  }
  const removeSelected = () => {
    if (!active || !selectedId) return
    commit({ ...deck, slides: deck.slides.map(s => s.id === active.id
      ? { ...s, elements: s.elements.filter(e => e.id !== selectedId) } : s) })
    setSelectedId(null)
  }
  const duplicateSelected = () => {
    if (!active || !selected) return
    const copy = { ...selected, id: uid(), x: selected.x + 30, y: selected.y + 30 }
    commit({ ...deck, slides: deck.slides.map(s => s.id === active.id
      ? { ...s, elements: [...s.elements, copy] } : s) })
    setSelectedId(copy.id)
  }

  // localStorage autosave
  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem('xi-studio-v2', JSON.stringify(deck)), 400)
    return () => clearTimeout(t)
  }, [deck])

  const payload = useMemo(() => ({
    title: deck.title,
    settings: deck.settings,
    slides: deck.slides.map(s => ({
      theme: s.theme, topic: s.title, sub: s.sub, sec: s.sec, fan: s.fan,
      no: '', body: bodyOf(s), bg: s.bg,
    })),
  }), [deck])

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const r = await fetch('/api/render/preview', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        })
        if (!r.ok) throw new Error(await r.text())
        const data = await r.json() as { html: string }
        const idx = Math.max(0, deck.slides.findIndex(s => s.id === activeId))
        // Keep the full document (its <style> lives in <head>) and hide the
        // other slides instead of cutting out a bare <section>.
        const css = `<style>section.s{display:none}section.s:nth-of-type(${idx + 1}){display:block}</style>`
        setHtml(data.html.replace('</head>', `${css}</head>`))
      } catch (e) { setMsg(`Превью: ${(e as Error).message}`) }
    }, 350)
    return () => clearTimeout(t)
  }, [payload, activeId])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const upd = () => setScale(Math.min((el.clientWidth - 30) / 1920, (el.clientHeight - 30) / 1080))
    upd()
    const ro = new ResizeObserver(upd)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const x = Math.round(d.x + (e.clientX - d.sx) / scale)
      const y = Math.round(d.y + (e.clientY - d.sy) / scale)
      d.moved = true
      provRef.current = { id: d.id, x, y }
      setProv(provRef.current)
    }
    const up = () => {
      const d = dragRef.current
      if (!d) return
      const p = provRef.current
      dragRef.current = null
      provRef.current = null
      setProv(null)
      if (d.moved && p) patchEl(d.id, { x: p.x, y: p.y })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }, [scale, deck, activeId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected() }
      if (e.key === 'Escape') { setTool('select'); setSelectedId(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [deck, selectedId])

  const onStageClick = (e: React.MouseEvent) => {
    if (!stageRef.current) return
    if (tool === 'select') { setSelectedId(null); return }
    const r = stageRef.current.getBoundingClientRect()
    const x = Math.round((e.clientX - r.left) / scale)
    const y = Math.round((e.clientY - r.top) / scale)
    if (tool === 'ARROWS') {
      if (!arrowStart) { setArrowStart({ x, y }); setMsg(`Старт шины: (${x}, ${y}) — кликни конечную точку`); return }
      const path = `M ${arrowStart.x} ${arrowStart.y} H ${x} V ${y}`
      const el: El = {
        ...newEl('ARROWS', arrowStart.x, arrowStart.y), text: path,
        w: Math.abs(x - arrowStart.x), h: Math.abs(y - arrowStart.y),
      }
      if (active) {
        commit({ ...deck, slides: deck.slides.map(s => s.id === active.id ? { ...s, elements: [...s.elements, el] } : s) })
        setSelectedId(el.id)
      }
      setArrowStart(null); setCursor(null); setTool('select')
      return
    }
    addEl(tool, x, y)
  }
  const onStageMove = (e: React.MouseEvent) => {
    if (!arrowStart || !stageRef.current) return
    const r = stageRef.current.getBoundingClientRect()
    setCursor({ x: Math.round((e.clientX - r.left) / scale), y: Math.round((e.clientY - r.top) / scale) })
  }
  const startDrag = (e: React.PointerEvent, el: El) => {
    if (tool !== 'select') return
    e.stopPropagation()
    setSelectedId(el.id)
    dragRef.current = { id: el.id, sx: e.clientX, sy: e.clientY, x: el.x, y: el.y, moved: false }
  }

  const save = async () => {
    try {
      const body = JSON.stringify({ title: deck.title, settings: deck.settings, slides: payload.slides })
      const r = serverId
        ? await fetch(`/api/decks/${serverId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body })
        : await fetch('/api/decks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
      if (!r.ok) throw new Error(await r.text())
      if (!serverId) setServerId((await r.json()).id)
      setMsg('Сохранено')
    } catch (e) { setMsg(`Ошибка сохранения: ${(e as Error).message}`) }
  }
  const exportPdf = async () => {
    try {
      const r = await fetch('/api/export/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      if (!r.ok) throw new Error(await r.text())
      const blob = await r.blob()
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'deck.pdf'; a.click()
      URL.revokeObjectURL(a.href)
    } catch (e) { setMsg(`PDF: ${(e as Error).message}`) }
  }

  const bg = active?.bg || bg0()
  const particleOn = isParticle(bg.kind)

  return (
    <div className="app">
      <div className="topbar">
        <span className="brand">XI STUDIO</span>
        <input className="title-input" value={deck.title} onChange={e => commit({ ...deck, title: e.target.value })} />
        <button className="btn" onClick={undo} disabled={!past.length}>↶</button>
        <button className="btn" onClick={redo} disabled={!future.length}>↷</button>
        <span className="spacer" />
        <span className="note">{msg}</span>
        <button className="btn" onClick={save}>СОХРАНИТЬ</button>
        <button className="btn primary" onClick={exportPdf}>⤓ PDF</button>
      </div>

      <div className="workspace">
        <div className="toolbar">
          {TOOLS.map(([id, icon, label]) => (
            <button key={id} className={`tool${tool === id ? ' active' : ''}`} onClick={() => setTool(id)}>
              <b>{icon}</b><small>{label}</small>
            </button>
          ))}
          <div className="hint">{TOOL_HINT[tool]}</div>
        </div>

        <div className="stage-col">
          <div className="stage-info">
            {arrowStart
              ? `ARROWS: старт (${arrowStart.x}, ${arrowStart.y}) → кликни конечную точку`
              : '1920 × 1080 · клик по слайду ставит выбранный элемент'}
          </div>
          <div className="stage-wrap" ref={wrapRef}>
            <div className="stage" ref={stageRef} style={{ width: 1920 * scale, height: 1080 * scale }} onClick={onStageClick} onMouseMove={onStageMove}>
              {html && <iframe className="slide-iframe" srcDoc={html} sandbox="allow-scripts" style={{ transform: `scale(${scale})` }} />}
              {arrowStart && (
                <svg className="arrow-preview" width="1920" height="1080" style={{ transform: `scale(${scale})` }}>
                  <path d={`M${arrowStart.x} ${arrowStart.y} H${cursor?.x ?? arrowStart.x} V${cursor?.y ?? arrowStart.y}`}
                    fill="none" stroke="#8B9CFF" strokeWidth="2" strokeDasharray="7 7" />
                  <circle cx={arrowStart.x} cy={arrowStart.y} r="6" fill="none" stroke="#8B9CFF" strokeWidth="2" />
                </svg>
              )}
              {active?.elements.map((el, i) => {
                const box = elBox(el)
                const pos = prov?.id === el.id ? prov : el
                return (
                  <div key={el.id}
                    className={`el-box${selectedId === el.id ? ' selected' : ''}`}
                    style={{ left: pos.x * scale, top: pos.y * scale, width: Math.max(8, box.w * scale), height: Math.max(8, box.h * scale), zIndex: 100 - i }}
                    title={`${el.type} · ${el.text}`}
                    onPointerDown={e => startDrag(e, el)}
                    onDoubleClick={e => { e.stopPropagation(); setSelectedId(el.id) }}
                    onClick={e => e.stopPropagation()}>
                    <span className="el-tag">{el.type} · {el.text.slice(0, 18)}</span>
                    {selectedId === el.id && <><span className="handle nw" /><span className="handle se" /></>}
                  </div>
                )
              })}
            </div>
          </div>
          <div className="slides">
            {deck.slides.map((s, i) => (
              <button key={s.id} className={`slide-tab${s.id === activeId ? ' active' : ''}`}
                onClick={() => { setActiveId(s.id); setSelectedId(null) }}>
                {String(i + 1).padStart(2, '0')} {s.title}
              </button>
            ))}
            <button className="slide-tab" onClick={() => {
              const s = newSlide(deck.slides.length + 1)
              commit({ ...deck, slides: [...deck.slides, s] }); setActiveId(s.id)
            }}>+ НОВЫЙ</button>
            <button className="slide-tab" onClick={duplicateSelected}>+ ЭЛЕМЕНТ</button>
            <button className="slide-tab" onClick={removeSelected}>− ЭЛЕМЕНТ</button>
          </div>
        </div>

        <div className="inspector">
          {selected ? (
            <div className="section">
              <h3>Элемент · {selected.type}</h3>
              <div className="chips">
                {SIZES.map(([n, label]) => (
                  <button key={n} className={`chip${selected.size === n ? ' active' : ''}`}
                    onClick={() => { setSizePreset(n); patchEl(selected.id, { size: n }) }}>{label}</button>
                ))}
              </div>
              <div className="field"><label>Текст</label><textarea value={selected.text} onChange={e => patchEl(selected.id, { text: e.target.value })} /></div>
              <div className="field"><label>Размер</label><input type="number" value={selected.size} onChange={e => patchEl(selected.id, { size: +e.target.value || 32 })} /></div>
              {selected.type === 'P' && (
                <div className="field"><label>Стиль</label><select value={selected.style} onChange={e => patchEl(selected.id, { style: e.target.value })}>
                  <option value="pa">Акцент</option><option value="pk">Чёрная</option><option value="pw">Белая</option><option value="po">Обводка</option>
                </select></div>
              )}
              <div className="field"><label>X / Y</label><input type="number" value={selected.x} onChange={e => patchEl(selected.id, { x: +e.target.value })} /><input type="number" value={selected.y} onChange={e => patchEl(selected.id, { y: +e.target.value })} /></div>
              {selected.type === 'IMG' && <div className="field"><label>W / H</label><input type="number" value={selected.w} onChange={e => patchEl(selected.id, { w: +e.target.value })} /><input type="number" value={selected.h} onChange={e => patchEl(selected.id, { h: +e.target.value })} /></div>}
              <div className="note">Клик по пустому месту слайда — вернуться к настройкам слайда.</div>
            </div>
          ) : (
            <div className="section">
              <h3>Слайд</h3>
              <div className="field"><label>Заголовок</label><input value={active?.title || ''} onChange={e => patchSlide({ title: e.target.value })} /></div>
              <div className="field"><label>Подзаголовок</label><input value={active?.sub || ''} onChange={e => patchSlide({ sub: e.target.value })} /></div>
              <div className="field"><label>Фон</label><input readOnly value={bgHex} style={{ color: bgHex }} /></div>
              <div className="chips">
                <button className={`chip${!active?.sec && baseTheme === 'night' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #07080D' }}
                  onClick={() => patchSlide({ theme: 'night', sec: '' })}>ТЁМНАЯ</button>
                <button className={`chip${!active?.sec && baseTheme === 'paper' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #F4F5F1' }}
                  onClick={() => patchSlide({ theme: 'paper', sec: '' })}>СВЕТЛАЯ</button>
              </div>
              <div className="chips" style={{ marginTop: 6 }}>
                <button className={`chip${baseTheme === 'night' && active?.sec === 'blue' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #0F1440', background: 'rgba(15,20,64,.55)' }}
                  onClick={() => patchSlide({ theme: 'night', sec: 'blue' })}>СИНИЙ · ТЁМНЫЙ</button>
                <button className={`chip${baseTheme === 'night' && active?.sec === 'green' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #09211A', background: 'rgba(9,33,26,.55)' }}
                  onClick={() => patchSlide({ theme: 'night', sec: 'green' })}>ЗЕЛЁНЫЙ · ТЁМНЫЙ</button>
                <button className={`chip${baseTheme === 'paper' && active?.sec === 'blue' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #F1F2F9', background: 'rgba(241,242,249,.75)', color: '#0A0A10' }}
                  onClick={() => patchSlide({ theme: 'paper', sec: 'blue' })}>СИНИЙ · СВЕТЛЫЙ</button>
                <button className={`chip${baseTheme === 'paper' && active?.sec === 'green' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #F0F5F1', background: 'rgba(240,245,241,.75)', color: '#0A0A10' }}
                  onClick={() => patchSlide({ theme: 'paper', sec: 'green' })}>ЗЕЛЁНЫЙ · СВЕТЛЫЙ</button>
              </div>
              <div className="chips" style={{ marginTop: 8 }}>
                {SIZES.map(([n, label]) => (
                  <button key={n} className={`chip${sizePreset === n ? ' active' : ''}`}
                    onClick={() => setSizePreset(n)}>{label}</button>
                ))}
              </div>
              <div className="field"><label>Акцент</label><input type="color" value={deck.settings.accent} onChange={e => commit({ ...deck, settings: { ...deck.settings, accent: e.target.value } })} /></div>
              <div className="chips" style={{ marginTop: 6 }}>
                {PALETTE.map(([label, a, d]) => (
                  <button key={label} className={`chip${deck.settings.accent.toLowerCase() === a.toLowerCase() ? ' active' : ''}`}
                    style={{ borderLeft: `4px solid ${a}` }}
                    onClick={() => commit({ ...deck, settings: { ...deck.settings, accent: a, accent_d: d } })}>{label}</button>
                ))}
              </div>
              <div className="note">Размер задаёт новые плашки и текст. Цвета — как в оригинальной XI-колоде.</div>
            </div>
          )}

          <div className="section">
            <h3>Текстура фона</h3>
            <div className="chips">
              {TEXTURES.map(([k, label]) => (
                <button key={k} className={`chip${!particleOn && bg.kind === k && bg.enabled ? ' active' : ''}`}
                  onClick={() => patchBg({ enabled: k !== 'none', kind: k })}>{label}</button>
              ))}
            </div>
            <div className="field"><label>Яркость</label><input className="range" type="range" min="0" max="1" step="0.05" value={bg.opacity} onChange={e => patchBg({ opacity: +e.target.value })} /></div>
            <div className="field"><label>Плотность</label><input className="range" type="range" min="0" max="1" step="0.05" value={bg.intensity} onChange={e => patchBg({ intensity: +e.target.value })} /></div>
          </div>

          <div className="section">
            <h3>Частицы</h3>
            <div className="chips">
              <button className={`chip${particleOn && bg.enabled ? ' active' : ''}`}
                onClick={() => patchBg({ enabled: !bg.enabled || !particleOn, kind: particleOn ? bg.kind : 'particles' })}>
                {particleOn && bg.enabled ? 'ВКЛ' : 'ВЫКЛ'}
              </button>
              {PARTICLES.map(([k, label]) => (
                <button key={k} className={`chip${particleOn && bg.kind === k && bg.enabled ? ' active' : ''}`}
                  onClick={() => patchBg({ enabled: true, kind: k })}>{label}</button>
              ))}
            </div>
            <div className="field"><label>Яркость</label><input className="range" type="range" min="0" max="1" step="0.05" value={bg.opacity} onChange={e => patchBg({ opacity: +e.target.value })} /></div>
            <div className="field"><label>Плотность</label><input className="range" type="range" min="0" max="1" step="0.05" value={bg.intensity} onChange={e => patchBg({ intensity: +e.target.value })} /></div>
            <div className="field"><label>Зерно</label><input type="number" value={bg.seed} onChange={e => patchBg({ seed: +e.target.value || 0 })} /><button className="chip" onClick={() => patchBg({ seed: Math.floor(Math.random() * 99999) })}>RAND</button></div>
            <div className="note">Текстура и частицы — разные режимы одного слоя фона.</div>
          </div>
        </div>
      </div>
    </div>
  )
}
