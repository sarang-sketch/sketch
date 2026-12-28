import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SketchEvent } from '../lib/contracts'
import type { ChatMessage } from '../state/AppState'
import { ChangedFilesCard, LiveRun, RunFileList } from './RunCards'

let sequence = 0
const event = (kind: SketchEvent['kind'], payload: Record<string, unknown> = {}): SketchEvent => ({
  id: 'ui-' + ++sequence, runId: 'run', ts: Date.now(), kind, payload,
})
const edits = (path: string) => [
  event('edit_proposed', { edits: [{ path, diff: '--- a/file\n+++ b/file\n@@ -1,1 +1,1 @@\n-before\n+after\n', created: false }] }),
  event('edit_accepted', { path, created: false }),
]
const base = () => [event('run_started'), event('llm_request')]

afterEach(() => { cleanup(); vi.useRealTimers() })

describe('Sketch live thinking and files disclosure', () => {
  it('opens with a keyboard-accessible Sketch logo and lists every file as events arrive', async () => {
    const user = userEvent.setup()
    const events = base()
    const view = render(<LiveRun events={events} stopping={false} onStop={vi.fn()} />)
    expect(view.container.querySelector('svg[data-animated="true"]')).not.toBeNull()
    await user.tab()
    expect(document.activeElement).toBe(screen.getByTitle('Show activity and changed files'))
    await user.keyboard('{Enter}')
    const disclosure = screen.getByTitle('Hide activity and changed files')
    const details = screen.getByRole('region', { name: 'Run activity and files' })
    expect(disclosure.getAttribute('aria-expanded')).toBe('true')
    expect(disclosure.getAttribute('aria-controls')).toBe(details.id)
    expect(screen.getByText(/Files appear here as Sketch changes them/)).toBeTruthy()

    const updated = [...events, ...Array.from({ length: 30 }, (_, index) => edits('src/file-' + index + '.ts')).flat()]
    view.rerender(<LiveRun events={updated} stopping={false} onStop={vi.fn()} />)
    const files = screen.getByRole('region', { name: 'Changed files' })
    expect(within(files).getAllByRole('button', { name: /^Show changes in/ })).toHaveLength(30)
    expect(within(files).getByText('src/file-29.ts')).toBeTruthy()
    expect(within(files).getByText('src/file-0.ts')).toBeTruthy()
  })

  it('shows real public updates while keeping raw response and provider reasoning out of the view', () => {
    render(<LiveRun events={[
      ...base(),
      event('think', { text: 'Checking the project routes before updating navigation.' }),
      event('think', { text: 'RAW MALFORMED MODEL RESPONSE', degraded: true }),
      event('llm_response', { reasoning: 'PRIVATE PROVIDER REASONING' }),
    ]} stopping={false} onStop={vi.fn()} />)
    expect(screen.getByText('Checking the project routes before updating navigation.')).toBeTruthy()
    expect(screen.queryByText(/RAW MALFORMED|PRIVATE PROVIDER/)).toBeNull()
    fireEvent.click(screen.getByTitle('Show activity and changed files'))
    expect(screen.getByRole('region', { name: 'Live activity' }).textContent).toContain('Checking the project routes')
  })

  it('settles the logo while waiting, resumes it on an answer, and settles while stopping', () => {
    const events = base()
    const onStop = vi.fn()
    const view = render(<LiveRun events={events} stopping={false} onStop={onStop} />)
    const waiting = [...events, event('ask', { question: 'Use this folder?' })]
    view.rerender(<LiveRun events={waiting} stopping={false} onStop={onStop} />)
    expect(screen.getByRole('status').textContent).toBe('Waiting for your answer')
    expect(view.container.querySelector('svg[data-animated]')).toBeNull()
    const resumed = [...waiting, event('ask_answered'), event('llm_request')]
    view.rerender(<LiveRun events={resumed} stopping={false} onStop={onStop} />)
    expect(view.container.querySelector('svg[data-animated]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(onStop).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('region', { name: 'Run activity and files' })).toBeNull()
    view.rerender(<LiveRun events={resumed} stopping onStop={onStop} />)
    expect(view.container.querySelector('svg[data-animated]')).toBeNull()
    expect((screen.getByRole('button', { name: 'Stopping' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('uses real wall time, freezes at completion, and removes its interval', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-25T00:00:00Z'))
    const events = base()
    const view = render(<LiveRun events={events} stopping={false} onStop={vi.fn()} />)
    act(() => vi.advanceTimersByTime(65_000))
    expect(screen.getByLabelText('Elapsed run time: 1m 05s')).toBeTruthy()
    const completed = [...events, event('run_completed')]
    view.rerender(<LiveRun events={completed} stopping={false} onStop={vi.fn()} />)
    act(() => vi.advanceTimersByTime(10_000))
    expect(screen.getByLabelText('Elapsed run time: 1m 05s')).toBeTruthy()
    expect(view.container.querySelector('svg[data-animated]')).toBeNull()
    view.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('opens the live file inspector from the file-count button', () => {
    render(<LiveRun events={[...base(), ...edits('src/app.ts')]} stopping={false} onStop={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Changed 1 file/ }))
    expect(screen.getByRole('button', { name: 'Show changes in src/app.ts' })).toBeTruthy()
  })
})

describe('inspectable changes from live and saved runs', () => {
  it('opens the actual diff and forwards the selected file to Open in Code', () => {
    const onOpenFile = vi.fn()
    const file = { path: 'src/app.ts', added: 1, removed: 1, created: false, state: 'applied' as const,
      preview: [{ kind: 'del' as const, text: 'before' }, { kind: 'add' as const, text: '<script>not executable</script>' }] }
    const view = render(<RunFileList files={[file]} onOpenFile={onOpenFile} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show changes in src/app.ts' }))
    expect(screen.getByLabelText('Diff for src/app.ts').textContent).toContain('<script>not executable</script>')
    expect(view.container.querySelector('script')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open in Code' }))
    expect(onOpenFile).toHaveBeenCalledWith(file)
  })

  it('can inspect saved metadata without a diff, and refuses unavailable workspace links', () => {
    const onOpenFile = vi.fn()
    render(<RunFileList files={[{ path: 'other-project.ts', added: 1, removed: 0, created: false }]} onOpenFile={onOpenFile} canOpenFile={() => false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show changes in other-project.ts' }))
    expect(screen.getByText('No inline diff is available for this recorded change.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Open in Code' })).toBeNull()
    expect(onOpenFile).not.toHaveBeenCalled()
    expect(screen.getByText(/Open the original project/)).toBeTruthy()
  })

  it('labels a proposal as not written and offers review rather than opening nonexistent bytes', () => {
    const onReviewFile = vi.fn()
    const file = { path: 'proposal.ts', added: 2, removed: 0, created: true, state: 'proposed' as const }
    render(<RunFileList files={[file]} onOpenFile={vi.fn()} onReviewFile={onReviewFile} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show changes in proposal.ts' }))
    expect(screen.getByText('Proposed · not written yet')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Open in Code' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    expect(onReviewFile).toHaveBeenCalledWith(file)
  })

  it('does not invent +0/-0 for a confirmed write with unknown counts', () => {
    render(<RunFileList files={[{ path: 'written.ts', added: 0, removed: 0, created: false, countsKnown: false }]} />)
    expect(screen.queryByText('+0')).toBeNull()
    expect(screen.queryByText('−0')).toBeNull()
    expect(screen.getByText('Changed')).toBeTruthy()
  })

  it('keeps the completed file list behind a disclosure with working undo', () => {
    const onUndo = vi.fn()
    const message: ChatMessage = { id: 'reply', role: 'agent', content: '', timestamp: 1, runId: 'run', filesState: 'applied',
      files: [{ path: 'saved.ts', added: 3, removed: 1, created: false, state: 'applied' }] }
    render(<ChangedFilesCard message={message} events={[]} onUndo={onUndo} onAccept={vi.fn()} onReject={vi.fn()} onReview={vi.fn()} />)
    expect(screen.queryByText('saved.ts')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Changed 1 file/ }))
    expect(screen.getByText('saved.ts')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Undo changes' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
  })
})
