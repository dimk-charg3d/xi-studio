import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { alignOffsets, boundsBetween, distributeOffsets, enclosingBounds, intersects, SLIDE_BOUNDS, SLIDE_SIZE, snapMovement } from './layout'
import type { Axis, Bounds, Guides, Point } from './layout'
import { useCanvasView } from './useCanvasView'
import { slidePreviewDocument } from './slidePreview'
import AssetCatalog from './AssetCatalog'
import DataWidgetInspector from './DataWidgetInspector'
import { newWidget, WIDGET_HEIGHT, WIDGET_WIDTH, widgetColor, XI_BLUE, XI_BLUE_ON_LIGHT } from './dataWidgets'
import type { WidgetData } from './dataWidgets'
import { renderDataWidget, renderMetricCard } from './renderDataWidget'
import type { AssetItem, ImageSize } from './assetCatalog'

import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChartColumn, ChevronDown, Circle, Copy, Download, Hash, Image,
  Eye, EyeOff, FileDown, FileUp, FileText, GripVertical, Hand, Layers2, LibraryBig, Lock, Magnet, Minus, MousePointer2, Plus, RectangleHorizontal, Redo2, Save, Slash, Spline,
  Scan, Square, Table2, Trash2, TrendingUp, Type, Undo2, Unlock,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

type Tool = 'select' | 'P' | 'T' | 'IMG' | 'ARROWS' | 'ARC' | 'N' | 'CHART' | 'TABLE' | 'RECT' | 'ELLIPSE' | 'LINE' | 'KPI'
type El = { id: string; type: Exclude<Tool, 'select'>; text: string; data?: WidgetData; metricValue?: string; metricNote?: string; metricColor?: string; hidden?: boolean; locked?: boolean; x: number; y: number; size: number; style: string; w: number; h: number; opacity?: number; flipX?: boolean; flipY?: boolean; invert?: boolean; rot?: number; curve?: number; dash?: string; arrowEnd?: boolean; radius?: number; strike?: boolean; strikeColor?: string; color: string; outline: boolean; stroke: number; frame: boolean; frameColor: string; frameNoFill: boolean; frameFill: string; frameFillAlpha: number }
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

function isShape(type: Tool) {
  return type === 'RECT' || type === 'ELLIPSE'
}

function isSegment(type: Tool) {
  return type === 'ARC' || type === 'LINE'
}

function hasBoxSize(type: Tool) {
  return type === 'IMG' || type === 'CHART' || type === 'TABLE' || type === 'KPI' || isShape(type)
}

function segmentCurve(el: El) {
  return el.type === 'LINE' ? 0 : el.curve ?? -120
}

