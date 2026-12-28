import { useLayoutEffect, useRef, type RefObject } from 'react'

const dialogs: HTMLElement[] = []
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

function controlsIn(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => {
    if (element.matches(':disabled, [aria-disabled="true"]')) return false
    if (element.closest('[hidden], [inert], [aria-hidden="true"]')) return false
    const style = getComputedStyle(element)
    return style.display !== 'none' && style.visibility !== 'hidden'
  })
}

/** Only the top dialog owns Tab and Escape; closing it returns focus to its opener. */
export function useDialogFocus<T extends HTMLElement>(
  ref: RefObject<T | null>,
  open: boolean,
  onClose: () => void,
  options: { initialFocus?: () => HTMLElement | null; identity?: unknown } = {},
): void {
  const latest = useRef({ onClose, initialFocus: options.initialFocus })
  latest.current = { onClose, initialFocus: options.initialFocus }
  const identity = options.identity

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!open || !dialog) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialogs.push(dialog)
    const focus = latest.current.initialFocus?.() ?? controlsIn(dialog)[0] ?? dialog
    focus.focus({ preventScroll: true })

    const onKey = (event: KeyboardEvent) => {
      if (dialogs.at(-1) !== dialog || event.defaultPrevented || event.isComposing) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        latest.current.onClose()
      } else if (event.key === 'Tab') {
        const controls = controlsIn(dialog)
        if (!controls.length) { event.preventDefault(); dialog.focus(); return }
        const index = controls.indexOf(document.activeElement as HTMLElement)
        if (index === -1 || (!event.shiftKey && index === controls.length - 1) || (event.shiftKey && index === 0)) {
          event.preventDefault()
          controls[event.shiftKey ? controls.length - 1 : 0]?.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      const index = dialogs.lastIndexOf(dialog)
      if (index !== -1) dialogs.splice(index, 1)
      if (opener?.isConnected && !opener.closest('[hidden], [inert]')) opener.focus({ preventScroll: true })
    }
  }, [identity, open, ref])
}
