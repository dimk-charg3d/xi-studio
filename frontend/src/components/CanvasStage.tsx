import type { StudioTools } from '../hooks/useStudioTools'
import type { ElementEditor } from '../hooks/useElementEditor'
import './CanvasStage.css'

interface CanvasStageProps {
  tools: StudioTools
  html: string
  editor: ElementEditor
}

export default function CanvasStage({ tools, html, editor }: CanvasStageProps) {
  const editingItem = editor.editing
    ? editor.items.find(item => item.line === editor.editing?.line)
    : undefined
  const editGeometry = editingItem && editor.provisional?.line === editingItem.line
    ? editor.provisional
    : editingItem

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
                ref={editor.setIframe}
                className="slide-iframe"
                srcDoc={html}
                title="slide-preview"
                sandbox="allow-scripts"
                style={{ transform: `scale(${tools.stageScale})` }}
                onLoad={editor.probe}
              />
              <div className="canvas-click-shield" />
              <div className="canvas-overlay">
                {editor.items.map(item => {
                  const geometry = editor.provisional?.line === item.line
                    ? editor.provisional
                    : item
                  const selected = editor.selected === item.line
                  return (
                    <div
                      key={item.line}
                      className={`xi-el-box${selected ? ' selected' : ''}`}
                      style={{
                        left: geometry.x * tools.stageScale,
                        top: geometry.y * tools.stageScale,
                        width: Math.max(6, geometry.w * tools.stageScale),
                        height: Math.max(6, geometry.h * tools.stageScale),
                        // Earlier DSL lines sit above later, often full-width ones.
                        zIndex: 1000 - item.line,
                      }}
                      title={`${item.tag || 'el'} · строка ${item.line + 1}`}
                      onPointerDown={event => editor.onPointerDown(event, item, 'move')}
                      onDoubleClick={event => editor.onDoubleClick(event, item)}
                      onClick={event => event.stopPropagation()}
                    >
                      {selected && (
                        <>
                          {(['nw', 'ne', 'sw', 'se'] as const).map(corner => (
                            <span
                              key={corner}
                              className={`xi-el-handle ${corner}`}
                              onPointerDown={event => editor.onPointerDown(event, item, corner)}
                              onClick={event => event.stopPropagation()}
                            />
                          ))}
                          <div
                            className="xi-el-actions"
                            onPointerDown={event => event.stopPropagation()}
                            onClick={event => event.stopPropagation()}
                          >
                            <button title="Дублировать" onClick={() => editor.duplicateLine(item.line)}>⧉</button>
                            <button title="Удалить" onClick={() => editor.removeLine(item.line)}>×</button>
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
              {editor.editing && editingItem && editGeometry && (
                <input
                  autoFocus
                  className="xi-el-text-edit"
                  style={{
                    left: editGeometry.x * tools.stageScale,
                    top: editGeometry.y * tools.stageScale,
                    width: Math.max(140, editGeometry.w * tools.stageScale),
                  }}
                  value={editor.editing.value}
                  onChange={event => editor.onEditTextChange(event.target.value)}
                  onBlur={editor.commitTextEdit}
                  onKeyDown={event => {
                    event.stopPropagation()
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      editor.commitTextEdit()
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      editor.cancelTextEdit()
                    }
                  }}
                />
              )}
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