function newEl(type: El['type'], x: number, y: number): El {
  const base: El = { id: uid(), type, text: '', x, y, size: 32, style: 'pa', w: 420, h: 260, color: '#ECECF2', outline: false, stroke: 2, frame: false, frameColor: '#8B9CFF', frameNoFill: true, frameFill: '#161A33', frameFillAlpha: 0.35 }
  if (type === 'CHART' || type === 'TABLE') return {
    ...base, w: WIDGET_WIDTH, h: WIDGET_HEIGHT,
    text: type === 'CHART' ? 'Диаграмма' : 'Таблица',
    data: newWidget(type === 'CHART' ? 'chart' : 'table'),
  }
  if (type === 'KPI') return {
    ...base, w: 600, h: 300, text: 'Выручка', metricValue: '₽ 2,4 млн', metricNote: '+13% к прошлому месяцу',
  }
  if (isShape(type)) return {
    ...base, w: type === 'ELLIPSE' ? 300 : 500, h: type === 'ELLIPSE' ? 230 : 250, color: XI_BLUE,
    frameColor: XI_BLUE, stroke: 3, radius: 24, opacity: .14,
  }
  if (type === 'LINE') return { ...base, w: 320, h: 0, stroke: 4, dash: '', opacity: 1, color: XI_BLUE }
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

const SLIDE_TEMPLATES = [
  ['blank', 'Пустой'],
  ['cover', 'Обложка'],
  ['compare', 'Сравнение'],
  ['metrics', 'Метрики'],
  ['image', 'Текст и изображение'],
] as const
type SlideTemplate = typeof SLIDE_TEMPLATES[number][0]

function templateSlide(n: number, template: SlideTemplate): Slide {
  const slide: Slide = { ...newSlide(n), theme: 'night', sub: '', elements: [] }
  const text = (value: string, x: number, y: number, size = 40): El => ({
    ...newEl('T', x, y), text: value, size,
  })
  const tag = (value: string, x: number, y: number): El => ({
    ...newEl('P', x, y), text: value,
  })
  switch (template) {
    case 'blank': return slide
    case 'cover':
      return {
        ...slide, title: 'Обложка',
        elements: [tag('Питч-презентация', 140, 320), text('Название проекта', 140, 420, 108),
          text('Одна строка о том, что вы создаёте', 140, 600, 42)],
      }
    case 'compare':
      return {
        ...slide, title: 'Сравнение',
        elements: [tag('Вариант А', 140, 270), tag('Вариант Б', 1010, 270),
          text('Преимущества', 140, 390, 58), text('Преимущества', 1010, 390, 58),
          text('Ключевое отличие', 140, 530), text('Ключевое отличие', 1010, 530)],
      }
    case 'metrics':
      return {
        ...slide, title: 'Метрики',
        elements: [140, 730, 1320].flatMap((x, i) => [
          tag(`Показатель ${i + 1}`, x, 350), text('—', x, 450, 104), text('Единица измерения', x, 630, 34),
        ]),
      }
    case 'image':
      return {
        ...slide, title: 'Текст и изображение',
        elements: [tag('Контекст', 140, 280), text('Главная мысль', 140, 400, 64),
          text('Добавьте короткое пояснение', 140, 550, 34),
          { ...newEl('IMG', 1010, 250), w: 730, h: 540 }],
      }
  }
}

function defaultDeck(): Deck {
  return { title: 'Новая колода', settings: { ...DEFAULT_SETTINGS }, slides: [newSlide(1)] }
}

function parseProject(raw: string): Deck {
  const parsed: unknown = JSON.parse(raw)
  const value = parsed as { format?: string; version?: number; deck?: Deck }
  if (!value || value.format !== 'xi-studio-project' || value.version !== 1 || !value.deck ||
    typeof value.deck.title !== 'string' || !Array.isArray(value.deck.slides) || !value.deck.slides.length) {
    throw new Error('Файл проекта XI Studio не распознан')
  }
  const validTypes = new Set(['P', 'T', 'IMG', 'ARROWS', 'ARC', 'N', 'CHART', 'TABLE', 'RECT', 'ELLIPSE', 'LINE', 'KPI'])
  const ids = new Set<string>()
  for (const slide of value.deck.slides) {
    if (!slide || typeof slide.id !== 'string' || !slide.id || ids.has(slide.id) ||
      typeof slide.title !== 'string' || !['night', 'paper'].includes(slide.theme) || !Array.isArray(slide.elements)) {
      throw new Error('Некорректный слайд в файле проекта')
    }
    ids.add(slide.id)
    const elements = new Set<string>()
    for (const el of slide.elements) {
      if (!el || typeof el.id !== 'string' || !el.id || elements.has(el.id) || !validTypes.has(el.type) ||
        typeof el.text !== 'string' || ![el.x, el.y, el.w, el.h, el.size].every(Number.isFinite)) {
        throw new Error('Некорректный элемент в файле проекта')
      }
      if ((el.type === 'CHART' || el.type === 'TABLE') && el.data &&
        (el.data.type !== (el.type === 'CHART' ? 'chart' : 'table') ||
        (el.data.type === 'chart' && (typeof el.data.seriesSource !== 'string' || typeof el.data.depthSource !== 'string')) ||
        (el.data.type === 'table' && typeof el.data.source !== 'string'))) {
        throw new Error('Некорректные данные диаграммы или таблицы')
      }
      elements.add(el.id)
    }
    slide.bg = { ...bg0(), ...slide.bg }
  }
  value.deck.settings = { ...DEFAULT_SETTINGS, ...value.deck.settings }
  return value.deck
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
            stroke: isShape(e.type) ? e.stroke ?? 2 : e.stroke || 2,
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

function elToDsl(e: El, dark: boolean): string {
  if (e.type === 'CHART' || e.type === 'TABLE') {
    const data = e.data ?? newWidget(e.type === 'CHART' ? 'chart' : 'table')
    const svg = renderDataWidget(data, e.text, dark, e.w, e.h)
    return `{SVG(${q(svg)}, ${e.x}, ${e.y}, ${e.w}, ${e.h})}`
  }
  if (e.type === 'KPI') {
    const svg = renderMetricCard(e.text, e.metricValue ?? '', e.metricNote ?? '', e.metricColor, dark, e.w, e.h)
    return `{SVG(${q(svg)}, ${e.x}, ${e.y}, ${e.w}, ${e.h})}`
  }
  if (isShape(e.type)) {
    const stroke = Math.max(0, Math.min(e.stroke, e.w / 2, e.h / 2))
    const inset = stroke / 2
    const paint = `fill="${widgetColor(e.color, XI_BLUE)}" fill-opacity="${e.opacity ?? .14}" stroke="${widgetColor(e.frameColor, XI_BLUE)}" stroke-width="${stroke}"`
    const svg = e.type === 'RECT'
      ? `<rect x="${inset}" y="${inset}" width="${e.w - stroke}" height="${e.h - stroke}" rx="${Math.min(e.radius ?? 0, (e.w - stroke) / 2, (e.h - stroke) / 2)}" ${paint}/>`
      : `<ellipse cx="${e.w / 2}" cy="${e.h / 2}" rx="${(e.w - stroke) / 2}" ry="${(e.h - stroke) / 2}" ${paint}/>`
    return `{SVG(${q(svg)}, ${e.x}, ${e.y}, ${e.w}, ${e.h})}`
  }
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
    if (e.invert) styles.push('filter:invert(1)')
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
  if (isSegment(e.type)) {
    const g = arcGeom(e.x, e.y, e.w, e.h, segmentCurve(e))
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

function bodyOf(s: Slide, includeHidden = false): string {
  const base = s.elements.flatMap(el => {
    if (el.hidden && !includeHidden) return []
    const dsl = elToDsl(el, s.theme !== 'paper')
    return [el.hidden ? `<div hidden>${dsl}</div>` : dsl]
  }).join('\n')
  const gbText = (s.gb || '').trim()
  if (!gbText) return base
  return (base ? base + '\n' : '') + `{GB(${q(gbText)})}`
}

type Pt = { x: number; y: number }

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
  return { d: curve === 0 ? `M${x} ${y} L${x2} ${y2}` : `M${x} ${y} Q${cx} ${cy} ${x2} ${y2}`, cx, cy, vx, vy, mx, my, nx, ny, x2, y2 }
}

function elBox(e: El) {
  if (hasBoxSize(e.type)) return { w: e.w, h: e.h }
  if (e.type === 'N') return { w: 46, h: 46 }
  if (e.type === 'ARROWS') return { w: Math.max(80, e.w), h: 4 }
  return { w: Math.max(90, e.text.length * e.size * 0.62), h: Math.max(28, e.size * 1.35) }
}

function elementBounds(el: El): Bounds {
  if (el.type === 'ARROWS') {
    return enclosingBounds(parseBranches(el.text).flat().map(pt => ({
      x: el.x + pt.x, y: el.y + pt.y, w: 0, h: 0,
    })))
  }
  if (isSegment(el.type)) {
    const { cx, cy, x2, y2 } = arcGeom(el.x, el.y, el.w, el.h, segmentCurve(el))
    const range = (start: number, control: number, end: number) => {
      const t = (start - control) / (start - 2 * control + end)
      const peak = t > 0 && t < 1 ? (1 - t) ** 2 * start + 2 * (1 - t) * t * control + t ** 2 * end : start
      return [Math.min(start, end, peak), Math.max(start, end, peak)]
    }
    const [x, right] = range(el.x, cx, x2)
    const [y, bottom] = range(el.y, cy, y2)
    return { x, y, w: right - x, h: bottom - y }
  }
  const { w, h } = elBox(el)
  if (el.type === 'IMG' && el.rot) {
    const radians = el.rot * Math.PI / 180
    const width = Math.abs(Math.cos(radians) * w) + Math.abs(Math.sin(radians) * h)
    const height = Math.abs(Math.sin(radians) * w) + Math.abs(Math.cos(radians) * h)
    return { x: el.x + (w - width) / 2, y: el.y + (h - height) / 2, w: width, h: height }
  }
  return { x: el.x, y: el.y, w, h }
}

type DragKind = 'move' | 'vertex' | 'resize' | 'arc'
type DragPreview = Pt & {
  id: string; kind: DragKind; w?: number; h?: number; size?: number; curve?: number; branches?: Pt[][]
  offset?: Point; guides?: Guides
}
type DragState = {
  source: El; pointerId: number; pointer: Point; moved: boolean; kind: DragKind; index: number
  branchIdx: number; branches: Pt[][]; group: El[]; bounds: Bounds; targets: Bounds[]
}

const TEXTURES: [string, string][] = [
  ['none', 'НЕТ'], ['noise', 'ШУМ'], ['halftone', 'ПОЛУТОН'],
  ['waves', 'ВОЛНЫ'], ['orbit', 'ОРБИТЫ'], ['wash', 'ЗАЛИВКА'],
  ['pixels', 'ПИКСЕЛИ'],
]
const PARTICLES: [string, string][] = [
  ['particles', 'ЧАСТИЦЫ'], ['stars', 'ЗВЁЗДЫ'], ['twinkle', 'МЕРЦАНИЕ'],
]

const TOOL_GROUPS: [string, [Tool, LucideIcon, string][]][] = [
  ['Содержимое', [
    ['P', Square, 'Плашка'], ['T', Type, 'Текст'], ['IMG', Image, 'Картинка'], ['N', Hash, 'Номер'],
  ]],
  ['Фигуры и линии', [
    ['RECT', RectangleHorizontal, 'Прямоугольник'], ['ELLIPSE', Circle, 'Эллипс'], ['LINE', Slash, 'Линия'],
    ['ARROWS', ArrowRight, 'Стрелка'], ['ARC', Spline, 'Дуга'],
  ]],
  ['Данные', [
    ['CHART', ChartColumn, 'Диаграмма'], ['TABLE', Table2, 'Таблица'], ['KPI', TrendingUp, 'KPI-карточка'],
  ]],
]
const TOOL_ICONS = new Map(TOOL_GROUPS.flatMap(([, tools]) => tools.map(([type, icon]) => [type, icon] as const)))
const ELEMENT_LABELS = {
  P: 'Плашка', T: 'Текст', IMG: 'Картинка', ARROWS: 'Стрелка', ARC: 'Дуга', N: 'Номер',
  CHART: 'Диаграмма', TABLE: 'Таблица', RECT: 'Прямоугольник', ELLIPSE: 'Эллипс', LINE: 'Линия', KPI: 'KPI-карточка',
}
const TOOL_SHORTCUTS: Partial<Record<string, Tool>> = {
  KeyV: 'select', KeyT: 'T', KeyR: 'RECT', KeyO: 'ELLIPSE', KeyL: 'LINE',
}
const SHORTCUT_LABELS = Object.fromEntries(Object.entries(TOOL_SHORTCUTS).map(([code, tool]) => [tool, code.slice(3)]))
type MarqueeDrag = { pointerId: number; client: Point; start: Point; extend: boolean }
type LayerDrop = { id: string; side: 'above' | 'below' }
type CanvasTextEdit = { id: string; slideId: string; value: string }

function isCanvasText(type: Tool) {
  return type === 'T' || type === 'P' || type === 'N'
}
const ARROW_STEP: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
}
const SLIDE_BACKGROUNDS: { title: string; theme: Slide['theme']; sec: string; color: string }[] = [
  { title: 'Тёмная', theme: 'night', sec: '', color: '#07080d' },
  { title: 'Светлая', theme: 'paper', sec: '', color: '#f4f5f1' },
  { title: 'Синий', theme: 'night', sec: 'blue', color: '#0f1440' },
  { title: 'Зелёный', theme: 'night', sec: 'green', color: '#09211a' },
]
const PALETTE: [string, string, string][] = [
  ['Синий', '#8B9CFF', '#4B55D6'],
  ['Зелёный', '#7FE0B5', '#1E8E5A'],
  ['Янтарь', '#E8A33D', '#B26F1B'],
  ['Белый', '#ECECF2', '#9A9AA6'],
  ['Чёрный', '#0A0A10', '#3A3A44'],
]

const TOOL_HINT: Record<Tool, string> = {
  select: 'Потяните от пустого места, чтобы выделить рамкой. Shift добавляет к выделению.',
  P: 'Клик по слайду поставит плашку. Текст и стиль — в панели справа.',
  T: 'Клик по слайду поставит крупный текст.',
  IMG: 'Клик по слайду поставит картинку. Путь — в панели справа.',
  CHART: 'Клик по слайду добавит диаграмму. Вид и данные можно изменить в свойствах.',
  TABLE: 'Клик по слайду добавит таблицу. Заполните ячейки или вставьте данные из буфера.',
  KPI: 'Клик по слайду добавит карточку. В свойствах можно задать показатель, значение и подпись.',
  RECT: 'Клик по слайду добавит прямоугольник. В свойствах меняются заливка, обводка и скругление.',
  ELLIPSE: 'Клик по слайду добавит эллипс. Задайте одинаковую ширину и высоту для круга.',
  LINE: 'Первый клик задаёт начало линии, второй — конец.',
  ARROWS: 'Shift+клик — поставить доп. точку, обычный клик — завершить. Двойной клик по линии — добавить точку.',
  ARC: 'Первый клик — начало дуги, второй — конец. За среднюю точку можно гнуть дугу.',
  N: 'Клик по слайду поставит пронумерованный кружок.',
}

export default function App() {
  const [deck, setDeck] = useState<Deck>(loadDeck)
  const [past, setPast] = useState<Deck[]>([])
  const [future, setFuture] = useState<Deck[]>([])
  const [activeId, setActiveId] = useState(() => deck.slides[0]?.id || '')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [tool, setTool] = useState<Tool>('select')
  const [arrowPts, setArrowPts] = useState<Pt[]>([])
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [preview, setPreview] = useState<{ html: string; token: string; slideId: string; elements: El[] } | null>(null)
  const [measured, setMeasured] = useState<Map<El, Bounds>>(() => new Map())
  const dragRef = useRef<DragState | null>(null)
  const marqueeDrag = useRef<MarqueeDrag | null>(null)
  const [marquee, setMarquee] = useState<Bounds | null>(null)
  const [textEdit, setTextEdit] = useState<CanvasTextEdit | null>(null)
  const editActive = useRef(false)
  const canvasTextRef = useRef<HTMLTextAreaElement>(null)
  const layerDrag = useRef<{ id: string; slideId: string } | null>(null)
  const [layerDrop, setLayerDrop] = useState<LayerDrop | null>(null)
  const view = useCanvasView(dragRef, marqueeDrag)
  const { scale } = view
  const [snap, setSnap] = useState(true)
  const [serverId, setServerId] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [catalogMode, setCatalogMode] = useState<'insert' | 'replace' | null>(null)
  const [artFilter, setArtFilter] = useState('two_tone_stipple')
  const [artBusy, setArtBusy] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const templateRef = useRef<HTMLDialogElement>(null)
  const provRef = useRef<DragPreview | null>(null)
  const [prov, setProv] = useState<DragPreview | null>(null)

  const active = deck.slides.find(s => s.id === activeId) || deck.slides[0]
  const activeIndex = deck.slides.indexOf(active)
  const selection = active.elements.filter(el => selectedIds.includes(el.id) && !el.hidden && !el.locked)
  const selected = selection.length === 1 ? selection[0] : null
  const selectedWidget = selected?.type === 'CHART' || selected?.type === 'TABLE'
    ? selected.data ?? newWidget(selected.type === 'CHART' ? 'chart' : 'table') : null
  const selectedIndex = selected ? active.elements.indexOf(selected) : -1

  const boundsOf = (el: El) => measured.get(el) ?? elementBounds(el)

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
    setSelectedIds([])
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
  const reorderLayer = (from: number, to: number) => {
    if (from < 0 || from === to) return
    const elements = [...active.elements]
    const [item] = elements.splice(from, 1)
    elements.splice(to, 0, item)
    patchSlide({ elements })
  }

  const moveElLayer = (id: string, mode: 'back' | 'down' | 'up' | 'front') => {
    const index = active.elements.findIndex(el => el.id === id)
    const last = active.elements.length - 1
    const to = mode === 'back' ? 0 : mode === 'front' ? last
      : mode === 'down' ? Math.max(0, index - 1) : Math.min(last, index + 1)
    reorderLayer(index, to)
  }

  const clearLayerDrag = () => {
    layerDrag.current = null
    setLayerDrop(null)
  }

  const layerDropAt = (event: React.DragEvent<HTMLOListElement>): LayerDrop | null => {
    if (layerDrag.current?.slideId !== active.id) return null
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLLIElement>('[data-layer-id]'))
    const next = rows.find(row => {
      const { top, height } = row.getBoundingClientRect()
      return event.clientY < top + height / 2
    })
    const id = (next ?? rows[rows.length - 1])?.dataset.layerId
    return id && id !== layerDrag.current.id ? { id, side: next ? 'above' : 'below' } : null
  }

  const moveLayerOver = (event: React.DragEvent<HTMLOListElement>) => {
    const target = layerDropAt(event)
    if (!target) { setLayerDrop(null); return }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setLayerDrop(previous => previous?.id === target.id && previous.side === target.side ? previous : target)
  }

  const dropLayer = (event: React.DragEvent<HTMLOListElement>) => {
    const drop = layerDropAt(event)
    const dragged = active.elements.findIndex(el => el.id === layerDrag.current?.id)
    const nearby = active.elements.findIndex(el => el.id === drop?.id)
    if (!drop || dragged < 0 || nearby < 0) return
    event.preventDefault()
    clearLayerDrag()
    const to = nearby + (drop.side === 'above' ? 1 : 0) - (dragged < nearby ? 1 : 0)
    reorderLayer(dragged, to)
  }

  const patchBg = (patch: Partial<Bg>) => {
    if (!active) return
    commit({ ...deck, slides: deck.slides.map(s => s.id === active.id ? { ...s, bg: { ...s.bg, ...patch } } : s) })
  }
  const addEl = (type: El['type'], x: number, y: number) => {
    if (!active) return
    const base = newEl(type, x, y)
    const el = hasBoxSize(type) && type !== 'IMG' ? {
      ...base,
      x: Math.max(0, Math.min(x, SLIDE_SIZE.w - base.w)),
      y: Math.max(0, Math.min(y, SLIDE_SIZE.h - base.h)),
    } : base
    commit({ ...deck, slides: deck.slides.map(s => s.id === active.id ? { ...s, elements: [...s.elements, el] } : s) })
    setSelectedIds([el.id])
    setTool('select')
  }
  const selectElement = (id: string, extend: boolean) => {
    setSelectedIds(ids => extend ? ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id] : [id])
  }

  const updateLayers = (el: El, field: 'hidden' | 'locked') => {
    patchEl(el.id, { [field]: !el[field] })
    setSelectedIds(ids => ids.filter(id => id !== el.id))
  }

  const removeSelected = () => {
    if (!selection.length) return
    patchSlide({ elements: active.elements.filter(el => !selection.includes(el)) })
    setSelectedIds([])
  }

  const duplicateSelected = () => {
    if (!selection.length) return
    const copies = selection.map(el => ({ ...el, id: uid(), x: el.x + 30, y: el.y + 30 }))
    patchSlide({ elements: [...active.elements, ...copies] })
    setSelectedIds(copies.map(el => el.id))
  }

  const moveElements = (elements: El[], offsets: Point[]) => {
    const changes = new Map(elements.map((el, index) => [el.id, offsets[index]]))
    if (offsets.every(offset => offset.x === 0 && offset.y === 0)) return
    patchSlide({ elements: active.elements.map(el => {
      const offset = changes.get(el.id)
      return offset ? { ...el, x: el.x + offset.x, y: el.y + offset.y } : el
    }) })
  }

  const arrangeSelection = (axis: Axis, anchor: 0 | 1 | 2 | 'gap') => {
    if (selection.length < (anchor === 'gap' ? 3 : 2)) return
    const bounds = selection.map(boundsOf)
    const offsets = anchor === 'gap' ? distributeOffsets(bounds, axis) : alignOffsets(bounds, axis, anchor)
    moveElements(selection, offsets.map(value => ({ x: 0, y: 0, [axis]: value })))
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
        const r = await fetch('/api/render/preview?annotate=1', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: request.signal,
        })
        if (!r.ok) throw new Error(await r.text())
        const data = await r.json() as { html: string }
        if (request.signal.aborted) return
        const token = uid()
        setPreview({
          html: slidePreviewDocument(data.html, activeIndex, token),
          token,
          slideId: active.id,
          elements: active.elements.filter(el => !el.hidden),
        })
      } catch (e) {
        if (!request.signal.aborted) setMsg(`Превью: ${(e as Error).message}`)
      }
    }, 350)
    return () => { clearTimeout(t); request.abort() }
  }, [payload, active, activeIndex])

  useLayoutEffect(() => {
    const receive = (event: MessageEvent) => {
      if (!preview || event.source !== frameRef.current?.contentWindow || event.origin !== 'null') return
      const { kind, token, bounds } = event.data ?? {}
      if (kind !== 'xi-slide-bounds' || token !== preview.token || !Array.isArray(bounds)) return
      const next = new Map<El, Bounds>()
      for (const rect of bounds.slice(0, preview.elements.length)) {
        if (!rect || !Number.isInteger(rect.i)) continue
        const el = preview.elements[rect.i]
        if (!el || el.type === 'ARROWS' || isSegment(el.type)) continue
        const { x, y, w, h } = rect
        if ([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0) next.set(el, { x, y, w, h })
      }
      setMeasured(next)
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [preview])

  useEffect(() => {
    const translatePreview = (group: El[], offset: Point) => {
      if (!preview || preview.slideId !== active.id) return
      const ids = new Set(group.map(el => el.id))
      const indices = preview.elements.flatMap((el, i) => ids.has(el.id) ? [i] : [])
      frameRef.current?.contentWindow?.postMessage({
        kind: 'xi-slide-translate', token: preview.token, indices, offset,
      }, '*')
    }
    let lastPointer: PointerEvent | null = null
    const move = (e: PointerEvent, bypass = e.altKey) => {
      const d = dragRef.current
      if (!d || e.pointerId !== d.pointerId) return
      lastPointer = e
      const { id, x, y, w, h, size } = d.source
      const curve = segmentCurve(d.source)
      const dx = (e.clientX - d.pointer.x) / scale
      const dy = (e.clientY - d.pointer.y) / scale
      if (Math.hypot(e.clientX - d.pointer.x, e.clientY - d.pointer.y) > 2) d.moved = true
      if (!d.moved) return
      const vertexSnap = bypass ? 0 : 12
      const preview: DragPreview = { id, x, y, kind: d.kind }
      if (d.kind === 'vertex') {
        const branch = d.branches[d.branchIdx]
        const cur = branch?.[d.index]
        if (!cur) return
        const adjacent = [branch[d.index - 1], branch[d.index + 1]].filter(Boolean)
        const rx = Math.round(cur.x + dx), ry = Math.round(cur.y + dy)
        const point = {
          x: adjacent.find(pt => Math.abs(rx - pt.x) <= vertexSnap)?.x ?? rx,
          y: adjacent.find(pt => Math.abs(ry - pt.y) <= vertexSnap)?.y ?? ry,
        }
        preview.branches = d.branches.map((br, bi) =>
          bi === d.branchIdx ? br.map((pt, pi) => pi === d.index ? point : pt) : br)
      } else if (d.kind === 'arc') {
        preview.curve = curve
        preview.w = w
        preview.h = h
        if (d.index === 0) {
          const nx = Math.round(x + dx), ny = Math.round(y + dy)
          preview.x = Math.abs(nx - x - w) <= vertexSnap ? x + w : nx
          preview.y = Math.abs(ny - y - h) <= vertexSnap ? y + h : ny
          preview.w = x + w - preview.x
          preview.h = y + h - preview.y
        } else if (d.index === 2) {
          const nw = Math.round(w + dx), nh = Math.round(h + dy)
          preview.w = Math.abs(nw) <= vertexSnap ? 0 : nw
          preview.h = Math.abs(nh) <= vertexSnap ? 0 : nh
        } else {
          const { vx, vy, mx, my, nx, ny } = arcGeom(x, y, w, h, curve)
          preview.curve = Math.round(((vx + dx - mx) * nx + (vy + dy - my) * ny) * 2)
        }
      } else if (d.kind === 'resize') {
        const box = d.source.type === 'IMG' ? elBox(d.source) : d.bounds
        preview.w = Math.max(24, Math.round(box.w + dx))
        const ratio = box.h / Math.max(1, box.w)
        preview.h = e.shiftKey ? Math.max(24, Math.round(box.h + dy)) : Math.max(24, Math.round(preview.w * ratio))
        preview.size = Math.max(12, Math.round(size * (preview.w / Math.max(1, box.w))))
      } else {
        const delta = { x: Math.round(dx), y: Math.round(dy) }
        const result = snap && !bypass ? snapMovement(d.bounds, d.targets, delta, 7 / scale) : { offset: delta, guides: {} }
        preview.offset = result.offset
        preview.guides = result.guides
        translatePreview(d.group, result.offset)
        preview.x += result.offset.x
        preview.y += result.offset.y
      }
      provRef.current = preview
      setProv(preview)
    }

    const clear = (keepTranslation = false) => {
      if (!keepTranslation && dragRef.current) translatePreview([], { x: 0, y: 0 })
      dragRef.current = null
      provRef.current = null
      setProv(null)
    }
    const up = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || d.pointerId !== e.pointerId) return
      move(e)
      const p = provRef.current
      clear(!!p?.offset && d.moved)
      if (!d.moved || !p) {
        if (d.kind === 'move') setSelectedIds([d.source.id])
        return
      }
      const { id, type } = d.source
      const offset = p.offset
      if (offset) moveElements(d.group, d.group.map(() => offset))
      else if (p.kind === 'vertex' && p.branches) patchEl(id, { text: branchesToText(p.branches) })
      else if (p.kind === 'arc') patchEl(id, { x: p.x, y: p.y, w: p.w, h: p.h, curve: p.curve })
      else if (hasBoxSize(type)) patchEl(id, { w: p.w, h: p.h })
      else if (p.size != null) patchEl(id, { size: p.size })
    }
    const onMove = (e: PointerEvent) => move(e)
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === dragRef.current?.pointerId) clear()
    }
    const key = (e: KeyboardEvent) => {
      if (!dragRef.current) return
      if (e.key === 'Escape') clear()
      if (e.key === 'Alt' && lastPointer) move(lastPointer, e.type === 'keydown')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    const blur = () => clear()
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
      window.removeEventListener('blur', blur)
    }
  }, [scale, deck, activeId, snap, preview])

  const clearMarquee = () => {
    marqueeDrag.current = null
    setMarquee(null)
  }

  const selectAtMarquee = (box: Bounds) => active.elements
    .filter(el => !el.hidden && !el.locked && intersects(box, boundsOf(el)))
    .map(el => el.id)

  const pointOnStage = (event: { clientX: number; clientY: number }) => {
    const rect = stageRef.current?.getBoundingClientRect()
    return {
      x: (event.clientX - (rect?.left ?? 0)) / scale,
      y: (event.clientY - (rect?.top ?? 0)) / scale,
    }
  }

  const beginMarquee = (event: React.PointerEvent<HTMLDivElement>) => {
    if (tool !== 'select' || event.button !== 0 || !event.isPrimary || textEdit || dragRef.current) return
    marqueeDrag.current = {
      pointerId: event.pointerId,
      client: { x: event.clientX, y: event.clientY },
      start: pointOnStage(event),
      extend: event.shiftKey,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.focus({ preventScroll: true })
  }

  const marqueeAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = marqueeDrag.current
    if (!drag || drag.pointerId !== event.pointerId ||
      Math.hypot(event.clientX - drag.client.x, event.clientY - drag.client.y) < 4) return null
    const point = pointOnStage(event)
    return boundsBetween(drag.start, point)
  }

  const finishMarquee = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = marqueeDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const box = marqueeAt(event)
    clearMarquee()
    const hits = box ? selectAtMarquee(box) : []
    setSelectedIds(ids => drag.extend ? [...new Set([...ids, ...hits])] : hits)
  }

  const cancelMarquee = (event: React.PointerEvent<HTMLDivElement>) => {
    if (marqueeDrag.current?.pointerId === event.pointerId) clearMarquee()
  }

  const beginTextEdit = (element: El) => {
    editActive.current = true
    setSelectedIds([element.id])
    setTextEdit({ id: element.id, slideId: active.id, value: element.text })
  }

  const finishTextEdit = (save: boolean) => {
    if (!editActive.current || !textEdit) return
    editActive.current = false
    setTextEdit(null)
    const element = active.id === textEdit.slideId && active.elements.find(el => el.id === textEdit.id)
    if (save && element && element.text !== textEdit.value) patchEl(element.id, { text: textEdit.value })
  }

  const zoomSelection = () => {
    if (selection.length) view.focusBounds(enclosingBounds(selection.map(boundsOf)))
  }

  useLayoutEffect(() => {
    canvasTextRef.current?.focus({ preventScroll: true })
  }, [textEdit?.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.defaultPrevented || dragRef.current || catalogMode || templateRef.current?.open ||
        t.closest('input, textarea, select, [contenteditable=true]')) return
      if (marqueeDrag.current) {
        if (e.key === 'Escape') { e.preventDefault(); clearMarquee() }
        return
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? redo() : undo() }
        if (e.code === 'KeyD' && selection.length) { e.preventDefault(); duplicateSelected() }
        if (e.code === 'KeyA') {
          e.preventDefault()
          chooseTool('select')
          setSelectedIds(active.elements.filter(el => !el.hidden && !el.locked).map(el => el.id))
        }
        return
      }
      if (e.shiftKey && !e.altKey) {
        if (e.code === 'Digit1') { e.preventDefault(); view.reset(null) }
        if (e.code === 'Digit2' && selection.length) { e.preventDefault(); zoomSelection() }
      }
      if (!e.shiftKey && !e.altKey) {
        const next = TOOL_SHORTCUTS[e.code]
        if (next) { e.preventDefault(); chooseTool(next) }
        if (e.code === 'KeyH' && !e.repeat) { e.preventDefault(); view.setHand(!view.hand) }
        if (e.key === 'Enter' && tool === 'select' && selected && isCanvasText(selected.type) && !t.closest('button, summary')) {
          e.preventDefault()
          beginTextEdit(selected)
        }
      }
      if (selection.length && !e.altKey && Object.prototype.hasOwnProperty.call(ARROW_STEP, e.key)) {
        const [dx, dy] = ARROW_STEP[e.key]
        const step = e.shiftKey ? 10 : 1
        e.preventDefault()
        moveElements(selection, selection.map(() => ({ x: dx * step, y: dy * step })))
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected() }
      if (e.key === 'Escape') { chooseTool('select'); setSelectedIds([]) }
    }
    window.addEventListener('keydown', onKey)
    const cancelOnBlur = () => {
      if (marqueeDrag.current) clearMarquee()
    }
    window.addEventListener('blur', cancelOnBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', cancelOnBlur)
    }
  }, [deck, activeId, selectedIds, tool, past, future, catalogMode, measured, view.hand, view.focusBounds, view.reset])

  const onStageClick = (e: React.MouseEvent) => {
    if (!stageRef.current || tool === 'select') return
    const point = pointOnStage(e)
    const x = Math.round(point.x)
    const y = Math.round(point.y)
    if (tool === 'ARROWS' || tool === 'ARC' || tool === 'LINE') {
      if (!arrowPts.length) {
        setArrowPts([{ x, y }])
        return
      }
      if (tool === 'ARROWS' && e.shiftKey) {
        const prev = arrowPts[arrowPts.length - 1]
        const nx = Math.abs(x - prev.x) <= 8 ? prev.x : x
        const ny = Math.abs(y - prev.y) <= 8 ? prev.y : y
        const nextPts = [...arrowPts, { x: nx, y: ny }]
        setArrowPts(nextPts)
        return
      }
      const s0 = arrowPts[0]
      let el: El
      if (tool === 'ARC' || tool === 'LINE') {
        if (x === s0.x && y === s0.y) return
        el = { ...newEl(tool, s0.x, s0.y), w: x - s0.x, h: y - s0.y }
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
        setSelectedIds([el.id])
      }
      setArrowPts([]); setCursor(null); setTool('select')
      return
    }
    addEl(tool, x, y)
  }
  const insertArrowVertex = (el: El, e: React.MouseEvent, branchIdx = 0) => {
    if (tool !== 'select' || el.locked || el.type !== 'ARROWS' || !stageRef.current) return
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
  const startDrag = (e: React.PointerEvent, el: El, kind: DragKind = 'move', index = -1, branchIdx = 0) => {
    if (tool !== 'select' || e.button !== 0 || el.locked || dragRef.current) return
    e.stopPropagation()
    if (kind === 'move' && e.shiftKey) {
      selectElement(el.id, true)
      return
    }
    const group = kind === 'move' && selection.includes(el) ? selection : [el]
    if (group.length === 1) setSelectedIds([el.id])
    let branches = el.type === 'ARROWS' ? parseBranches(el.text) : []
    if (kind === 'vertex' && e.shiftKey) {
      const src = branches[branchIdx]?.[index]
      if (src) {
        branches = [...branches, [src, src]]
        branchIdx = branches.length - 1
        index = 1
      }
    }
    const targets = active.elements.filter(item => !item.hidden && !group.includes(item)).map(boundsOf)
    dragRef.current = {
      source: el, pointerId: e.pointerId, pointer: { x: e.clientX, y: e.clientY }, moved: false,
      kind, branchIdx, index, branches, group, bounds: enclosingBounds(group.map(boundsOf)),
      targets: [SLIDE_BOUNDS, ...targets],
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    stageRef.current?.focus({ preventScroll: true })
  }

  const chooseTool = (next: Tool) => {
    view.setHand(false)
    setArrowPts([])
    setCursor(null)
    setTool(next)
  }

  const chooseAsset = (asset: AssetItem, size: ImageSize, invert: boolean) => {
    const replacing = catalogMode === 'replace' && selected?.type === 'IMG' ? selected : null
    if (!catalogMode || (catalogMode === 'replace' && !replacing)) return
    const ratio = Math.min(1, (replacing ? Math.max(20, replacing.w) : 900) / size.width, 660 / size.height)
    const w = Math.max(1, Math.round(size.width * ratio))
    const h = Math.max(1, Math.round(size.height * ratio))
    if (replacing) {
      patchEl(replacing.id, { text: asset.path, w, h, invert })
    } else {
      const image = {
        ...newEl('IMG', Math.round((SLIDE_SIZE.w - w) / 2), Math.round((SLIDE_SIZE.h - h) / 2)),
        text: asset.path, w, h, invert,
      }
      patchSlide({ elements: [...active.elements, image] })
      setSelectedIds([image.id])
      setTool('select')
      setArrowPts([])
      setCursor(null)
      view.setHand(false)
    }
    setCatalogMode(null)
  }

  const save = async () => {
    try {
      const body = JSON.stringify({ title: deck.title, settings: deck.settings, slides: payload.slides.map((slide, i) => ({ ...slide, body: bodyOf(deck.slides[i], true) })) })
      const r = serverId
        ? await fetch(`/api/decks/${serverId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body })
        : await fetch('/api/decks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
      if (!r.ok) throw new Error(await r.text())
      if (!serverId) setServerId((await r.json()).id)
      setMsg('Сохранено')
    } catch (e) { setMsg(`Ошибка сохранения: ${(e as Error).message}`) }
  }
  const downloadProject = () => {
    const blob = new Blob([JSON.stringify({ format: 'xi-studio-project', version: 1, deck }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'xi-studio-project.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    const customImages = deck.slides.some(slide => slide.elements.some(el => el.type === 'IMG' && !el.text.startsWith('assets/xi/')))
    setMsg(customImages ? 'Проект скачан. Свои изображения нужно перенести отдельно.' : 'Проект скачан')
  }

  const openProject = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Файл больше 10 МБ')
      const restored = parseProject(await file.text())
      commit(restored)
      selectSlide(restored.slides[0].id)
      setServerId(null)
      setMsg('Проект открыт')
    } catch (error) {
      setMsg(`Не удалось открыть проект: ${(error as Error).message}`)
    }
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

  const bg = active.bg
  const guides = prov?.guides
  const liveMarquee = marquee ? new Set(selectAtMarquee(marquee)) : null
  const editingElement = textEdit?.slideId === active.id && active.elements.find(el => el.id === textEdit.id)
  const percent = Math.round(scale * 100)

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">XI</span><span>Studio</span></div>
        <div className="document-title">
          <FileText aria-hidden="true" />
          <input className="title-input" aria-label="Название презентации" value={deck.title} onChange={e => commit({ ...deck, title: e.target.value })} />
        </div>
        <div className="history" role="group" aria-label="История правок">
          <button className="icon-btn" onClick={undo} disabled={!past.length} aria-label="Отменить" title="Отменить"><Undo2 /></button>
          <button className="icon-btn" onClick={redo} disabled={!future.length} aria-label="Повторить" title="Повторить"><Redo2 /></button>
        </div>
        <span className="status note" role="status">{msg}</span>
        <div className="topbar-actions">
          <label className="btn project-open" title="Открыть файл проекта"><FileUp /> Открыть<input type="file" accept=".json,application/json" onChange={openProject} hidden /></label>
          <button className="btn" title="Скачать редактируемый проект" onClick={downloadProject}><FileDown /> Проект</button>
          <button className="btn" onClick={save}><Save /> Сохранить</button>
          <button className="btn primary" onClick={exportPdf}><Download /> Экспорт PDF</button>
        </div>
      </header>

      <div className="workspace">
        <aside className="toolbar" aria-label="Инструменты">
          <h2 className="panel-label">Инструменты</h2>
          <div className="tool-list">
            <button type="button" className="tool asset-launch" onClick={() => setCatalogMode('insert')}>
              <LibraryBig /> <span>Ассеты</span>
            </button>
            <button type="button" className="tool" title="Выбрать (V)" aria-keyshortcuts="V" aria-pressed={tool === 'select' && !view.hand} onClick={() => chooseTool('select')}>
              <MousePointer2 /><span>Выбрать</span><kbd aria-hidden="true">V</kbd>
            </button>
            {TOOL_GROUPS.map(([name, tools]) => (
              <div key={name} className="tool-group" role="group" aria-label={name}>
                <h3>{name}</h3>
                {tools.map(([id, Icon, label]) => (
                  <button type="button" key={id} className="tool" title={SHORTCUT_LABELS[id] ? `${label} (${SHORTCUT_LABELS[id]})` : label} aria-keyshortcuts={SHORTCUT_LABELS[id]} aria-pressed={tool === id && !view.hand} onClick={() => chooseTool(id)}>
                    <Icon /><span>{label}</span>{SHORTCUT_LABELS[id] && <kbd aria-hidden="true">{SHORTCUT_LABELS[id]}</kbd>}
                  </button>
                ))}
              </div>
            ))}
          </div>
          <p className="hint">{TOOL_HINT[tool]}</p>
        </aside>

        <main className="stage-col">
          <div className="stage-info">
            <div className="stage-caption">
              <h1 title={active.title || undefined}>{active.title || 'Без названия'}</h1>
              <span className="stage-size">1920 × 1080</span>
            </div>
            <div className="canvas-actions" role="group" aria-label="Вид холста">
              <div className="canvas-cluster">
                <button className="icon-btn" aria-pressed={snap} aria-label="Привязка" title="Привязка (Alt временно отключает)" onClick={() => setSnap(!snap)}><Magnet /></button>
                <button className="icon-btn" aria-pressed={view.hand} aria-label="Перемещать холст" title="Перемещать холст (H или пробел + перетаскивание)" aria-keyshortcuts="H" onClick={() => view.setHand(!view.hand)}><Hand /></button>
              </div>
              <div className="canvas-cluster">
                <button className="chip" title="Вписать слайд (Shift + 1)" aria-keyshortcuts="Shift+1" onClick={() => view.reset(null)}>Вписать</button>
                <button className="icon-btn" disabled={!selection.length} title="Приблизить выделение (Shift + 2)" aria-label="Приблизить выделение" aria-keyshortcuts="Shift+2" onClick={zoomSelection}><Scan /></button>
                <button className="chip" onClick={() => view.reset(1)}>100%</button>
              </div>
              <div className="canvas-cluster">
                <button className="icon-btn" aria-label="Уменьшить масштаб" title="Уменьшить масштаб" onClick={() => view.adjust(0.8)}><Minus /></button>
                <output className="stage-size" aria-label="Текущий масштаб">{percent}%</output>
                <button className="icon-btn" aria-label="Увеличить масштаб" title="Увеличить масштаб" onClick={() => view.adjust(1.25)}><Plus /></button>
              </div>
            </div>
            {arrowPts.length > 0 && (
              <span className="note draw-hint">
                {`${tool === 'select' ? '' : ELEMENT_LABELS[tool]} · ${arrowPts.length} т. · ${tool === 'ARROWS' ? 'Shift + клик добавляет точку, ' : ''}клик завершает линию`}
              </span>
            )}
          </div>
          <div className={`stage-wrap${view.panning ? ' panning' : view.hand || view.space ? ' pan-ready' : ''}`} ref={view.wrapRef}
            onPointerEnter={view.enter} onPointerLeave={view.leave}
            onPointerDownCapture={view.start} onPointerMoveCapture={view.move} onPointerUpCapture={view.end}
            onPointerCancelCapture={view.end} onLostPointerCapture={view.end} onClickCapture={view.click}>
            <div className="stage" ref={stageRef} tabIndex={0} aria-label="Холст слайда"
              style={{ width: SLIDE_SIZE.w * scale, height: SLIDE_SIZE.h * scale, left: view.left, top: view.top }}
              onClick={onStageClick} onMouseMove={onStageMove}
              onPointerDown={beginMarquee} onPointerMove={event => {
                if (marqueeDrag.current?.pointerId === event.pointerId) setMarquee(marqueeAt(event))
              }} onPointerUp={finishMarquee} onPointerCancel={cancelMarquee} onLostPointerCapture={cancelMarquee}>
              {preview?.slideId === active.id && <iframe key={preview.token} ref={frameRef} className="slide-iframe" title="Предпросмотр слайда" srcDoc={preview.html} sandbox="allow-scripts" style={{ transform: `scale(${scale})` }} />}
              {arrowPts.length > 0 && (() => {
                const s0 = arrowPts[0]
                const cPt = cursor || arrowPts[arrowPts.length - 1]
                return (
                  <svg className="arrow-preview" width="1920" height="1080" style={{ transform: `scale(${scale})` }}>
                    {isSegment(tool) ? (
                      <path d={arcGeom(s0.x, s0.y, cPt.x - s0.x, cPt.y - s0.y, tool === 'LINE' ? 0 : -120).d}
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
              {active.elements.map((el, i) => {
                if (el.hidden || el.locked) return null
                const p = prov?.id === el.id ? prov : null
                const moving = prov?.offset && selection.includes(el) ? prov.offset : null
                const origin = moving ? { x: el.x + moving.x, y: el.y + moving.y } : p || el
                const selectedLayer = liveMarquee
                  ? liveMarquee.has(el.id) || (!!marqueeDrag.current?.extend && selectedIds.includes(el.id))
                  : selectedIds.includes(el.id)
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
                            {(p?.kind === 'vertex' || moving || selectedLayer) && (
                              <path d={dStr} stroke="#8B9CFF" strokeWidth="2.5" strokeDasharray="6 6" fill="none" />
                            )}
                            <path d={dStr} stroke="transparent" strokeWidth="14" fill="none"
                              pointerEvents={tool === 'select' ? 'stroke' : 'none'}
                              onPointerDown={e => startDrag(e, el)}
                              onDoubleClick={e => { e.stopPropagation(); if (!e.shiftKey && selection.length <= 1) insertArrowVertex(el, e, bi) }}
                              onClick={e => e.stopPropagation()} />
                          </g>
                        )
                      })}
                    </svg>
                  )
                }
                if (isSegment(el.type)) {
                  const ax = origin.x, ay = origin.y
                  const aw = p?.w ?? el.w, ah = p?.h ?? el.h
                  const ac = p?.curve ?? segmentCurve(el)
                  const g = arcGeom(ax, ay, aw, ah, ac)
                  return (
                    <svg key={el.id} className="arrow-hit" width="1920" height="1080"
                      style={{ transform: `scale(${scale})`, zIndex: 10 + i }}>
                      {(p?.kind === 'arc' || moving || selectedLayer) && (
                        <path d={g.d} stroke="#8B9CFF" strokeWidth={el.stroke || 2} strokeDasharray="6 6" fill="none" />
                      )}
                      <path d={g.d} stroke="transparent" strokeWidth="18" fill="none"
                        pointerEvents={tool === 'select' ? 'stroke' : 'none'}
                        onPointerDown={e => startDrag(e, el)}
                        onClick={e => e.stopPropagation()} />
                    </svg>
                  )
                }
                const box = boundsOf(el)
                const bw = p?.w ?? box.w
                const bh = p?.h ?? box.h
                const left = box.x + origin.x - el.x
                const top = box.y + origin.y - el.y
                return (
                  <div key={el.id}
                    className={`el-box${el.type === 'IMG' ? ' img-box' : ''}${selectedLayer ? ' selected' : ''}`}
                    style={{ left: left * scale, top: top * scale, width: Math.max(8, bw * scale), height: Math.max(8, bh * scale), zIndex: 10 + i, pointerEvents: tool === 'select' ? undefined : 'none' }}
                    onPointerDown={e => startDrag(e, el)}
                    onDoubleClick={event => {
                      if (tool !== 'select' || event.shiftKey || !isCanvasText(el.type)) return
                      event.stopPropagation()
                      beginTextEdit(el)
                    }}
                    onClick={e => e.stopPropagation()}>
                    {!marquee && selected?.id === el.id && (
                      <>
                        <span className="handle nw" />
                        <span className="handle se" onPointerDown={e => startDrag(e, el, 'resize')} />
                      </>
                    )}
                  </div>
                )
              })}
              {!marquee && tool === 'select' && selected && selected.type === 'ARROWS' && (() => {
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
              {!marquee && tool === 'select' && selected && isSegment(selected.type) && (() => {
                const p = prov?.id === selected.id ? prov : null
                const g = arcGeom(p?.x ?? selected.x, p?.y ?? selected.y, p?.w ?? selected.w, p?.h ?? selected.h, p?.curve ?? segmentCurve(selected))
                return [
                  { x: p?.x ?? selected.x, y: p?.y ?? selected.y },
                  { x: g.vx, y: g.vy },
                  { x: g.x2, y: g.y2 },
                ].map((pt, idx) => idx === 1 && selected.type === 'LINE' ? null : (
                  <span key={idx}
                    className="vertex-handle"
                    style={{ left: pt.x * scale, top: pt.y * scale }}
                    onPointerDown={e => startDrag(e, selected, 'arc', idx)}
                    onClick={e => e.stopPropagation()} />
                ))
              })()}
              {marquee && <div className="marquee-box" aria-hidden="true" style={{
                left: marquee.x * scale, top: marquee.y * scale, width: marquee.w * scale, height: marquee.h * scale,
              }} />}
              {textEdit && editingElement && (() => {
                const box = boundsOf(editingElement)
                const left = Math.max(0, -view.left)
                const top = Math.max(0, -view.top)
                const right = Math.min(view.viewport.w - view.left, SLIDE_SIZE.w * scale)
                const bottom = Math.min(view.viewport.h - view.top, SLIDE_SIZE.h * scale)
                const width = Math.max(1, Math.min(right - left, Math.max(150, box.w * scale + 18)))
                const height = Math.max(1, Math.min(bottom - top, Math.max(42, box.h * scale + 22)))
                return (
                  <textarea ref={canvasTextRef} className="canvas-text-editor" aria-label="Текст на холсте"
                    title="Ctrl / ⌘ + Enter — применить, Esc — отменить"
                    onFocus={event => event.currentTarget.select()}
                    rows={editingElement.type === 'N' ? 1 : 2}
                    style={{ width, height, fontSize: Math.min(42, Math.max(14, editingElement.size * scale)),
                      left: Math.max(left, Math.min(box.x * scale, right - width)),
                      top: Math.max(top, Math.min(box.y * scale, bottom - height)) }}
                    value={textEdit.value} onChange={event => setTextEdit({ ...textEdit, value: event.target.value })}
                    onPointerDown={event => event.stopPropagation()}
                    onClick={event => event.stopPropagation()}
                    onBlur={() => finishTextEdit(true)}
                    onKeyDown={event => {
                      if (event.nativeEvent.isComposing) return
                      if (event.key === 'Escape' ||
                        (event.key === 'Enter' && (event.ctrlKey || event.metaKey || editingElement.type === 'N'))) {
                        event.preventDefault()
                        event.stopPropagation()
                        finishTextEdit(event.key === 'Enter')
                        stageRef.current?.focus({ preventScroll: true })
                      }
                    }} />
                )
              })()}
              {guides?.x != null && <span className="snap-guide vertical" style={{ left: guides.x * scale }} />}
              {guides?.y != null && <span className="snap-guide horizontal" style={{ top: guides.y * scale }} />}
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
                <button key={s.id} className="slide-tab" title={s.title || undefined} aria-current={s.id === active.id ? 'true' : undefined}
                  onClick={() => selectSlide(s.id)}>
                  <span className="slide-number">{String(i + 1).padStart(2, '0')}</span>
                  <span className="slide-title">{s.title || 'Без названия'}</span>
                </button>
              ))}
              <button className="slide-tab add-slide" onClick={() => templateRef.current?.showModal()}><Plus /> Новый слайд</button>
            </div>
            <dialog ref={templateRef} className="template-dialog" aria-labelledby="template-heading">
              <div className="template-heading">
                <h2 id="template-heading">Новый слайд</h2>
                <form method="dialog"><button className="chip">Отмена</button></form>
              </div>
              <div className="template-grid">
                {SLIDE_TEMPLATES.map(([id, label]) => (
                  <button key={id} className="template-option chip" onClick={() => {
                    insertSlide(templateSlide(deck.slides.length + 1, id), deck.slides.length)
                    templateRef.current?.close()
                  }}>
                    <span className={`template-preview template-${id}`} aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
                    {label}
                  </button>
                ))}
              </div>
            </dialog>
          </section>
        </main>

        <aside className="inspector" aria-label="Свойства">
          <div className="inspector-header"><h2 className="panel-label">Свойства</h2></div>
          <details className="layers" open>
            <summary><Layers2 /> Слои <span>{active.elements.length}</span><ChevronDown className="layer-chevron" /></summary>
            {active.elements.length ? (
              <ol className="layer-list" onDragOver={moveLayerOver} onDrop={dropLayer} onDragLeave={event => {
                const rect = event.currentTarget.getBoundingClientRect()
                if (event.clientX < rect.left || event.clientX > rect.right ||
                  event.clientY < rect.top || event.clientY > rect.bottom) setLayerDrop(null)
              }}>
                {[...active.elements].reverse().map(el => {
                  const type = ELEMENT_LABELS[el.type]
                  const LayerIcon = TOOL_ICONS.get(el.type) ?? Square
                  const name = el.type === 'IMG' ? el.text.split('/').pop()
                    : isSegment(el.type) || el.type === 'ARROWS' ? '' : el.text.trim()
                  return (
                    <li key={el.id} className="layer-item" data-layer-id={el.id}
                      data-drop={layerDrop?.id === el.id ? layerDrop.side : undefined}>
                      <span className="layer-grip" draggable={!el.locked} aria-hidden="true"
                        title={el.locked ? 'Слой заблокирован' : 'Перетащите для смены порядка'}
                        onDragStart={event => {
                          layerDrag.current = { id: el.id, slideId: active.id }
                          event.dataTransfer.effectAllowed = 'move'
                          event.dataTransfer.setData('application/x-xi-layer', el.id)
                          event.dataTransfer.setDragImage(event.currentTarget.parentElement ?? event.currentTarget, 14, 14)
                        }} onDragEnd={clearLayerDrag}><GripVertical /></span>
                      <button className="layer-row" aria-pressed={selectedIds.includes(el.id)}
                        disabled={el.hidden || el.locked}
                        onClick={event => {
                          setTool('select'); selectElement(el.id, event.shiftKey); setArrowPts([]); setCursor(null)
                        }}>
                        <LayerIcon className="layer-kind" aria-hidden="true" />
                        <span className="layer-name">{name || type}</span>
                        {name && name !== type && <span className="layer-type">{type}</span>}
                      </button>
                      <button className="icon-btn" aria-label={`Скрыть слой «${name || type}»`} aria-pressed={!!el.hidden}
                        title={el.hidden ? 'Показать слой' : 'Скрыть слой'} onClick={() => updateLayers(el, 'hidden')}>
                        {el.hidden ? <EyeOff /> : <Eye />}
                      </button>
                      <button className="icon-btn" aria-label={`Заблокировать слой «${name || type}»`} aria-pressed={!!el.locked}
                        title={el.locked ? 'Разблокировать слой' : 'Заблокировать слой'} onClick={() => updateLayers(el, 'locked')}>
                        {el.locked ? <Lock /> : <Unlock />}
                      </button>
                    </li>
                  )
                })}
              </ol>
            ) : <p className="note layer-empty">На слайде пока нет элементов</p>}
            {selection.length > 0 && (
              <div className="layer-actions slide-actions" role="group" aria-label="Действия со слоем">
                {selected && <>
                <button className="icon-btn" onClick={() => moveElLayer(selected.id, 'up')} disabled={selectedIndex === active.elements.length - 1} title="Поднять слой" aria-label="Поднять слой"><ArrowUp /></button>
                <button className="icon-btn" onClick={() => moveElLayer(selected.id, 'down')} disabled={selectedIndex === 0} title="Опустить слой" aria-label="Опустить слой"><ArrowDown /></button>
                </>}
                <button className="icon-btn" onClick={duplicateSelected} title="Дублировать элемент (Ctrl / ⌘ + D)" aria-label="Дублировать элемент" aria-keyshortcuts="Control+D Meta+D"><Copy /></button>
                <button className="icon-btn" onClick={removeSelected} title="Удалить элемент" aria-label="Удалить элемент"><Trash2 /></button>
              </div>
            )}
          </details>
          {selection.length > 1 ? (
            <section className="section">
              <h3>Выбрано элементов: {selection.length}</h3>
              <div className="chips" role="group" aria-label="Выравнивание по горизонтали">
                <button className="chip" onClick={() => arrangeSelection('x', 0)}>По левому краю</button>
                <button className="chip" onClick={() => arrangeSelection('x', 1)}>По центру X</button>
                <button className="chip" onClick={() => arrangeSelection('x', 2)}>По правому краю</button>
              </div>
              <div className="chips" role="group" aria-label="Выравнивание по вертикали">
                <button className="chip" onClick={() => arrangeSelection('y', 0)}>По верхнему краю</button>
                <button className="chip" onClick={() => arrangeSelection('y', 1)}>По центру Y</button>
                <button className="chip" onClick={() => arrangeSelection('y', 2)}>По нижнему краю</button>
              </div>
              {selection.length >= 3 && (
                <div className="chips" role="group" aria-label="Равные интервалы">
                  <button className="chip" onClick={() => arrangeSelection('x', 'gap')}>Равный интервал X</button>
                  <button className="chip" onClick={() => arrangeSelection('y', 'gap')}>Равный интервал Y</button>
                </div>
              )}
            </section>
          ) : selected ? (
            <div className="section">
              <h3>{selectedWidget || selected.type === 'KPI' || isShape(selected.type) || selected.type === 'LINE' ? ELEMENT_LABELS[selected.type] : `Элемент · ${selected.type}`}</h3>
              {selectedWidget ? (
                <>
                  <DataWidgetInspector key={selected.id} data={selectedWidget} title={selected.text} dark={baseTheme === 'night'}
                    onTitle={text => patchEl(selected.id, { text })} onChange={data => patchEl(selected.id, { data })} />
                  <div className="field">
                    <label htmlFor="widget-width">Ширина</label>
                    <input id="widget-width" type="number" min={24} value={selected.w} onChange={e => patchEl(selected.id, { w: Math.max(24, +e.target.value) })} />
                  </div>
                  <div className="field">
                    <label htmlFor="widget-height">Высота</label>
                    <input id="widget-height" type="number" min={24} value={selected.h} onChange={e => patchEl(selected.id, { h: Math.max(24, +e.target.value) })} />
                  </div>
                </>
              ) : selected.type === 'KPI' ? (
                <>
                  <div className="field"><label htmlFor="kpi-title">Показатель</label><input id="kpi-title" value={selected.text} onChange={e => patchEl(selected.id, { text: e.target.value })} /></div>
                  <div className="field"><label htmlFor="kpi-value">Значение</label><input id="kpi-value" value={selected.metricValue ?? ''} onChange={e => patchEl(selected.id, { metricValue: e.target.value })} /></div>
                  <div className="field"><label htmlFor="kpi-note">Подпись</label><input id="kpi-note" value={selected.metricNote ?? ''} onChange={e => patchEl(selected.id, { metricNote: e.target.value })} /></div>
                  <div className="field"><label htmlFor="kpi-color">Акцент</label><input id="kpi-color" type="color" value={widgetColor(selected.metricColor, baseTheme === 'night' ? XI_BLUE : XI_BLUE_ON_LIGHT)} onChange={e => patchEl(selected.id, { metricColor: e.target.value })} /></div>
                </>
              ) : isShape(selected.type) ? (
                <>
                  <div className="field"><label htmlFor="shape-fill">Заливка</label><input id="shape-fill" type="color" value={selected.color} onChange={e => patchEl(selected.id, { color: e.target.value })} /></div>
                  <div className="field"><label htmlFor="shape-opacity">Плотность</label><input id="shape-opacity" type="range" min="0" max="1" step=".01" value={selected.opacity ?? .14} onChange={e => patchEl(selected.id, { opacity: +e.target.value })} /><span className="note">{Math.round((selected.opacity ?? .14) * 100)}%</span></div>
                  <div className="field"><label htmlFor="shape-stroke">Контур</label><input id="shape-stroke" type="color" value={selected.frameColor} onChange={e => patchEl(selected.id, { frameColor: e.target.value })} /></div>
                  <div className="field"><label htmlFor="shape-width">Толщина</label><input id="shape-width" type="range" min="0" max="24" value={selected.stroke} onChange={e => patchEl(selected.id, { stroke: +e.target.value })} /><span className="note">{selected.stroke}px</span></div>
                  {selected.type === 'RECT' && (
                    <div className="field"><label htmlFor="shape-radius">Скругление</label><input id="shape-radius" type="range" min="0" max="120" value={selected.radius ?? 0} onChange={e => patchEl(selected.id, { radius: +e.target.value })} /><span className="note">{selected.radius ?? 0}px</span></div>
                  )}
                </>
              ) : selected.type === 'ARROWS' ? (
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
              ) : isSegment(selected.type) ? (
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
                  {selected.type === 'ARC' && <div className="field"><label>Прогиб</label><input className="range" type="range" min="-450" max="450" step="5" value={selected.curve ?? -120} onChange={e => patchEl(selected.id, { curve: +e.target.value })} /><button className="chip" onClick={() => patchEl(selected.id, { curve: -(selected.curve ?? -120) })}>⇅</button></div>}
                  <div className="field"><label>Пунктир</label><input value={selected.dash ?? '6 6'} onChange={e => patchEl(selected.id, { dash: e.target.value })} placeholder="6 6 (пусто = сплошная)" /></div>
                  <div className="chips" style={{ marginBottom: 6 }}>
                    {[['', 'Сплошная'], ['6 6', 'Пунктир'], ['14 8', 'Длинный'], ['2 6', 'Точки']].map(([dVal, dLbl]) => (
                      <button key={dLbl} className={`chip${(selected.dash ?? '') === dVal ? ' active' : ''}`}
                        onClick={() => patchEl(selected.id, { dash: dVal })}>{dLbl}</button>
                    ))}
                  </div>
                  <div className="field"><label>Прозрачн.</label><input className="range" type="range" min="0.1" max="1" step="0.05" value={selected.opacity ?? 1} onChange={e => patchEl(selected.id, { opacity: +e.target.value })} /><span className="note">{Math.round((selected.opacity ?? 1) * 100)}%</span></div>
                  {selected.type === 'ARC' && <div className="field"><label>Наконечник</label><input type="checkbox" checked={!!selected.arrowEnd} onChange={e => patchEl(selected.id, { arrowEnd: e.target.checked })} /></div>}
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
              {(isShape(selected.type) || selected.type === 'KPI') && (
                <>
                  <div className="field"><label htmlFor="element-width">Ширина</label><input id="element-width" type="number" min="24" value={selected.w} onChange={e => patchEl(selected.id, { w: Math.max(24, +e.target.value) })} /></div>
                  <div className="field"><label htmlFor="element-height">Высота</label><input id="element-height" type="number" min="24" value={selected.h} onChange={e => patchEl(selected.id, { h: Math.max(24, +e.target.value) })} /></div>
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
                  <div className="field"><label htmlFor="image-invert">Инверсия</label><input id="image-invert" type="checkbox" checked={!!selected.invert} onChange={e => patchEl(selected.id, { invert: e.target.checked })} /></div>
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
                        } catch (err) {
                          setMsg(`Арт: ${(err as Error).message}`)
                        } finally {
                          setArtBusy(false)
                          e.target.value = ''
                        }
                      }} />
                    </label>
                  </div>
                  <button type="button" className="btn" onClick={() => setCatalogMode('replace')}>
                    <LibraryBig /> Заменить из библиотеки
                  </button>
                </>
              )}
              <div className="note">Клик по пустому месту слайда — вернуться к настройкам слайда.</div>
            </div>
          ) : (
            <>
            <div className="section">
              <h3>Слайд</h3>
              <div className="field"><label htmlFor="slide-title">Заголовок</label><input id="slide-title" value={active?.title || ''} onChange={e => patchSlide({ title: e.target.value })} /></div>
              <div className="field"><label htmlFor="slide-subtitle">Подзаголовок</label><input id="slide-subtitle" value={active?.sub || ''} onChange={e => patchSlide({ sub: e.target.value })} /></div>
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
              <div className="theme-options" role="group" aria-label="Цветовая тема слайда">
                {SLIDE_BACKGROUNDS.map(({ title, theme, sec, color }) => {
                  const pressed = baseTheme === theme && (active?.sec || '') === sec
                  return (
                    <button key={title} className={`chip theme-option${pressed ? ' active' : ''}`}
                      aria-pressed={pressed} onClick={() => patchSlide({ theme, sec })}>
                      <span style={{ backgroundColor: color }} aria-hidden="true" />{title}
                    </button>
                  )
                })}
              </div>
              <div className="field"><label>Акцент</label><input type="color" value={deck.settings.accent} onChange={e => commit({ ...deck, settings: { ...deck.settings, accent: e.target.value } })} /></div>
              <div className="chips" style={{ marginTop: 6 }}>
                {PALETTE.map(([label, a, d]) => (
                  <button key={label} className={`chip${deck.settings.accent.toLowerCase() === a.toLowerCase() ? ' active' : ''}`}
                    style={{ borderLeft: `4px solid ${a}` }}
                    onClick={() => commit({ ...deck, settings: { ...deck.settings, accent: a, accent_d: d } })}>{label}</button>
                ))}
              </div>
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
            </div>
            </>
          )}
        </aside>
      </div>
      {catalogMode && <AssetCatalog mode={catalogMode} darkSlide={baseTheme === 'night'} onClose={() => setCatalogMode(null)} onChoose={chooseAsset} />}
    </div>
  )
}
