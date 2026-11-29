// Minimal, dependency-free editor for the XI DSL lines shown in the Code panel.
// Lines are regular Python f-string expressions like `{P('text', 'pa', 32, 140, 200)}`.
// We only rewrite the first recognized call on a line and preserve its prefix/suffix.

export interface DslChanges {
  x?: number
  y?: number
  w?: number
  h?: number
  text?: string
}

export interface ParsedDslCall {
  fn: string
  args: string[]
  start: number
  end: number
}

const SUPPORTED = new Set(['P', 'T', 'IMG', 'N', 'HLINE', 'SVG', 'GB', 'SRC'])

const TEXT_INDEX: Record<string, number | undefined> = {
  P: 0,
  T: 2,
  IMG: 0,
  N: 2,
  SVG: 0,
  GB: 0,
  SRC: 0,
}

// Position-wise defaults, so a short call like `P('txt')` stays valid when we
// fill in coordinates or size arguments that were omitted by the author.
const DEFAULTS: Record<string, string[]> = {
  P: ["''", "'pw'", '40', 'None', 'None', "''"],
  T: ['0', '0', "''", '48', "''", "''"],
  IMG: ["''", '0', '0', 'None', 'None', "''"],
  N: ['0', '0', '0'],
  HLINE: ['0', '0', '0', '0.15', "'var(--fg)'"],
  SVG: ["''", '0', '0', '1920', '1080'],
  GB: ["''"],
  SRC: ["''", '990'],
}

export function isEditablePrimitive(fn: string): boolean {
  return SUPPORTED.has(fn)
}

