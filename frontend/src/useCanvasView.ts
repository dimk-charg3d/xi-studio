import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent, MouseEvent, RefObject } from 'react'
import { SLIDE_SIZE } from './layout'
import type { Bounds, Point } from './layout'

function clampZoom(scale: number, fitScale: number) {
  return Math.max(Math.min(fitScale, .1), Math.min(4, scale))
}

export function useCanvasView(elementDrag: RefObject<unknown>, selectionDrag: RefObject<unknown>) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [zoom, setZoom] = useState<number | null>(null)
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 })
  const [hand, setHand] = useState(false)
  const [space, setSpace] = useState(false)
  const [panning, setPanning] = useState(false)
  const gesture = useRef<{ id: number; x: number; y: number; offset: Point } | null>(null)
  const suppressClick = useRef(false)
  const pointerInside = useRef(false)
  const fitScale = Math.max(.01, Math.min(1, (size.w - 40) / SLIDE_SIZE.w, (size.h - 40) / SLIDE_SIZE.h))
  const scale = zoom ?? fitScale
  const left = (size.w - SLIDE_SIZE.w * scale) / 2 + offset.x
  const top = (size.h - SLIDE_SIZE.h * scale) / 2 + offset.y

  useEffect(() => {
    const node = wrapRef.current
    if (!node) return
    const resize = () => setSize({ w: node.clientWidth, h: node.clientHeight })
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, select, dialog, [contenteditable=true]')) return
      if (!pointerInside.current && target.closest('button, summary')) return
      event.preventDefault()
      setSpace(true)
    }
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpace(false)
    }
    const blur = () => setSpace(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  useEffect(() => {
    const node = wrapRef.current
    if (!node) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      if (gesture.current || elementDrag.current || selectionDrag.current) return
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.h : 1
      const next = clampZoom(scale * Math.exp(-event.deltaY * unit * .002), fitScale)
      if (next === scale) return
      const rect = node.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      const ratio = next / scale
      setOffset({
        x: x - (x - left) * ratio - (size.w - SLIDE_SIZE.w * next) / 2,
        y: y - (y - top) * ratio - (size.h - SLIDE_SIZE.h * next) / 2,
      })
      setZoom(next)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [fitScale, scale, left, top, size, elementDrag, selectionDrag])

  const reset = useCallback((next: number | null) => {
    setOffset({ x: 0, y: 0 })
    setZoom(next)
  }, [])

  const adjust = (factor: number) => {
    const next = clampZoom(scale * factor, fitScale)
    const ratio = next / scale
    setOffset({ x: offset.x * ratio, y: offset.y * ratio })
    setZoom(next)
  }

  const focusBounds = useCallback((bounds: Bounds) => {
    const next = clampZoom(Math.min(
      (size.w - 88) / Math.max(1, bounds.w),
      (size.h - 88) / Math.max(1, bounds.h),
    ), fitScale)
    setZoom(next)
    setOffset({
      x: (SLIDE_SIZE.w / 2 - bounds.x - bounds.w / 2) * next,
      y: (SLIDE_SIZE.h / 2 - bounds.y - bounds.h / 2) * next,
    })
  }, [fitScale, size.w, size.h])

  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (gesture.current || elementDrag.current || selectionDrag.current) {
      event.stopPropagation()
      return
    }
    suppressClick.current = false
    if (event.button !== 1 && !(event.button === 0 && (hand || space))) return
    event.preventDefault()
    event.stopPropagation()
    suppressClick.current = true
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, offset }
    event.currentTarget.setPointerCapture(event.pointerId)
    setPanning(true)
  }

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const start = gesture.current
    if (start?.id !== event.pointerId) return
    event.stopPropagation()
    setOffset({ x: start.offset.x + event.clientX - start.x, y: start.offset.y + event.clientY - start.y })
  }

  const end = (event: PointerEvent<HTMLDivElement>) => {
    if (gesture.current?.id !== event.pointerId) return
    event.stopPropagation()
    gesture.current = null
    setPanning(false)
  }

  const click = (event: MouseEvent) => {
    if (!suppressClick.current) return
    event.stopPropagation()
    suppressClick.current = false
  }

  const enter = () => { pointerInside.current = true }
  const leave = () => { pointerInside.current = false }
  return { wrapRef, viewport: size, scale, left, top, hand, setHand, space, panning, reset, adjust, focusBounds, start, move, end, click, enter, leave }
}
