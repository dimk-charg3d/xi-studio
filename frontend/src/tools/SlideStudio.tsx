import { useEffect, useMemo, useRef, useState } from 'react'
import CanvasStage from '../components/CanvasStage'
import Inspector from '../components/Inspector'
import OptionsBar from '../components/OptionsBar'
import SlidesList from '../components/SlidesList'
import ToolDock from '../components/ToolDock'
import { useDeckHistory } from '../hooks/useDeckHistory'
import { useDeckPersistence } from '../hooks/useDeckPersistence'
import { useDeckRender } from '../hooks/useDeckRender'
import { injectProbeScript, useElementEditor } from '../hooks/useElementEditor'
import { usePresets } from '../hooks/usePresets'
import { useStudioTools } from '../hooks/useStudioTools'
import { useVariants } from '../hooks/useVariants'
import type { InspectorTab, SlideStudioProps } from './slideStudio/types'
import './SlideStudio.css'

const SIMPLE_TABS: InspectorTab[] = ['layers', 'settings']

export default function SlideStudio({ toast, pendingSnippet, isActive = true, mode = 'simple' }: SlideStudioProps) {
  const history = useDeckHistory(toast)
  const {
    deck,
    active,
    activeId,
    setActiveId,
    bodyLines,
    nextId,
    dispatch,
    lastSavedRef,
    userEditedRef,
    commit,
    updateSlide,
    patchBg,
    appendLines,
    addSlide,
    duplicateSlide,
    removeSlide,
    undo,
    redo,
  } = history

  const { deckId } = useDeckPersistence({
    deck, dispatch, nextId, lastSavedRef, userEditedRef, toast,
  })
  const render = useDeckRender({ deck, activeId, toast })
  const tools = useStudioTools({
    isActive,
    toast,
    theme: active?.theme ?? 'night',
    bodyLines,
    appendLine: line => appendLines(line),
    undo,
    redo,
  })
  const presets = usePresets({ toast, updateSlide, appendLines })
  const editor = useElementEditor({
    isActive,
    html: render.html,
    body: active?.body ?? '',
    bodyLines,
    activeId,
    commit,
    stageScale: tools.stageScale,
    toast,
  })
  // Local-only probe injection: backend html (and PDF/HTML export) stays clean.
  const previewHtml = useMemo(() => injectProbeScript(render.html), [render.html])

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('layers')
  // SIMPLE hides advanced tabs; keep their state so PRO restores the previous view.
  const visibleTab: InspectorTab = mode === 'simple' && !SIMPLE_TABS.includes(inspectorTab)
    ? 'layers'
    : inspectorTab
  const variants = useVariants({ toast, inspectorTab: visibleTab, nextId, commit, setActiveId })

  // PhotoLab → SlideStudio snippet bridge
  const lastSnippetIdRef = useRef<number | null>(null)
  useEffect(() => {
    if (!pendingSnippet || pendingSnippet.id === lastSnippetIdRef.current) return
    lastSnippetIdRef.current = pendingSnippet.id
    appendLines(pendingSnippet.code)
    toast('Сниппет вставлен в активный слайд', 'success')
  }, [pendingSnippet, appendLines, toast])

  return (
    <div className="slide-studio">
      <OptionsBar
        deck={deck}
        active={active}
        deckId={deckId}
        tools={tools}
        history={history}
        render={render}
        updateSlide={updateSlide}
        patchBg={patchBg}
        mode={mode}
      />
      <div className="studio-workspace">
        {mode === 'pro' && <ToolDock tool={tools.tool} onSelect={tools.quickPlaceTool} />}
        <CanvasStage tools={tools} html={previewHtml} editor={editor} />
        <aside className="studio-inspector xi-panel">
          <SlidesList
            slides={deck.slides}
            activeId={activeId}
            onSelect={setActiveId}
            onAdd={addSlide}
            onDuplicate={duplicateSlide}
            onRemove={removeSlide}
          />
          <Inspector
            mode={mode}
            tab={visibleTab}
            onTab={setInspectorTab}
            bodyLines={bodyLines}
            active={active}
            updateSlide={updateSlide}
            onPreview={render.renderPreview}
            history={history}
            presets={presets}
            variants={variants}
          />
        </aside>
      </div>
    </div>
  )
}
