import type { Presets } from '../hooks/usePresets'

interface PresetsPanelProps {
  kind: 'archetypes' | 'snippets'
  presets: Presets
}

export default function PresetsPanel({ kind, presets }: PresetsPanelProps) {
  const errorBlock = presets.presetsError ? (
    <div className="inspector-error xi-label" role="alert">
      presets: {presets.presetsError}
      <button className="xi-btn" onClick={presets.loadPresets} disabled={presets.presetsLoading}>ПОВТОРИТЬ</button>
    </div>
  ) : null

  if (kind === 'archetypes') {
    return (
      <div className="archetypes-list">
        {errorBlock ?? (presets.archetypes.length === 0 ? (
          <div className="xi-label" style={{ padding: 12 }}>
            {presets.presetsLoading ? 'Загрузка…' : 'Архетипы не загружены.'}
          </div>
        ) : presets.archetypes.map(a => (
          <button key={a.id} className="arch-card" onClick={() => presets.applyArchetype(a)}>
            <span className="arch-badge">{(a.theme || '').toUpperCase()}</span>
            <span className="arch-title">{a.label}</span>
          </button>
        )))}
      </div>
    )
  }

  return (
    <div className="archetypes-list">
      {errorBlock ?? (presets.snippets.length === 0 ? (
        <div className="xi-label" style={{ padding: 12 }}>
          {presets.presetsLoading ? 'Загрузка…' : 'Сниппеты не загружены.'}
        </div>
      ) : presets.snippets.map(s => (
        <button key={s.id} className="arch-card" onClick={() => presets.applySnippet(s)} title={s.code}>
          <span className="arch-badge">{s.kind === 'primitive' ? 'DSL' : s.kind.toUpperCase()}</span>
          <span className="arch-title">{s.label}</span>
        </button>
      )))}
    </div>
  )
}
