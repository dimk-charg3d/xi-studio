import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { ToastFn } from '../components/Toast'
import type { DeckHistory } from './useDeckHistory'
import { getDslText, updateDslLine } from '../tools/slideStudio/dslEdit'
import type { DslChanges } from '../tools/slideStudio/dslEdit'

// Injected into the *local* preview html only; the backend payload is untouched.
// The iframe reports rects of the first child of every annotated DSL line in
// unscaled 1920×1080 coordinates (the parent applies the CSS scale).
const PROBE_SCRIPT = [
  '<script>(function(){',
  '  function collect(){',
  '    var out=[];',
  "    var nodes=document.querySelectorAll('[data-dsl-line]');",
  '    for(var i=0;i<nodes.length;i++){',
  '      var wrap=nodes[i];',
  '      var el=wrap.firstElementChild;',
  '      if(!el)continue;',
  '      var r=el.getBoundingClientRect();',
  '      if(r.width<=0&&r.height<=0)continue;',
  "      var txt=(el.textContent||'').trim();",
  "      if(!txt&&el.tagName==='IMG')txt=el.getAttribute('src')||'';",
  "      out.push({line:parseInt(wrap.getAttribute('data-dsl-line'),10)||0,",
  '        x:Math.round(r.left),y:Math.round(r.top),',
  '        w:Math.round(r.width),h:Math.round(r.height),',
  "        tag:(el.tagName||'').toLowerCase(),text:txt.slice(0,160)});",
  '    }',
  '    return out;',
  '  }',
  "  window.addEventListener('message',function(e){",
  "    if(!e.data||e.data.type!=='XI_PROBE')return;",
  "    parent.postMessage({type:'XI_ELEMENTS',items:collect()},'*');",
  '  });',
  '})();</script>',
].join('\n')

export function injectProbeScript(html: string): string {
  if (!html || html.includes('XI_ELEMENTS')) return html
  const idx = html.lastIndexOf('</body>')
  if (idx >= 0) return html.slice(0, idx) + PROBE_SCRIPT + '\n' + html.slice(idx)
  return html + '\n' + PROBE_SCRIPT
}

export interface ElementItem {
  line: number
  x: number
  y: number
  w: number
  h: number
  tag: string
  text: string
}

