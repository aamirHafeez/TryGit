import { useLayoutEffect, useRef, type MouseEventHandler, type Ref, type ReactNode } from 'react'
import { X } from 'lucide-react'
export const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'
export const portable = document.getElementById('trygit-catalog')?.hasAttribute('data-portable') ?? false
export type Notice = (text: string) => void

// WebKit doesn't focus buttons on pointer activation. Give the dialog a
// consistent return target without disturbing shortcuts opened from an editor.
export function openDialog(open: () => void): MouseEventHandler<HTMLButtonElement> {
  return (event) => {
    event.currentTarget.focus({ preventScroll: true })
    open()
  }
}

export function IconButton({
  label,
  children,
  onClick,
  disabled = false,
  pressed,
  ref,
}: {
  label: string
  children: ReactNode
  onClick: MouseEventHandler<HTMLButtonElement>
  disabled?: boolean
  pressed?: boolean
  ref?: Ref<HTMLButtonElement>
}) {
  return (
    <button
      className="icon-btn"
      ref={ref}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export function Surface({
  title,
  close,
  children,
  className,
}: {
  title: string
  close: () => void
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const owner = document.activeElement
    el.showModal()
    return () => {
      el.close()
      if (owner instanceof HTMLElement && owner.isConnected) owner.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      className={className}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      {children}
    </dialog>
  )
}
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return (
    <Surface title={title} close={close}>
      <div className="modal">
        <div className="modal-top">
          <h2>{title}</h2>
          <IconButton label="Close" onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </Surface>
  )
}

export async function copy(text: string, notify: Notice, message = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text)
    notify(message)
  } catch {
    // Older browsers and local file contexts may only offer the selection API.
    const previous = document.activeElement
    const el = document.createElement('textarea')
    el.value = text
    el.className = 'clipboard'
    el.readOnly = true
    ;(document.querySelector('dialog[open]') ?? document.body).appendChild(el)
    el.select()
    try {
      notify(document.execCommand('copy') ? message : 'Select the text and use your device’s Copy command.')
    } catch {
      notify('Select the text and use your device’s Copy command.')
    } finally {
      el.remove()
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }
}

export function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.download = name
  link.href = url
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
