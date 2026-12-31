import { WIDGET_HEIGHT, WIDGET_WIDTH, XI_BLUE, XI_BLUE_ON_LIGHT, widgetColor, widgetContent } from './dataWidgets'
import type { WidgetData } from './dataWidgets'

const W = WIDGET_WIDTH
const H = WIDGET_HEIGHT
const plot = { left: 103, right: 911, top: 105, bottom: 458 }
const plotWidth = plot.right - plot.left
const plotHeight = plot.bottom - plot.top
const tickFormat = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 2 })

function formatTick(value: number) {
  return Math.abs(value) > 0 && Math.abs(value) < .01 ? value.toPrecision(2) : tickFormat.format(value)
}

function priceFormatter(minimum: number, maximum: number) {
  const step = (maximum - minimum) / 4
  const fractionalDigits = Math.max(0, Math.min(20, 1 - Math.floor(Math.log10(step))))
  const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: fractionalDigits })
  return (value: number) => value !== 0 && Math.abs(value) < 1e-12 ? value.toExponential(3) : format.format(value)
}

function escaped(value: string) {
  const entities: Record<string, string> = {
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '{': '&#123;', '}': '&#125;',
    '\\': '&#92;',
  }
  return value.replace(/[\u0000-\u001f]/g, ' ').replace(/[&<>"'{}\\]/g, char => entities[char])
}

function shortened(value: string, limit: number) {
  const chars = Array.from(value)
  return chars.length > limit ? chars.slice(0, limit - 1).join('') + '…' : value
}

function text(value: string, x: number, y: number, fill: string, size = 21, anchor = 'start', weight = 400) {
  return `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${escaped(value)}</text>`
}

function line(x1: number, y1: number, x2: number, y2: number, color: string) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1"/>`
}

function rect(x: number, y: number, w: number, h: number, fill: string, opacity = 1, radius = 0) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" fill-opacity="${opacity}" rx="${radius}"/>`
}

function axis(minimum: number, maximum: number) {
  const span = (maximum - minimum) || 1
  const y = (value: number) => plot.bottom - (value - minimum) / span * plotHeight
  const ticks = Array.from({ length: 5 }, (_, i) => minimum + span * (i / 4))
  return { y, ticks }
}

function chunkLabel(label: string, width: number, size: number) {
  return shortened(label, Math.max(2, Math.floor(width / (size * .63))))
}

function widgetTheme(dark: boolean) {
  return dark
    ? { panel: '#151c31', ink: '#edf1ff', muted: '#a9b5d1', line: '#354162', accent: XI_BLUE, ask: '#f6a0ad' }
    : { panel: '#f4f5ff', ink: '#172044', muted: '#49577b', line: '#c8cfe6', accent: XI_BLUE_ON_LIGHT, ask: '#a6374e' }
}

export function renderMetricCard(title: string, value: string, note: string, color: string | undefined, dark: boolean, width: number, height: number) {
  const colors = widgetTheme(dark)
  const accent = widgetColor(color, colors.accent)
  const metric = shortened(value.trim() || '—', 24)
  const size = Math.min(115, 640 / Math.max(1, metric.length))
  return `<g transform="scale(${width / 640} ${height / 320})" font-family="M, monospace">`
    + `<title>${escaped(title || 'KPI-карточка')}</title>`
    + rect(0, 0, 640, 320, colors.panel, 1, 21)
    + rect(27, 38, 6, 244, accent, 1, 3)
    + text(chunkLabel(title, 540, 27), 57, 78, colors.ink, 27, 'start', 650)
    + text(metric, 57, 190, accent, size, 'start', 700)
    + line(57, 221, 603, 221, colors.line)
    + text(chunkLabel(note, 540, 22), 57, 267, colors.muted, 22)
    + '</g>'
}

function numericalScale(values: number[], start: number, end: number, includeZero = false) {
  const limits = includeZero ? [0, ...values] : values
  const low = Math.min(...limits)
  const high = Math.max(...limits)
  const padding = low === high ? Math.abs(low) * .1 || 1 : includeZero ? 0 : (high - low) * .06
  const min = low - padding
  const max = high + padding
  return {
    position: (value: number) => start + (value - min) / (max - min) * (end - start),
    ticks: Array.from({ length: 5 }, (_, i) => min + (max - min) * i / 4),
    format: priceFormatter(min, max),
  }
}

