import type { Slide } from '../tools/slideStudio/types'

interface SlidesListProps {
  slides: Slide[]
  activeId: number
  onSelect: (id: number) => void
  onAdd: () => void
  onDuplicate: (slide: Slide) => void
  onRemove: (id: number) => void
}

export default function SlidesList({
  slides,
  activeId,
  onSelect,
  onAdd,
  onDuplicate,
  onRemove,
}: SlidesListProps) {
  return (
    <div className="inspector-slides">
      <div className="xi-section-title">
        Slides ({slides.length})
        <button className="xi-btn" style={{ marginLeft: 'auto', padding: '2px 8px' }} onClick={onAdd}>+</button>
      </div>
      <div className="slides-scroll">
        {slides.map((s, i) => (
          <div
            key={s.id}
            className={`slide-item${s.id === activeId ? ' active' : ''}`}
            role="button"
            tabIndex={0}
            aria-pressed={s.id === activeId}
            aria-label={`Слайд ${i + 1}: ${s.topic || 'обложка'}`}
            onClick={() => onSelect(s.id)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(s.id)
              }
            }}
          >
            <span className="slide-idx">{String(i + 1).padStart(2, '0')}</span>
            <span className="slide-topic">{s.topic || '(обложка)'}</span>
            <button
              className="layer-act"
              title="Дублировать"
              onClick={e => { e.stopPropagation(); onDuplicate(s) }}
            >⧉</button>
            {slides.length > 1 && (
              <button
                className="slide-del"
                title="Удалить"
                onClick={e => { e.stopPropagation(); onRemove(s.id) }}
              >×</button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
