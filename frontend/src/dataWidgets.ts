export type ChartKind = 'bar' | 'line' | 'depth'

type ChartWidget = {
  type: 'chart'
  kind: ChartKind
  seriesSource: string
  depthSource: string
  xLabel?: string
  yLabel?: string
  color?: string
  askColor?: string
}

type TableWidget = {
  type: 'table'
  source: string
  header: boolean
  striped: boolean
  color?: string
}

export type WidgetData = ChartWidget | TableWidget

export const WIDGET_WIDTH = 960
export const WIDGET_HEIGHT = 552
export const MAX_TABLE_ROWS = 16
export const MAX_TABLE_COLUMNS = 8
export const MAX_CHART_ROWS = 61

const EXAMPLE_SERIES = 'Месяц\tВыручка\nЯнв\t120\nФев\t150\nМар\t138\nАпр\t195\nМай\t240\nИюн\t272'
const EXAMPLE_DEPTH = 'Цена\tПокупка\tПродажа\n68000\t8\t\n68100\t5\t\n68200\t4\t\n68300\t2\t\n68400\t1\t\n68500\t\t1,5\n68600\t\t2\n68700\t\t4\n68800\t\t5\n68900\t\t7'
const EXAMPLE_TABLE = 'Показатель\tМай\tИюн\tИзменение\nВыручка\t240\t272\t+13%\nКлиенты\t128\t154\t+20%\nКонверсия\t3,6%\t4,1%\t+0,5 п. п.'

export function newWidget(type: 'chart' | 'table'): WidgetData {
  return type === 'chart'
    ? { type, kind: 'bar', seriesSource: EXAMPLE_SERIES, depthSource: EXAMPLE_DEPTH }
    : { type, source: EXAMPLE_TABLE, header: true, striped: true }
}

export function widgetSource(data: WidgetData): string {
  if (data.type === 'table') return data.source
  return data.kind === 'depth' ? data.depthSource : data.seriesSource
}

export function withWidgetSource(data: WidgetData, source: string): WidgetData {
  if (data.type === 'table') return { ...data, source }
  return data.kind === 'depth' ? { ...data, depthSource: source } : { ...data, seriesSource: source }
}

export function tableText(rows: string[][]) {
  return rows.map(row => row.map(cell => {
    return /[";,\t\n\r]/.test(cell) || cell === '' ? '"' + cell.replace(/"/g, '""') + '"' : cell
  }).join('\t')).join('\n')
}

function delimiterOf(source: string) {
  let quoted = false
  let comma = false
  let semicolon = false
  for (const char of source) {
    if (char === '"') quoted = !quoted
    if (quoted) continue
    if (char === '\n') break
    if (char === '\t') return '\t'
    if (char === ';') semicolon = true
    if (char === ',') comma = true
  }
  return semicolon ? ';' : comma ? ',' : '\t'
}

export function parseCells(value: string): { rows: string[][]; error?: string } {
  if (value.length > 16_000) return { rows: [], error: 'Данные слишком длинные. Максимум 16 000 символов.' }
  const normalized = value.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  // An empty physical line carries no cells. Quoted empty strings keep their positions.
  const source = normalized.replace(/^\n+|\n+$/g, '')
  if (!source.trim()) return { rows: [] }

  const delimiter = delimiterOf(source)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let state: 'plain' | 'quoted' | 'closed' = 'plain'
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (state === 'quoted') {
      if (char !== '"') cell += char
      else if (source[i + 1] === '"') { cell += '"'; i++ }
      else state = 'closed'
    } else if (char === delimiter || char === '\n') {
      row.push(cell)
      cell = ''
      state = 'plain'
      if (char === '\n') {
        if (row.length > 1 || row[0] !== '' || source[i - 1] === '"') rows.push(row)
        row = []
      }
    } else if (char === '"' && state === 'plain' && !cell) {
      state = 'quoted'
    } else if (state === 'closed') {
      if (char !== ' ') return { rows: [], error: 'Проверьте разделители после закрывающих кавычек.' }
    } else {
      cell += char
    }
  }
  if (state === 'quoted') return { rows: [], error: 'В данных осталась незакрытая кавычка.' }
  row.push(cell)
  rows.push(row)
  return { rows }
}

