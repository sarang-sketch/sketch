import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '../../components/ConfirmDialog'
import { createFakeDisk } from '../../editor/fakeDisk'
import { FileIoProvider } from '../../editor/FileIoProvider'
import { AgentSessionProvider, useAgentSession } from '../../lib/AgentSession'
import { SketchClientProvider } from '../../lib/ClientProvider'
import type { RunOptions, SketchClient } from '../../lib/client'
import type { RunResult, SketchEvent, Task } from '../../lib/contracts'
import { AppStateProvider, loadPersistedState, savePersistedState, useAppState, type AppState, type ChatMessage } from '../../state/AppState'
import { AgentChat, MessageList } from './AgentChat'
import { TaskDetails } from './TaskDetails'

const key = vi.hoisted(() => vi.fn<() => Promise<string | null>>())
vi.mock('../../lib/secrets', () => ({ resolveApiKeyForRun: key }))

const ROOT = 'C:/workspace'
const TASK_ROOT = ROOT + '/apps/web'
const provider = { id: 'local', label: 'Local test provider', kind: 'openai-compatible' as const, baseUrl: 'http://127.0.0.1:1/v1', model: 'local-test' }
const oldReply: ChatMessage = {
  id: 'old-reply', runId: 'old-run', role: 'agent', content: 'Earlier change.', root: TASK_ROOT, timestamp: 1,
  files: [{ path: 'old.ts', added: 1, removed: 0, created: true, state: 'applied' }], filesState: 'applied',
}
let sequence = 0

function mount({ messages = [oldReply], dual = false, initial = {} }: { messages?: ChatMessage[]; dual?: boolean; initial?: Partial<AppState> } = {}) {
  let sink: (event: SketchEvent) => void = () => {}
  let resolveRun: (result: RunResult) => void = () => {}
  let rejectRun: (reason: Error) => void = () => {}
  let latest: AppState
  let session: ReturnType<typeof useAgentSession>
  const emitted: SketchEvent[] = []
  const disk = createFakeDisk({ [TASK_ROOT + '/src/app.ts']: 'after' })
  const run = vi.fn((_task: Task, _options?: RunOptions) => new Promise<RunResult>((resolve, reject) => { resolveRun = resolve; rejectRun = reject }))
  const cancel = vi.fn(async (runId: string) => ({ runId, cancelled: true, detail: 'abort requested' }))
  const client = {
    transport: 'mock',
    ping: async () => ({ ok: true, version: 'test', transport: 'mock' }),
    run, cancel,
    reply: vi.fn(async (runId: string) => ({ runId, answered: true, detail: 'delivered' })),
    subscribe: (handler: (event: SketchEvent) => void) => { sink = handler; return () => { sink = () => {} } },
  } as unknown as SketchClient
  function Capture() { latest = useAppState(); session = useAgentSession(); return null }
  const view = render(
    <SketchClientProvider client={client}><FileIoProvider io={disk.io}><AppStateProvider initial={{
      projectRoot: ROOT, providers: [provider], selectedProvider: provider.id, selectedModel: provider.model,
      providerSettingsPath: 'test/providers.json',
      activeConversationId: 'task',
      conversations: [{ id: 'task', title: 'Update greeting', root: TASK_ROOT, createdAt: 1, messages }],
      chatMessages: messages, ...initial,
    }}><ConfirmProvider><AgentSessionProvider>
      <Capture /><AgentChat />{dual && <MessageList compact />}
      <TaskDetails id="task-details" onClose={vi.fn()} onAttention={vi.fn()} />
    </AgentSessionProvider></ConfirmProvider></AppStateProvider></FileIoProvider></SketchClientProvider>,
  )
  const makeEvent = (kind: SketchEvent['kind'], payload: Record<string, unknown> = {}): SketchEvent => ({
    id: 'integration-' + ++sequence, runId: session!.activeRunId!, kind, payload, ts: Date.now() + sequence,
  })
  const emit = (kind: SketchEvent['kind'], payload: Record<string, unknown> = {}) => {
    const event = makeEvent(kind, payload)
    act(() => { emitted.push(event); sink(event) })
    return event
  }
  const send = () => {
    const box = screen.getByLabelText('Message the agent')
    fireEvent.change(box, { target: { value: 'Update the greeting' } })
    fireEvent.keyDown(box, { key: 'Enter' })
  }
  const start = async () => {
    send()
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    emit('run_started', { root: TASK_ROOT })
  }
  const propose = (path: string) => emit('edit_proposed', { edits: [{
    path, created: false, diff: '--- a/file\n+++ b/file\n@@ -1,1 +1,1 @@\n-before\n+after\n',
  }] })
  const finish = async (events: SketchEvent[] = emitted) => {
    const runId = session!.activeRunId!
    await act(async () => resolveRun({
      runId, ok: true, finalText: 'Finished the greeting change.', iterations: 3, verify: [], events,
    }))
  }
  return {
    ...view, client, run, cancel, disk, emitted, send, start, emit, makeEvent, propose, finish,
    state: () => latest!, session: () => session!,
    interrupt: async () => { await act(async () => rejectRun(new Error('connection closed'))) },
  }
}

