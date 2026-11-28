import { useState, useCallback } from 'react'
import './GlyphEditor.css'

type Mode = 'fill' | 'gray' | 'dash'

const GRID = 100

interface Props {
  toast: (msg: string) => void
}

function buildPath(pts: [number, number][]): string {
  if (pts.length < 2) return ''
  const scale = 1 // 1px per unit, viewBox 0 0 100 100
  const [first, ...rest] = pts
  const d = [`M ${first[0] * scale} ${first[1] * scale}`]
  rest.forEach(([x, y]) => d.push(`L ${x * scale} ${y * scale}`))
  d.push('Z')
  return d.join(' ')
}

interface GlyphPlacement {
  x: number
  y: number
  h: number
  mode: Mode
}

// Matches the engine signature exactly:
// GLYPH(path, x, y, h, mode, col, vb, rot, sw)
// Braces are required: SlideStudio body is evaluated as a Python f-string.
function buildGlyphSnippet(pts: [number, number][], p: GlyphPlacement): string {
  if (pts.length < 2) return ''
  const path = buildPath(pts)
  return (
    `{GLYPH('${path}', ${p.x}, ${p.y}, ${p.h}, '${p.mode}', ACC, '0 0 100 100', 0, 1.3)}`
  )
}

export default function GlyphEditor({ toast }: Props) {
  const [points, setPoints] = useState<[number, number][]>([])
  const [mode, setMode] = useState<Mode>('fill')
  const [hovered, setHovered] = useState<[number, number] | null>(null)
  // Defaults match the backend preset: GLYPH('...', 140, 200, 320, mode='dash').
  const [x, setX] = useState(140)
  const [y, setY] = useState(200)
  const [h, setH] = useState(320)

  // Cell size for the displayed grid (canvas is 400×400 for 100×100 logical)
  const CELL = 4 // px per logical unit

  const togglePoint = useCallback((x: number, y: number) => {
    setPoints(prev => {
      const idx = prev.findIndex(([px, py]) => px === x && py === y)
      if (idx >= 0) return prev.filter((_, i) => i !== idx)
      return [...prev, [x, y]]
    })
  }, [])

  const reset = () => setPoints([])

  const copy = () => {
    const snippet = buildGlyphSnippet(points, { x, y, h, mode })
    if (!snippet) { toast('No points'); return }
    navigator.clipboard.writeText(snippet)
    toast('GLYPH(...) скопирован — вставьте в код слайда')
  }

  const path = buildPath(points)
  const snippet = buildGlyphSnippet(points, { x, y, h, mode })

  const svgSize = GRID * CELL // 400

  return (
    <div className="glyph-editor">
      {/* ── Left: controls + preview ── */}
      <aside className="glyph-sidebar xi-panel">
        <div className="xi-section-title">Glyph Editor · 100×100</div>

        {/* Mode */}
        <div className="ctrl-group-g">
          <label className="xi-label">Preview mode</label>
          <div className="btn-row-g">
            {(['fill', 'gray', 'dash'] as Mode[]).map(m => (
              <button
                key={m}
                className={`xi-btn${mode === m ? ' primary' : ''}`}
                onClick={() => setMode(m)}
              >
                {m.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* Placement: matches GLYPH(path, x, y, h, ...) */}
        <div className="ctrl-group-g">
          <label className="xi-label">Размещение на слайде</label>
          <div className="btn-row-g glyph-placement">
            <label className="xi-label">x <input type="number" className="xi-input" value={x} onChange={e => setX(+e.target.value || 0)} /></label>
            <label className="xi-label">y <input type="number" className="xi-input" value={y} onChange={e => setY(+e.target.value || 0)} /></label>
            <label className="xi-label">h <input type="number" className="xi-input" value={h} min={1} onChange={e => setH(+e.target.value || 1)} /></label>
          </div>
        </div>

        {/* SVG live preview ×3 sizes */}
        <div className="ctrl-group-g">
          <label className="xi-label">Live preview</label>
          <div className="preview-sizes">
            {[32, 64, 100].map(sz => (
              <div key={sz} className="preview-box">
                <svg
                  width={sz}
                  height={sz}
                  viewBox="0 0 100 100"
                  style={{ background: '#07080D', border: '1px solid var(--border)' }}
                >
                  {path && (
                    <path
                      d={path}
                      fill={mode === 'fill' ? '#8B9CFF' : mode === 'gray' ? '#6B7299' : 'none'}
                      stroke={mode === 'dash' ? '#8B9CFF' : 'none'}
                      strokeWidth={mode === 'dash' ? 2 : 0}
                      strokeDasharray={mode === 'dash' ? '4 2' : undefined}
                    />
                  )}
                </svg>
                <span className="xi-label">{sz}px</span>
              </div>
            ))}
          </div>
        </div>

        {/* Points list */}
        <div className="ctrl-group-g">
          <label className="xi-label">Points ({points.length})</label>
          <div className="points-list">
            {points.map(([x, y], i) => (
              <span key={i} className="point-chip">{x},{y}</span>
            ))}
            {points.length === 0 && <span className="xi-label">Click on the grid →</span>}
          </div>
        </div>

        {/* Snippet exactly as copied into SlideStudio */}
        {snippet && <pre className="glyph-path-box">{snippet}</pre>}

        <div className="ctrl-group-g btn-row-g">
          <button className="xi-btn primary" onClick={copy} disabled={points.length < 2}>⎘ GLYPH(...)</button>
          <button className="xi-btn" onClick={reset}>✕ RESET</button>
        </div>
      </aside>

      {/* ── Right: clickable 100×100 grid ── */}
      <div className="glyph-canvas-wrap">
        <div className="glyph-canvas-label xi-label">
          {hovered ? `x=${hovered[0]}  y=${hovered[1]}` : 'hover to inspect · click to place point'}
        </div>
        <div className="glyph-canvas-outer">
          <svg
            width={svgSize}
            height={svgSize}
            viewBox={`0 0 ${svgSize} ${svgSize}`}
            className="glyph-svg"
          >
            {/* Grid lines every 10 units */}
            {Array.from({ length: 11 }, (_, i) => i * 10 * CELL).map(pos => (
              <g key={pos}>
                <line x1={pos} y1={0} x2={pos} y2={svgSize} stroke="#1E2240" strokeWidth={1} />
                <line x1={0} y1={pos} x2={svgSize} y2={pos} stroke="#1E2240" strokeWidth={1} />
              </g>
            ))}
            {/* Minor grid every 1 unit */}
            {Array.from({ length: GRID + 1 }, (_, i) => i * CELL).map(pos => (
              <g key={`m${pos}`}>
                <line x1={pos} y1={0} x2={pos} y2={svgSize} stroke="#12152A" strokeWidth={0.5} />
                <line x1={0} y1={pos} x2={svgSize} y2={pos} stroke="#12152A" strokeWidth={0.5} />
              </g>
            ))}

            {/* Path preview on grid */}
            {path && (
              <path
                d={path.replace(/(\d+(\.\d+)?)/g, (n) => String(+n * CELL))}
                fill="rgba(139,156,255,0.08)"
                stroke="#8B9CFF"
                strokeWidth={1}
              />
            )}

            {/* Points */}
            {points.map(([x, y], i) => (
              <circle
                key={i}
                cx={x * CELL}
                cy={y * CELL}
                r={3}
                fill="#8B9CFF"
                stroke="#07080D"
                strokeWidth={1}
              />
            ))}

            {/* Hovered cell highlight */}
            {hovered && (
              <rect
                x={hovered[0] * CELL - CELL / 2}
                y={hovered[1] * CELL - CELL / 2}
                width={CELL}
                height={CELL}
                fill="rgba(139,156,255,0.2)"
              />
            )}

            {/* Invisible click targets (every cell) */}
            {Array.from({ length: GRID }, (_, row) =>
              Array.from({ length: GRID }, (_, col) => {
                const x = col
                const y = row
                return (
                  <rect
                    key={`${col}-${row}`}
                    x={col * CELL}
                    y={row * CELL}
                    width={CELL}
                    height={CELL}
                    fill="transparent"
                    onClick={() => togglePoint(x, y)}
                    onMouseEnter={() => setHovered([x, y])}
                    onMouseLeave={() => setHovered(null)}
                    style={{ cursor: 'crosshair' }}
                  />
                )
              })
            )}
          </svg>
        </div>
      </div>
    </div>
  )
}
