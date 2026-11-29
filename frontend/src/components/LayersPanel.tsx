import { parseLayerLabel } from '../tools/slideStudio/deckUtils'

interface LayersPanelProps {
  bodyLines: string[]
  onMove: (index: number, dir: -1 | 1) => void
  onDuplicate: (index: number) => void
  onDelete: (index: number) => void
}

export default function LayersPanel({ bodyLines, onMove, onDuplicate, onDelete }: LayersPanelProps) {
  return (
    <div className="layers-list">
      {bodyLines.length === 0 ? (
        <div className="xi-label" style={{ padding: 12 }}>
          Нет элементов. Выбери инструмент слева и кликни по холсту.
        </div>
      ) : (
        bodyLines.map((line, idx) => {
          const { tag, summary } = parseLayerLabel(line)
          return (
            <div key={idx} className="layer-row">
              <span className="layer-tag">{tag}</span>
              <span className="layer-summary" title={line}>{summary}</span>
              <button className="layer-act" onClick={() => onMove(idx, -1)} title="Вверх">▲</button>
              <button className="layer-act" onClick={() => onMove(idx, 1)} title="Вниз">▼</button>
              <button className="layer-act" onClick={() => onDuplicate(idx)} title="Дублировать">⧉</button>
              <button className="layer-act del" onClick={() => onDelete(idx)} title="Удалить">×</button>
            </div>
          )
        })
      )}
    </div>
  )
}