beforeEach(() => {
  window.localStorage.clear()
  Element.prototype.scrollIntoView = vi.fn()
  key.mockReset()
  key.mockResolvedValue(null)
})
afterEach(() => { cleanup(); window.localStorage.clear() })

describe('Cowork live task files', () => {
  it('shows live files alongside earlier task files, filters by run, and opens the real nested path', async () => {
    const h = mount()
    await h.start()
    h.propose('src/app.ts')
    h.emit('edit_accepted', { path: 'src/app.ts', created: false })
    const outputs = screen.getByRole('region', { name: 'Run outputs' })
    expect(within(outputs).getByText('old.ts')).toBeTruthy()
    expect(within(outputs).getByText('src/app.ts')).toBeTruthy()
    expect((screen.getByRole('combobox', { name: 'Run' }) as HTMLSelectElement).value).toBe('all')

    fireEvent.change(screen.getByRole('combobox', { name: 'Run' }), { target: { value: '' } })
    expect(within(outputs).queryByText('old.ts')).toBeNull()
    expect(within(outputs).getByText('src/app.ts')).toBeTruthy()
    expect(within(outputs).queryByText(/when the run ends/)).toBeNull()
    fireEvent.click(within(outputs).getByRole('button', { name: 'Show changes in src/app.ts' }))
    expect(within(outputs).getByLabelText('Diff for src/app.ts').textContent).toContain('+ after')
    fireEvent.click(within(outputs).getByRole('button', { name: 'Open in Code' }))
    await waitFor(() => expect(h.state().activeFile).toBe(TASK_ROOT + '/src/app.ts'))
    expect(h.state().mode).toBe('ide')
    expect(h.disk.reads).toContainEqual({ root: ROOT, path: TASK_ROOT + '/src/app.ts' })
    expect(h.disk.writes).toHaveLength(0)
  })

  it('keeps an inspected live file expanded when the run finishes', async () => {
    const h = mount({ messages: [] })
    await h.start()
    h.propose('src/app.ts')
    h.emit('edit_accepted', { path: 'src/app.ts', created: false })
    const outputs = screen.getByRole('region', { name: 'Run outputs' })
    fireEvent.click(within(outputs).getByRole('button', { name: 'Show changes in src/app.ts' }))
    await h.finish([...h.emitted, h.makeEvent('run_completed', { reason: 'done' })])
    expect(within(outputs).getByRole('button', { name: 'Hide changes in src/app.ts' })).toBeTruthy()
    expect(within(outputs).getByLabelText('Diff for src/app.ts')).toBeTruthy()
  })

  it('recovers edits delivered only in the final response and preserves them across reload', async () => {
    const h = mount({ messages: [] })
    await h.start()
    // Only run_started arrived on the live stream. The final response carries the rest.
    const late = [
      h.makeEvent('edit_proposed', { edits: [{ path: 'late.ts', diff: '--- a/x\n+++ b/x\n@@ -0,0 +1,1 @@\n+late\n', created: true }] }),
      h.makeEvent('edit_accepted', { path: 'late.ts', created: true }),
      h.makeEvent('edit_accepted', { path: 'without-patch.ts', created: false }),
      h.makeEvent('run_completed', { reason: 'done' }),
    ]
    await h.finish([...h.emitted, ...late])
    expect(await screen.findByText('Finished the greeting change.')).toBeTruthy()
    const reply = h.state().chatMessages.filter((message) => message.role === 'agent').at(-1)!
    expect(reply.files?.map((file) => file.path)).toEqual(['late.ts', 'without-patch.ts'])
    expect(reply.files?.[0]?.state).toBe('applied')
    expect(reply.files?.[1]?.countsKnown).toBe(false)
    expect(reply.files?.[0]).not.toHaveProperty('preview')

    savePersistedState(h.state())
    const saved = loadPersistedState()
    h.unmount()
    const restored = mount({ initial: saved, messages: saved.conversations?.[0]?.messages ?? [] })
    const outputs = screen.getByRole('region', { name: 'Run outputs' })
    expect(within(outputs).getByText('late.ts')).toBeTruthy()
    expect(within(outputs).getByText('without-patch.ts')).toBeTruthy()
    expect(restored.state().conversations[0]?.messages.at(-1)?.files?.[1]?.countsKnown).toBe(false)
  })

  it('recovers a lost proposal before an acceptance already shown on the live stream', async () => {
    const h = mount({ messages: [] })
    await h.start()
    const proposal = h.makeEvent('edit_proposed', { edits: [{ path: 'late.ts', diff: '--- a/x\n+++ b/x\n@@ -0,0 +1,1 @@\n+late\n', created: true }] })
    const acceptance = h.emit('edit_accepted', { path: 'late.ts', created: true })
    await h.finish([h.emitted[0]!, proposal, acceptance, h.makeEvent('run_completed', { reason: 'done' })])
    const outputs = screen.getByRole('region', { name: 'Run outputs' })
    expect(within(outputs).getByText('late.ts')).toBeTruthy()
    expect(within(outputs).queryByText('Proposed')).toBeNull()
    expect(within(outputs).getByText('+1')).toBeTruthy()
  })

  it('keeps authoritative event order when the system clock moves backwards between proposal and write', async () => {
    const h = mount({ messages: [] })
    await h.start()
    const proposal = h.makeEvent('edit_proposed', { edits: [{ path: 'clock.ts', diff: '--- a/x\n+++ b/x\n@@ -0,0 +1,1 @@\n+ready\n', created: true }] })
    const acceptance = h.makeEvent('edit_accepted', { path: 'clock.ts', created: true })
    acceptance.ts = proposal.ts - 100
    await h.finish([h.emitted[0]!, proposal, acceptance, h.makeEvent('run_completed', { reason: 'done' })])
    const reply = h.state().chatMessages.filter((message) => message.role === 'agent').at(-1)!
    expect(reply.files).toEqual([{ path: 'clock.ts', added: 1, removed: 0, created: true, state: 'applied' }])
  })

  it('omits rejected writes and retains confirmed edits when the connection fails', async () => {
    const h = mount({ messages: [] })
    await h.start()
    h.propose('src/app.ts')
    h.emit('edit_accepted', { path: 'src/app.ts', created: false })
    h.propose('failed.ts')
    h.emit('edit_rejected', { path: 'failed.ts', reason: 'permission denied' })
    const outputs = screen.getByRole('region', { name: 'Run outputs' })
    expect(within(outputs).getByText('src/app.ts')).toBeTruthy()
    expect(within(outputs).queryByText('failed.ts')).toBeNull()
    await h.interrupt()
    expect(await screen.findByText(/The run was interrupted/)).toBeTruthy()
    const reply = h.state().chatMessages.filter((message) => message.role === 'agent').at(-1)!
    expect(reply.ok).toBe(false)
    expect(reply.files).toEqual([{ path: 'src/app.ts', added: 1, removed: 1, created: false, state: 'applied' }])
    expect(h.container.querySelector('svg[data-animated]')).toBeNull()
  })

  it('can search all files in the task without hiding the full list permanently', () => {
    const files = Array.from({ length: 8 }, (_, index) => ({ path: 'src/file-' + index + '.ts', added: 1, removed: 0, created: false }))
    mount({ messages: [{ ...oldReply, files }] })
    const outputs = screen.getByRole('region', { name: 'Run outputs' })
    const input = within(outputs).getByRole('searchbox', { name: 'Filter changed files' })
    fireEvent.change(input, { target: { value: 'FILE-6' } })
    expect(within(outputs).getAllByRole('button', { name: /^Show changes in/ })).toHaveLength(1)
    expect(within(outputs).getByText('src/file-6.ts')).toBeTruthy()
    fireEvent.change(input, { target: { value: 'missing' } })
    expect(within(outputs).getByText('No files match this search.')).toBeTruthy()
    fireEvent.change(input, { target: { value: '' } })
    expect(within(outputs).getAllByRole('button', { name: /^Show changes in/ })).toHaveLength(8)
  })
})

