import { useCallback, useEffect, useState } from 'react'
import type { ToastFn } from '../components/Toast'
import type {
  ArchetypePreset,
  Slide,
  SnippetPreset,
} from '../tools/slideStudio/types'

interface PresetsParams {
  toast: ToastFn
  updateSlide: (patch: Partial<Slide>, key?: string) => void
  appendLines: (text: string) => void
}

export function usePresets({ toast, updateSlide, appendLines }: PresetsParams) {
  const [archetypes, setArchetypes] = useState<ArchetypePreset[]>([])
  const [snippets, setSnippets] = useState<SnippetPreset[]>([])
  const [presetsError, setPresetsError] = useState<string | null>(null)
  const [presetsLoading, setPresetsLoading] = useState(false)

  // ── Presets with explicit error/retry ──
  const loadPresets = useCallback(async () => {
    setPresetsLoading(true)
    setPresetsError(null)
    try {
      const r = await fetch('/api/presets')
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const data = await r.json() as { archetypes?: ArchetypePreset[]; snippets?: SnippetPreset[] }
      setArchetypes(Array.isArray(data.archetypes) ? data.archetypes : [])
      setSnippets(Array.isArray(data.snippets) ? data.snippets : [])
    } catch (err) {
      setPresetsError((err as Error).message)
    } finally {
      setPresetsLoading(false)
    }
  }, [])

  useEffect(() => { loadPresets() }, [loadPresets])

  const applyArchetype = (arch: ArchetypePreset) => {
    updateSlide({
      theme: arch.theme,
      topic: arch.topic ?? '',
      sub: arch.sub ?? '',
      sec: arch.sec ?? '',
      fan: !!arch.fan,
      body: arch.body ?? arch.code ?? '',
    })
    toast(`Archetype: ${arch.label}`, 'success')
  }

  const applySnippet = (snippet: SnippetPreset) => {
    appendLines(snippet.code)
    toast(`+ ${snippet.label}`, 'success')
  }

  return {
    archetypes,
    snippets,
    presetsError,
    presetsLoading,
    loadPresets,
    applyArchetype,
    applySnippet,
  }
}

export type Presets = ReturnType<typeof usePresets>