export function renderDataWidget(data: WidgetData, title: string, dark: boolean, width: number, height: number) {
  const colors = widgetTheme(dark)
  const main = widgetColor(data.color, colors.accent)
  const heading = title ? text(shortened(title, 43), 38, 57, colors.ink, 36, 'start', 650) : ''
  const content = widgetContent(data)
  let graphic = ''
  if ('error' in content) {
    graphic = text('Проверьте данные', W / 2, 255, colors.ink, 29, 'middle', 650)
      + text(shortened(content.error, 78), W / 2, 296, colors.muted, 18, 'middle')
  } else if (content.kind === 'table') {
    const { rows, columns } = content
    const hasHeader = data.type === 'table' && data.header
    const striped = data.type === 'table' && data.striped
    const rowHeight = Math.min(108, 433 / rows.length)
    const colWidth = 884 / columns
    const font = Math.max(15, Math.min(26, Math.round(rowHeight * .48), Math.round(colWidth / 5)))
    const numeric = Array.from({ length: columns }, (_, column) => {
      const entries = rows.slice(hasHeader ? 1 : 0).map(row => row[column]?.trim()).filter(Boolean)
      return entries.length > 0 && entries.every(value => /^[+−-]?[\d\s.,]+\s*%?$/.test(value || ''))
    })
    graphic = rows.map((row, i) => {
      const top = 88 + rowHeight * i
      const header = i === 0 && hasHeader
      const fill = header || (striped && i % 2 === 0) ? rect(38, top, 884, rowHeight, main, header ? .18 : .065) : ''
      const cells = Array.from({ length: columns }, (_, column) => {
        const right = numeric[column]
        const x = 38 + colWidth * column + (right ? colWidth - 12 : 12)
        return text(chunkLabel(row[column] ?? '', colWidth - 24, font), x,
          top + rowHeight / 2 + font * .35, colors.ink, font, right ? 'end' : 'start', header ? 650 : 400)
      }).join('')
      return fill + cells + line(38, top + rowHeight, 922, top + rowHeight, colors.line)
    }).join('')
  } else if (data.type === 'chart' && content.kind === 'scatter') {
    const { points, header } = content
    const x = numericalScale(points.map(point => point.x), plot.left, plot.right)
    const y = numericalScale(points.map(point => point.y), plot.bottom, plot.top)
    graphic = x.ticks.map(value => line(x.position(value), plot.top, x.position(value), plot.bottom, colors.line)
      + text(x.format(value), x.position(value), 486, colors.muted, 17, 'middle')).join('')
      + y.ticks.map(value => line(plot.left, y.position(value), plot.right, y.position(value), colors.line)
        + text(y.format(value), plot.left - 13, y.position(value) + 6, colors.muted, 16, 'end')).join('')
      + text(shortened(data.xLabel?.trim() || header[0], 45), (plot.left + plot.right) / 2, 529, colors.muted, 18, 'middle')
      + text(shortened(data.yLabel?.trim() || header[1], 35), plot.left, 86, colors.muted, 16)
      + points.map(point => `<circle cx="${x.position(point.x)}" cy="${y.position(point.y)}" r="6" fill="${main}" fill-opacity=".85"/>`).join('')
  } else if (data.type === 'chart' && content.kind === 'series' && data.kind === 'donut') {
    const palette = dark
      ? [main, '#62d1ed', '#aa87f7', '#f0b76c', '#ec91aa', '#73cebd', '#6385df', '#c4cde5']
      : [main, '#1e7091', '#744dab', '#a76515', '#ac4568', '#167864', '#3261a9', '#647596']
    const visible = content.items.filter(item => item.value > 0)
    const total = visible.reduce((sum, item) => sum + item.value, 0)
    const circumference = 2 * Math.PI * 143
    let offset = 0
    const segments = visible.map(({ value }, i) => {
      const length = value / total * circumference
      const gap = visible.length > 1 ? Math.min(4, length * .35) : 0
      const dash = `<circle cx="264" cy="298" r="143" transform="rotate(-90 264 298)" fill="none" stroke="${palette[i]}" stroke-width="52" stroke-dasharray="${length - gap} ${circumference}" stroke-dashoffset="${-offset}"/>`
      offset += length
      return dash
    }).join('')
    const percent = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 })
    const start = 298 - (visible.length - 1) * 22
    const legend = visible.map((item, i) => {
      const y = start + i * 44
      return rect(484, y - 15, 16, 16, palette[i], 1, 3)
        + text(chunkLabel(item.label, 277, 23), 516, y, colors.ink, 23)
        + text(percent.format(item.value / total), 913, y, colors.ink, 23, 'end', 650)
    }).join('')
    graphic = segments + legend
      + text(shortened(formatTick(total), 11), 264, 298, colors.ink, 39, 'middle', 700)
      + text('Всего', 264, 336, colors.muted, 21, 'middle')
  } else if (data.type === 'chart' && content.kind === 'series' && data.kind === 'horizontal') {
    const left = 250
    const x = numericalScale(content.items.map(item => item.value), left, plot.right, true)
    const slot = plotHeight / content.items.length
    const height = Math.min(39, slot * .6)
    const stride = Math.ceil(content.items.length / 12)
    graphic = x.ticks.map(value => line(x.position(value), plot.top, x.position(value), plot.bottom, colors.line)
      + text(x.format(value), x.position(value), 486, colors.muted, 17, 'middle')).join('')
      + line(x.position(0), plot.top, x.position(0), plot.bottom, colors.muted)
      + text(shortened(data.xLabel?.trim() || content.header[1], 45), (left + plot.right) / 2, 529, colors.muted, 18, 'middle')
      + text(shortened(data.yLabel?.trim() || content.header[0], 20), left - 12, 86, colors.muted, 16, 'end')
      + content.items.map((item, i) => {
        const y = plot.top + slot * (i + .5)
        const end = x.position(item.value)
        const zero = x.position(0)
        const bar = rect(Math.min(end, zero), y - height / 2, Math.max(1, Math.abs(zero - end)), height, main, .9, 3)
        return bar + (i % stride === 0 ? text(chunkLabel(item.label, left - 44, 18), left - 12, y + 6, colors.ink, 18, 'end') : '')
      }).join('')
  } else if (data.type === 'chart' && (content.kind === 'series' || content.kind === 'depth')) {
    const depth = content.kind === 'depth'
    const values = depth ? [...content.bids, ...content.asks].map(point => point.y) : content.items.map(item => item.value)
    const { y, ticks } = axis(Math.min(0, ...values), Math.max(0, ...values))
    const yLabel = data.yLabel?.trim() || (depth ? 'Накопленный объём' : content.header[1])
    const xLabel = data.xLabel?.trim() || content.header[0]
    const grid = ticks.map(value => line(plot.left, y(value), plot.right, y(value), colors.line)
      + text(formatTick(value), plot.left - 13, y(value) + 6, colors.muted, 16, 'end')).join('')
    const baseline = line(plot.left, y(0), plot.right, y(0), colors.muted)
    const axisText = text(shortened(yLabel, 35), plot.left, 86, colors.muted, 16)
      + text(shortened(xLabel, 45), (plot.left + plot.right) / 2, 529, colors.muted, 18, 'middle')

    if (depth) {
      const { bids, asks, header } = content
      const askColor = widgetColor(data.askColor, colors.ask)
      const minPrice = bids[bids.length - 1].x
      const maxPrice = asks[asks.length - 1].x
      const formatPrice = priceFormatter(minPrice, maxPrice)
      const x = (v: number) => plot.left + 18 + (v - minPrice) / (maxPrice - minPrice) * (plotWidth - 36)
      const path = (points: { x: number; y: number }[], color: string, boundary: number) => {
        const curve = `M${x(points[0].x)} ${y(points[0].y)}` + points.slice(1).map(point => ` H${x(point.x)} V${y(point.y)}`).join('') + ` H${boundary}`
        const area = curve + ` V${y(0)} H${x(points[0].x)} Z`
        return `<path d="${area}" fill="${color}" fill-opacity=".21"/><path d="${curve}" fill="none" stroke="${color}" stroke-width="4"/>`
          + `<circle cx="${x(points[0].x)}" cy="${y(points[0].y)}" r="4" fill="${color}"/>`
      }
      const prices = Array.from({ length: 5 }, (_, i) => minPrice + (maxPrice - minPrice) * (i / 4))
      const priceLabels = prices.map(price => text(formatPrice(price), x(price), 486,
        colors.muted, 17, 'middle')).join('')
      const legend = rect(585, 73, 12, 12, main, 1, 3) + text(chunkLabel(header[1] || 'Покупка', 134, 16), 606, 85, colors.ink, 16)
        + rect(754, 73, 12, 12, askColor, 1, 3) + text(chunkLabel(header[2] || 'Продажа', 134, 16), 775, 85, colors.ink, 16)
      graphic = grid + baseline + axisText + path(bids, main, plot.left) + path(asks, askColor, plot.right) + priceLabels + legend
    } else {
      const { items } = content
      const slot = plotWidth / items.length
      const x = (i: number) => plot.left + slot * (i + .5)
      const labelStride = Math.ceil(items.length / 8)
      const labels = items.map((item, index) => index % labelStride === 0
        ? text(chunkLabel(item.label, slot * labelStride - 10, 17), x(index), 486, colors.muted, 17, 'middle') : '').join('')
      const marks = data.kind === 'bar'
        ? items.map((item, i) => {
          const barWidth = Math.min(96, slot * .61)
          return rect(x(i) - barWidth / 2, Math.min(y(item.value), y(0)), barWidth,
            Math.max(1, Math.abs(y(item.value) - y(0))), main, .88, Math.min(4, barWidth / 3))
        }).join('')
        : `<polyline points="${items.map((item, i) => `${x(i)},${y(item.value)}`).join(' ')}" fill="none" stroke="${main}" stroke-width="4" stroke-linejoin="round"/>`
          + items.map((item, i) => `<circle cx="${x(i)}" cy="${y(item.value)}" r="4" fill="${main}"/>`).join('')
      graphic = grid + baseline + axisText + marks + labels
    }
  }
  return `<g transform="scale(${width / W} ${height / H})" font-family="M, monospace">`
    + `<title>${escaped(title || (data.type === 'table' ? 'Таблица' : 'Диаграмма'))}</title>`
    + rect(0, 0, W, H, colors.panel, 1, 20)
    + `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="19" fill="none" stroke="${colors.line}" stroke-width="2"/>`
    + heading + graphic + '</g>'
}