describe('thinking animation follows one shared run', () => {
  it('pauses both surfaces on Stop and resumes them if cancellation failed', async () => {
    const h = mount({ messages: [], dual: true })
    const cancel = vi.fn().mockRejectedValue(new Error('engine unavailable'))
    h.client.cancel = cancel
    await h.start()
    h.emit('llm_request')
    expect(h.container.querySelectorAll('section[aria-label="Live Sketch run"] svg[data-animated]')).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop' })[0]!)
    expect(h.container.querySelectorAll('section[aria-label="Live Sketch run"] svg[data-animated]')).toHaveLength(0)
    await waitFor(() => expect(screen.getAllByText(/Could not stop the run: engine unavailable/).length).toBeGreaterThan(0))
    expect(h.container.querySelectorAll('section[aria-label="Live Sketch run"] svg[data-animated]')).toHaveLength(2)
    expect(h.run).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it.each(['completed', 'interrupted'] as const)('does not label a %s run Stopped without an abort verdict', async (outcome) => {
    const h = mount({ messages: [] })
    await h.start()
    const runId = h.session().activeRunId!
    fireEvent.click(screen.getByRole('button', { name: 'Stop this run' }))
    if (outcome === 'completed') await h.finish([...h.emitted, h.makeEvent('run_completed', { reason: 'done' })])
    else await h.interrupt()
    expect(h.session().wasStopped(runId)).toBe(false)
    expect(screen.queryByText('Stopped', { exact: true })).toBeNull()
  })

  it('honors Stop during credential lookup instead of starting the model afterwards', async () => {
    let resolveKey: (value: string | null) => void = () => {}
    key.mockImplementation(() => new Promise((resolve) => { resolveKey = resolve }))
    const h = mount({ messages: [] })
    h.send()
    fireEvent.click(await screen.findByRole('button', { name: 'Stop this run' }))
    expect(h.run).not.toHaveBeenCalled()
    await act(async () => resolveKey(null))
    expect(await screen.findByText('Stopped before the run started.')).toBeTruthy()
    expect(h.run).not.toHaveBeenCalled()
    expect(h.cancel).not.toHaveBeenCalled()
    expect(h.container.querySelector('svg[data-animated]')).toBeNull()
    expect(h.session().activeRunId).toBeNull()
  })
})
