import { TOOLS } from '../tools/slideStudio/constants'
import type { ToolId } from '../tools/slideStudio/types'

interface ToolDockProps {
  tool: ToolId
  onSelect: (id: ToolId) => void
}

export default function ToolDock({ tool, onSelect }: ToolDockProps) {
  return (
    <aside className="tool-dock xi-panel">
      {TOOLS.map(t => (
        <button
          key={t.id}
          className={`dock-btn${tool === t.id ? ' active' : ''}`}
          onClick={() => onSelect(t.id)}
          title={`${t.label} [${t.hotkey}] — ${t.hint} (Esc — снять инструмент)`}
        >
          <span className="dock-icon">{t.icon}</span>
          <span className="dock-key">{t.hotkey}</span>
        </button>
      ))}
    </aside>
  )
}
