import { useEffect, useMemo, useRef, useState } from 'react'

import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, Copy, Download, Hash, Image,
  Layers2, MousePointer2, Plus, Redo2, Save, Spline, Square, Trash2, Type, Undo2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

type Tool = 'select' | 'P' | 'T' | 'IMG' | 'ARROWS' | 'ARC' | 'N'
type El = { id: string; type: Exclude<Tool, 'select'>; text: string; x: number; y: number; size: number; style: string; w: number; h: number; opacity?: number; flipX?: boolean; flipY?: boolean; rot?: number; curve?: number; dash?: string; arrowEnd?: boolean; radius?: number; strike?: boolean; strikeColor?: string; color: string; outline: boolean; stroke: number; frame: boolean; frameColor: string; frameNoFill: boolean; frameFill: string; frameFillAlpha: number }
type Bg = { enabled: boolean; kind: string; intensity: number; opacity: number; seed: number; color: 'accent' | 'fg'; cell: number }
type Slide = { id: string; title: string; sub: string; theme: 'night' | 'paper'; sec: string; fan: boolean; gb?: string; elements: El[]; bg: Bg }
type Deck = { title: string; settings: Record<string, string>; slides: Slide[] }

const q = (s: string) => JSON.stringify(s)
const uid = () => Math.random().toString(36).slice(2, 9)

const DEFAULT_SETTINGS: Record<string, string> = {
  accent: '#8B9CFF', accent_d: '#4B55D6', ink: '#0A0A10', paper: '#F4F5F1',
  night: '#07080D', deep: '#15183D', fg_n: '#ECECF2',
}
const bg0 = (): Bg => ({ enabled: false, kind: 'none', intensity: 0.5, opacity: 1, seed: 7, color: 'accent', cell: 12 })

function newEl(type: El['type'], x: number, y: number): El {
  const base: El = { id: uid(), type, text: '', x, y, size: 32, style: 'pa', w: 420, h: 260, color: '#ECECF2', outline: false, stroke: 2, frame: false, frameColor: '#8B9CFF', frameNoFill: true, frameFill: '#161A33', frameFillAlpha: 0.35 }
  if (type === 'P') return { ...base, text: 'ключевое', size: 32 }
  if (type === 'T') return { ...base, text: 'Главный тезис', size: 56 }
  if (type === 'IMG') return { ...base, text: 'assets/earth.png', w: 480, h: 300 }
  if (type === 'ARROWS') return { ...base, text: 'M 0 0 H 300', w: 700, h: 2, dash: '7 7', color: '#8B9CFF' }
  if (type === 'ARC') return { ...base, w: 360, h: 0, curve: -120, stroke: 2, dash: '6 6', arrowEnd: true, opacity: 1, color: '#8B9CFF' }
  return { ...base, text: '1', size: 24, w: 46, h: 46, color: '#8B9CFF' }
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
        d.slides = d.slides.map(s => ({
          ...s,
          bg: { ...bg0(), ...(s.bg || {}), color: (s.bg?.color === 'fg' ? 'fg' : 'accent') },
          elements: (s.elements || []).map(e => ({
            ...e,
            color: e.color || '#ECECF2',
            outline: false,
            stroke: e.stroke || 2,
            frame: !!e.frame,
            frameColor: e.frameColor || '#8B9CFF',
            frameNoFill: e.frameNoFill ?? true,
            frameFill: e.frameFill || '#161A33',
            frameFillAlpha: e.frameFillAlpha ?? 0.35,
          })),
        }))
        return d
      }
    }
  } catch { /* ignore */ }
  return defaultDeck()
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h
  const n = parseInt(full, 16)
  if (Number.isNaN(n)) return hex
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

function strikeCss(e: El): string {
  if (!e.strike) return ''
  const col = e.strikeColor || '#8B9CFF'
  const th = Math.max(2, Math.round(e.size * 0.1))
  return `text-decoration:line-through;text-decoration-color:${col};text-decoration-thickness:${th}px;`
}

function elToDsl(e: El): string {
  if (e.type === 'P') {
    const ex = strikeCss(e)
    return ex ? `{P(${q(e.text)}, '${e.style}', ${e.size}, ${e.x}, ${e.y}, extra='${ex}')}` : `{P(${q(e.text)}, '${e.style}', ${e.size}, ${e.x}, ${e.y})}`
  }
  if (e.type === 'T') {
    let css = `color:${e.color};${strikeCss(e)}`
    if (e.frame) {
      const bgCss = e.frameNoFill ? 'transparent' : hexToRgba(e.frameFill || '#161A33', e.frameFillAlpha ?? 0.35)
      css += `display:inline-block;border:2px solid ${e.frameColor || e.color};background:${bgCss};border-radius:8px;padding:4px 14px;`
    }
    return `{T(${e.x}, ${e.y}, ${q(e.text)}, ${e.size}, extra='${css}', cls="w")}`
  }
  if (e.type === 'IMG') {
    const styles: string[] = []
    if (e.opacity != null && e.opacity < 1) styles.push(`opacity:${e.opacity}`)
    const tf: string[] = []
    if (e.flipX) tf.push('scaleX(-1)')
    if (e.flipY) tf.push('scaleY(-1)')
    if (e.rot) tf.push(`rotate(${e.rot}deg)`)
    if (tf.length) styles.push(`transform:${tf.join(' ')}`)
    const extra = styles.length ? `, extra='${styles.join(';')}'` : ''
    return `{IMG(${q(e.text)}, ${e.x}, ${e.y}, w=${e.w}, h=${e.h}${extra})}`
  }
  if (e.type === 'ARROWS') {
    const rad = e.radius || 0
    const branches = parseBranches(e.text).map(pts => pts.map(p => ({ x: p.x + e.x, y: p.y + e.y })))
    const list = branches.map(pts => q(rad > 0 ? roundedPathFromPoints(pts, rad) : pathFromPoints(pts))).join(', ')
    const col = e.color && e.color !== '#ECECF2' ? q(e.color) : 'ACC'
    const da = (e.dash ?? '7 7').trim()
    const dashArg = da !== '7 7' ? `, dash=${q(da)}` : ''
    return `{ARROWS([${list}], ${col}${dashArg})}`
  }
  if (e.type === 'ARC') {
    const g = arcGeom(e.x, e.y, e.w, e.h, e.curve ?? -120)
    const col = e.color || '#8B9CFF'
    const sw = e.stroke || 2
    const op = e.opacity ?? 1
    const da = (e.dash || '').trim()
    const mid = `xarc_${e.id}`
    const defs = e.arrowEnd ? `<defs><marker id="${mid}" markerWidth="12" markerHeight="12" refX="9" refY="6" orient="auto" markerUnits="userSpaceOnUse"><path d="M2 2 L9 6 L2 10" fill="none" stroke="${col}" stroke-width="${Math.max(1.5, sw * 0.85)}"/></marker></defs>` : ''
    const dashAttr = da ? ` stroke-dasharray="${da}"` : ''
    const markAttr = e.arrowEnd ? ` marker-end="url(#${mid})"` : ''
    const svg = `${defs}<path d="${g.d}" fill="none" stroke="${col}" stroke-width="${sw}"${dashAttr} opacity="${op}"${markAttr}/>`
    return `{SVG(${q(svg)})}`
  }
  return `{N(${e.x}, ${e.y}, ${q(e.text)}, col=${q(e.color || '#8B9CFF')})}`
}

function bodyOf(s: Slide): string {
  const base = s.elements.map(elToDsl).join('\n')
  const gbText = (s.gb || '').trim()
  if (!gbText) return base
  return (base ? base + '\n' : '') + `{GB(${q(gbText)})}`
}

type Pt = { x: number; y: number }
type AssetItem = { name: string; path: string; url: string; group?: string }