/** Split top-level arguments of the first `fn(...)` call, respecting quotes and nesting. */
export function parseDslCall(line: string): ParsedDslCall | null {
  const match = /([A-Za-z_]\w*)\s*\(/.exec(line)
  if (!match) return null
  const fn = match[1]
  const open = match.index + match[0].length - 1
  const args: string[] = []
  let depth = 0
  let quote: string | null = null
  let escaped = false
  let argStart = open + 1

  for (let i = open; i < line.length; i++) {
    const ch = line[i]
    if (quote) {
      if (escaped) { escaped = false; continue }
      if (ch === '\\') { escaped = true; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue }
    if (ch === '(' || ch === '[' || ch === '{') { depth++; continue }
    if (ch === ')' || ch === ']' || ch === '}') {
      if (ch === ')' && depth === 1) {
        args.push(line.slice(argStart, i).trim())
        return { fn, args, start: match.index, end: i + 1 }
      }
      depth--
      continue
    }
    if (ch === ',' && depth === 1) {
      args.push(line.slice(argStart, i).trim())
      argStart = i + 1
    }
  }
  return null
}

/** Best-effort unquoting of a Python/JSON string literal used as a DSL argument. */
export function unquote(raw: string | undefined): string {
  const value = (raw ?? '').trim()
  if (value.length < 2) return value
  const q = value[0]
  if ((q !== "'" && q !== '"' && q !== '`') || value[value.length - 1] !== q) return value
  if (q === '"') {
    try { return JSON.parse(value) as string } catch { /* keep manual unescape below */ }
  }
  return value.slice(1, -1).replace(/\\(['"`\\])/g, '$1')
}

/** Current user-facing text of an editable line, or null when unsupported. */
export function getDslText(line: string): string | null {
  const parsed = parseDslCall(line)
  if (!parsed || !SUPPORTED.has(parsed.fn)) return null
  const idx = TEXT_INDEX[parsed.fn]
  if (idx === undefined) return null
  return unquote(parsed.args[idx])
}

function withArg(args: string[], idx: number, value: string, defaults: string[]): string[] {
  const next = args.slice()
  while (next.length <= idx) next.push(defaults[next.length] ?? "''")
  next[idx] = value
  return next
}

/** Append width/height rules to the `extra` CSS argument without dropping existing styles. */
function withSizeExtra(
  args: string[],
  idx: number,
  w: number | undefined,
  h: number | undefined,
  addDisplay: boolean,
): string {
  const rules: string[] = []
  if (w !== undefined) rules.push(`width:${Math.round(w)}px`)
  if (h !== undefined) rules.push(`height:${Math.round(h)}px`)
  if (!rules.length) return args[idx] ?? "''"

  let base = unquote(args[idx]).trim()
  if (base.endsWith(';')) base = base.slice(0, -1).trim()
  const display = addDisplay && !/display\s*:/.test(base) ? 'display:inline-block;' : ''
  return JSON.stringify(`${display}${base}${base ? ';' : ''}${rules.join(';')};`)
}

/**
 * Rewrite one line with the requested geometry/text changes.
 * Returns the original line when nothing applicable changed, or null when the
 * primitive is not editable directly (the caller shows a toast via `onUnsupported`).
 */
export function updateDslLine(
  line: string,
  changes: DslChanges,
  onUnsupported?: (fn: string) => void,
): string | null {
  const parsed = parseDslCall(line)
  if (!parsed) {
    onUnsupported?.('?')
    return null
  }
  const { fn } = parsed
  if (!SUPPORTED.has(fn)) {
    onUnsupported?.(fn)
    return null
  }

  let next = parsed.args.slice()
  const defaults = DEFAULTS[fn]
  const setNum = (idx: number, value: number) => {
    next = withArg(next, idx, String(Math.round(value)), defaults)
  }
  const setText = (idx: number, value: string) => {
    next = withArg(next, idx, JSON.stringify(value), defaults)
  }

  switch (fn) {
    case 'P':
      if (changes.text !== undefined) setText(0, changes.text)
      if (changes.x !== undefined) setNum(3, changes.x)
      if (changes.y !== undefined) setNum(4, changes.y)
      if (changes.w !== undefined || changes.h !== undefined) {
        next = withArg(next, 5, withSizeExtra(next, 5, changes.w, changes.h, true), defaults)
      }
      break
    case 'T':
      if (changes.x !== undefined) setNum(0, changes.x)
      if (changes.y !== undefined) setNum(1, changes.y)
      if (changes.text !== undefined) setText(2, changes.text)
      if (changes.w !== undefined || changes.h !== undefined) {
        next = withArg(next, 4, withSizeExtra(next, 4, changes.w, changes.h, false), defaults)
      }
      break
    case 'IMG':
      if (changes.text !== undefined) setText(0, changes.text)
      if (changes.x !== undefined) setNum(1, changes.x)
      if (changes.y !== undefined) setNum(2, changes.y)
      if (changes.w !== undefined) setNum(3, changes.w)
      if (changes.h !== undefined) setNum(4, changes.h)
      break
    case 'N':
      if (changes.x !== undefined) setNum(0, changes.x)
      if (changes.y !== undefined) setNum(1, changes.y)
      if (changes.text !== undefined) setText(2, changes.text)
      break
    case 'HLINE':
      if (changes.x !== undefined) setNum(0, changes.x)
      if (changes.y !== undefined) setNum(1, changes.y)
      if (changes.w !== undefined) setNum(2, changes.w)
      break
    case 'SVG':
      if (changes.text !== undefined) setText(0, changes.text)
      if (changes.x !== undefined) setNum(1, changes.x)
      if (changes.y !== undefined) setNum(2, changes.y)
      if (changes.w !== undefined) setNum(3, changes.w)
      if (changes.h !== undefined) setNum(4, changes.h)
      break
    case 'GB':
      if (changes.text !== undefined) setText(0, changes.text)
      break
    case 'SRC':
      if (changes.text !== undefined) setText(0, changes.text)
      if (changes.y !== undefined) setNum(1, changes.y)
      break
  }

  if (next.length === parsed.args.length && next.every((arg, i) => arg === parsed.args[i])) {
    return line
  }
  return line.slice(0, parsed.start) + fn + '(' + next.join(', ') + ')' + line.slice(parsed.end)
}
