import { useCallback, useEffect, useState } from 'react'
import type { ToastFn } from '../components/Toast'
import { extractSlideHtml, toApiSlides } from '../tools/slideStudio/deckUtils'
import type { DeckState } from '../tools/slideStudio/types'

// Single source of truth for preview, PDF and autosave payloads.
export function buildDeckPayload(deck: DeckState) {
  return {
    title: deck.title,
    settings: deck.settings,
    slides: toApiSlides(deck.slides),
  }
}

interface RenderParams {
  deck: DeckState
  activeId: number
  toast: ToastFn
}

export function useDeckRender({ deck, activeId, toast }: RenderParams) {
  const [html, setHtml] = useState<string>('')
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const [autoPreview, setAutoPreview] = useState(true)

  const deckPayload = useCallback(() => buildDeckPayload(deck), [deck])

  const renderPreview = useCallback(async () => {
    setLoadingPreview(true)
    try {
      const r = await fetch('/api/render/preview?annotate=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(deckPayload()),
      })
      if (!r.ok) throw new Error(await r.text())
      const data = await r.json() as { html: string }
      const idx = Math.max(0, deck.slides.findIndex(s => s.id === activeId))
      setHtml(extractSlideHtml(data.html, idx))
    } catch (err) {
      toast(`Preview error: ${(err as Error).message}`, 'error')
    } finally {
      setLoadingPreview(false)
    }
  }, [deckPayload, deck.slides, activeId, toast])

  useEffect(() => {
    if (!autoPreview) return
    const timer = setTimeout(() => { renderPreview() }, 350)
    return () => clearTimeout(timer)
  }, [autoPreview, renderPreview])

  const exportPdf = async () => {
    setExportLoading(true)
    try {
      const r = await fetch('/api/export/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Exactly the same payload as preview — including numbering by the backend.
        body: JSON.stringify(deckPayload()),
      })
      if (!r.ok) throw new Error(await r.text())
      const blob = await r.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'xi_deck.pdf'
      a.click()
      URL.revokeObjectURL(url)
      toast('PDF exported', 'success')
    } catch (err) {
      toast(`Export error: ${(err as Error).message}`, 'error')
    } finally {
      setExportLoading(false)
    }
  }

  // No /api/export/png exists: rasterising arbitrary slide HTML client-side
  // would need an html-to-canvas dependency and breaks on external assets/fonts.
  // Export the exact previewed HTML instead — an honest, lossless artifact.
  const exportHtml = () => {
    if (!html) {
      toast('Сначала нажмите ▶ PREVIEW', 'error')
      return
    }
    const idx = Math.max(0, deck.slides.findIndex(s => s.id === activeId)) + 1
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `xi-slide-${String(idx).padStart(2, '0')}.html`
    a.click()
    URL.revokeObjectURL(url)
    toast('HTML текущего слайда сохранён', 'success')
  }

  return {
    html,
    loadingPreview,
    exportLoading,
    autoPreview,
    setAutoPreview,
    renderPreview,
    exportPdf,
    exportHtml,
  }
}

export type DeckRender = ReturnType<typeof useDeckRender>
