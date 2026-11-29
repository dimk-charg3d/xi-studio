import type { StudioTools } from '../hooks/useStudioTools'

interface CanvasStageProps {
  tools: StudioTools
  html: string
}

export default function CanvasStage({ tools, html }: CanvasStageProps) {
  return (
    <div className="slide-preview-col" ref={tools.previewColRef}>
      <div className={`canvas-statusbar${tools.tool !== 'cursor' ? ' tool-armed' : ''}`}>
        <span className="xi-label">
          {tools.arrowStart
            ? `ARROWS: старт (${tools.arrowStart.x}, ${tools.arrowStart.y}) → кликни конечную точку на слайде`
            : tools.tool !== 'cursor'
              ? `АКТИВЕН [${tools.activeToolDef.label.toUpperCase()}]: кликни по слайду чтобы поставить (Esc — снять)`
              : `${tools.activeToolDef.label.toUpperCase()} — ${tools.activeToolDef.hint}`}
        </span>
        <span className="xi-label coord-readout">
          {tools.coord ? `X:${tools.coord.x}  Y:${tools.coord.y}` : '1920 × 1080'}
        </span>
      </div>

      <div className="canvas-viewport">
        <div
          ref={tools.stageRef}
          className="canvas-stage"
          style={{ width: Math.round(1920 * tools.stageScale), height: Math.round(1080 * tools.stageScale) }}
          onMouseMove={tools.onMouseMove}
          onMouseLeave={() => tools.setCoord(null)}
          onClick={tools.onClickCanvas}
        >
          {html ? (
            <>
              <iframe
                className="slide-iframe"
                srcDoc={html}
                title="slide-preview"
                sandbox="allow-scripts"
                style={{ transform: `scale(${tools.stageScale})` }}
              />
              <div className="canvas-click-shield" />
            </>
          ) : (
            <div className="preview-placeholder xi-label">
              Нажмите ▶ PREVIEW или выбери инструмент слева и кликни по холсту
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
