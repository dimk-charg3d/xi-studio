import type { DeckHistory } from '../hooks/useDeckHistory'
import type { DeckRender } from '../hooks/useDeckRender'
import type { StudioTools } from '../hooks/useStudioTools'
import { SECTIONS, TEXTURE_KINDS, THEMES } from '../tools/slideStudio/constants'
import type { BgKind, DeckState, Slide, SlideBg, UiMode } from '../tools/slideStudio/types'

interface OptionsBarProps {
  deck: DeckState
  active?: Slide
  deckId: string | null
  tools: StudioTools
  history: DeckHistory
  render: DeckRender
  updateSlide: (patch: Partial<Slide>, key?: string) => void
  patchBg: (patch: Partial<SlideBg>) => void
  mode: UiMode
}

const TEXTURE_BUTTONS: BgKind[] = ['none', ...TEXTURE_KINDS]

export default function OptionsBar({
  deck,
  active,
  deckId,
  tools,
  history,
  render,
  updateSlide,
  patchBg,
  mode,
}: OptionsBarProps) {
  const activeBg = history.activeBg
  return (
    <div className="studio-options-bar xi-panel">
      <div className="opt-group">
        <label className="xi-label">Deck</label>
        <input
          className="xi-input opt-input-md"
          value={deck.title}
          onChange={e => history.commit(d => ({ ...d, title: e.target.value }), 'deck-title')}
          placeholder="Название колоды"
        />
        <span className="xi-label deck-id-label" title="Идентификатор колоды для autosave">
          {deckId ? `#${deckId}` : 'LOCAL'}
        </span>
      </div>

      <div className="opt-sep" />

      <div className="opt-group">
        <span className="xi-label">Тема</span>
        <button
          className={`xi-btn theme-btn theme-night${active?.theme === 'night' ? ' primary' : ''}`}
          onClick={() => updateSlide({ theme: 'night', sec: '' })}
          aria-pressed={active?.theme === 'night'}
          title="Тёмная тема (night)"
        >
          ТЁМНАЯ
        </button>
        <button
          className={`xi-btn theme-btn theme-paper${active?.theme === 'paper' ? ' primary' : ''}`}
          onClick={() => updateSlide({ theme: 'paper', sec: '' })}
          aria-pressed={active?.theme === 'paper'}
          title="Светлая тема (paper)"
        >
          СВЕТЛАЯ
        </button>
        {mode === 'pro' && (
          <>
            {THEMES.map(t => (
              <button
                key={t}
                className={`xi-btn theme-btn theme-${t}${active?.theme === t ? ' primary' : ''}`}
                onClick={() => updateSlide(t.startsWith('sec-') ? { theme: t, sec: t.slice(4) } : { theme: t })}
              >
                {t.toUpperCase()}
              </button>
            ))}
            <label className="xi-label">Секция</label>
            <select
              className="xi-input opt-select opt-sec"
              value={active?.sec ?? ''}
              onChange={e => updateSlide({ sec: e.target.value })}
              title="Класс секции: none / blue / green / navy / mint / forest"
            >
              <option value="">нет</option>
              {SECTIONS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </>
        )}
      </div>

      <div className="opt-sep" />

      {/* Compact per-slide texture strip; particles stay in the settings panel. */}
      <div className="opt-group texture-strip-group">
        <span className="xi-label">ТЕКСТУРА</span>
        {TEXTURE_BUTTONS.map(kind => {
          const isActive = kind === 'none'
            ? !activeBg?.enabled || activeBg.kind === 'none'
            : !!activeBg?.enabled && activeBg.kind === kind
          return (
            <button
              key={kind}
              className={`xi-btn texture-btn${isActive ? ' primary' : ''}`}
              onClick={() => patchBg({ enabled: kind !== 'none', kind })}
              aria-pressed={isActive}
              title={`Текстура: ${kind}`}
            >
              {kind.toUpperCase()}
            </button>
          )
        })}
      </div>

      {mode === 'pro' && (
        <>
          <div className="opt-sep" />

          {/* Compact per-slide background effect indicator + quick toggle (PRO only). */}
          <div className="opt-group bg-indicator-group">
            <span className="xi-label">BG</span>
            <span
              className={`bg-indicator${activeBg?.enabled ? ' on' : ''}`}
              title={activeBg?.enabled
                ? `Фон: ${activeBg.kind} · интенсивность ${activeBg.intensity.toFixed(2)} · яркость ${activeBg.opacity.toFixed(2)} · seed ${activeBg.seed} · ${activeBg.color}`
                : 'Фоновый эффект выключен'}
            >
              {activeBg?.enabled
                ? `${activeBg.kind} ${activeBg.intensity.toFixed(2)} #${activeBg.seed}`
                : 'OFF'}
            </span>
            <button
              className={`xi-btn bg-quick-toggle${activeBg?.enabled ? ' primary' : ''}`}
              onClick={() => patchBg({ enabled: !activeBg?.enabled })}
              aria-pressed={!!activeBg?.enabled}
              title="Включить / выключить фоновый эффект текущего слайда"
            >
              {activeBg?.enabled ? 'ВЫКЛ' : 'ВКЛ'}
            </button>
          </div>
        </>
      )}

      <div className="opt-sep" />

      {active && (
        <div className="opt-group">
          <label className="xi-label">Topic</label>
          <input
            className="xi-input opt-input-md"
            value={active.topic}
            onChange={e => updateSlide({ topic: e.target.value }, `topic-${active.id}`)}
          />
          <label className="xi-label">Sub</label>
          <input
            className="xi-input opt-input-sm"
            value={active.sub}
            onChange={e => updateSlide({ sub: e.target.value }, `sub-${active.id}`)}
          />
          <label className="xi-label">Fan</label>
          <input
            type="checkbox"
            checked={active.fan}
            onChange={e => updateSlide({ fan: e.target.checked })}
          />
        </div>
      )}

      {mode === 'pro' && (
        <>
          <div className="opt-sep" />

          {/* Active Tool Options (PRO only) */}
          <div className="opt-group">
            <span className="xi-label opt-tool-badge">{tools.activeToolDef.icon} {tools.activeToolDef.label}</span>
            {(tools.tool === 'P' || tools.tool === 'T' || tools.tool === 'C' || tools.tool === 'GB' || tools.tool === 'SRC') && (
              <input
                className="xi-input opt-input-md"
                value={tools.optText}
                onChange={e => tools.setOptText(e.target.value)}
                placeholder="Текст..."
              />
            )}
            {tools.tool === 'P' && (
              <select
                className="xi-input opt-select"
                value={tools.optStyle}
                onChange={e => tools.setOptStyle(e.target.value as 'pa' | 'pk' | 'pw' | 'po')}
              >
                <option value="pa">pa (акцент)</option>
                <option value="pk">pk (чёрная)</option>
                <option value="pw">pw (белая)</option>
                <option value="po">po (обводка)</option>
              </select>
            )}
            {(tools.tool === 'P' || tools.tool === 'T') && (
              <select
                className="xi-input opt-select"
                value={tools.optSize}
                onChange={e => tools.setOptSize(+e.target.value)}
              >
                {[24, 28, 32, 40, 48, 64, 84, 132].map(sz => (
                  <option key={sz} value={sz}>{sz}px</option>
                ))}
              </select>
            )}
            {tools.tool === 'N' && (
              <input
                type="number"
                className="xi-input opt-input-xs"
                value={tools.optNum}
                min={1}
                max={99}
                onChange={e => tools.setOptNum(+e.target.value || 1)}
              />
            )}
            {tools.tool === 'IMG' && (
              <input
                className="xi-input opt-input-md"
                value={tools.optImgPath}
                onChange={e => tools.setOptImgPath(e.target.value)}
                placeholder="assets/..."
              />
            )}
            {tools.tool !== 'cursor' && tools.tool !== 'ARROWS' && (
              <button className="xi-btn" onClick={tools.insertAtCursor} title="Вставить элемент сразу без клика по холсту">
                + ВСТАВИТЬ
              </button>
            )}
          </div>
        </>
      )}

      <div style={{ flex: 1 }} />

      <div className="opt-group">
        <button className="xi-btn" onClick={history.undo} disabled={!history.canUndo} title="Ctrl/Cmd+Z">↶</button>
        <button className="xi-btn" onClick={history.redo} disabled={!history.canRedo} title="Ctrl/Cmd+Shift+Z">↷</button>
        <button
          className={`xi-btn${render.autoPreview ? ' primary' : ''}`}
          onClick={() => render.setAutoPreview(v => !v)}
          title="Автоматический рендер при правках"
        >
          AUTO
        </button>
        <button className="xi-btn primary" onClick={render.renderPreview} disabled={render.loadingPreview}>
          {render.loadingPreview ? '◌' : '▶'} PREVIEW
        </button>
        <button className="xi-btn" onClick={render.exportPdf} disabled={render.exportLoading}>
          {render.exportLoading ? '…' : '⤓ PDF'}
        </button>
        <button
          className="xi-btn"
          onClick={render.exportHtml}
          disabled={!render.html}
          title="Скачать HTML текущего слайда. PNG-экспорт слайда требует серверного растеризатора (endpoint отсутствует); готовые PNG доступны в галерее вариантов."
        >
          ⤓ HTML
        </button>
      </div>
    </div>
  )
}
