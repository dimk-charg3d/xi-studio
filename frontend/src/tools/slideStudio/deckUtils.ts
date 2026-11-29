import { BG_KINDS, DEFAULT_BG, DEFAULT_SETTINGS, SETTING_KEYS, THEMES, isValidHex } from './constants'
import type {
  ApiSlide,
  BgKind,
  DeckRecord,
  DeckState,
  NextId,
  Slide,
  Theme,
} from './types'

export const newSlide = (id: number): Slide => ({
  id,
  theme: 'night',
  topic: 'SLIDE TITLE',
  sub: 'Subtitle',
  body: "{P('ключевое', 'pa', 32, 140, 200)}\n{GB('Главный вывод слайда одной строкой.')}",
  sec: '',
  fan: false,
  bg: null,
})

export const newDeck = (id: number): DeckState => ({
  title: 'XI Deck',
  settings: { ...DEFAULT_SETTINGS },
  slides: [newSlide(id)],
})

export function parseLayerLabel(line: string): { tag: string; summary: string } {
  const m = line.match(/^\{([A-Z_]+)\((.*)\)\}$/)
  if (!m) return { tag: 'RAW', summary: line.slice(0, 32) }
  return { tag: m[1], summary: m[2].slice(0, 30) }
}

function normalizeSettings(raw: unknown): DeckState['settings'] {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const next = { ...DEFAULT_SETTINGS }
  for (const key of SETTING_KEYS) {
    const value = src[key]
    if (typeof value === 'string' && isValidHex(value)) next[key] = value.trim().toUpperCase()
  }
  return next
}

function normalizeBg(raw: unknown): Slide['bg'] {
  if (!raw || typeof raw !== 'object') return null
  const src = raw as Partial<NonNullable<Slide['bg']>>
  const intensity = typeof src.intensity === 'number' && Number.isFinite(src.intensity)
    ? Math.min(1, Math.max(0, src.intensity))
    : DEFAULT_BG.intensity
  // Old snapshots have no opacity — treat them as fully bright.
  const opacity = typeof src.opacity === 'number' && Number.isFinite(src.opacity)
    ? Math.min(1, Math.max(0, src.opacity))
    : DEFAULT_BG.opacity
  const seed = typeof src.seed === 'number' && Number.isFinite(src.seed)
    ? Math.max(0, Math.floor(src.seed))
    : DEFAULT_BG.seed
  return {
    enabled: !!src.enabled,
    kind: BG_KINDS.includes(src.kind as BgKind) ? src.kind as BgKind : DEFAULT_BG.kind,
    intensity,
    opacity,
    seed,
    color: src.color === 'fg' ? 'fg' : DEFAULT_BG.color,
  }
}

export function toApiSlides(slides: Slide[]): ApiSlide[] {
  // `no` is intentionally not sent: the backend numbers every slide identically
  // for preview and PDF export.
  return slides.map(({ theme, topic, sub, body, sec, fan, bg }) => ({
    theme, topic, sub, body, sec, fan, bg,
  }))
}

export function fromApiSlide(raw: ApiSlide, nextId: NextId): Slide {
  return {
    id: nextId(),
    theme: (THEMES.includes(raw.theme as Theme) ? raw.theme : 'night') as Theme,
    topic: raw.topic ?? '',
    sub: raw.sub ?? '',
    body: raw.body ?? '',
    sec: raw.sec ?? '',
    fan: !!raw.fan,
    bg: normalizeBg(raw.bg),
  }
}

export function normalizeDeck(raw: Partial<DeckState> | DeckRecord, nextId: NextId): DeckState {
  const rawSlides = Array.isArray(raw.slides) ? raw.slides : []
  const slides = rawSlides.map(s => fromApiSlide(s as ApiSlide, nextId))
  return {
    title: typeof raw.title === 'string' && raw.title ? raw.title : 'XI Deck',
    settings: normalizeSettings((raw as { settings?: unknown }).settings),
    slides: slides.length ? slides : [newSlide(nextId())],
  }
}

export function deckSignature(deck: DeckState): string {
  // JSON.stringify of the full deck includes settings and per-slide bg
  // (including bg.opacity), so every color/effect edit fires autosave.
  return JSON.stringify({ title: deck.title, settings: deck.settings, slides: deck.slides })
}

// The preview response contains the whole deck. Pick the active <section> so
// numbering comes from the backend and matches the exported PDF exactly.
export function extractSlideHtml(fullHtml: string, index: number): string {
  try {
    const doc = new DOMParser().parseFromString(fullHtml, 'text/html')
    const sections = doc.querySelectorAll('section.s')
    if (!sections.length || index >= sections.length) return fullHtml
    const style = doc.head?.innerHTML ?? ''
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8">${style}</head><body>${sections[index].outerHTML}</body></html>`
  } catch {
    return fullHtml
  }
}
