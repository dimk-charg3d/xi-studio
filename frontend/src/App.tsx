import { useState, useCallback } from 'react'
import PhotoLab from './tools/PhotoLab'
import SlideStudio from './tools/SlideStudio'
import GlyphEditor from './tools/GlyphEditor'
import Toast from './components/Toast'
import './App.css'

type Tool = 'photo' | 'slide' | 'glyph'

export interface ToastMessage {
  id: number
  text: string
}

export default function App() {
  const [active, setActive] = useState<Tool>('photo')
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const toast = useCallback((text: string) => {
    const id = Date.now()
    setToasts(prev => [...prev, { id, text }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 2000)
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

      {/* ── Tool area ── */}
      <main className="tool-area">
        {active === 'photo' && <PhotoLab toast={toast} />}
        {active === 'slide' && <SlideStudio toast={toast} />}
        {active === 'glyph' && <GlyphEditor toast={toast} />}
      </main>

      {/* ── Toasts ── */}
      {toasts.map(t => <Toast key={t.id} text={t.text} />)}
    </div>
  )
}
