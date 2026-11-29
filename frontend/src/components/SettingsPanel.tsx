import type { DeckHistory } from '../hooks/useDeckHistory'
import {
  BG_KINDS,
  DEFAULT_BG,
  DEFAULT_SETTINGS,
  isValidHex,
  SETTING_KEYS,
  SETTING_LABELS,
} from '../tools/slideStudio/constants'
import type { BgKind, BgColor } from '../tools/slideStudio/types'

interface SettingsPanelProps {
  history: DeckHistory
}

export default function SettingsPanel({ history }: SettingsPanelProps) {
  const { deck, active, activeBg, hexDrafts, settingsActions, patchBg, resetBg } = history
  return (
    <div className="settings-panel">
      <div className="xi-section-title settings-section-title">
        ЦВЕТА КОЛОДЫ
        <button className="xi-btn settings-reset-all" onClick={settingsActions.resetAllSettings} title="Вернуть все 7 цветов к значениям по умолчанию">
          СБРОС ВСЕХ
        </button>
      </div>
      <div className="settings-colors">
        {SETTING_KEYS.map(key => {
          const draft = hexDrafts[key]
          const value = draft ?? deck.settings[key]
          return (
            <div className="setting-row" key={key}>
              <span className="setting-name" title={key}>{SETTING_LABELS[key]}</span>
              <input
                type="color"
                className="setting-swatch"
                value={(isValidHex(value) ? value : DEFAULT_SETTINGS[key]).toLowerCase()}
                onChange={e => { settingsActions.clearHexDraft(key); settingsActions.updateSetting(key, e.target.value) }}
                aria-label={`Цвет ${key}`}
              />
              <input
                type="text"
                className={`xi-input setting-hex${draft != null && !isValidHex(draft) ? ' invalid' : ''}`}
                value={value}
                onChange={e => settingsActions.onHexDraftChange(key, e.target.value)}
                onBlur={() => settingsActions.onHexDraftBlur(key)}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                spellCheck={false}
                aria-label={`Hex ${key}`}
              />
              <button
                className="layer-act settings-reset-one"
                onClick={() => settingsActions.resetSetting(key)}
                title={`Сбросить ${key} → ${DEFAULT_SETTINGS[key]}`}
              >
                ↺
              </button>
            </div>
          )
        })}
      </div>

      <div className="xi-section-title settings-section-title">
        ФОН СЛАЙДА {active ? `#${deck.slides.findIndex(s => s.id === active.id) + 1}` : ''}
        <button className="xi-btn settings-reset-all" onClick={resetBg} title="Убрать эффект фона текущего слайда">
          СБРОС
        </button>
      </div>
      <div className="settings-effect">
        <label className="settings-row-line">
          <span className="xi-label">Эффект</span>
          <input
            type="checkbox"
            checked={!!activeBg?.enabled}
            onChange={e => patchBg({ enabled: e.target.checked })}
          />
          <span className="xi-label settings-inline-state">{activeBg?.enabled ? 'ВКЛ' : 'ВЫКЛ'}</span>
        </label>
        <label className="settings-row-line">
          <span className="xi-label">Тип</span>
          <select
            className="xi-input opt-select"
            value={activeBg?.kind ?? DEFAULT_BG.kind}
            onChange={e => patchBg({ kind: e.target.value as BgKind })}
            aria-label="Тип фонового эффекта"
          >
            {BG_KINDS.map(k => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
        <label className="settings-row-line">
          <span className="xi-label">Интенсивность</span>
          <input
            type="range"
            className="xi-slider settings-intensity"
            min={0}
            max={1}
            step={0.05}
            value={activeBg?.intensity ?? DEFAULT_BG.intensity}
            onChange={e => patchBg({ intensity: Number(e.target.value) })}
            aria-label="Интенсивность фонового эффекта"
          />
          <span className="settings-inline-state">{(activeBg?.intensity ?? DEFAULT_BG.intensity).toFixed(2)}</span>
        </label>
        <div className="settings-row-line">
          <span className="xi-label">Seed</span>
          <input
            type="number"
            className="xi-input opt-input-xs"
            min={0}
            step={1}
            value={activeBg?.seed ?? DEFAULT_BG.seed}
            onChange={e => patchBg({ seed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
            aria-label="Seed фонового эффекта"
          />
          <button
            className="xi-btn settings-random"
            onClick={() => patchBg({ seed: Math.floor(Math.random() * 100000) })}
            title="Случайный seed"
          >
            ⟳ RANDOM
          </button>
        </div>
        <label className="settings-row-line">
          <span className="xi-label">Цвет</span>
          <select
            className="xi-input opt-select"
            value={activeBg?.color ?? DEFAULT_BG.color}
            onChange={e => patchBg({ color: e.target.value as BgColor })}
            aria-label="Цвет фонового эффекта"
          >
            <option value="accent">accent</option>
            <option value="fg">fg</option>
          </select>
        </label>
      </div>
      <div className="settings-hint xi-label">
        Превью и PDF обновляются автоматически. Цвета действуют на всю колоду, фон — на текущий слайд.
      </div>
    </div>
  )
}
