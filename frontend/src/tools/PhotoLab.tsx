import { useState, useRef, useCallback, DragEvent, ChangeEvent } from 'react'
import type { ToastFn } from '../components/Toast'
import './PhotoLab.css'

type Filter =
  | 'stipple'
  | 'two_tone_stipple'
  | 'ascii_art'
  | 'grain'
  | 'bayer_dither'
  | 'halftone'
  | 'edge_blueprint'

interface FilterParams {
  density: number
  scale: number
  threshold: number
  cutoff: number
  featherSoft: number
  matrixSize: 4 | 8
  color: string
  accentColor: string
  invert: boolean
}

interface BatchItem {
  filter: Filter
  label: string
  image_b64: string
  width: number
  height: number
  snippet: string
}

const DEFAULT_PARAMS: FilterParams = {
  density: 60,
  scale: 2,
  threshold: 46,
  cutoff: 2,
  featherSoft: 0.3,
  matrixSize: 4,
  color: '#ECECF2',
  accentColor: '#8B9CFF',
  invert: false,
}

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'stipple',          label: 'STIPPLE' },
  { id: 'two_tone_stipple', label: 'TWO-TONE STIPPLE' },
  { id: 'ascii_art',        label: 'ASCII ART' },
  { id: 'grain',            label: 'GRAIN' },
  { id: 'bayer_dither',     label: 'BAYER DITHER' },
  { id: 'halftone',         label: 'HALFTONE' },
  { id: 'edge_blueprint',   label: 'EDGE BLUEPRINT' },
]

const SAMPLE_ASSETS = [
  { name: 'earth.png', url: '/static/assets/earth.png' },
  { name: 'moon.png',  url: '/static/assets/moon.png' },
]

interface Props {
  toast: ToastFn
  onInsertSnippet?: (code: string) => void
}

