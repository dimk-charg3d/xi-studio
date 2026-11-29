import type { DeckHistory } from '../hooks/useDeckHistory'
import {
  DEFAULT_BG,
  DEFAULT_SETTINGS,
  isValidHex,
  PARTICLE_KINDS,
  SETTING_KEYS,
  SETTING_LABELS,
  TEXTURE_KINDS,
} from '../tools/slideStudio/constants'
import type { BgColor, BgKind } from '../tools/slideStudio/types'

interface SettingsPanelProps {
  history: DeckHistory
}

export default function SettingsPanel({ history }: SettingsPanelProps) {
  const { deck, active, activeBg, hexDrafts, settingsActions, patchBg, resetBg } = history
  const kind = activeBg?.kind ?? DEFAULT_BG.kind
  const textureKind = kind === 'none' || TEXTURE_KINDS.includes(kind) ? kind : ''
  const particleKind = PARTICLE_KINDS.includes(kind) ? kind : ''
  const intensity = activeBg?.intensity ?? DEFAULT_BG.intensity
  const opacity = activeBg?.opacity ?? DEFAULT_BG.opacity
  const seed = activeBg?.seed ?? DEFAULT_BG.seed
  const color = activeBg?.color ?? DEFAULT_BG.color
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
      <label className="settings-row-line settings-effect-toggle">
        <span className="xi-label">Эффект</span>
        <input
          type="checkbox"
          checked={!!activeBg?.enabled}
          onChange={e => patchBg({ enabled: e.target.checked })}
        />
        <span className="xi-label settings-inline-state">{activeBg?.enabled ? 'ВКЛ' : 'ВЫКЛ'}</span>
      </label>

      <div className="settings-effect-group texture-group">
        <div className="settings-group-title">ТЕКСТУРА</div>
        <div className="settings-effect">
          <label className="settings-row-line">
            <span className="xi-label">Тип</span>
            <select
              className="xi-input opt-select"
              value={textureKind}
              onChange={e => patchBg({ kind: e.target.value as BgKind })}
              aria-label="Тип текстуры"
            >
              {!textureKind && <option value="" disabled>не выбрано</option>}
              <option value="none">none</option>
              {TEXTURE_KINDS.map(k => <option key={k} value={k}>{k}</option>)}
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
              value={intensity}
              onChange={e => patchBg({ intensity: Number(e.target.value) })}
              aria-label="Интенсивность текстуры"
            />
            <span className="settings-inline-state">{intensity.toFixed(2)}</span>
          </label>
          <div className="settings-row-line">
            <span className="xi-label">Seed</span>
            <input
              type="number"
              className="xi-input opt-input-xs"
              min={0}
              step={1}
              value={seed}
              onChange={e => patchBg({ seed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
              aria-label="Seed текстуры"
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
              value={color}
              onChange={e => patchBg({ color: e.target.value as BgColor })}
              aria-label="Цвет текстуры"
            >
              <option value="accent">accent</option>
              <option value="fg">fg</option>
            </select>
          </label>
        </div>
      </div>

      <div className="settings-effect-group particle-group">
        <div className="settings-group-title">ЧАСТИЦЫ</div>
        <div className="settings-effect">
          <label className="settings-row-line">
            <span className="xi-label">Тип</span>
            <select
              className="xi-input opt-select"
              value={particleKind}
              onChange={e => patchBg({ kind: e.target.value as BgKind })}
              aria-label="Тип частиц"
            >
              {!particleKind && <option value="" disabled>не выбрано</option>}
              {PARTICLE_KINDS.map(k => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label className="settings-row-line">
            <span className="xi-label">яркость</span>
            <input
              type="range"
              className="xi-slider settings-intensity"
              min={0}
              max={1}
              step={0.05}
              value={opacity}
              onChange={e => patchBg({ opacity: Number(e.target.value) })}
              aria-label="Яркость частиц"
            />
            <span className="settings-inline-state">{opacity.toFixed(2)}</span>
          </label>
          <label className="settings-row-line">
            <span className="xi-label">плотность</span>
            <input
              type="range"
              className="xi-slider settings-intensity"
              min={0}
              max={1}
              step={0.05}
              value={intensity}
              onChange={e => patchBg({ intensity: Number(e.target.value) })}
              aria-label="Плотность частиц"
            />
            <span className="settings-inline-state">{intensity.toFixed(2)}</span>
          </label>
          <div className="settings-row-line">
            <span className="xi-label">Seed</span>
            <input
              type="number"
              className="xi-input opt-input-xs"
              min={0}
              step={1}
              value={seed}
              onChange={e => patchBg({ seed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
              aria-label="Seed частиц"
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
              value={color}
              onChange={e => patchBg({ color: e.target.value as BgColor })}
              aria-label="Цвет частиц"
            >
              <option value="accent">accent</option>
              <option value="fg">fg</option>
            </select>
          </label>
        </div>
      </div>
      <div className="settings-hint xi-label">
        Превью и PDF обновляются автоматически. Цвета действуют на всю колоду, фон — на текущий слайд.
      </div>
    </div>
  )
}