function parsePath(s: string): Pt[] {
  const pts: Pt[] = []
  let cur: Pt = { x: 0, y: 0 }
  const clean = (s || '').trim().replace(/^!/, '')
  const re = /([MLHVQ])\s*(-?\d+(?:\.\d+)?)(?:[\s,]+(-?\d+(?:\.\d+)?))?(?:[\s,]+(-?\d+(?:\.\d+)?))?(?:[\s,]+(-?\d+(?:\.\d+)?))?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(clean))) {
    const a = Number(m[2])
    const b = m[3] != null ? Number(m[3]) : null
    if ((m[1] === 'M' || m[1] === 'L') && b != null) cur = { x: a, y: b }
    else if (m[1] === 'H') cur = { x: a, y: cur.y }
    else if (m[1] === 'V') cur = { x: cur.x, y: a }
    else if (m[1] === 'Q' && m[4] != null && m[5] != null) cur = { x: Number(m[4]), y: Number(m[5]) }
    else continue
    pts.push({ ...cur })
  }
  return pts.length ? pts : [{ x: 0, y: 0 }, { x: 300, y: 0 }]
}

function pathFromPoints(pts: Pt[]): string {
  if (!pts.length) return 'M0 0'
  let out = `M${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]
    out += a.y === b.y ? ` H${b.x}` : a.x === b.x ? ` V${b.y}` : ` L${b.x} ${b.y}`
  }
  return out
}

function roundedPathFromPoints(pts: Pt[], radius: number): string {
  if (pts.length < 3 || radius <= 0) return pathFromPoints(pts)
  let out = `M${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1]
    const v1x = b.x - a.x, v1y = b.y - a.y
    const v2x = c.x - b.x, v2y = c.y - b.y
    const d1 = Math.hypot(v1x, v1y), d2 = Math.hypot(v2x, v2y)
    if (d1 < 1 || d2 < 1) { out += ` L${b.x} ${b.y}`; continue }
    const r = Math.min(radius, d1 / 2, d2 / 2)
    const p1x = Math.round(b.x - (v1x / d1) * r), p1y = Math.round(b.y - (v1y / d1) * r)
    const p2x = Math.round(b.x + (v2x / d2) * r), p2y = Math.round(b.y + (v2y / d2) * r)
    out += ` L${p1x} ${p1y} Q${b.x} ${b.y} ${p2x} ${p2y}`
  }
  const last = pts[pts.length - 1]
  out += ` L${last.x} ${last.y}`
  return out
}

function parseBranches(s: string): Pt[][] {
  const lines = (s || '').split('\n').map(l => l.trim()).filter(Boolean)
  return lines.length ? lines.map(parsePath) : [[{ x: 0, y: 0 }, { x: 300, y: 0 }]]
}

function branchesToText(branches: Pt[][]): string {
  return branches.map(pathFromPoints).join('\n')
}

function arcGeom(x: number, y: number, dx: number, dy: number, curve: number) {
  const mx = x + dx / 2, my = y + dy / 2
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len, ny = dx / len
  const cx = Math.round(mx + nx * curve)
  const cy = Math.round(my + ny * curve)
  const x2 = x + dx, y2 = y + dy
  const vx = Math.round(0.25 * x + 0.5 * cx + 0.25 * x2)
  const vy = Math.round(0.25 * y + 0.5 * cy + 0.25 * y2)
  return { d: `M${x} ${y} Q${cx} ${cy} ${x2} ${y2}`, cx, cy, vx, vy, mx, my, nx, ny, x2, y2 }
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
  ['pixels', 'ПИКСЕЛИ'],
]
const PARTICLES: [string, string][] = [
  ['particles', 'ЧАСТИЦЫ'], ['stars', 'ЗВЁЗДЫ'], ['twinkle', 'МЕРЦАНИЕ'],
]

const TOOLS: [Tool, LucideIcon, string][] = [
  ['select', MousePointer2, 'Выбрать'],
  ['P', Square, 'Плашка'],
  ['T', Type, 'Текст'],
  ['IMG', Image, 'Картинка'],
  ['ARROWS', ArrowRight, 'Стрелка'],
  ['ARC', Spline, 'Дуга'],
  ['N', Hash, 'Номер'],
]
const ELEMENT_LABELS = {
  P: 'Плашка', T: 'Текст', IMG: 'Картинка', ARROWS: 'Стрелка', ARC: 'Дуга', N: 'Номер',
}
const ARROW_STEP: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
}
const PALETTE: [string, string, string][] = [
  ['Синий', '#8B9CFF', '#4B55D6'],
  ['Зелёный', '#7FE0B5', '#1E8E5A'],
  ['Янтарь', '#E8A33D', '#B26F1B'],
  ['Белый', '#ECECF2', '#9A9AA6'],
  ['Чёрный', '#0A0A10', '#3A3A44'],
]

const TOOL_HINT: Record<Tool, string> = {
  select: 'Клик по элементу — выбрать. Перетащить — двигать. Двойной клик — редактировать текст справа.',
  P: 'Клик по слайду поставит плашку. Текст и стиль — в панели справа.',
  T: 'Клик по слайду поставит крупный текст.',
  IMG: 'Клик по слайду поставит картинку. Путь — в панели справа.',
  ARROWS: 'Shift+клик — поставить доп. точку, обычный клик — завершить. Двойной клик по линии — добавить точку.',
  ARC: 'Первый клик — начало дуги, второй — конец. За среднюю точку можно гнуть дугу.',
  N: 'Клик по слайду поставит пронумерованный кружок.',
}

