// One modal question, answered with a button: "Save / Don't Save / Cancel", "Move to
// Trash / Cancel". `useConfirm()` returns a function that resolves with the id of the
// button pressed (or the cancel id on Escape / backdrop), so a caller reads like
// `if ((await confirm({...})) !== 'save') return`.
//
// Native `window.confirm` is not used: it has two buttons, cannot say which is the
// destructive one, and blocks the whole window including the engine's event stream.

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useDialogFocus } from '../lib/useDialogFocus'
import styles from './ConfirmDialog.module.css'

export interface ConfirmButton {
  id: string
  label: string
  kind?: 'primary' | 'danger' | 'secondary'
}

export interface ConfirmRequest {
  title: string
  message?: ReactNode
  detail?: string
  buttons: ConfirmButton[]
  /** Returned for Escape and a click outside. Defaults to the last button's id. */
  cancelId?: string
}

export type Confirm = (request: ConfirmRequest) => Promise<string>

const ConfirmContext = createContext<Confirm | null>(null)

/** A confirm that falls back to "cancel" when no provider is mounted (isolated tests). */
export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext)
  return confirm ?? (async (request) => request.cancelId ?? request.buttons[request.buttons.length - 1]?.id ?? 'cancel')
}

interface Pending {
  request: ConfirmRequest
  resolve(id: string): void
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Pending[]>([])
  const pending = useRef<Pending[]>([])
  const current = queue[0] ?? null
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const descriptionId = useId()

  const confirm = useCallback<Confirm>(
    (request) => new Promise<string>((resolve) => {
      pending.current = [...pending.current, { request, resolve }]
      setQueue(pending.current)
    }),
    [],
  )

  const answer = useCallback(
    (id: string) => {
      const [answered, ...remaining] = pending.current
      pending.current = remaining
      setQueue(remaining)
      answered?.resolve(id)
    },
    [],
  )

  const cancelId = current ? current.request.cancelId ?? current.request.buttons[current.request.buttons.length - 1]?.id ?? 'cancel' : 'cancel'

  useDialogFocus(dialogRef, current !== null, () => answer(cancelId), {
    identity: current,
    initialFocus: () => {
      const safeAction = current?.request.buttons.find((button) => button.kind !== 'danger')
      return Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
        .find((button) => button.dataset.action === safeAction?.id) ?? dialogRef.current
    },
  })
  useEffect(() => () => {
    for (const item of pending.current.splice(0)) {
      item.resolve(item.request.cancelId ?? item.request.buttons.at(-1)?.id ?? 'cancel')
    }
  }, [])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {current !== null && (
        <div className={styles.backdrop} onMouseDown={() => answer(cancelId)} role="presentation">
          <div
            ref={dialogRef}
            className={styles.dialog}
            role="alertdialog"
            aria-modal="true"
            aria-label={current.request.title}
            aria-describedby={current.request.message !== undefined ? descriptionId : undefined}
            tabIndex={-1}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className={styles.title}>{current.request.title}</div>
            {current.request.message !== undefined && <div id={descriptionId} className={styles.message}>{current.request.message}</div>}
            {current.request.detail !== undefined && <div className={styles.detail}>{current.request.detail}</div>}
            <div className={styles.buttons}>
              {current.request.buttons.map((button) => (
                <button
                  key={button.id}
                  data-action={button.id}
                  type="button"
                  className={`${styles.button} ${styles[button.kind ?? 'secondary'] ?? ''}`}
                  onClick={() => answer(button.id)}
                >
                  {button.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  )
}
