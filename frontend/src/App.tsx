import { useState, useCallback } from 'react'
import PhotoLab from './tools/PhotoLab'
import SlideStudio from './tools/SlideStudio'
import GlyphEditor from './tools/GlyphEditor'
import Toast, { type ToastFn, type ToastType } from './components/Toast'
import { isUiMode, UI_MODE_KEY } from './tools/slideStudio/constants'
import type { UiMode } from './tools/slideStudio/types'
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
  const [mode, setMode] = useState<UiMode>(() => {
    try {
      const stored = localStorage.getItem(UI_MODE_KEY)
      return isUiMode(stored) ? stored : 'simple'
    } catch {
      return 'simple'
    }
  })

  const changeMode = useCallback((next: UiMode) => {
    setMode(next)
    try { localStorage.setItem(UI_MODE_KEY, next) } catch { /* storage unavailable */ }
  }, [])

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
        <div className="topbar-mode">
          <span className="xi-label">РЕЖИМ</span>
          {(['simple', 'pro'] as UiMode[]).map(m => (
            <button
              key={m}
              className={`topbar-mode-btn${mode === m ? ' active' : ''}`}
              onClick={() => changeMode(m)}
              aria-pressed={mode === m}
              title={m === 'simple' ? 'Базовый интерфейс' : 'Все инструменты и панели'}
            >
              {m.toUpperCase()}
            </button>
          ))}
        </div>
        <span className="topbar-right xi-label">xi-studio v0.1</span>
      </header>

      {/* ── Tool area: all tools stay mounted, hidden with CSS ── */}
      <main className="tool-area">
        <div className="tool-pane" style={{ display: active === 'photo' ? 'flex' : 'none' }} aria-hidden={active !== 'photo'}>
          <PhotoLab toast={toast} onInsertSnippet={insertSnippet} />
        </div>
        <div className="tool-pane" style={{ display: active === 'slide' ? 'flex' : 'none' }} aria-hidden={active !== 'slide'}>
          <SlideStudio toast={toast} pendingSnippet={pendingSnippet} isActive={active === 'slide'} mode={mode} />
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