export default function App() {
  const [deck, setDeck] = useState<Deck>(loadDeck)
  const [past, setPast] = useState<Deck[]>([])
  const [future, setFuture] = useState<Deck[]>([])
  const [activeId, setActiveId] = useState(() => deck.slides[0]?.id || '')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [arrowPts, setArrowPts] = useState<Pt[]>([])
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [html, setHtml] = useState('')
  const [scale, setScale] = useState(0.5)
  const [serverId, setServerId] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [assets, setAssets] = useState<AssetItem[]>([])
  const [assetGroup, setAssetGroup] = useState<'all' | 'xi' | 'studio' | 'gen'>('xi')
  const [artFilter, setArtFilter] = useState('two_tone_stipple')
  const [artBusy, setArtBusy] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  type Prov = { id: string; x: number; y: number; w?: number; h?: number; size?: number; curve?: number; kind?: 'move' | 'vertex' | 'resize' | 'arc'; branches?: Pt[][] }
  const dragRef = useRef<{ id: string; type: El['type']; sx: number; sy: number; x: number; y: number; w: number; h: number; size: number; curve: number; moved: boolean; kind: 'move' | 'vertex' | 'resize' | 'arc'; branchIdx: number; index: number; branches: Pt[][] } | null>(null)
  const provRef = useRef<Prov | null>(null)
  const [prov, setProv] = useState<Prov | null>(null)

  const active = deck.slides.find(s => s.id === activeId) || deck.slides[0]
  const activeIndex = deck.slides.indexOf(active)
  const selected = active?.elements.find(e => e.id === selectedId) || null
  const selectedIndex = selected ? active.elements.indexOf(selected) : -1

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

  const selectSlide = (id: string) => {
    setActiveId(id)
    setSelectedId(null)
    setArrowPts([])
    setCursor(null)
  }

  const insertSlide = (slide: Slide, index: number) => {
    const slides = [...deck.slides]
    slides.splice(index, 0, slide)
    commit({ ...deck, slides })
    selectSlide(slide.id)
  }

  const duplicateSlide = () => {
    insertSlide({
      ...active,
      id: uid(),
      title: `${active.title || 'Слайд'} — копия`,
      elements: active.elements.map(el => ({ ...el, id: uid() })),
    }, activeIndex + 1)
  }

  const moveSlide = (direction: -1 | 1) => {
    const target = activeIndex + direction
    if (target < 0 || target >= deck.slides.length) return
    const slides = [...deck.slides]
    slides[activeIndex] = slides[target]
    slides[target] = active
    commit({ ...deck, slides })
  }

  const removeSlide = () => {
    if (deck.slides.length < 2) return
    const slides = deck.slides.filter(slide => slide.id !== active.id)
    commit({ ...deck, slides })
    selectSlide(slides[Math.min(activeIndex, slides.length - 1)].id)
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
  const moveElLayer = (id: string, mode: 'back' | 'down' | 'up' | 'front') => {
    if (!active) return
    commit({
      ...deck,
      slides: deck.slides.map(s => {
        if (s.id !== active.id) return s
        const idx = s.elements.findIndex(e => e.id === id)
        if (idx < 0) return s
        const next = s.elements.slice()
        const [item] = next.splice(idx, 1)
        const target = mode === 'back' ? 0 : mode === 'front' ? next.length : mode === 'down' ? Math.max(0, idx - 1) : Math.min(next.length, idx + 1)
        next.splice(target, 0, item)
        return { ...s, elements: next }
      }),
    })
  }
  const patchBg = (patch: Partial<Bg>) => {
    if (!active) return
    commit({ ...deck, slides: deck.slides.map(s => s.id === active.id ? { ...s, bg: { ...s.bg, ...patch } } : s) })
  }
  const addEl = (type: El['type'], x: number, y: number) => {
    if (!active) return
    const base = newEl(type, x, y)
    const el = base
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
    const request = new AbortController()
    const t = setTimeout(async () => {
      try {
        const r = await fetch('/api/render/preview', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: request.signal,
        })
        if (!r.ok) throw new Error(await r.text())
        const data = await r.json() as { html: string }
        if (request.signal.aborted) return
        // Keep the full document (its <style> lives in <head>) and hide the
        // other slides instead of cutting out a bare <section>.
        const css = `<style>section.s{display:none}section.s:nth-of-type(${activeIndex + 1}){display:block}</style>`
        setHtml(data.html.replace('</head>', `${css}</head>`))
      } catch (e) {
        if (!request.signal.aborted) setMsg(`Превью: ${(e as Error).message}`)
      }
    }, 350)
    return () => { clearTimeout(t); request.abort() }
  }, [payload, activeIndex])

  const refreshAssets = () => {
    fetch('/api/assets').then(r => r.json()).then(d => setAssets(d.items || [])).catch(() => {})
  }
  useEffect(() => { refreshAssets() }, [])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const upd = () => setScale(Math.max(0, Math.min((el.clientWidth - 40) / 1920, (el.clientHeight - 40) / 1080)))
    upd()
    const ro = new ResizeObserver(upd)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const dx = (e.clientX - d.sx) / scale
      const dy = (e.clientY - d.sy) / scale
      if (Math.abs(e.clientX - d.sx) > 2 || Math.abs(e.clientY - d.sy) > 2) d.moved = true
      const SNAP = 12
      if (d.kind === 'vertex') {
        const branch = d.branches[d.branchIdx] || []
        const cur = branch[d.index]
        if (!cur) return
        let rx = Math.round(cur.x + dx)
        let ry = Math.round(cur.y + dy)
        const prev = branch[d.index - 1]
        const next = branch[d.index + 1]
        if (prev && Math.abs(rx - prev.x) <= SNAP) rx = prev.x
        else if (next && Math.abs(rx - next.x) <= SNAP) rx = next.x
        if (prev && Math.abs(ry - prev.y) <= SNAP) ry = prev.y
        else if (next && Math.abs(ry - next.y) <= SNAP) ry = next.y
        const nextBranches = d.branches.map((br, bi) =>
          bi === d.branchIdx ? br.map((pt, pi) => (pi === d.index ? { x: rx, y: ry } : pt)) : br
        )
        provRef.current = { id: d.id, x: d.x, y: d.y, kind: 'vertex', branches: nextBranches }
      } else if (d.kind === 'arc') {
        if (d.index === 0) {
          const ex = d.x + d.w, ey = d.y + d.h
          let nx = Math.round(d.x + dx), ny = Math.round(d.y + dy)
          if (Math.abs(nx - ex) <= SNAP) nx = ex
          if (Math.abs(ny - ey) <= SNAP) ny = ey
          const nw = ex - nx, nh = ey - ny
          provRef.current = { id: d.id, x: nx, y: ny, w: nw, h: nh, curve: d.curve, kind: 'arc' }
        } else if (d.index === 2) {
          let nw = Math.round(d.w + dx), nh = Math.round(d.h + dy)
          if (Math.abs(nw) <= SNAP) nw = 0
          if (Math.abs(nh) <= SNAP) nh = 0
          provRef.current = { id: d.id, x: d.x, y: d.y, w: nw, h: nh, curve: d.curve, kind: 'arc' }
        } else {
          const g = arcGeom(d.x, d.y, d.w, d.h, d.curve)
          const px = g.vx + dx, py = g.vy + dy
          const newCurve = Math.round(((px - g.mx) * g.nx + (py - g.my) * g.ny) * 2)
          provRef.current = { id: d.id, x: d.x, y: d.y, w: d.w, h: d.h, curve: newCurve, kind: 'arc' }
        }
      } else if (d.kind === 'resize') {
        const nw = Math.max(24, Math.round(d.w + dx))
        const ratio = d.h / Math.max(1, d.w)
        const nh = e.shiftKey ? Math.max(24, Math.round(d.h + dy)) : Math.max(24, Math.round(nw * ratio))
        const ns = Math.max(12, Math.round(d.size * (nw / Math.max(1, d.w))))
        provRef.current = { id: d.id, x: d.x, y: d.y, w: nw, h: nh, size: ns, kind: 'resize' }
      } else {
        provRef.current = {
          id: d.id,
          x: Math.round(d.x + dx),
          y: Math.round(d.y + dy),
          kind: 'move',
        }
      }
      setProv(provRef.current)
    }
    const up = () => {
      const d = dragRef.current
      if (!d) return
      const p = provRef.current
      dragRef.current = null
      provRef.current = null
      setProv(null)
      if (!d.moved || !p) return
      if (d.kind === 'vertex' && p.branches) patchEl(d.id, { text: branchesToText(p.branches) })
      else if (d.kind === 'arc' && p.w != null && p.h != null) patchEl(d.id, { x: p.x, y: p.y, w: p.w, h: p.h, curve: p.curve ?? d.curve })
      else if (d.kind === 'resize') {
        if (d.type === 'IMG' && p.w != null && p.h != null) patchEl(d.id, { w: p.w, h: p.h })
        else if (p.size != null) patchEl(d.id, { size: p.size })
      } else patchEl(d.id, { x: p.x, y: p.y })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }, [scale, deck, activeId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.defaultPrevented || t.closest('input, textarea, select, [contenteditable=true]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      if (selected && !e.ctrlKey && !e.metaKey && !e.altKey && Object.prototype.hasOwnProperty.call(ARROW_STEP, e.key)) {
        const [dx, dy] = ARROW_STEP[e.key]
        const step = e.shiftKey ? 10 : 1
        e.preventDefault()
        patchEl(selected.id, { x: selected.x + dx * step, y: selected.y + dy * step })
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected() }
      if (e.key === 'Escape') { setTool('select'); setSelectedId(null); setArrowPts([]); setCursor(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [deck, activeId, selectedId, past, future])

  const onStageClick = (e: React.MouseEvent) => {
    if (!stageRef.current) return
    if (tool === 'select') { setSelectedId(null); return }
    const r = stageRef.current.getBoundingClientRect()
    const x = Math.round((e.clientX - r.left) / scale)
    const y = Math.round((e.clientY - r.top) / scale)
    if (tool === 'ARROWS' || tool === 'ARC') {
      if (!arrowPts.length) {
        setArrowPts([{ x, y }])
        setMsg(tool === 'ARC' ? `Дуга: старт (${x}, ${y}) — кликни конечную точку` : `Шина: старт (${x}, ${y}) — Shift+клик для доп. точки, обычный клик завершает`)
        return
      }
      if (tool === 'ARROWS' && e.shiftKey) {
        const prev = arrowPts[arrowPts.length - 1]
        const nx = Math.abs(x - prev.x) <= 8 ? prev.x : x
        const ny = Math.abs(y - prev.y) <= 8 ? prev.y : y
        const nextPts = [...arrowPts, { x: nx, y: ny }]
        setArrowPts(nextPts)
        setMsg(`Шина: ${nextPts.length} точек — Shift+клик ещё, обычный клик завершает`)
        return
      }
      const s0 = arrowPts[0]
      let el: El
      if (tool === 'ARC') {
        el = { ...newEl('ARC', s0.x, s0.y), w: x - s0.x, h: y - s0.y }
      } else if (arrowPts.length === 1) {
        const dx = x - s0.x, dy = y - s0.y
        el = {
          ...newEl('ARROWS', s0.x, s0.y),
          text: pathFromPoints([{ x: 0, y: 0 }, { x: dx, y: 0 }, { x: dx, y: dy }]),
          w: Math.abs(dx), h: Math.abs(dy),
        }
      } else {
        const prev = arrowPts[arrowPts.length - 1]
        const nx = Math.abs(x - prev.x) <= 8 ? prev.x : x
        const ny = Math.abs(y - prev.y) <= 8 ? prev.y : y
        const relPts = [...arrowPts, { x: nx, y: ny }].map(p => ({ x: p.x - s0.x, y: p.y - s0.y }))
        el = { ...newEl('ARROWS', s0.x, s0.y), text: pathFromPoints(relPts) }
      }
      if (active) {
        commit({ ...deck, slides: deck.slides.map(s => s.id === active.id ? { ...s, elements: [...s.elements, el] } : s) })
        setSelectedId(el.id)
      }
      setArrowPts([]); setCursor(null); setTool('select')
      return
    }
    addEl(tool, x, y)
  }
  const insertArrowVertex = (el: El, e: React.MouseEvent, branchIdx = 0) => {
    if (el.type !== 'ARROWS' || !stageRef.current) return
    const r = stageRef.current.getBoundingClientRect()
    const px = (e.clientX - r.left) / scale - el.x
    const py = (e.clientY - r.top) / scale - el.y
    const branches = parseBranches(el.text)
    const pts = branches[branchIdx] || branches[0]
    let best = 0
    let bestD = Infinity
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1]
      const dx = b.x - a.x, dy = b.y - a.y
      const len2 = dx * dx + dy * dy
      const t = len2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2)) : 0
      const d = Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy))
      if (d < bestD) { bestD = d; best = i }
    }
    const p: Pt = { x: Math.round(px), y: Math.round(py) }
    const nextPts = pts.slice()
    nextPts.splice(best + 1, 0, p)
    const nextBranches = branches.map((br, bi) => bi === branchIdx ? nextPts : br)
    patchEl(el.id, { text: branchesToText(nextBranches) })
  }

  const onStageMove = (e: React.MouseEvent) => {
    if (!arrowPts.length || !stageRef.current) return
    const r = stageRef.current.getBoundingClientRect()
    setCursor({ x: Math.round((e.clientX - r.left) / scale), y: Math.round((e.clientY - r.top) / scale) })
  }
  const startDrag = (e: React.PointerEvent, el: El, kind: 'move' | 'vertex' | 'resize' | 'arc' = 'move', index = -1, branchIdx = 0) => {
    if (tool !== 'select') return
    e.stopPropagation()
    setSelectedId(el.id)
    const box = elBox(el)
    let branches = el.type === 'ARROWS' ? parseBranches(el.text) : []
    let nextBranchIdx = branchIdx
    let nextIndex = index
    if (kind === 'vertex' && el.type === 'ARROWS' && e.shiftKey) {
      const src = branches[branchIdx]?.[index]
      if (src) {
        branches = [...branches, [{ x: src.x, y: src.y }, { x: src.x, y: src.y }]]
        nextBranchIdx = branches.length - 1
        nextIndex = 1
        provRef.current = { id: el.id, x: el.x, y: el.y, kind: 'vertex', branches }
        setProv(provRef.current)
      }
    }
    dragRef.current = {
      id: el.id, type: el.type, sx: e.clientX, sy: e.clientY, x: el.x, y: el.y, w: el.type === 'IMG' ? el.w : box.w, h: el.type === 'IMG' ? el.h : box.h, size: el.size, curve: el.curve ?? -120,
      moved: false, kind, branchIdx: nextBranchIdx, index: nextIndex, branches,
    }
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

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">XI</span> Studio</div>
        <input className="title-input" aria-label="Название презентации" value={deck.title} onChange={e => commit({ ...deck, title: e.target.value })} />
        <div className="history" role="group" aria-label="История правок">
          <button className="icon-btn" onClick={undo} disabled={!past.length} aria-label="Отменить" title="Отменить"><Undo2 /></button>
          <button className="icon-btn" onClick={redo} disabled={!future.length} aria-label="Повторить" title="Повторить"><Redo2 /></button>
        </div>
        <span className="status note" role="status">{msg}</span>
        <div className="topbar-actions">
          <button className="btn" onClick={save}><Save /> Сохранить</button>
          <button className="btn primary" onClick={exportPdf}><Download /> Экспорт PDF</button>
        </div>
      </header>

      <div className="workspace">
        <aside className="toolbar" aria-label="Инструменты">
          <h2 className="panel-label">Инструменты</h2>
          <div className="tool-list">
            {TOOLS.map(([id, Icon, label]) => (
              <button key={id} className="tool" aria-pressed={tool === id} onClick={() => setTool(id)}>
                <Icon /><span>{label}</span>
              </button>
            ))}
          </div>
          <p className="hint">{TOOL_HINT[tool]}</p>
        </aside>

        <main className="stage-col">
          <div className="stage-info">
            <div className="stage-caption">
              <h1>Конструктор</h1>
              <span className="stage-size">1920 × 1080</span>
            </div>
            <span className="note">
              {arrowPts.length > 0
                ? `${tool === 'ARC' ? 'Дуга' : 'Стрелка'} · ${arrowPts.length} т. · ${tool === 'ARROWS' ? 'Shift + клик добавляет точку, ' : ''}клик завершает линию`
                : tool === 'select' ? 'Нажмите на элемент, чтобы выбрать его' : 'Нажмите на слайд, чтобы добавить элемент'}
            </span>
          </div>
          <div className="stage-wrap" ref={wrapRef}>
            <div className="stage" ref={stageRef} style={{ width: 1920 * scale, height: 1080 * scale }} onClick={onStageClick} onMouseMove={onStageMove}>
              {html && <iframe className="slide-iframe" title="Предпросмотр слайда" srcDoc={html} sandbox="allow-scripts" style={{ transform: `scale(${scale})` }} />}
              {arrowPts.length > 0 && (() => {
                const s0 = arrowPts[0]
                const cPt = cursor || arrowPts[arrowPts.length - 1]
                return (
                  <svg className="arrow-preview" width="1920" height="1080" style={{ transform: `scale(${scale})` }}>
                    {tool === 'ARC' ? (
                      <path d={arcGeom(s0.x, s0.y, cPt.x - s0.x, cPt.y - s0.y, -120).d}
                        fill="none" stroke="#8B9CFF" strokeWidth="2" strokeDasharray="7 7" />
                    ) : arrowPts.length === 1 ? (
                      <path d={`M${s0.x} ${s0.y} H${cPt.x} V${cPt.y}`}
                        fill="none" stroke="#8B9CFF" strokeWidth="2" strokeDasharray="7 7" />
                    ) : (
                      <path d={pathFromPoints([...arrowPts, cPt])}
                        fill="none" stroke="#8B9CFF" strokeWidth="2" strokeDasharray="7 7" />
                    )}
                    {arrowPts.map((pt, i) => (
                      <circle key={i} cx={pt.x} cy={pt.y} r="5" fill={i === 0 ? 'none' : '#8B9CFF'} stroke="#8B9CFF" strokeWidth="2" />
                    ))}
                  </svg>
                )
              })()}
              {active?.elements.map((el, i) => {
                const p = prov?.id === el.id ? prov : null
                const origin = p || el
                if (el.type === 'ARROWS') {
                  const branches = p?.branches || parseBranches(el.text)
                  return (
                    <svg key={el.id} className="arrow-hit" width="1920" height="1080"
                      style={{ transform: `scale(${scale})`, zIndex: 10 + i }}>
                      {branches.map((br, bi) => {
                        const abs = br.map(pt => ({ x: origin.x + pt.x, y: origin.y + pt.y }))
                        const dStr = pathFromPoints(abs)
                        return (
                          <g key={bi}>
                            {p?.kind === 'vertex' && (
                              <path d={dStr} stroke="#8B9CFF" strokeWidth="2.5" strokeDasharray="6 6" fill="none" />
                            )}
                            <path d={dStr} stroke="transparent" strokeWidth="14" fill="none"
                              pointerEvents="stroke"
                              onPointerDown={e => startDrag(e, el)}
                              onDoubleClick={e => { e.stopPropagation(); setSelectedId(el.id); insertArrowVertex(el, e, bi) }}
                              onClick={e => e.stopPropagation()} />
                          </g>
                        )
                      })}
                    </svg>
                  )
                }
                if (el.type === 'ARC') {
                  const ax = origin.x, ay = origin.y
                  const aw = p?.w ?? el.w, ah = p?.h ?? el.h
                  const ac = p?.curve ?? el.curve ?? -120
                  const g = arcGeom(ax, ay, aw, ah, ac)
                  return (
                    <svg key={el.id} className="arrow-hit" width="1920" height="1080"
                      style={{ transform: `scale(${scale})`, zIndex: 10 + i }}>
                      {p?.kind === 'arc' && (
                        <path d={g.d} stroke="#8B9CFF" strokeWidth={el.stroke || 2} strokeDasharray="6 6" fill="none" />
                      )}
                      <path d={g.d} stroke="transparent" strokeWidth="18" fill="none"
                        pointerEvents="stroke"
                        onPointerDown={e => startDrag(e, el)}
                        onClick={e => e.stopPropagation()} />
                    </svg>
                  )
                }
                const box = elBox(el)
                const bw = p?.w ?? box.w
                const bh = p?.h ?? box.h
                return (
                  <div key={el.id}
                    className={`el-box${el.type === 'IMG' ? ' img-box' : ''}${selectedId === el.id ? ' selected' : ''}`}
                    style={{ left: origin.x * scale, top: origin.y * scale, width: Math.max(8, bw * scale), height: Math.max(8, bh * scale), zIndex: 10 + i }}
                    onPointerDown={e => startDrag(e, el)}
                    onDoubleClick={e => { e.stopPropagation(); setSelectedId(el.id) }}
                    onClick={e => e.stopPropagation()}>
                    {selectedId === el.id && (
                      <>
                        <span className="handle nw" />
                        <span className="handle se" onPointerDown={e => startDrag(e, el, 'resize')} />
                      </>
                    )}
                  </div>
                )
              })}
              {selected && selected.type === 'ARROWS' && (() => {
                const p = prov?.id === selected.id ? prov : null
                const origin = p || selected
                const branches = p?.branches || parseBranches(selected.text)
                return branches.flatMap((br, bi) =>
                  br.map((pt, pi) => (
                    <span key={`${bi}-${pi}`}
                      className="vertex-handle"
                      style={{ left: (origin.x + pt.x) * scale, top: (origin.y + pt.y) * scale }}
                      onPointerDown={e => startDrag(e, selected, 'vertex', pi, bi)}
                      onClick={e => e.stopPropagation()} />
                  ))
                )
              })()}
              {selected && selected.type === 'ARC' && (() => {
                const p = prov?.id === selected.id ? prov : null
                const g = arcGeom(p?.x ?? selected.x, p?.y ?? selected.y, p?.w ?? selected.w, p?.h ?? selected.h, p?.curve ?? selected.curve ?? -120)
                return [
                  { x: p?.x ?? selected.x, y: p?.y ?? selected.y },
                  { x: g.vx, y: g.vy },
                  { x: g.x2, y: g.y2 },
                ].map((pt, idx) => (
                  <span key={idx}
                    className="vertex-handle"
                    style={{ left: pt.x * scale, top: pt.y * scale }}
                    onPointerDown={e => startDrag(e, selected, 'arc', idx)}
                    onClick={e => e.stopPropagation()} />
                ))
              })()}
            </div>
          </div>
          <section className="slide-panel" aria-label="Слайды">
            <div className="slide-panel-header">
              <h2 className="panel-label">Слайды <span>{deck.slides.length}</span></h2>
              <div className="slide-actions" role="group" aria-label="Действия со слайдом">
                <button className="icon-btn" onClick={() => moveSlide(-1)} disabled={activeIndex === 0} title="Сдвинуть слайд влево" aria-label="Сдвинуть слайд влево"><ArrowLeft /></button>
                <button className="icon-btn" onClick={() => moveSlide(1)} disabled={activeIndex === deck.slides.length - 1} title="Сдвинуть слайд вправо" aria-label="Сдвинуть слайд вправо"><ArrowRight /></button>
                <button className="icon-btn" onClick={duplicateSlide} title="Дублировать слайд" aria-label="Дублировать слайд"><Copy /></button>
                <button className="icon-btn" onClick={removeSlide} disabled={deck.slides.length < 2} title="Удалить слайд" aria-label="Удалить слайд"><Trash2 /></button>
              </div>
            </div>
            <div className="slides">
              {deck.slides.map((s, i) => (
                <button key={s.id} className="slide-tab" aria-current={s.id === active.id ? 'true' : undefined}
                  onClick={() => selectSlide(s.id)}>
                  <span className="slide-number">{String(i + 1).padStart(2, '0')}</span>
                  <span className="slide-title">{s.title || 'Без названия'}</span>
                </button>
              ))}
              <button className="slide-tab add-slide" onClick={() => insertSlide(newSlide(deck.slides.length + 1), deck.slides.length)}><Plus /> Новый слайд</button>
            </div>
          </section>
        </main>

        <aside className="inspector" aria-label="Свойства">
          <div className="inspector-header"><h2 className="panel-label">Свойства</h2></div>
          <details className="layers" open>
            <summary><Layers2 /> Слои <span>{active.elements.length}</span><ChevronDown className="layer-chevron" /></summary>
            {active.elements.length ? (
              <ol className="layer-list">
                {[...active.elements].reverse().map(el => {
                  const type = ELEMENT_LABELS[el.type]
                  const name = el.type === 'IMG' ? el.text.split('/').pop()
                    : el.type === 'ARC' || el.type === 'ARROWS' ? '' : el.text.trim()
                  return (
                    <li key={el.id}>
                      <button className="layer-row" aria-pressed={selectedId === el.id}
                        onClick={() => { setTool('select'); setSelectedId(el.id); setArrowPts([]); setCursor(null) }}>
                        <span className="layer-name">{name || type}</span>
                        {name && <span className="layer-type">{type}</span>}
                      </button>
                    </li>
                  )
                })}
              </ol>
            ) : <p className="note layer-empty">На слайде пока нет элементов</p>}
            {selected && (
              <div className="layer-actions slide-actions" role="group" aria-label="Действия со слоем">
                <button className="icon-btn" onClick={() => moveElLayer(selected.id, 'up')} disabled={selectedIndex === active.elements.length - 1} title="Поднять слой" aria-label="Поднять слой"><ArrowUp /></button>
                <button className="icon-btn" onClick={() => moveElLayer(selected.id, 'down')} disabled={selectedIndex === 0} title="Опустить слой" aria-label="Опустить слой"><ArrowDown /></button>
                <button className="icon-btn" onClick={duplicateSelected} title="Дублировать элемент" aria-label="Дублировать элемент"><Copy /></button>
                <button className="icon-btn" onClick={removeSelected} title="Удалить элемент" aria-label="Удалить элемент"><Trash2 /></button>
              </div>
            )}
          </details>
          {selected ? (
            <div className="section">
              <h3>Элемент · {selected.type}</h3>
              {selected.type === 'ARROWS' ? (
                <>
                  <div className="field"><label>Цвет</label>
                    <select value={selected.color || '#8B9CFF'} onChange={e => patchEl(selected.id, { color: e.target.value })}>
                      <option value={deck.settings.accent}>Акцент</option>
                      <option value="#ECECF2">Белый</option>
                      <option value="#0A0A10">Чёрный</option>
                      <option value="#9A9AA6">Серый</option>
                    </select>
                    <input type="color" value={selected.color || '#8B9CFF'} onChange={e => patchEl(selected.id, { color: e.target.value })} />
                  </div>
                  <div className="chips" style={{ marginBottom: 8 }}>
                    <button className="chip" onClick={() => {
                      const br = parseBranches(selected.text)
                      const s0 = br[0]?.[0] || { x: 0, y: 0 }
                      const offsetY = (br.length % 2 === 1 ? 1 : -1) * 90 * Math.ceil(br.length / 2)
                      patchEl(selected.id, { text: branchesToText([...br, [s0, { x: s0.x + 160, y: s0.y }, { x: s0.x + 160, y: s0.y + offsetY }, { x: s0.x + 280, y: s0.y + offsetY }]]) })
                    }}>+ ВЕТКА ОТ НАЧАЛА</button>
                    <button className="chip" onClick={() => {
                      const br = parseBranches(selected.text)
                      const b0 = br[0] || [{ x: 0, y: 0 }, { x: 200, y: 0 }]
                      const mid = b0[Math.floor(b0.length / 2)] || b0[b0.length - 1]
                      const offsetY = (br.length % 2 === 1 ? 1 : -1) * 100
                      patchEl(selected.id, { text: branchesToText([...br, [mid, { x: mid.x, y: mid.y + offsetY }, { x: mid.x + 160, y: mid.y + offsetY }]]) })
                    }}>+ ВЕТКА ОТ УЗЛА</button>
                  </div>
                  {parseBranches(selected.text).map((br, bi, all) => (
                    <div key={bi} className="field">
                      <label>Ветка {bi + 1}</label>
                      <span className="note" style={{ flex: 1 }}>{br.length} верш.</span>
                      <button className="chip" onClick={() => {
                        const last = br[br.length - 1]
                        const next = [...br, { x: last.x + 100, y: last.y }]
                        patchEl(selected.id, { text: branchesToText(all.map((b, i) => i === bi ? next : b)) })
                      }}>+ Т</button>
                      {all.length > 1 && (
                        <button className="chip" onClick={() => {
                          patchEl(selected.id, { text: branchesToText(all.filter((_, i) => i !== bi)) })
                        }}>✕</button>
                      )}
                    </div>
                  ))}
                  <div className="field"><label>Скругление</label><input className="range" type="range" min="0" max="60" step="2" value={selected.radius || 0} onChange={e => patchEl(selected.id, { radius: +e.target.value })} /><span className="note">{selected.radius || 0}px</span></div>
                  <div className="chips" style={{ marginBottom: 8 }}>
                    {[0, 14, 24, 40].map(rVal => (
                      <button key={rVal} className={`chip${(selected.radius || 0) === rVal ? ' active' : ''}`}
                        onClick={() => patchEl(selected.id, { radius: rVal })}>{rVal === 0 ? 'Острый' : `${rVal}px`}</button>
                    ))}
                  </div>
                  <div className="field"><label>Пунктир</label><input value={selected.dash ?? '7 7'} onChange={e => patchEl(selected.id, { dash: e.target.value })} placeholder="7 7 (пусто = сплошная)" /></div>
                  <div className="chips" style={{ marginBottom: 8 }}>
                    {[['', 'Сплошная'], ['7 7', 'Пунктир'], ['14 8', 'Длинный'], ['2 6', 'Точки']].map(([dVal, dLbl]) => (
                      <button key={dLbl} className={`chip${(selected.dash ?? '7 7') === dVal ? ' active' : ''}`}
                        onClick={() => patchEl(selected.id, { dash: dVal })}>{dLbl}</button>
                    ))}
                  </div>
                  <div className="field"><label>Путь</label><textarea value={selected.text} onChange={e => patchEl(selected.id, { text: e.target.value })} /></div>
                </>
              ) : selected.type === 'ARC' ? (
                <>
                  <div className="field"><label>Цвет</label>
                    <select value={selected.color || '#8B9CFF'} onChange={e => patchEl(selected.id, { color: e.target.value })}>
                      <option value={deck.settings.accent}>Акцент</option>
                      <option value="#ECECF2">Белый</option>
                      <option value="#0A0A10">Чёрный</option>
                      <option value="#9A9AA6">Серый</option>
                      <option value="#7FE0B5">Зелёный</option>
                    </select>
                    <input type="color" value={selected.color || '#8B9CFF'} onChange={e => patchEl(selected.id, { color: e.target.value })} />
                  </div>
                  <div className="field"><label>Толщина</label><input className="range" type="range" min="1" max="12" step="0.5" value={selected.stroke || 2} onChange={e => patchEl(selected.id, { stroke: +e.target.value })} /><span className="note">{selected.stroke || 2}px</span></div>
                  <div className="field"><label>Прогиб</label><input className="range" type="range" min="-450" max="450" step="5" value={selected.curve ?? -120} onChange={e => patchEl(selected.id, { curve: +e.target.value })} /><button className="chip" onClick={() => patchEl(selected.id, { curve: -(selected.curve ?? -120) })}>⇅</button></div>
                  <div className="field"><label>Пунктир</label><input value={selected.dash ?? '6 6'} onChange={e => patchEl(selected.id, { dash: e.target.value })} placeholder="6 6 (пусто = сплошная)" /></div>
                  <div className="chips" style={{ marginBottom: 6 }}>
                    {[['', 'Сплошная'], ['6 6', 'Пунктир'], ['14 8', 'Длинный'], ['2 6', 'Точки']].map(([dVal, dLbl]) => (
                      <button key={dLbl} className={`chip${(selected.dash ?? '') === dVal ? ' active' : ''}`}
                        onClick={() => patchEl(selected.id, { dash: dVal })}>{dLbl}</button>
                    ))}
                  </div>
                  <div className="field"><label>Прозрачн.</label><input className="range" type="range" min="0.1" max="1" step="0.05" value={selected.opacity ?? 1} onChange={e => patchEl(selected.id, { opacity: +e.target.value })} /><span className="note">{Math.round((selected.opacity ?? 1) * 100)}%</span></div>
                  <div className="field"><label>Наконечник</label><input type="checkbox" checked={!!selected.arrowEnd} onChange={e => patchEl(selected.id, { arrowEnd: e.target.checked })} /></div>
                  <div className="field"><label>Сдвиг W/H</label><input type="number" value={selected.w} onChange={e => patchEl(selected.id, { w: +e.target.value })} /><input type="number" value={selected.h} onChange={e => patchEl(selected.id, { h: +e.target.value })} /></div>
                </>
              ) : (
                <>
                  <div className="field"><label>Текст</label><textarea value={selected.text} onChange={e => patchEl(selected.id, { text: e.target.value })} /></div>
                  <div className="field"><label>Размер</label><input type="number" value={selected.size} onChange={e => patchEl(selected.id, { size: +e.target.value || 32 })} /></div>
                  <div className="chips" style={{ marginBottom: 8 }}>
                    {[['×0.5', 0.5], ['−15%', 0.85], ['+15%', 1.15], ['×1.5', 1.5]].map(([lbl, k]) => (
                      <button key={String(lbl)} className="chip" onClick={() => patchEl(selected.id, { size: Math.max(10, Math.round(selected.size * Number(k))) })}>{lbl}</button>
                    ))}
                  </div>
                </>
              )}
              {(selected.type === 'T' || selected.type === 'N') && (
                <div className="field"><label>Цвет</label>
                  <select value={selected.color} onChange={e => patchEl(selected.id, { color: e.target.value })}>
                    <option value="#ECECF2">Белый</option>
                    <option value="#0A0A10">Чёрный</option>
                    <option value={deck.settings.accent}>Акцент</option>
                    <option value="#8B9CFF">Синий</option>
                    <option value="#7FE0B5">Зелёный</option>
                    <option value="#FFB454">Янтарь</option>
                  </select>
                  <input type="color" value={selected.color} onChange={e => patchEl(selected.id, { color: e.target.value })} />
                </div>
              )}
              {selected.type === 'T' && (
                <>
                  <div className="field"><label>Рамка</label><input type="checkbox" checked={selected.frame} onChange={e => patchEl(selected.id, { frame: e.target.checked })} /></div>
                  {selected.frame && (
                    <>
                      <div className="field"><label>Цвет рамки</label>
                        <select value={selected.frameColor || '#8B9CFF'} onChange={e => patchEl(selected.id, { frameColor: e.target.value })}>
                          <option value={deck.settings.accent}>Акцент</option>
                          <option value="#ECECF2">Белый</option>
                          <option value="#0A0A10">Чёрный</option>
                          <option value="#8B9CFF">Синий</option>
                          <option value="#7FE0B5">Зелёный</option>
                          <option value="#FFB454">Янтарь</option>
                        </select>
                        <input type="color" value={selected.frameColor || '#8B9CFF'} onChange={e => patchEl(selected.id, { frameColor: e.target.value })} />
                      </div>
                      <div className="field"><label>Без заливки</label><input type="checkbox" checked={selected.frameNoFill} onChange={e => patchEl(selected.id, { frameNoFill: e.target.checked })} /></div>
                      {!selected.frameNoFill && (
                        <>
                          <div className="field"><label>Заливка</label>
                            <select value={selected.frameFill || '#161A33'} onChange={e => patchEl(selected.id, { frameFill: e.target.value })}>
                              <option value="#161A33">Тёмный</option>
                              <option value={deck.settings.accent}>Акцент</option>
                              <option value="#ECECF2">Белый</option>
                              <option value="#0A0A10">Чёрный</option>
                              <option value="#8B9CFF">Синий</option>
                              <option value="#7FE0B5">Зелёный</option>
                            </select>
                            <input type="color" value={selected.frameFill || '#161A33'} onChange={e => patchEl(selected.id, { frameFill: e.target.value })} />
                          </div>
                          <div className="field"><label>Прозрачн.</label><input className="range" type="range" min="0" max="1" step="0.05" value={selected.frameFillAlpha ?? 0.35} onChange={e => patchEl(selected.id, { frameFillAlpha: +e.target.value })} /><span className="note">{Math.round((selected.frameFillAlpha ?? 0.35) * 100)}%</span></div>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
              {selected.type === 'P' && (
                <div className="field"><label>Стиль</label><select value={selected.style} onChange={e => patchEl(selected.id, { style: e.target.value })}>
                  <option value="pa">Акцент</option><option value="pk">Чёрная</option><option value="pw">Белая</option><option value="po">Обводка</option>
                </select></div>
              )}
              {(selected.type === 'T' || selected.type === 'P') && (
                <>
                  <div className="field"><label>Зачеркнуть</label><input type="checkbox" checked={!!selected.strike} onChange={e => patchEl(selected.id, { strike: e.target.checked })} /></div>
                  {selected.strike && (
                    <div className="field"><label>Цвет линии</label>
                      <select value={selected.strikeColor || deck.settings.accent} onChange={e => patchEl(selected.id, { strikeColor: e.target.value })}>
                        <option value={deck.settings.accent}>Акцент</option>
                        <option value="#8B9CFF">Синий</option>
                        <option value="#ECECF2">Белый</option>
                        <option value="#0A0A10">Чёрный</option>
                        <option value="#7FE0B5">Зелёный</option>
                        <option value="#FF5C5C">Красный</option>
                      </select>
                      <input type="color" value={selected.strikeColor || deck.settings.accent} onChange={e => patchEl(selected.id, { strikeColor: e.target.value })} />
                    </div>
                  )}
                </>
              )}
              <div className="field"><label>X / Y</label><input type="number" value={selected.x} onChange={e => patchEl(selected.id, { x: +e.target.value })} /><input type="number" value={selected.y} onChange={e => patchEl(selected.id, { y: +e.target.value })} /></div>
              <div className="field">
                <label>Слой</label>
                <div className="chips">
                  <button className="chip" title="На задний план" onClick={() => moveElLayer(selected.id, 'back')}>▼ ЗАД</button>
                  <button className="chip" title="Ниже на 1" onClick={() => moveElLayer(selected.id, 'down')}>↓</button>
                  <button className="chip" title="Выше на 1" onClick={() => moveElLayer(selected.id, 'up')}>↑</button>
                  <button className="chip" title="На передний план" onClick={() => moveElLayer(selected.id, 'front')}>▲ ПЕРЕД</button>
                </div>
              </div>
              {selected.type === 'IMG' && (
                <>
                  <div className="field"><label>W / H</label><input type="number" value={selected.w} onChange={e => patchEl(selected.id, { w: +e.target.value })} /><input type="number" value={selected.h} onChange={e => patchEl(selected.id, { h: +e.target.value })} /></div>
                  <div className="chips" style={{ marginBottom: 6 }}>
                    {[['×0.5', 0.5], ['−15%', 0.85], ['+15%', 1.15], ['×1.5', 1.5], ['×2', 2]].map(([lbl, k]) => (
                      <button key={String(lbl)} className="chip" onClick={() => patchEl(selected.id, { w: Math.max(20, Math.round(selected.w * Number(k))), h: Math.max(20, Math.round(selected.h * Number(k))) })}>{lbl}</button>
                    ))}
                  </div>
                  <div className="field"><label>Прозрачн.</label><input className="range" type="range" min="0.05" max="1" step="0.05" value={selected.opacity ?? 1} onChange={e => patchEl(selected.id, { opacity: +e.target.value })} /><span className="note">{Math.round((selected.opacity ?? 1) * 100)}%</span></div>
                  <div className="field">
                    <label>Трансформ</label>
                    <div className="chips">
                      <button className={`chip${selected.flipX ? ' active' : ''}`} title="Отразить по горизонтали" onClick={() => patchEl(selected.id, { flipX: !selected.flipX })}>⇄ ГОРИЗ.</button>
                      <button className={`chip${selected.flipY ? ' active' : ''}`} title="Отразить по вертикали" onClick={() => patchEl(selected.id, { flipY: !selected.flipY })}>⇅ ВЕРТ.</button>
                      <button className="chip" title="Повернуть на 90°" onClick={() => patchEl(selected.id, { rot: ((selected.rot || 0) + 90) % 360 })}>↻ 90°</button>
                    </div>
                  </div>
                  <div className="field"><label>Угол °</label><input type="number" value={selected.rot || 0} onChange={e => patchEl(selected.id, { rot: +e.target.value || 0 })} /></div>
                  <div className="field"><label>Фильтр</label>
                    <select value={artFilter} onChange={e => setArtFilter(e.target.value)}>
                      <option value="two_tone_stipple">Two-Tone Stipple</option>
                      <option value="stipple">Stipple</option>
                      <option value="bayer_dither">Bayer Dither</option>
                      <option value="ascii_art">ASCII Art</option>
                      <option value="edge_blueprint">Edge Blueprint</option>
                      <option value="halftone">Halftone</option>
                      <option value="grain">Grain</option>
                    </select>
                  </div>
                  <div className="chips" style={{ marginTop: 4 }}>
                    <label className="chip" style={{ cursor: 'pointer' }}>
                      {artBusy ? 'ОБРАБОТКА…' : '+ ЗАГРУЗИТЬ И ПРОГНАТЬ'}
                      <input type="file" accept="image/*" hidden disabled={artBusy} onChange={async e => {
                        const f = e.target.files?.[0]
                        if (!f) return
                        setArtBusy(true)
                        try {
                          const fd = new FormData()
                          fd.append('file', f)
                          fd.append('filter', artFilter)
                          fd.append('color', '#ECECF2')
                          fd.append('accent_color', deck.settings.accent || '#8B9CFF')
                          const r = await fetch('/api/art/process', { method: 'POST', body: fd })
                          if (!r.ok) throw new Error(await r.text())
                          const d = await r.json()
                          patchEl(selected.id, { text: d.path, w: Math.min(680, d.width), h: Math.round(d.height * Math.min(680, d.width) / d.width) })
                          refreshAssets()
                        } catch (err) {
                          setMsg(`Арт: ${(err as Error).message}`)
                        } finally {
                          setArtBusy(false)
                          e.target.value = ''
                        }
                      }} />
                    </label>
                  </div>
                  <div className="chips" style={{ marginTop: 6 }}>
                    {(['xi', 'studio', 'gen', 'all'] as const).map(g => (
                      <button key={g} className={`chip${assetGroup === g ? ' active' : ''}`}
                        onClick={() => setAssetGroup(g)}>
                        {g === 'xi' ? 'XI-DECK' : g === 'studio' ? 'STUDIO' : g === 'gen' ? 'GEN' : 'ВСЕ'}
                      </button>
                    ))}
                  </div>
                  <div className="asset-grid">
                    {assets.filter(a => assetGroup === 'all' || (a.group || 'studio') === assetGroup).map(a => (
                      <button key={a.path} className={`asset-item${selected.text === a.path ? ' active' : ''}`}
                        title={a.path}
                        onClick={e => {
                          const im = e.currentTarget.querySelector('img')
                          const nw = im?.naturalWidth || 0
                          const nh = im?.naturalHeight || 0
                          if (nw > 0 && nh > 0) {
                            const w = Math.min(680, nw)
                            const h = Math.round(w * nh / nw)
                            patchEl(selected.id, { text: a.path, w, h })
                          } else {
                            patchEl(selected.id, { text: a.path })
                          }
                        }}>
                        <img src={a.url} alt={a.name} loading="lazy" />
                        <span>{a.name}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              <div className="note">Клик по пустому месту слайда — вернуться к настройкам слайда.</div>
            </div>
          ) : (
            <>
            <div className="section">
              <h3>Слайд</h3>
              <div className="field"><label>Заголовок</label><input value={active?.title || ''} onChange={e => patchSlide({ title: e.target.value })} /></div>
              <div className="field"><label>Подзаголовок</label><input value={active?.sub || ''} onChange={e => patchSlide({ sub: e.target.value })} /></div>
              {active?.gb !== undefined ? (
                <div className="field">
                  <label>Вывод GB</label>
                  <textarea value={active.gb} onChange={e => patchSlide({ gb: e.target.value })} />
                  <button className="chip" title="Удалить вывод GB" onClick={() => patchSlide({ gb: undefined })}>✕</button>
                </div>
              ) : (
                <div className="chips" style={{ marginBottom: 8 }}>
                  <button className="chip" onClick={() => patchSlide({ gb: 'Главный вывод слайда одной строкой.' })}>+ Вывод снизу</button>
                </div>
              )}
              <div className="field"><label>Фон</label><input aria-label="Цвет фона" readOnly value={bgHex} /><span className="swatch" style={{ backgroundColor: bgHex }} /></div>
              <div className="chips">
                <button className={`chip${!active?.sec && baseTheme === 'night' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #07080D' }}
                  onClick={() => patchSlide({ theme: 'night', sec: '' })}>Тёмная</button>
                <button className={`chip${!active?.sec && baseTheme === 'paper' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #F4F5F1' }}
                  onClick={() => patchSlide({ theme: 'paper', sec: '' })}>Светлая</button>
              </div>
              <div className="chips" style={{ marginTop: 6 }}>
                <button className={`chip${baseTheme === 'night' && active?.sec === 'blue' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #0F1440', background: 'rgba(15,20,64,.55)' }}
                  onClick={() => patchSlide({ theme: 'night', sec: 'blue' })}>Синий</button>
                <button className={`chip${baseTheme === 'night' && active?.sec === 'green' ? ' active' : ''}`}
                  style={{ borderLeft: '4px solid #09211A', background: 'rgba(9,33,26,.55)' }}
                  onClick={() => patchSlide({ theme: 'night', sec: 'green' })}>Зелёный</button>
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

            <div className="section">
              <h3>Текстура фона</h3>
              <div className="chips">
                {[...TEXTURES, ...PARTICLES].map(([k, label]) => (
                  <button key={k} className={`chip${bg.kind === k && bg.enabled ? ' active' : ''}`}
                    onClick={() => patchBg({ enabled: k !== 'none', kind: k })}>{label}</button>
                ))}
              </div>
              <div className="field"><label>Яркость</label><input className="range" type="range" min="0" max="1" step="0.05" value={bg.opacity} onChange={e => patchBg({ opacity: +e.target.value })} /></div>
              <div className="field"><label>Плотность</label><input className="range" type="range" min="0" max="1" step="0.05" value={bg.intensity} onChange={e => patchBg({ intensity: +e.target.value })} /></div>
              {bg.kind === 'pixels' && (
                <div className="field"><label>Пиксель</label><input className="range" type="range" min="4" max="64" step="2" value={bg.cell} onChange={e => patchBg({ cell: +e.target.value })} /><span className="note">{bg.cell}px</span></div>
              )}
              <div className="field"><label>Зерно</label><input type="number" value={bg.seed} onChange={e => patchBg({ seed: +e.target.value || 0 })} /><button className="chip" onClick={() => patchBg({ seed: Math.floor(Math.random() * 99999) })}>RAND</button></div>
              <div className="field"><label>Цвет</label>
                <select value={bg.color} onChange={e => patchBg({ color: e.target.value as 'accent' | 'fg' })}>
                  <option value="accent">акцент</option><option value="fg">основной</option>
                </select>
              </div>
              <div className="note">Все эффекты детерминированы: seed + параметры дают одинаковый результат в превью и PDF.</div>
            </div>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
