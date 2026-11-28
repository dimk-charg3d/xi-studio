export type ToastType = 'info' | 'success' | 'error'

export type ToastFn = (msg: string, type?: ToastType) => void

export default function Toast({ text, type = 'info' }: { text: string; type?: ToastType }) {
  return <div className={`xi-toast xi-toast-${type}`} role="alert">{text}</div>
}
