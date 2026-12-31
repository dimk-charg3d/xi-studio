export type Point = { x: number; y: number }
export type Bounds = Point & { w: number; h: number }
export type Axis = keyof Point
export type Guides = Partial<Point>

export const SLIDE_SIZE = { w: 1920, h: 1080 }
export const SLIDE_BOUNDS = { x: 0, y: 0, ...SLIDE_SIZE }

const extent = { x: 'w', y: 'h' } as const

export function boundsBetween(a: Point, b: Point): Bounds {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

export function intersects(a: Bounds, b: Bounds) {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h
}

export function enclosingBounds(boxes: Bounds[]): Bounds {
  const x = Math.min(...boxes.map(box => box.x))
  const y = Math.min(...boxes.map(box => box.y))
  return {
    x, y,
    w: Math.max(...boxes.map(box => box.x + box.w)) - x,
    h: Math.max(...boxes.map(box => box.y + box.h)) - y,
  }
}

function anchors(box: Bounds, axis: Axis) {
  return [box[axis], box[axis] + box[extent[axis]] / 2, box[axis] + box[extent[axis]]]
}

export function snapMovement(box: Bounds, targets: Bounds[], delta: Point, tolerance: number) {
  const offset = { ...delta }
  const guides: Guides = {}
  for (const axis of ['x', 'y'] as const) {
    let bestDistance = tolerance
    for (const target of targets) {
      for (const edge of anchors(target, axis)) {
        for (const initial of anchors(box, axis)) {
          const correction = edge - initial - delta[axis]
          if (Math.abs(correction) > bestDistance) continue
          bestDistance = Math.abs(correction)
          offset[axis] = edge - initial
          guides[axis] = edge
        }
      }
    }
  }
  return { offset, guides }
}

export function alignOffsets(boxes: Bounds[], axis: Axis, anchor: 0 | 1 | 2) {
  const target = anchors(enclosingBounds(boxes), axis)[anchor]
  return boxes.map(box => target - anchors(box, axis)[anchor])
}

export function distributeOffsets(boxes: Bounds[], axis: Axis) {
  const ordered = boxes.map((box, index) => ({ box, index }))
    .sort((a, b) => a.box[axis] - b.box[axis])
  const first = ordered[0].box
  const last = ordered[ordered.length - 1].box
  const size = extent[axis]
  const gap = (last[axis] + last[size] - first[axis] - boxes.reduce((sum, box) => sum + box[size], 0)) / (boxes.length - 1)
  const offsets = Array<number>(boxes.length)
  let position = first[axis]
  for (const { box, index } of ordered) {
    offsets[index] = position - box[axis]
    position += box[size] + gap
  }
  return offsets
}