export default function PhotoLab({ toast, onInsertSnippet }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const [batch, setBatch] = useState<BatchItem[]>([])
  const [snippet, setSnippet] = useState<string>('')
  const [filter, setFilter] = useState<Filter>('stipple')
  const [params, setParams] = useState<FilterParams>(DEFAULT_PARAMS)
  const [bg, setBg] = useState<'dark' | 'light'>('dark')
  const [loading, setLoading] = useState(false)
  const [sourceUrl, setSourceUrl] = useState('')
  const [urlLoading, setUrlLoading] = useState(false)
  const [urlMeta, setUrlMeta] = useState<string | null>(null)
  const dropRef = useRef<HTMLDivElement>(null)

  const loadFile = (f: File) => {
    setFile(f)
    setResult(null)
    setBatch([])
    setSnippet('')
    setUrlMeta(null)
    setPreview(URL.createObjectURL(f))
  }

  const loadSample = async (name: string, url: string) => {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error('Asset not found')
      const blob = await res.blob()
      loadFile(new File([blob], name, { type: 'image/png' }))
    } catch (err) {
      toast(`Error: ${(err as Error).message}`)
    }
  }

  const onDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const f = e.dataTransfer.files[0]
    if (f && f.type.startsWith('image/')) loadFile(f)
  }, [])

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f) loadFile(f)
  }

  const buildForm = () => {
    const fd = new FormData()
    if (!file) return fd
    fd.append('file', file)
    fd.append('filter', filter)
    fd.append('density', String(params.density))
    fd.append('scale', String(params.scale))
    fd.append('threshold', String(params.threshold))
    fd.append('cutoff', String(params.cutoff))
    fd.append('feather_soft', String(params.featherSoft))
    fd.append('matrix_size', String(params.matrixSize))
    fd.append('color', params.color)
    fd.append('accent_color', params.accentColor)
    fd.append('invert', String(params.invert))
    return fd
  }

  const process = async () => {
    if (!file) return
    setLoading(true)
    setBatch([])
    try {
      const r = await fetch('/api/art/process', { method: 'POST', body: buildForm() })
      if (!r.ok) throw new Error(await r.text())
      const data = await r.json() as { image_b64: string; snippet: string }
      setResult('data:image/png;base64,' + data.image_b64)
      setSnippet(data.snippet)
    } catch (err) {
      toast(`Error: ${(err as Error).message}`)
    } finally {
      setLoading(false)
    }
  }

  const processAll = async () => {
    if (!file) return
    setLoading(true)
    try {
      const r = await fetch('/api/art/batch', { method: 'POST', body: buildForm() })
      if (!r.ok) throw new Error(await r.text())
      const data = await r.json() as { items: BatchItem[] }
      setBatch(data.items)
      if (data.items.length > 0) {
        const first = data.items[0]
        setResult('data:image/png;base64,' + first.image_b64)
        setSnippet(first.snippet)
        setFilter(first.filter)
      }
      toast(`Processed ${data.items.length} filters`)
    } catch (err) {
      toast(`Error: ${(err as Error).message}`)
    } finally {
      setLoading(false)
    }
  }

  const selectBatchItem = (item: BatchItem) => {
    setFilter(item.filter)
    setResult('data:image/png;base64,' + item.image_b64)
    setSnippet(item.snippet)
  }

  const download = () => {
    if (!result) return
    const a = document.createElement('a')
    a.href = result
    a.download = `xi_${filter}.png`
    a.click()
  }

  const copy = () => {
    if (!snippet) return
    navigator.clipboard.writeText(snippet)
    toast('Snippet copied', 'success')
  }

  const insertIntoSlide = () => {
    if (!snippet || !onInsertSnippet) return
    onInsertSnippet(snippet)
    toast('Сниппет отправлен в Slide Studio', 'success')
  }

  const processFromUrl = async () => {
    const url = sourceUrl.trim()
    if (!url) return
    setUrlLoading(true)
    try {
      const urlParams = {
        density: params.density,
        scale: params.scale,
        threshold: params.threshold,
        cutoff: params.cutoff,
        feather_soft: params.featherSoft,
        matrix_size: params.matrixSize,
        color: params.color,
        accent_color: params.accentColor,
        invert: params.invert,
      }
      const r = await fetch('/api/art/from-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, filter, params: urlParams }),
      })
      if (!r.ok) throw new Error(await r.text())
      const data = await r.json() as {
        path: string
        snippet: string
        width?: number
        height?: number
        source?: string
        license?: string
      }
      // Backend returns "assets/gen/<file>.png"; static files are mounted at /static/.
      const src = /^(https?:)?\/\//.test(data.path) || data.path.startsWith('/')
        ? data.path
        : `/static/${data.path}`
      setResult(src)
      setSnippet(data.snippet)
      setBatch([])
      setUrlMeta(`${data.width ?? '?'}×${data.height ?? '?'} · ${data.source ?? 'URL'} · ${data.license ?? '—'}`)
      toast('Изображение загружено по URL', 'success')
    } catch (err) {
      toast(`URL error: ${(err as Error).message}`, 'error')
    } finally {
      setUrlLoading(false)
    }
  }

  return (
    <div className="photolab">
      <aside className="photolab-sidebar xi-panel">
        <div className="xi-section-title">Photo Lab</div>

        <div
          ref={dropRef}
          className={`drop-zone${file ? ' has-file' : ''}`}
          onDrop={onDrop}
          onDragOver={e => e.preventDefault()}
          onClick={() => document.getElementById('file-input')?.click()}
        >
          {file ? (
            <span className="xi-label">{file.name}</span>
          ) : (
            <>
              <span className="drop-icon">⊕</span>
              <span className="xi-label">DROP IMAGE / CLICK</span>
            </>
          )}
          <input id="file-input" type="file" accept="image/*" hidden onChange={onInputChange} />
        </div>

        <div className="ctrl-group">
          <label className="xi-label">Samples</label>
          <div className="btn-row">
            {SAMPLE_ASSETS.map(s => (
              <button key={s.name} className="xi-btn" onClick={() => loadSample(s.name, s.url)}>
                {s.name}
              </button>
            ))}
          </div>
        </div>

        <div className="ctrl-group">
          <label className="xi-label">Image URL</label>
          <div className="btn-row">
            <input
              className="xi-input"
              value={sourceUrl}
              onChange={e => setSourceUrl(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') processFromUrl() }}
              placeholder="https://..."
              aria-label="URL изображения"
            />
            <button className="xi-btn" onClick={processFromUrl} disabled={!sourceUrl.trim() || urlLoading}>
              {urlLoading ? '…' : '⤓ URL'}
            </button>
          </div>
          {urlMeta && <span className="xi-label url-meta">{urlMeta}</span>}
        </div>

        <div className="ctrl-group">
          <label className="xi-label">Filter</label>
          <div className="filter-list">
            {FILTERS.map(f => (
              <button
                key={f.id}
                className={`filter-btn${filter === f.id ? ' active' : ''}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ctrl-group">
          <label className="xi-label">Density — {params.density}</label>
          <input
            type="range" className="xi-slider"
            min={10} max={100} value={params.density}
            onChange={e => setParams(p => ({ ...p, density: +e.target.value }))}
          />
        </div>
        <div className="ctrl-group">
          <label className="xi-label">Scale — {params.scale}</label>
          <input
            type="range" className="xi-slider"
            min={1} max={4} step={1} value={params.scale}
            onChange={e => setParams(p => ({ ...p, scale: +e.target.value }))}
          />
        </div>
        <div className="ctrl-group">
          <label className="xi-label">Threshold — {params.threshold}</label>
          <input
            type="range" className="xi-slider"
            min={5} max={255} value={params.threshold}
            onChange={e => setParams(p => ({ ...p, threshold: +e.target.value }))}
          />
        </div>
        <div className="ctrl-group">
          <label className="xi-label">Feather — {params.featherSoft.toFixed(2)}</label>
          <input
            type="range" className="xi-slider"
            min={0} max={0.8} step={0.05} value={params.featherSoft}
            onChange={e => setParams(p => ({ ...p, featherSoft: +e.target.value }))}
          />
        </div>
        <div className="ctrl-group">
          <label className="xi-label">Colors (FG / ACC)</label>
          <div className="btn-row">
            <input
              type="color" value={params.color}
              onChange={e => setParams(p => ({ ...p, color: e.target.value }))}
              title="Foreground color"
            />
            <input
              type="color" value={params.accentColor}
              onChange={e => setParams(p => ({ ...p, accentColor: e.target.value }))}
              title="Accent color"
            />
            <button
              className="xi-btn"
              onClick={() => setParams(p => ({ ...p, matrixSize: p.matrixSize === 4 ? 8 : 4 }))}
              title="Bayer matrix size"
            >
              B{params.matrixSize}
            </button>
          </div>
        </div>
        <div className="ctrl-group invert-row">
          <label className="xi-label">Invert</label>
          <input
            type="checkbox" checked={params.invert}
            onChange={e => setParams(p => ({ ...p, invert: e.target.checked }))}
          />
        </div>

        <div className="ctrl-group">
          <label className="xi-label">Preview BG</label>
          <div className="btn-row">
            <button className={`xi-btn${bg === 'dark' ? ' primary' : ''}`} onClick={() => setBg('dark')}>DARK</button>
            <button className={`xi-btn${bg === 'light' ? ' primary' : ''}`} onClick={() => setBg('light')}>LIGHT</button>
          </div>
        </div>

        <div className="ctrl-group btn-row">
          <button className="xi-btn primary" onClick={process} disabled={!file || loading}>
            {loading ? '…' : '▶ APPLY'}
          </button>
          <button className="xi-btn" onClick={processAll} disabled={!file || loading}>
            ◈ ALL 7
          </button>
        </div>
        <div className="ctrl-group btn-row">
          <button className="xi-btn" onClick={download} disabled={!result}>⤓ PNG</button>
          <button className="xi-btn" onClick={copy} disabled={!snippet}>⎘ SNIPPET</button>
          <button className="xi-btn primary" onClick={insertIntoSlide} disabled={!snippet || !onInsertSnippet}>
            → СЛАЙД
          </button>
        </div>

        {snippet && <pre className="snippet-box">{snippet}</pre>}
      </aside>

      <div className={`photolab-preview${bg === 'light' ? ' light-bg' : ''}`}>
        {batch.length > 0 ? (
          <div className="batch-grid">
            {batch.map(item => (
              <div
                key={item.filter}
                className={`batch-card${filter === item.filter ? ' active' : ''}`}
                onClick={() => selectBatchItem(item)}
              >
                <div className="batch-card-head">
                  <span className="xi-label">{item.label}</span>
                  <span className="xi-label">{item.width}×{item.height}</span>
                </div>
                <img
                  src={'data:image/png;base64,' + item.image_b64}
                  alt={item.label}
                  className="batch-img"
                />
              </div>
            ))}
          </div>
        ) : result ? (
          <img src={result} alt="result" className="result-img" />
        ) : preview ? (
          <img src={preview} alt="original" className="result-img faded" />
        ) : (
          <div className="preview-placeholder xi-label">
            Upload an image or pick a sample, then APPLY or ALL 7
          </div>
        )}
      </div>
    </div>
  )
}
