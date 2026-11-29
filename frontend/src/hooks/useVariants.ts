import { useCallback, useEffect, useState } from 'react'
import type { ToastFn } from '../components/Toast'
import { THEMES } from '../tools/slideStudio/constants'
import { fromApiSlide } from '../tools/slideStudio/deckUtils'
import type {
  ApiSlide,
  DeckState,
  InspectorTab,
  NextId,
  VariantItem,
} from '../tools/slideStudio/types'

interface VariantsParams {
  toast: ToastFn
  inspectorTab: InspectorTab
  nextId: NextId
  commit: (updater: (d: DeckState) => DeckState, key?: string) => void
  setActiveId: (id: number) => void
}

export function useVariants({
  toast,
  inspectorTab,
  nextId,
  commit,
  setActiveId,
}: VariantsParams) {
  const [variants, setVariants] = useState<VariantItem[]>([])
  const [localVariants, setLocalVariants] = useState<VariantItem[]>([])
  const [variantTotal, setVariantTotal] = useState(0)
  const [variantSearch, setVariantSearch] = useState('')
  const [variantLimit, setVariantLimit] = useState(24)
  const [variantsLoading, setVariantsLoading] = useState(false)
  const [variantsError, setVariantsError] = useState<string | null>(null)
  const [variantsWarning, setVariantsWarning] = useState<string | null>(null)
  const [applyingVariant, setApplyingVariant] = useState<string | number | null>(null)

  const loadVariants = useCallback(async () => {
    setVariantsLoading(true)
    setVariantsError(null)
    try {
      const params = new URLSearchParams({ limit: String(variantLimit) })
      const query = variantSearch.trim().toLowerCase()
      // Backend `q` ignores theme; ask by theme instead and filter the rest locally.
      const matchedTheme = query
        ? THEMES.find(t => t.toLowerCase() === query)
          ?? THEMES.find(t => t.toLowerCase().includes(query))
        : undefined
      if (matchedTheme) params.set('theme', matchedTheme)
      else if (query) params.set('q', variantSearch.trim())
      const r = await fetch(`/api/variants?${params}`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      // The backend flags a missing index via X-XI-Warning — show a real reason
      // for an empty gallery instead of a generic "nothing yet" message.
      setVariantsWarning(r.headers.get('X-XI-Warning'))
      const data = await r.json() as { total?: number; items?: VariantItem[] }
      setVariants(Array.isArray(data.items) ? data.items : [])
      setVariantTotal(typeof data.total === 'number' ? data.total : 0)
    } catch (err) {
      setVariantsError((err as Error).message)
    } finally {
      setVariantsLoading(false)
    }
  }, [variantLimit, variantSearch])

  useEffect(() => {
    if (inspectorTab !== 'variants') return
    const timer = setTimeout(() => { loadVariants() }, 250)
    return () => clearTimeout(timer)
  }, [inspectorTab, loadVariants])

  const applyVariant = async (v: VariantItem) => {
    setApplyingVariant(v.id)
    try {
      // Locally generated items are not in the server index — use their payload.
      const sl = v.local && v.slide
        ? v.slide
        : await (async () => {
          const r = await fetch(`/api/variants/${encodeURIComponent(String(v.id))}`)
          if (!r.ok) throw new Error(`HTTP ${r.status}`)
          return r.json() as Promise<ApiSlide>
        })()
      const next = fromApiSlide(sl, nextId)
      commit(d => ({ ...d, slides: [...d.slides, next] }))
      setActiveId(next.id)
      toast('Вариант добавлен новым слайдом', 'success')
    } catch (err) {
      toast(`Variant error: ${(err as Error).message}`, 'error')
    } finally {
      setApplyingVariant(null)
    }
  }

  const generateVariants = async () => {
    setVariantsLoading(true)
    try {
      const r = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: 60 }),
      })
      if (!r.ok) throw new Error(await r.text())
      const data = await r.json() as {
        count?: number
        items?: Array<Partial<ApiSlide> & { archetype?: string }>
      }
      const generated = Array.isArray(data.items) ? data.items : []
      const stamp = Date.now()
      const local: VariantItem[] = generated.map((it, i) => ({
        id: `gen-${stamp}-${i}`,
        theme: String(it.theme ?? 'night'),
        archetype: String(it.archetype ?? 'layout'),
        thumb: '',
        title: String(it.topic ?? it.sub ?? `ВАРИАНТ ${String(i + 1).padStart(2, '0')}`),
        local: true,
        slide: {
          theme: String(it.theme ?? 'night'),
          topic: String(it.topic ?? ''),
          sub: it.sub ?? '',
          body: String(it.body ?? ''),
          sec: String(it.sec ?? ''),
          fan: !!it.fan,
          bg: null,
        },
      }))
      // /api/generate does not write index.json, so keep the results in memory only.
      setLocalVariants(prev => [...local, ...prev].slice(0, 300))
      setVariantsError(null)
      toast(`+${generated.length} локальных вариантов (не сохранены на сервере)`, 'success')
    } catch (err) {
      toast(`Generate error: ${(err as Error).message}`, 'error')
      setVariantsError((err as Error).message)
    } finally {
      setVariantsLoading(false)
    }
  }

  const query = variantSearch.trim().toLowerCase()
  const allVariants = [...localVariants, ...variants]
  const filteredVariants = query
    ? allVariants.filter(v => `${v.theme} ${v.archetype} ${v.title}`.toLowerCase().includes(query))
    : allVariants

  return {
    variants,
    localVariants,
    variantTotal,
    variantSearch,
    setVariantSearch,
    variantLimit,
    setVariantLimit,
    variantsLoading,
    variantsError,
    variantsWarning,
    applyingVariant,
    loadVariants,
    applyVariant,
    generateVariants,
    filteredVariants,
    query,
  }
}

export type Variants = ReturnType<typeof useVariants>
