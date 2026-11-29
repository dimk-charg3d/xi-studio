import { useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { ToastFn } from '../components/Toast'
import { TOOLS } from '../tools/slideStudio/constants'
import type { Theme, ToolId } from '../tools/slideStudio/types'

interface ToolsParams {
  isActive: boolean
  toast: ToastFn
  theme: Theme
  bodyLines: string[]
  appendLine: (line: string) => void
  undo: () => void
  redo: () => void
}

export function useStudioTools({
  isActive,
  toast,
  theme,
  bodyLines,
  appendLine,
  undo,
  redo,
}: ToolsParams) {
  // Photoshop-like active tool & options
  const [tool, setTool] = useState<ToolId>('cursor')
  const [optText, setOptText] = useState('ключевое')
  const [optStyle, setOptStyle] = useState<'pa' | 'pk' | 'pw' | 'po'>('pa')
  const [optSize, setOptSize] = useState(32)
  const [optNum, setOptNum] = useState(1)
  const [optImgPath, setOptImgPath] = useState('assets/earth.png')
  const [arrowStart, setArrowStart] = useState<{ x: number; y: number } | null>(null)

  const [coord, setCoord] = useState<{ x: number; y: number } | null>(null)
  const previewColRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [stageScale, setStageScale] = useState(0.5)

  const activeToolDef = TOOLS.find(t => t.id === tool) ?? TOOLS[0]

  useEffect(() => {
    const el = previewColRef.current
    if (!el) return
    const updateScale = () => {
      const w = el.clientWidth - 24
      const h = el.clientHeight - 44
      if (w > 0 && h > 0) setStageScale(Math.min(w / 1920, h / 1080))
    }
    updateScale()
    const ro = new ResizeObserver(updateScale)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ── Hotkeys: tools, Escape, undo/redo ──
  useEffect(() => {
    if (!isActive) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!target?.isContentEditable
      if (typing) return // never steal native undo/typing from fields
      if (e.key === 'Escape') {
        setTool('cursor')
        setArrowStart(null)
        return
      }
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase()
        if (k === 'z') {
          e.preventDefault()
          undo()
          return
        }
        if (k === 'y') {
          e.preventDefault()
          redo()
          return
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const found = TOOLS.find(t => t.hotkey === e.key.toUpperCase())
      if (found) {
        e.preventDefault()
        setTool(found.id)
        setArrowStart(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isActive, undo, redo])

  const buildToolSnippet = (t: ToolId, x: number, y: number): string | null => {
    const safeText = optText.replace(/'/g, "\\'") || 'элемент'
    const baseTheme = theme.startsWith('sec-') ? 'paper' : theme
    switch (t) {
      case 'P':
        return `{P('${safeText}', '${optStyle}', ${optSize}, ${x}, ${y})}`
      case 'T':
        return `{T(${x}, ${y}, '${safeText}', ${optSize}, cls='w')}`
      case 'C':
        return `{C(${y}, '${safeText}', ${optSize})}`
      case 'N': {
        const n = optNum
        setOptNum(v => v + 1)
        return `{N(${x}, ${y}, ${n})}`
      }
      case 'ARROWS': {
        if (!arrowStart) {
          setArrowStart({ x, y })
          toast(`Старт шины: (${x}, ${y}) — кликни конечную точку`)
          return null
        }
        const sx = arrowStart.x
        const sy = arrowStart.y
        setArrowStart(null)
        return `{ARROWS(['M${sx} ${sy} H${x} V${y}'], ACC)}`
      }
      case 'VDIM':
        return `{VDIM(${x}, ${y}, ${Math.min(1000, y + 360)}, '×10', ACC, lx=${x + 25}, ly=${y + 160})}`
      case 'HLINE':
        return `{HLINE(140, ${y}, 1640, 0.25)}`
      case 'RINGS':
        return `{RINGS()}`
      case 'BARS':
        return `{BARS([('A', [25]), ('B', [65]), ('C', [92])], y=${y}, h=380, theme='${baseTheme}', hi=2)}`
      case 'LINE_CHART':
        return `{LINE_CHART([([10, 28, 62, 120], 'main'), ([8, 12, 16, 22], 'ref')], ['Q1', 'Q2', 'Q3', 'Q4'], x=${x}, y=${y}, w=900, h=420, vmax=140, theme='${baseTheme}')}`
      case 'TIMELINE':
        return `{TIMELINE(['Поиск', 'Патч', 'Тест'], [[(4, True)], [(12, True)], [(22, False)]], 1, y0=${y}, theme='${baseTheme}', tag='фокус')}`
      case 'TABLE':
        return `{TABLE(['Мы', 'База', 'Цель'], [('Скорость', ['да', 'нет', 'да']), ('Точность', ['да', 'нет', '96%'])], y0=${y}, theme='${baseTheme}')}`
      case 'IMG':
        return `{IMG('${optImgPath}', ${x}, ${y}, 420, 420, 'opacity:.9')}`
      case 'GLYPH':
        // Signature in cool-preza/engine/xi.py:
        // GLYPH(path, x, y, h, mode, col, vb, rot, sw)
        return `{GLYPH('M 10 80 L 50 15 L 90 80 Z', ${x}, ${y}, 96, 'fill', ACC, '0 0 100 100', 0, 1.3)}`
      case 'GB':
        return `{GB('${safeText}')}`
      case 'SRC':
        return `{SRC('Источник: ${safeText}, 2026', 965)}`
      case 'NOISE':
        return `{NOISE(1800)}`
      default:
        return null
    }
  }

  const getCanvasCoords = (e: ReactMouseEvent<HTMLDivElement>) => {
    const stage = stageRef.current
    if (!stage) return { x: 140, y: 200 }
    const rect = stage.getBoundingClientRect()
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    return { x: Math.round(rx * 1920), y: Math.round(ry * 1080) }
  }

  const onMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => setCoord(getCanvasCoords(e))

  const onClickCanvas = (e: ReactMouseEvent<HTMLDivElement>) => {
    const { x, y } = getCanvasCoords(e)
    if (tool === 'cursor') {
      navigator.clipboard.writeText(`${x}, ${y}`)
      toast(`Copied: ${x}, ${y}`)
      return
    }
    const line = buildToolSnippet(tool, x, y)
    if (line) {
      appendLine(line)
      toast(`+ ${tool} @ (${x}, ${y})`, 'success')
    }
  }

  const quickPlaceTool = (t: ToolId) => {
    setArrowStart(null)
    // Immediate tools OR second click on already-active placement tool -> insert right away
    if (t === 'GB' || t === 'SRC' || t === 'NOISE' || (tool === t && t !== 'cursor' && t !== 'ARROWS')) {
      const offsetY = 200 + (bodyLines.length % 7) * 90
      const line = buildToolSnippet(t, 180, offsetY)
      if (line) {
        appendLine(line)
        toast(`+ ${t} @ (180, ${offsetY})`, 'success')
      }
      setTool(t)
      return
    }
    setTool(t)
  }

  const insertAtCursor = () => {
    const line = buildToolSnippet(tool, 200, 300)
    if (line) { appendLine(line); toast(`+ ${tool}`, 'success') }
  }

  return {
    tool,
    setTool,
    optText,
    setOptText,
    optStyle,
    setOptStyle,
    optSize,
    setOptSize,
    optNum,
    setOptNum,
    optImgPath,
    setOptImgPath,
    arrowStart,
    coord,
    setCoord,
    previewColRef,
    stageRef,
    stageScale,
    activeToolDef,
    onMouseMove,
    onClickCanvas,
    quickPlaceTool,
    insertAtCursor,
  }
}

export type StudioTools = ReturnType<typeof useStudioTools>
