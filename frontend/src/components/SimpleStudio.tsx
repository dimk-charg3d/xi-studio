import { useState } from 'react'
import type { DeckHistory } from '../hooks/useDeckHistory'
import type { DeckRender } from '../hooks/useDeckRender'
import type { StudioTools } from '../hooks/useStudioTools'
import type { ElementEditor } from '../hooks/useElementEditor'
import CanvasStage from './CanvasStage'
import { DEFAULT_BG, PARTICLE_KINDS } from '../tools/slideStudio/constants'
import type {
  BgColor,
  BgKind,
  DeckState,
  Slide,
  SlideBg,
  ToolId,
} from '../tools/slideStudio/types'
import './SimpleStudio.css'

interface SimpleStudioProps {
  history: DeckHistory
  render: DeckRender
  tools: StudioTools
  editor: ElementEditor
  previewHtml: string
  updateSlide: (patch: Partial<Slide>, key?: string) => void
  patchBg: (patch: Partial<SlideBg>) => void
  active?: Slide
  deck: DeckState
  /** Accepted for API parity with the PRO options bar; deliberately not shown in SIMPLE. */
  deckId: string | null
  addSlide: () => void
  duplicateSlide: (slide: Slide) => void
  removeSlide: (id: number) => void
  setActiveId: (id: number) => void
}

interface SimpleTool {
  id: ToolId
  label: string
  icon: string
  hint: string
}

const SIMPLE_TOOLS: SimpleTool[] = [
  { id: 'cursor', label: 'ВЫБРАТЬ', icon: '⌖', hint: 'Клик по элементу выделяет его. Двойной клик меняет текст, перетаскивание двигает.' },
  { id: 'T', label: 'ТЕКСТ', icon: 'T', hint: 'Кликни по слайду — появится заголовок. Двойной клик по нему правит текст.' },
  { id: 'P', label: 'ПЛАШКА', icon: '▬', hint: 'Кликни по слайду — появится плашка с подписью.' },
  { id: 'IMG', label: 'КАРТИНКА', icon: '▣', hint: 'Кликни по слайду — вставится картинка.' },
  { id: 'ARROWS', label: 'СТРЕЛКА', icon: '↳', hint: 'Два клика по слайду: сначала начало, потом конец стрелки.' },
  { id: 'N', label: 'НОМЕР', icon: '①', hint: 'Кликни по слайду — появится номер.' },
]

const TEXTURE_CHIPS: { kind: BgKind; label: string }[] = [
  { kind: 'none', label: 'НЕТ' },
  { kind: 'noise', label: 'ШУМ' },
  { kind: 'halftone', label: 'ПОЛУТОН' },
  { kind: 'waves', label: 'ВОЛНЫ' },
  { kind: 'orbit', label: 'ОРБИТЫ' },
  { kind: 'wash', label: 'ЗАЛИВКА' },
]

const PARTICLE_CHIPS: { kind: BgKind; label: string }[] = [
  { kind: 'particles', label: 'ЧАСТИЦЫ' },
  { kind: 'stars', label: 'ЗВЁЗДЫ' },
  { kind: 'twinkle', label: 'МЕРЦАНИЕ' },
]

function RangeControl({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <label className="simple-range">
      <span className="simple-range-label">{label}</span>
      <input
        type="range"
        className="xi-slider"
        min={0}
        max={1}
        step={0.05}
        value={value}
        onChange={event => onChange(Number(event.target.value))}
        aria-label={label}
      />
      <span className="simple-range-value">{value.toFixed(2)}</span>
    </label>
  )
}

