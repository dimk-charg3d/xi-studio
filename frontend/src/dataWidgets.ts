export type ChartKind = 'bar' | 'horizontal' | 'line' | 'donut' | 'scatter' | 'depth'

type ChartWidget = {
  type: 'chart'
  kind: ChartKind
  seriesSource: string
  depthSource: string
  scatterSource?: string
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
export const MAX_DONUT_ROWS = 9
export const XI_BLUE = '#8b9cff'
export const XI_BLUE_ON_LIGHT = '#384ab9'

const EXAMPLE_SERIES = 'Месяц\tВыручка\nЯнв\t120\nФев\t150\nМар\t138\nАпр\t195\nМай\t240\nИюн\t272'
const EXAMPLE_DEPTH = 'Цена\tПокупка\tПродажа\n68000\t8\t\n68100\t5\t\n68200\t4\t\n68300\t2\t\n68400\t1\t\n68500\t\t1,5\n68600\t\t2\n68700\t\t4\n68800\t\t5\n68900\t\t7'
const EXAMPLE_TABLE = 'Показатель\tМай\tИюн\tИзменение\nВыручка\t240\t272\t+13%\nКлиенты\t128\t154\t+20%\nКонверсия\t3,6%\t4,1%\t+0,5 п. п.'
const EXAMPLE_SCATTER = 'Расходы\tРезультат\n3\t8\n8\t11\n14\t10\n19\t15\n25\t18\n32\t22'

export function newWidget(type: 'chart' | 'table'): WidgetData {
  return type === 'chart'
    ? { type, kind: 'bar', seriesSource: EXAMPLE_SERIES, depthSource: EXAMPLE_DEPTH }
    : { type, source: EXAMPLE_TABLE, header: true, striped: true }
}

export function widgetSource(data: WidgetData): string {
  if (data.type === 'table') return data.source
  if (data.kind === 'scatter') return data.scatterSource ?? EXAMPLE_SCATTER
  return data.kind === 'depth' ? data.depthSource : data.seriesSource
}

export function withWidgetSource(data: WidgetData, source: string): WidgetData {
  if (data.type === 'table') return { ...data, source }
  if (data.kind === 'scatter') return { ...data, scatterSource: source }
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
  | { kind: 'scatter'; header: string[]; points: Point[] }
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
  const needsTwoRows = depth || data.kind === 'line'
  if (rows.length < (needsTwoRows ? 3 : 2)) {
    return { error: needsTwoRows ? 'Нужны шапка и хотя бы две строки данных.' : 'Нужны шапка и хотя бы одна строка данных.' }
  }
  if (data.kind === 'donut' && rows.length > MAX_DONUT_ROWS) return { error: 'Кольцевая диаграмма вмещает до 8 категорий.' }
  if (rows.length > MAX_CHART_ROWS) return { error: `Максимум ${MAX_CHART_ROWS - 1} точек данных.` }
  if (rows.some(row => row.length !== columns)) {
    return { error: depth ? 'Нужны три столбца: цена, объём покупки, объём продажи.'
      : data.kind === 'scatter' ? 'Нужны два числовых столбца: X и Y.' : 'Нужны два столбца: подпись и значение.' }
  }

  const [header, ...records] = rows
  if (data.kind === 'scatter') {
    const points: Point[] = []
    for (const [index, [rawX, rawY]] of records.entries()) {
      const x = numberOf(rawX)
      const y = numberOf(rawY)
      if (x == null || y == null) return { error: `Строка ${index + 2}: введите числовые координаты X и Y.` }
      points.push({ x, y })
    }
    return { kind: 'scatter', header, points }
  }
  if (!depth) {
    const items: SeriesItem[] = []
    for (const [index, [label, raw]] of records.entries()) {
      const value = numberOf(raw)
      if (value == null) return { error: `Строка ${index + 2}: введите число во втором столбце.` }
      if (data.kind === 'donut' && value < 0) return { error: `Строка ${index + 2}: доля не может быть отрицательной.` }
      items.push({ label, value })
    }
    if (data.kind === 'donut' && items.every(item => item.value === 0)) return { error: 'Добавьте хотя бы одну ненулевую долю.' }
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
