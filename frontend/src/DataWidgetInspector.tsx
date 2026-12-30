import { useId } from 'react'
import { MAX_CHART_ROWS, MAX_DONUT_ROWS, MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, XI_BLUE, XI_BLUE_ON_LIGHT, parseCells, tableText,
  widgetColor, widgetContent, widgetSource, withWidgetSource } from './dataWidgets'
import type { ChartKind, WidgetData } from './dataWidgets'

export default function DataWidgetInspector({ data, title, dark, onTitle, onChange }: {
  data: WidgetData
  title: string
  dark: boolean
  onTitle: (value: string) => void
  onChange: (value: WidgetData) => void
}) {
  const id = useId()
  const chart = data.type === 'chart'
  const depth = chart && data.kind === 'depth'
  const scatter = chart && data.kind === 'scatter'
  const donut = chart && data.kind === 'donut'
  const source = widgetSource(data)
  const { rows, error: parseError } = parseCells(source)
  const content = widgetContent(data)
  const issue = 'error' in content ? content.error : null
  const maxRows = donut ? MAX_DONUT_ROWS : chart ? MAX_CHART_ROWS : MAX_TABLE_ROWS
  const maxColumns = chart ? (depth ? 3 : 2) : MAX_TABLE_COLUMNS
  const columns = Math.max(chart ? maxColumns : 1, ...rows.map(row => row.length))
  const gridShown = !parseError && rows.length <= maxRows && columns <= maxColumns
  const writeRows = (next: string[][]) => onChange(withWidgetSource(data, tableText(next.map(row =>
    Array.from({ length: columns }, (_, column) => row[column] ?? '')))))
  const writeCell = (row: number, column: number, cell: string) => {
    writeRows(rows.map((item, index) => {
      if (row !== index) return item
      const copy = [...item]
      copy[column] = cell
      return copy
    }))
  }
  const addColumn = () => {
    const next = rows.map(row => [...Array.from({ length: columns }, (_, column) => row[column] ?? ''), ''])
    onChange(withWidgetSource(data, tableText(next.length ? next : [['', '']])))
  }
  const removeColumn = () => {
    onChange(withWidgetSource(data, tableText(rows.map(row => row.slice(0, columns - 1)))))
  }

  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-title`}>Заголовок</label>
        <input id={`${id}-title`} value={title} onChange={event => onTitle(event.target.value)} />
      </div>
      {chart ? (
        <>
          <div className="field">
            <label htmlFor={`${id}-kind`}>Вид</label>
            <select id={`${id}-kind`} value={data.kind} onChange={event => onChange({ ...data, kind: event.target.value as ChartKind })}>
              <option value="bar">Столбчатая</option>
              <option value="horizontal">Горизонтальная</option>
              <option value="line">Линейная</option>
              <option value="donut">Кольцевая</option>
              <option value="scatter">Точечная</option>
              <option value="depth">Глубина рынка</option>
            </select>
          </div>
          {!donut && (
            <>
              <div className="field">
                <label htmlFor={`${id}-x`}>Ось X</label>
                <input id={`${id}-x`} value={data.xLabel ?? ''} placeholder="Из шапки" onChange={event => onChange({ ...data, xLabel: event.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`${id}-y`}>Ось Y</label>
                <input id={`${id}-y`} value={data.yLabel ?? ''} placeholder={depth ? 'Накопленный объём' : 'Из шапки'}
                  onChange={event => onChange({ ...data, yLabel: event.target.value })} />
              </div>
            </>
          )}
        </>
      ) : (
        <div className="widget-options">
          <label><input type="checkbox" checked={data.header}
            onChange={event => onChange({ ...data, header: event.target.checked })} /> Выделить шапку</label>
          <label><input type="checkbox" checked={data.striped}
            onChange={event => onChange({ ...data, striped: event.target.checked })} /> Чередовать строки</label>
        </div>
      )}
      <div className="widget-options">
        <label>
          <input type="color" value={widgetColor(data.color, dark ? XI_BLUE : XI_BLUE_ON_LIGHT)}
            onChange={event => onChange({ ...data, color: event.target.value })} />
          {depth ? 'Покупка' : donut ? 'Первый сектор' : chart ? 'Цвет ряда' : 'Акцент'}
        </label>
        {depth && (
          <label>
            <input type="color" value={widgetColor(data.askColor, dark ? '#f6a0ad' : '#a6374e')}
              onChange={event => onChange({ ...data, askColor: event.target.value })} />
            Продажа
          </label>
        )}
      </div>

      <div className="widget-data">
        <h4>Данные</h4>
        {depth && <p className="note">Указывайте цену и объём заявки в соответствующем столбце. Накопленный объём рассчитывается автоматически.</p>}
        {chart && !depth && <p className="note">Первая строка — заголовки. {scatter
          ? 'Два числовых столбца: X и Y.' : 'Два столбца: подпись и значение.'}</p>}
        {gridShown && rows.length > 0 && (
          <div className="widget-grid-wrap">
            <table className="widget-grid" aria-label="Ячейки данных">
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} className={i === 0 && (chart || data.header) ? 'widget-grid-header' : undefined}>
                    <th scope="row">{i + 1}</th>
                    {Array.from({ length: columns }, (_, column) => (
                      <td key={column}>
                        <input aria-label={`Строка ${i + 1}, столбец ${column + 1}`}
                          value={row[column] ?? ''} onChange={event => writeCell(i, column, event.target.value)} />
                      </td>
                    ))}
                    {(!chart || i > 0) && (
                      <td><button className="chip" aria-label={`Удалить строку ${i + 1}`} onClick={() => writeRows(rows.filter((_, n) => n !== i))}>×</button></td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {gridShown && (
          <div className="chips">
            <button className="chip" disabled={rows.length >= maxRows}
              onClick={() => writeRows([...rows, Array<string>(columns).fill('')])}>+ Строка</button>
            {!chart && <>
              <button className="chip" disabled={columns >= maxColumns} onClick={addColumn}>+ Столбец</button>
              <button className="chip" disabled={columns <= 1} onClick={removeColumn}>− Последний столбец</button>
            </>}
          </div>
        )}
        <details className="widget-import">
          <summary>Вставить данные из таблицы</summary>
          <textarea aria-label="Данные CSV или TSV" value={source} onChange={event => onChange(withWidgetSource(data, event.target.value))}
            placeholder="Вставьте CSV, TSV или ячейки из Excel" spellCheck={false} />
        </details>
        {issue && <p className="widget-error note" role="status">{issue}</p>}
      </div>
    </>
  )
}
