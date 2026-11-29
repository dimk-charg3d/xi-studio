import type { Slide } from '../tools/slideStudio/types'

interface CodePanelProps {
  active: Slide
  updateSlide: (patch: Partial<Slide>, key?: string) => void
  onPreview: () => void
}

export default function CodePanel({ active, updateSlide, onPreview }: CodePanelProps) {
  return (
    <textarea
      className="xi-textarea code-full"
      value={active.body}
      onChange={e => updateSlide({ body: e.target.value }, `body-${active.id}`)}
      onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault()
          onPreview()
        }
      }}
      spellCheck={false}
    />
  )
}
