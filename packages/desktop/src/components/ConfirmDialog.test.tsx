//
// The modal question asked before anything is discarded, deleted or overwritten. In
// user terms: it takes the keyboard while it is open — Tab and Shift+Tab move between
// its own buttons and never reach the editor behind it — and Escape answers "cancel".

import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

import { ConfirmProvider, useConfirm } from './ConfirmDialog'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { useDialogFocus } from '../lib/useDialogFocus'

afterEach(() => {
  cleanup()
})

function Asker({ onAnswer }: { onAnswer: (id: string) => void }) {
  const confirm = useConfirm()
  return (
    <>
      <button type="button">Behind the dialog</button>
      <button
        type="button"
        onClick={() =>
          void confirm({
            title: 'Save changes to a.ts?',
            buttons: [
              { id: 'save', label: 'Save', kind: 'primary' },
              { id: 'discard', label: "Don't Save" },
              { id: 'cancel', label: 'Cancel' },
            ],
            cancelId: 'cancel',
          }).then(onAnswer)
        }
      >
        Ask
      </button>
    </>
  )
}

function open(): string[] {
  const answers: string[] = []
  render(
    <ConfirmProvider>
      <Asker onAnswer={(id) => answers.push(id)} />
    </ConfirmProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
  return answers
}

describe('ConfirmDialog keyboard', () => {
  it('keeps Tab and Shift+Tab inside the dialog', async () => {
    open()
    await screen.findByRole('alertdialog', { name: 'Save changes to a.ts?' })
    const save = screen.getByRole('button', { name: 'Save' })
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    expect(document.activeElement).toBe(save)

    // From the last button, Tab wraps to the first instead of leaving the dialog.
    act(() => cancel.focus())
    fireEvent.keyDown(cancel, { key: 'Tab' })
    expect(document.activeElement).toBe(save)

    // And Shift+Tab from the first wraps to the last.
    fireEvent.keyDown(save, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(cancel)

    // Focus that somehow got behind the backdrop is brought back in.
    act(() => screen.getByRole('button', { name: 'Behind the dialog' }).focus())
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
    expect(document.activeElement).toBe(save)
  })

  it('answers the cancel button for Escape', async () => {
    const answers = open()
    await screen.findByRole('alertdialog', { name: 'Save changes to a.ts?' })
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await act(async () => {})
    expect(answers).toEqual(['cancel'])
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('focuses Cancel for a destructive confirmation and returns to the opener', async () => {
    const user = userEvent.setup()
    let answer = ''
    function DeleteAction() {
      const confirm = useConfirm()
      return <button type="button" onClick={() => { void confirm({
        title: 'Delete this draft?',
        buttons: [{ id: 'delete', label: 'Delete', kind: 'danger' }, { id: 'cancel', label: 'Cancel' }],
      }).then((result) => { answer = result }) }}>Remove draft</button>
    }
    render(<ConfirmProvider><DeleteAction /></ConfirmProvider>)
    const opener = screen.getByRole('button', { name: 'Remove draft' })
    await user.click(opener)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
    await user.keyboard('{Enter}')
    expect(answer).toBe('cancel')
    expect(document.activeElement).toBe(opener)
  })

  it('closes only a nested confirmation on Escape and keeps the parent dialog open', async () => {
    const user = userEvent.setup()
    function ParentDialog() {
      const [open, setOpen] = useState(false)
      const parent = useRef<HTMLDivElement>(null)
      const confirm = useConfirm()
      useDialogFocus(parent, open, () => setOpen(false))
      return <><button type="button" onClick={() => setOpen(true)}>Open preferences</button>{open && (
        <div ref={parent} role="dialog" aria-label="Parent preferences" tabIndex={-1}>
          <button type="button" onClick={() => { void confirm({ title: 'Reset preferences?', buttons: [{ id: 'reset', label: 'Reset', kind: 'danger' }, { id: 'cancel', label: 'Cancel' }] }) }}>Reset preferences</button>
        </div>
      )}</>
    }
    render(<ConfirmProvider><ParentDialog /></ConfirmProvider>)
    await user.click(screen.getByRole('button', { name: 'Open preferences' }))
    await user.click(screen.getByRole('button', { name: 'Reset preferences' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Parent preferences' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reset preferences' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open preferences' }))
  })
})
