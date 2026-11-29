import type {
  BgKind,
  DeckSettings,
  SettingKey,
  SlideBg,
  Theme,
  ToolDef,
  UiMode,
} from './types'

export const TOOLS: ToolDef[] = [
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

// Must stay in sync with SEC_NAMES in backend/app/xi_engine.py.
export const SECTIONS = ['blue', 'green', 'navy', 'mint', 'forest'] as const

export const THEMES: Theme[] = [
  'night',
  'paper',
  'tint',
  'deep',
  ...SECTIONS.map(s => `sec-${s}` as Theme),
]

export const MAX_HISTORY = 80
export const AUTOSAVE_DELAY = 800
export const STORAGE_META = 'xi-studio:deck:active'
export const storageKey = (id: string | null) => `xi-studio:deck:${id ?? 'draft'}`

export const SETTING_KEYS: SettingKey[] = ['accent', 'accent_d', 'ink', 'paper', 'night', 'deep', 'fg_n']
export const SETTING_LABELS: Record<SettingKey, string> = {
  accent: 'accent',
  accent_d: 'accent_d',
  ink: 'ink',
  paper: 'paper',
  night: 'night',
  deep: 'deep',
  fg_n: 'fg_n',
}
export const BG_KINDS: BgKind[] = [
  'none', 'noise', 'particles', 'stars', 'twinkle', 'halftone', 'waves', 'orbit', 'wash',
]
/** Textures — compact quick strip in OptionsBar and the ТЕКСТУРА settings group. */
export const TEXTURE_KINDS: BgKind[] = ['noise', 'halftone', 'waves', 'orbit', 'wash']
/** Particles — separate settings group, visually distinct from textures. */
export const PARTICLE_KINDS: BgKind[] = ['particles', 'stars', 'twinkle']

export const UI_MODE_KEY = 'xi-studio:ui-mode'
export const isUiMode = (value: unknown): value is UiMode => value === 'simple' || value === 'pro'
export const HEX_RE = /^#[0-9a-fA-F]{6}$/
export const isValidHex = (value: string): boolean => HEX_RE.test(value.trim())

export const DEFAULT_SETTINGS: DeckSettings = {
  accent: '#8B9CFF',
  accent_d: '#4B55D6',
  ink: '#0A0A10',
  paper: '#F4F5F1',
  night: '#07080D',
  deep: '#15183D',
  fg_n: '#ECECF2',
}
export const DEFAULT_BG: SlideBg = {
  enabled: false,
  kind: 'none',
  intensity: 0.5,
  opacity: 1,
  seed: 0,
  color: 'accent',
}