export default function SimpleStudio(props: SimpleStudioProps) {
  const {
    history, render, tools, editor, previewHtml,
    updateSlide, patchBg, active, deck,
    addSlide, duplicateSlide, removeSlide, setActiveId,
  } = props

  const [hintOverride, setHintOverride] = useState<string | null>(null)
  const bg = history.activeBg ?? DEFAULT_BG
  const bgEnabled = !!history.activeBg?.enabled
  const particleSelected = PARTICLE_KINDS.includes(bg.kind)
  const particlesOn = bgEnabled && particleSelected
  const activeId = history.activeId

  const activeTool = SIMPLE_TOOLS.find(t => t.id === tools.activeToolDef.id)
  const hint = hintOverride ?? activeTool?.hint ?? SIMPLE_TOOLS[0].hint

  const chooseTool = (id: ToolId) => {
    setHintOverride(null)
    if (id === 'cursor') tools.setTool('cursor')
    else tools.quickPlaceTool(id)
  }

  const textureActive = (kind: BgKind) => kind === 'none'
    ? !bgEnabled || bg.kind === 'none'
    : bgEnabled && bg.kind === kind

  const selectTool = (id: ToolId) => {
    const tool = SIMPLE_TOOLS.find(t => t.id === id)
    const on = () => setHintOverride(tool?.hint ?? null)
    const off = () => setHintOverride(null)
    return { onMouseEnter: on, onMouseLeave: off, onFocus: on, onBlur: off }
  }

  const actOnSelection = (action: 'remove' | 'duplicate') => {
    if (editor.selected == null) return
    if (action === 'remove') editor.removeLine(editor.selected)
    else editor.duplicateLine(editor.selected)
  }

  return (
    <div className="simple-studio">
      {/* ── Slim top bar ── */}
      <div className="simple-topbar xi-panel">
        <span className="simple-top-label">ПРОЕКТ</span>
        <input
          className="xi-input simple-title-input"
          value={deck.title}
          onChange={event => history.commit(d => ({ ...d, title: event.target.value }), 'deck-title')}
          aria-label="Название проекта"
          placeholder="Название проекта"
        />
        <div className="simple-top-actions">
          <button className="xi-btn simple-icon-btn" onClick={history.undo} disabled={!history.canUndo} title="Отменить последнее действие" aria-label="Отменить">↶</button>
          <button className="xi-btn simple-icon-btn" onClick={history.redo} disabled={!history.canRedo} title="Повторить отменённое действие" aria-label="Повторить">↷</button>
          <button
            className={`xi-btn${render.autoPreview ? ' primary' : ''}`}
            onClick={() => render.setAutoPreview(value => !value)}
            title="Обновлять слайд автоматически после правок"
            aria-pressed={render.autoPreview}
          >
            AUTO
          </button>
          <button className="xi-btn primary" onClick={render.renderPreview} disabled={render.loadingPreview}>
            {render.loadingPreview ? '◌' : '▶'} PREVIEW
          </button>
          <button className="xi-btn" onClick={render.exportPdf} disabled={render.exportLoading}>
            {render.exportLoading ? '…' : '⤓'} PDF
          </button>
        </div>
      </div>

      <div className="simple-workspace">
        {/* ── Left toolbar ── */}
        <aside className="simple-toolbar xi-panel">
          {SIMPLE_TOOLS.map(tool => (
            <button
              key={tool.id}
              className={`simple-tool${tools.tool === tool.id ? ' active' : ''}`}
              onClick={() => chooseTool(tool.id)}
              aria-pressed={tools.tool === tool.id}
              title={tool.hint}
              {...selectTool(tool.id)}
            >
              <span className="simple-tool-icon">{tool.icon}</span>
              <span className="simple-tool-label">{tool.label}</span>
            </button>
          ))}

          <div className="simple-tool-sep" />

          <button
            className="simple-tool simple-tool-action"
            onClick={() => actOnSelection('remove')}
            disabled={editor.selected == null}
            title="Удалить выбранный элемент со слайда"
            onMouseEnter={() => setHintOverride('Сначала выдели элемент на слайде, затем нажми «УДАЛИТЬ».')}
            onMouseLeave={() => setHintOverride(null)}
            onFocus={() => setHintOverride('Сначала выдели элемент на слайде, затем нажми «УДАЛИТЬ».')}
            onBlur={() => setHintOverride(null)}
          >
            <span className="simple-tool-icon">×</span>
            <span className="simple-tool-label">УДАЛИТЬ</span>
          </button>
          <button
            className="simple-tool simple-tool-action"
            onClick={() => actOnSelection('duplicate')}
            disabled={editor.selected == null}
            title="Сделать копию выбранного элемента"
            onMouseEnter={() => setHintOverride('Сначала выдели элемент на слайде, затем нажми «ДУБЛИРОВАТЬ».')}
            onMouseLeave={() => setHintOverride(null)}
            onFocus={() => setHintOverride('Сначала выдели элемент на слайде, затем нажми «ДУБЛИРОВАТЬ».')}
            onBlur={() => setHintOverride(null)}
          >
            <span className="simple-tool-icon">⧉</span>
            <span className="simple-tool-label">ДУБЛИРОВАТЬ</span>
          </button>

          <div className="simple-tool-hint">{hint}</div>
        </aside>

        {/* ── Center canvas ── */}
        <div className="simple-center">
          <div className="simple-hintbar">
            Клик — выделить · двойной клик — изменить текст · перетащить — двигать
          </div>
          <CanvasStage tools={tools} html={previewHtml} editor={editor} />

          <div className="simple-slides">
            <div className="simple-slides-head">
              <span className="simple-top-label">СЛАЙДЫ</span>
              <button className="xi-btn" onClick={addSlide}>+ НОВЫЙ</button>
              <button className="xi-btn" onClick={() => active && duplicateSlide(active)} disabled={!active}>ДУБЛИРОВАТЬ</button>
              <button className="xi-btn" onClick={() => active && removeSlide(active.id)} disabled={!active || deck.slides.length <= 1}>УДАЛИТЬ</button>
            </div>
            <div className="simple-slides-list">
              {deck.slides.map((slide, index) => (
                <button
                  key={slide.id}
                  className={`simple-slide-chip${slide.id === activeId ? ' active' : ''}`}
                  onClick={() => setActiveId(slide.id)}
                  title={slide.topic || 'Слайд без названия'}
                >
                  <span className="simple-slide-no">{String(index + 1).padStart(2, '0')}</span>
                  <span className="simple-slide-name">{slide.topic || 'Без названия'}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── Right panel: exactly three labeled sections ── */}
        <aside className="simple-inspector xi-panel">
          <section className="simple-section">
            <h2 className="xi-section-title">СЛАЙД</h2>
            <div className="simple-section-body">
              <label className="simple-field">
                <span>ЗАГОЛОВОК</span>
                <input
                  className="xi-input"
                  value={active?.topic ?? ''}
                  onChange={event => updateSlide({ topic: event.target.value }, `topic-${active?.id}`)}
                  placeholder="Заголовок слайда"
                />
              </label>
              <label className="simple-field">
                <span>ПОДЗАГОЛОВОК</span>
                <input
                  className="xi-input"
                  value={active?.sub ?? ''}
                  onChange={event => updateSlide({ sub: event.target.value }, `sub-${active?.id}`)}
                  placeholder="Необязательно"
                />
              </label>
              <div className="simple-theme-grid">
                <button
                  className={`simple-theme-btn night${active?.theme === 'night' ? ' active' : ''}`}
                  onClick={() => updateSlide({ theme: 'night', sec: '' })}
                  aria-pressed={active?.theme === 'night'}
                >
                  ТЁМНАЯ
                </button>
                <button
                  className={`simple-theme-btn paper${active?.theme === 'paper' ? ' active' : ''}`}
                  onClick={() => updateSlide({ theme: 'paper', sec: '' })}
                  aria-pressed={active?.theme === 'paper'}
                >
                  СВЕТЛАЯ
                </button>
              </div>
            </div>
          </section>

          <section className="simple-section">
            <h2 className="xi-section-title">ТЕКСТУРА ФОНА</h2>
            <div className="simple-section-body">
              <div className="simple-chip-grid">
                {TEXTURE_CHIPS.map(chip => (
                  <button
                    key={chip.kind}
                    className={`simple-chip${textureActive(chip.kind) ? ' active' : ''}`}
                    onClick={() => patchBg({ enabled: chip.kind !== 'none', kind: chip.kind })}
                    aria-pressed={textureActive(chip.kind)}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <RangeControl
                label="ЯРКОСТЬ"
                value={bg.opacity}
                onChange={value => patchBg({ opacity: value })}
              />
              <RangeControl
                label="ПЛОТНОСТЬ"
                value={bg.intensity}
                onChange={value => patchBg({ intensity: value })}
              />
              <p className="simple-note">Текстура относится только к текущему слайду. Превью обновится само.</p>
            </div>
          </section>

          <section className="simple-section simple-section-particles">
            <h2 className="xi-section-title">ЧАСТИЦЫ</h2>
            <div className="simple-section-body">
              <label className="simple-toggle">
                <input
                  type="checkbox"
                  checked={particlesOn}
                  onChange={event => patchBg(event.target.checked
                    ? { enabled: true, kind: particleSelected ? bg.kind : 'particles' }
                    : { enabled: false })}
                />
                <span>Включить частицы</span>
              </label>
              <div className="simple-chip-grid">
                {PARTICLE_CHIPS.map(chip => (
                  <button
                    key={chip.kind}
                    className={`simple-chip${bgEnabled && bg.kind === chip.kind ? ' active' : ''}`}
                    onClick={() => patchBg({ enabled: true, kind: chip.kind })}
                    aria-pressed={bgEnabled && bg.kind === chip.kind}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <RangeControl
                label="ЯРКОСТЬ"
                value={bg.opacity}
                onChange={value => patchBg({ opacity: value })}
              />
              <RangeControl
                label="ПЛОТНОСТЬ"
                value={bg.intensity}
                onChange={value => patchBg({ intensity: value })}
              />
              <div className="simple-seed-row">
                <span className="simple-range-label">ЗЕРНО</span>
                <input
                  type="number"
                  className="xi-input simple-seed-input"
                  min={0}
                  step={1}
                  value={bg.seed}
                  onChange={event => patchBg({ seed: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                  aria-label="Зерно частиц"
                />
                <button
                  className="xi-btn"
                  onClick={() => patchBg({ seed: Math.floor(Math.random() * 100000) })}
                >
                  СЛУЧАЙНО
                </button>
              </div>
              <div className="simple-color-row">
                <span className="simple-range-label">ЦВЕТ</span>
                {(['accent', 'fg'] as BgColor[]).map(color => (
                  <button
                    key={color}
                    className={`simple-chip${bg.color === color ? ' active' : ''}`}
                    onClick={() => patchBg({ color })}
                    aria-pressed={bg.color === color}
                  >
                    {color === 'accent' ? 'АКЦЕНТ' : 'ОСНОВНОЙ'}
                  </button>
                ))}
              </div>
              <p className="simple-note">
                Частицы — это отдельный слой фона: включаются своей галочкой и настраиваются здесь.
                На слайде одновременно виден один фон — текстура или частицы.
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