function numberOf(raw: string) {
  const clean = raw.replace(/[\u00a0\u202f ]/g, '').replace(',', '.').trim()
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(clean)) return null
  const n = Number(clean)
  return Number.isFinite(n) && Math.abs(n) <= 1e12 ? n : null
}

type Point = { x: number; y: number }
type SeriesItem = { label: string; value: number }
type ValidWidget =
  | { kind: 'table'; rows: string[][]; columns: number }
  | { kind: 'series'; header: string[]; items: SeriesItem[] }
  | { kind: 'depth'; header: string[]; bids: Point[]; asks: Point[] }

export function widgetContent(data: WidgetData): ValidWidget | { error: string } {
  const { rows, error } = parseCells(widgetSource(data))
  if (error) return { error }
  if (!rows.length) return { error: 'Добавьте данные.' }
  if (data.type === 'table') {
    const columns = Math.max(...rows.map(row => row.length))
    if (rows.length > MAX_TABLE_ROWS || columns > MAX_TABLE_COLUMNS) {
      return { error: `Максимум ${MAX_TABLE_ROWS} строк и ${MAX_TABLE_COLUMNS} столбцов, включая шапку.` }
    }
    return { kind: 'table', rows, columns }
  }

  const depth = data.kind === 'depth'
  const columns = depth ? 3 : 2
  if (rows.length < (data.kind === 'bar' ? 2 : 3)) {
    return { error: data.kind === 'bar' ? 'Нужны шапка и хотя бы одна строка данных.' : 'Нужны шапка и хотя бы две строки данных.' }
  }
  if (rows.length > MAX_CHART_ROWS) return { error: `Максимум ${MAX_CHART_ROWS - 1} точек данных.` }
  if (rows.some(row => row.length !== columns)) {
    return { error: depth ? 'Нужны три столбца: цена, объём покупки, объём продажи.' : 'Нужны два столбца: подпись и значение.' }
  }

  const [header, ...records] = rows
  if (!depth) {
    const items: SeriesItem[] = []
    for (const [index, [label, raw]] of records.entries()) {
      const value = numberOf(raw)
      if (value == null) return { error: `Строка ${index + 2}: введите число во втором столбце.` }
      items.push({ label, value })
    }
    return { kind: 'series', header, items }
  }

  const levelMaps = { bids: new Map<number, number>(), asks: new Map<number, number>() }
  for (const [index, [price, buy, sell]] of records.entries()) {
    const x = numberOf(price)
    const bid = buy.trim() ? numberOf(buy) : 0
    const ask = sell.trim() ? numberOf(sell) : 0
    if (x == null || x <= 0 || bid == null || ask == null || bid < 0 || ask < 0 || !(bid || ask)) {
      return { error: `Строка ${index + 2}: укажите положительную цену и объём хотя бы с одной стороны.` }
    }
    if (bid) levelMaps.bids.set(x, (levelMaps.bids.get(x) ?? 0) + bid)
    if (ask) levelMaps.asks.set(x, (levelMaps.asks.get(x) ?? 0) + ask)
  }
  const accumulate = (map: Map<number, number>, direction: number): Point[] => {
    let cumulative = 0
    return Array.from(map.entries()).sort((a, b) => direction * (a[0] - b[0])).map(([x, y]) => {
      cumulative += y
      return { x, y: cumulative }
    })
  }
  const bids = accumulate(levelMaps.bids, -1)
  const asks = accumulate(levelMaps.asks, 1)
  if (!bids.length || !asks.length) return { error: 'Добавьте хотя бы один уровень покупки и один уровень продажи.' }
  if (bids[0].x >= asks[0].x) return { error: 'Лучшая цена покупки должна быть ниже лучшей цены продажи.' }
  return { kind: 'depth', header, bids, asks }
}

export function widgetColor(color: string | undefined, fallback: string) {
  return color && /^#[\da-f]{6}$/i.test(color) ? color : fallback
}
