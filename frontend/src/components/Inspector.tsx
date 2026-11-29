import type { DeckHistory } from '../hooks/useDeckHistory'
import type { Presets } from '../hooks/usePresets'
import type { Variants } from '../hooks/useVariants'
import type { InspectorTab, Slide, UiMode } from '../tools/slideStudio/types'
import CodePanel from './CodePanel'
import LayersPanel from './LayersPanel'
import PresetsPanel from './PresetsPanel'
import SettingsPanel from './SettingsPanel'
import VariantsPanel from './VariantsPanel'

const TABS: [InspectorTab, string][] = [
  ['layers', 'СЛОИ'],
  ['code', 'КОД'],
  ['archetypes', 'АРХЕ'],
  ['snippets', 'СНИП'],
  ['variants', 'ВАРИАНТЫ'],
  ['settings', 'ОФОРМЛ'],
]

interface InspectorProps {
  mode: UiMode
  tab: InspectorTab
  onTab: (tab: InspectorTab) => void
  bodyLines: string[]
  active?: Slide
  updateSlide: (patch: Partial<Slide>, key?: string) => void
  onPreview: () => void
  history: DeckHistory
  presets: Presets
  variants: Variants
}

export default function Inspector({
  mode,
  tab,
  onTab,
  bodyLines,
  active,
  updateSlide,
  onPreview,
  history,
  presets,
  variants,
}: InspectorProps) {
  const visibleTabs = mode === 'pro'
    ? TABS
    : TABS.filter(([id]) => id === 'layers' || id === 'settings')

  const updateLines = (next: string[]) => updateSlide({ body: next.join('\n') })

  const moveLayer = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= bodyLines.length) return
    const next = [...bodyLines]
    const [item] = next.splice(idx, 1)
    next.splice(target, 0, item)
    updateLines(next)
  }

  const duplicateLayer = (idx: number) => {
    const next = [...bodyLines]
    next.splice(idx + 1, 0, next[idx])
    updateLines(next)
  }

  const deleteLayer = (idx: number) => updateLines(bodyLines.filter((_, i) => i !== idx))

  return (
    <>
      <div className="inspector-tabs">
        {visibleTabs.map(([id, label]) => (
          <button
            key={id}
            className={`insp-tab${tab === id ? ' active' : ''}`}
            onClick={() => onTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="inspector-body">
        {tab === 'layers' && (
          <LayersPanel
            bodyLines={bodyLines}
            onMove={moveLayer}
            onDuplicate={duplicateLayer}
            onDelete={deleteLayer}
          />
        )}

        {tab === 'code' && active && (
          <CodePanel active={active} updateSlide={updateSlide} onPreview={onPreview} />
        )}

        {tab === 'archetypes' && <PresetsPanel kind="archetypes" presets={presets} />}
        {tab === 'snippets' && <PresetsPanel kind="snippets" presets={presets} />}
        {tab === 'variants' && <VariantsPanel variants={variants} />}
        {tab === 'settings' && <SettingsPanel history={history} />}
      </div>
    </>
  )
}