interface Geometry {
  line: number
  x: number
  y: number
  w: number
  h: number
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se'

interface DragState {
  line: number
  mode: DragMode
  startX: number
  startY: number
  orig: { x: number; y: number; w: number; h: number }
  moved: boolean
}

interface EditingState {
  line: number
  value: string
}

interface ElementEditorParams {
  isActive: boolean
  html: string
  body: string
  bodyLines: string[]
  activeId: number
  commit: DeckHistory['commit']
  stageScale: number
  toast: ToastFn
}

/** Backend annotates every physical line (including blanks); bodyLines drops blanks. */
export function physicalToBodyIndex(body: string, physical: number): number | null {
  const lines = body.split('\n')
  if (physical < 0 || physical >= lines.length) return physical >= 0 && body.trim() ? physical : null
  if (!lines[physical].trim()) return null
  let index = 0
  for (let i = 0; i < physical; i++) {
    if (lines[i].trim()) index++
  }
  return index
}

export function useElementEditor({
  isActive,
  html,
  body,
  bodyLines,
  activeId,
  commit,
  stageScale,
  toast,
}: ElementEditorParams) {
  const [items, setItems] = useState<ElementItem[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [provisional, setProvisional] = useState<Geometry | null>(null)
  const [editing, setEditing] = useState<EditingState | null>(null)

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const provisionalRef = useRef<Geometry | null>(null)
  const linesRef = useRef(bodyLines)
  const bodyRef = useRef(body)
  const selectedRef = useRef(selected)
  const scaleRef = useRef(stageScale)
  const editingRef = useRef(editing)
  const warnedRef = useRef(new Set<string>())

  linesRef.current = bodyLines
  bodyRef.current = body
  selectedRef.current = selected
  scaleRef.current = stageScale
  editingRef.current = editing

  const commitLines = useCallback((next: string[], key?: string) => {
    commit(d => ({
      ...d,
      slides: d.slides.map(s => s.id === activeId ? { ...s, body: next.join('\n') } : s),
    }), key)
  }, [commit, activeId])

  const warnUnsupported = useCallback((fn: string) => {
    if (warnedRef.current.has(fn)) return
    warnedRef.current.add(fn)
    toast(`Прямое редактирование ${fn} не поддерживается — поправь в панели КОД`, 'error')
  }, [toast])

  const applyChanges = useCallback((lineIndex: number, changes: DslChanges) => {
    const lines = linesRef.current
    const line = lines[lineIndex]
    if (line == null) return
    const updated = updateDslLine(line, changes, warnUnsupported)
    if (!updated || updated === line) return
    const next = lines.slice()
    next[lineIndex] = updated
    commitLines(next)
  }, [warnUnsupported, commitLines])

  // StrictMode-safe: the listener is added once and removed on cleanup.
  useEffect(() => {
    if (!isActive) return
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; items?: unknown } | null
      if (!data || data.type !== 'XI_ELEMENTS' || !Array.isArray(data.items)) return
      const win = iframeRef.current?.contentWindow
      if (win && event.source !== win) return
      const next: ElementItem[] = []
      for (const raw of data.items) {
        if (!raw || typeof raw !== 'object') continue
        const obj = raw as Record<string, unknown>
        const physical = Number(obj.line)
        const x = Number(obj.x)
        const y = Number(obj.y)
        const w = Number(obj.w)
        const h = Number(obj.h)
        if (![physical, x, y, w, h].every(Number.isFinite)) continue
        // Full-canvas SVG layers (ARROWS, RINGS, FAN, effects) must not
        // intercept clicks on the real elements underneath them.
        const tag = String(obj.tag ?? '').toLowerCase()
        if (tag === 'svg') continue
        if (w >= 1400 && h >= 800) continue
        const line = physicalToBodyIndex(bodyRef.current, physical)
        if (line == null) continue
        next.push({
          line, x, y, w, h,
          tag: String(obj.tag ?? ''),
          text: String(obj.text ?? ''),
        })
      }
      setItems(next)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [isActive])

  // A new preview document invalidates the previous rects and any open edit.
  useEffect(() => {
    setItems([])
    setSelected(null)
    setProvisional(null)
    provisionalRef.current = null
    setEditing(null)
    editingRef.current = null
  }, [html])

  const setIframe = useCallback((el: HTMLIFrameElement | null) => {
    iframeRef.current = el
  }, [])

  const probe = useCallback(() => {
    iframeRef.current?.contentWindow?.postMessage({ type: 'XI_PROBE' }, '*')
  }, [])

  const onPointerDown = useCallback((event: ReactPointerEvent, item: ElementItem, mode: DragMode) => {
    if (event.button !== 0) return
    event.stopPropagation()
    setSelected(item.line)
    setEditing(null)
    editingRef.current = null
    dragRef.current = {
      line: item.line,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      orig: { x: item.x, y: item.y, w: item.w, h: item.h },
      moved: false,
    }
  }, [])

  const onDoubleClick = useCallback((event: ReactMouseEvent, item: ElementItem) => {
    event.stopPropagation()
    const text = getDslText(linesRef.current[item.line] ?? '') ?? item.text
    const next = { line: item.line, value: text }
    editingRef.current = next
    setEditing(next)
    setSelected(item.line)
  }, [])

  const onEditTextChange = useCallback((value: string) => {
    const current = editingRef.current
    if (!current) return
    const next = { ...current, value }
    editingRef.current = next
    setEditing(next)
  }, [])

  const commitTextEdit = useCallback(() => {
    const current = editingRef.current
    editingRef.current = null
    setEditing(null)
    if (!current) return
    const line = linesRef.current[current.line]
    if (line == null || getDslText(line) === current.value) return
    applyChanges(current.line, { text: current.value })
  }, [applyChanges])

  const cancelTextEdit = useCallback(() => {
    editingRef.current = null
    setEditing(null)
  }, [])

  const removeLine = useCallback((lineIndex: number) => {
    const lines = linesRef.current
    if (lines[lineIndex] == null) return
    commitLines(lines.filter((_, i) => i !== lineIndex))
    setSelected(null)
  }, [commitLines])

  const duplicateLine = useCallback((lineIndex: number) => {
    const lines = linesRef.current
    if (lines[lineIndex] == null) return
    const next = lines.slice()
    next.splice(lineIndex + 1, 0, lines[lineIndex])
    commitLines(next)
    setSelected(lineIndex + 1)
  }, [commitLines])

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      const scale = scaleRef.current || 1
      const dx = (event.clientX - drag.startX) / scale
      const dy = (event.clientY - drag.startY) / scale
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) drag.moved = true

      const geometry: Geometry = {
        line: drag.line,
        x: drag.orig.x,
        y: drag.orig.y,
        w: drag.orig.w,
        h: drag.orig.h,
      }
      if (drag.mode === 'move') {
        geometry.x = drag.orig.x + dx
        geometry.y = drag.orig.y + dy
      } else {
        if (drag.mode.includes('w')) { geometry.x = drag.orig.x + dx; geometry.w = drag.orig.w - dx }
        if (drag.mode.includes('e')) { geometry.w = drag.orig.w + dx }
        if (drag.mode.includes('n')) { geometry.y = drag.orig.y + dy; geometry.h = drag.orig.h - dy }
        if (drag.mode.includes('s')) { geometry.h = drag.orig.h + dy }
        geometry.w = Math.max(8, geometry.w)
        geometry.h = Math.max(8, geometry.h)
      }
      geometry.x = Math.round(geometry.x)
      geometry.y = Math.round(geometry.y)
      geometry.w = Math.round(geometry.w)
      geometry.h = Math.round(geometry.h)
      provisionalRef.current = geometry
      setProvisional(geometry)
    }

    const onUp = () => {
      const drag = dragRef.current
      if (!drag) return
      const geometry = provisionalRef.current
      dragRef.current = null
      provisionalRef.current = null
      setProvisional(null)
      if (!drag.moved || !geometry) return

      const changes: DslChanges = {}
      if (drag.mode === 'move') {
        changes.x = geometry.x
        changes.y = geometry.y
      } else {
        if (drag.mode.includes('w')) { changes.x = geometry.x; changes.w = geometry.w }
        if (drag.mode.includes('e')) { changes.w = geometry.w }
        if (drag.mode.includes('n')) { changes.y = geometry.y; changes.h = geometry.h }
        if (drag.mode.includes('s')) { changes.h = geometry.h }
      }
      applyChanges(drag.line, changes)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [applyChanges])

  // Delete/Backspace removes the selected DSL line, but never steals typing.
  useEffect(() => {
    if (!isActive) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      const index = selectedRef.current
      if (index == null) return
      const target = event.target as HTMLElement | null
      if (target && (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      )) return
      event.preventDefault()
      removeLine(index)
      toast('Слой удалён', 'success')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isActive, removeLine, toast])

  return {
    items,
    selected,
    provisional,
    editing,
    setIframe,
    probe,
    onPointerDown,
    onDoubleClick,
    onEditTextChange,
    commitTextEdit,
    cancelTextEdit,
    removeLine,
    duplicateLine,
  }
}

export type ElementEditor = ReturnType<typeof useElementEditor>
