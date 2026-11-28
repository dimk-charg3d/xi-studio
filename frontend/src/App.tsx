import { useState, useCallback } from 'react'
import PhotoLab from './tools/PhotoLab'
import SlideStudio from './tools/SlideStudio'
import GlyphEditor from './tools/GlyphEditor'
import Toast, { type ToastFn, type ToastType } from './components/Toast'
import './App.css'

type Tool = 'photo' | 'slide' | 'glyph'

export interface ToastMessage {
  id: number
  text: string
  type: ToastType
}

export interface PendingSnippet {
  id: number
  code: string
}

let _snippetId = 1

export default function App() {
  const [active, setActive] = useState<Tool>('photo')
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const [pendingSnippet, setPendingSnippet] = useState<PendingSnippet | null>(null)

  const toast = useCallback<ToastFn>((text, type = 'info') => {
    const id = Date.now() + Math.random()
    setToasts(prev => [...prev, { id, text, type }])
    setTimeout(
      () => setToasts(prev => prev.filter(t => t.id !== id)),
      type === 'error' ? 5000 : type === 'success' ? 3000 : 2500,
    )
  }, [])

  // Shared bridge: PhotoLab sends a snippet here, SlideStudio consumes it.
  // SlideStudio stays mounted, so no snippet is lost when switching tabs.
  const insertSnippet = useCallback((code: string) => {
    setPendingSnippet({ id: _snippetId++, code })
    setActive('slide')
  }, [])

  return (
    <div className="app-shell">
      {/* ── Top bar ── */}
      <header className="topbar">
        <span className="topbar-logo">▣ XI STUDIO</span>
        <nav className="topbar-nav">
          {(['photo', 'slide', 'glyph'] as Tool[]).map(t => (
            <button
              key={t}
              className={`topbar-tab${active === t ? ' active' : ''}`}
              onClick={() => setActive(t)}
            >
              {t === 'photo' ? '◎ PHOTO LAB' : t === 'slide' ? '◫ SLIDE STUDIO' : '◈ GLYPH EDITOR'}
            </button>
          ))}
        </nav>
        <span className="topbar-right xi-label">xi-studio v0.1</span>
      </header>

      {/* ── Tool area: all tools stay mounted, hidden with CSS ── */}
      <main className="tool-area">
        <div className="tool-pane" style={{ display: active === 'photo' ? 'flex' : 'none' }} aria-hidden={active !== 'photo'}>
          <PhotoLab toast={toast} onInsertSnippet={insertSnippet} />
        </div>
        <div className="tool-pane" style={{ display: active === 'slide' ? 'flex' : 'none' }} aria-hidden={active !== 'slide'}>
          <SlideStudio toast={toast} pendingSnippet={pendingSnippet} isActive={active === 'slide'} />
        </div>
        <div className="tool-pane" style={{ display: active === 'glyph' ? 'flex' : 'none' }} aria-hidden={active !== 'glyph'}>
          <GlyphEditor toast={toast} />
        </div>
      </main>

      {/* ── Toasts ── */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map(t => <Toast key={t.id} text={t.text} type={t.type} />)}
      </div>
    </div>
  )
}
