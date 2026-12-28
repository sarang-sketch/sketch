import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SketchClient, TeamRunOptions, TeamRunParams, TeamRunResult } from '../../../lib/client'
import { SketchClientProvider } from '../../../lib/ClientProvider'
import type { SketchEvent } from '../../../lib/contracts'
import { AppStateProvider, useAppState, type AppState } from '../../../state/AppState'
import { BotStudio } from '../BotStudio'
import { BOT_PROFILES_KEY, BOT_SESSIONS_KEY, DEFAULT_BOTS } from './catalog'

const resolveApiKeyForRun = vi.hoisted(() => vi.fn<(id: string) => Promise<string | null>>())
vi.mock('../../../lib/secrets', () => ({ resolveApiKeyForRun }))
const provider = { id: 'local', label: 'Local model', kind: 'openai-compatible' as const, model: 'coder', baseUrl: 'http://localhost:11434/v1' }
const initial = { projectRoot: 'C:/work/app', providers: [provider], selectedProvider: 'local', selectedModel: 'coder' }

function result(params: TeamRunParams): TeamRunResult {
  return { teamId: params.teamId!, root: params.root, goal: params.goal, ok: true, cancelled: false,
    bots: params.bots.map((bot) => ({ ...bot, status: 'done' as const, text: bot.name + ' proposes a tested contract.', runIds: ['run-' + bot.id] })),
    summary: 'Build the shared API and verify the integrated result.',
    limits: { maxParallel: 2, rounds: params.isolated || params.bots.length === 1 ? 1 : 2, maxCalls: 24, maxIterationsPerRun: 3 },
    messages: params.bots.map((bot) => ({ id: bot.id + '-finding', from: bot.id, to: 'team' as const, text: bot.name + ' shares an integration contract.', round: 1 as const, runId: 'run-' + bot.id })),
    events: [],
  }
}

function setup(run = vi.fn(async (params: TeamRunParams, _options?: TeamRunOptions) => result(params)), overrides: Partial<AppState> = {}) {
  let publish = (_event: SketchEvent) => {}
  let snapshot: AppState | null = null
  const cancel = vi.fn(async (runId: string) => ({ runId, cancelled: true, detail: 'Stopping' }))
  const client = { transport: 'mock', ping: async () => ({ ok: true, version: 'test', transport: 'mock' }), teamRun: run, cancel, subscribe: (fn: (event: SketchEvent) => void) => { publish = fn; return () => {} } } as unknown as SketchClient
  function Probe() { snapshot = useAppState(); return null }
  const view = render(<SketchClientProvider client={client}><AppStateProvider initial={{ ...initial, ...overrides }}><BotStudio /><Probe /></AppStateProvider></SketchClientProvider>)
  return { ...view, run, cancel, publish: (event: SketchEvent) => publish(event), state: () => snapshot! }
}
async function sendBrief(text = 'Coordinate the complete checkout feature') {
  fireEvent.change(screen.getByLabelText('Message recipient'), { target: { value: 'team' } })
  fireEvent.change(screen.getByLabelText('Independent chat brief'), { target: { value: text } })
  await waitFor(() => expect((screen.getByRole('button', { name: 'Send to bots' }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: 'Send to bots' }))
}

beforeEach(() => { localStorage.clear(); resolveApiKeyForRun.mockReset(); resolveApiKeyForRun.mockResolvedValue(null) })
afterEach(cleanup)

describe('BotStudio', () => {
  it('saves personal bot instructions without starting a model call', async () => {
    const view = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Configure Frontend' }))
    const editor = screen.getByRole('form', { name: 'Configure bot' })
    fireEvent.change(within(editor).getByLabelText('Name'), { target: { value: 'Pixel' } })
    fireEvent.change(within(editor).getByLabelText('Instructions'), { target: { value: 'Check keyboard navigation and contrast.' } })
    fireEvent.click(within(editor).getByRole('button', { name: 'Save bot' }))
    expect(screen.getByRole('button', { name: 'Configure Pixel' })).toBeTruthy()
    expect(JSON.parse(localStorage.getItem(BOT_PROFILES_KEY)!)[0].instructions).toBe('Check keyboard navigation and contrast.')
    expect(view.run).not.toHaveBeenCalled()
  })

  it('runs isolated specialist chats with separate histories and scoped provider credentials', async () => {
    const grok = { ...provider, id: 'grok', label: 'Grok', baseUrl: 'https://api.x.ai/v1', model: 'fixture-default' }
    resolveApiKeyForRun.mockImplementation(async (id) => id === 'grok' ? 'grok-test-credential' : null)
    const view = setup(undefined, { providers: [provider, grok] })
    fireEvent.click(screen.getByRole('button', { name: 'Configure Backend' }))
    const editor = screen.getByRole('form', { name: 'Configure bot' })
    fireEvent.change(within(editor).getByLabelText('Provider for this bot'), { target: { value: 'grok' } })
    fireEvent.change(within(editor).getByLabelText('Model override'), { target: { value: 'fixture-grok-model' } })
    fireEvent.click(within(editor).getByRole('button', { name: 'Save bot' }))
    await sendBrief()
    await screen.findByText('4 of 4 chats finished.')
    expect(view.run).toHaveBeenCalledTimes(1)
    const [params, options] = view.run.mock.calls[0]!
    expect(params.bots.map((bot) => bot.id)).toEqual(DEFAULT_BOTS.map((bot) => bot.id))
    expect(params.isolated).toBe(true)
    expect(params.root).toBe('C:/work/app')
    expect(options?.botApiKeys).toEqual({ backend: 'grok-test-credential' })
    expect(options?.botProviders?.backend?.model).toBe('fixture-grok-model')
    expect(resolveApiKeyForRun).toHaveBeenCalledTimes(2)
    expect(options?.budget?.onBreach).toBe('stop')
    expect(localStorage.getItem(BOT_SESSIONS_KEY)).not.toContain('grok-test-credential')
    const tabs = within(screen.getByRole('tablist', { name: 'Independent chats' }))
    fireEvent.keyDown(tabs.getByRole('tab', { name: /Frontend/ }), { key: 'ArrowRight' })
    const chat = screen.getByRole('log', { name: 'Backend chat' })
    expect(chat.textContent).toContain('Backend proposes a tested contract.')
    expect(chat.textContent).not.toContain('Frontend proposes')
    expect((screen.getByLabelText('Message recipient') as HTMLSelectElement).value).toBe('backend')
    fireEvent.change(screen.getByLabelText('Independent chat brief'), { target: { value: 'How does the interface consume this API?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send to bots' }))
    await waitFor(() => expect(view.run).toHaveBeenCalledTimes(2))
    const [followUp, followOptions] = view.run.mock.calls[1]!
    expect(followUp.bots).toHaveLength(1)
    expect(followUp.bots[0]?.id).toBe('backend')
    expect(followUp.isolated).toBe(true)
    expect(followOptions?.botHistories?.backend?.at(-1)?.content).toContain('Backend proposes a tested contract.')
    expect(followOptions?.botHistories?.backend?.some((turn) => turn.content.includes('Frontend proposes'))).toBe(false)
    expect(followOptions?.botHistories?.frontend).toBeUndefined()
    await within(chat).findByText('How does the interface consume this API?')
    fireEvent.change(screen.getByLabelText('Independent chat brief'), { target: { value: 'Backend-only draft' } })
    fireEvent.click(tabs.getByRole('tab', { name: /Frontend/ }))
    expect((screen.getByLabelText('Independent chat brief') as HTMLTextAreaElement).value).toBe('')
    fireEvent.click(tabs.getByRole('tab', { name: /Backend/ }))
    expect((screen.getByLabelText('Independent chat brief') as HTMLTextAreaElement).value).toBe('Backend-only draft')
  })

  it('makes implementation an explicit prepared prompt, without running an editing agent', async () => {
    const view = setup()
    await sendBrief()
    fireEvent.click(await screen.findByRole('button', { name: 'Draft implementation' }))
    expect(view.run).toHaveBeenCalledTimes(1)
    expect(view.state().agentPrefs.mode).toBe('agent')
    expect(view.state().composerSeed?.text).toContain('Frontend (done):')
    expect(view.state().agentView).toBe('new_task')
  })

  it('shows engine events, supports Stop immediately and cancels when the page closes', async () => {
    let finish: (value: TeamRunResult) => void = () => {}
    const run = vi.fn((params: TeamRunParams, _options?: TeamRunOptions) => new Promise<TeamRunResult>((resolve) => { finish = resolve; expect(params.teamId).toMatch(/^swarm-run-/) }))
    const view = setup(run)
    await sendBrief()
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    const params = run.mock.calls[0]![0]
    act(() => view.publish({ id: 'event-1', ts: Date.now(), kind: 'team_status', runId: params.teamId!, payload: { teamId: params.teamId, botId: 'frontend', status: 'working', round: 1 } }))
    fireEvent.click(screen.getByRole('tab', { name: /Frontend/ }))
    expect(screen.getByText('Researching')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Stop bot run' }))
    await waitFor(() => expect(view.cancel).toHaveBeenCalledWith(params.teamId))
    view.unmount()
    await act(async () => finish({ ...result(params), cancelled: true }))
    expect(localStorage.getItem(BOT_SESSIONS_KEY)).toBeNull()
  })

  it('does not reveal saved tasks from another project or run without a shared workspace', async () => {
    localStorage.setItem(BOT_SESSIONS_KEY, JSON.stringify([{ id: 'other-team', root: 'C:/private/other', goal: 'Private other project task', createdAt: new Date().toISOString(), summary: 'Private result', bots: [], messages: [] }]))
    const view = setup(undefined, { projectRoot: null })
    expect(screen.queryByText('Private other project task')).toBeNull()
    expect(screen.getByText('Open a project to give your bots a shared workspace.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Independent chat brief'), { target: { value: 'Start now' } })
    expect((screen.getByRole('button', { name: 'Send to bots' }) as HTMLButtonElement).disabled).toBe(true)
    expect(view.run).not.toHaveBeenCalled()
  })

  it('reopens a saved lane from its recent-chat entry and restores its transcript', async () => {
    setup()
    await sendBrief()
    await screen.findByText('4 of 4 chats finished.')
    fireEvent.click(screen.getByRole('button', { name: 'New swarm' }))
    expect(screen.getByRole('log', { name: 'Frontend chat' }).textContent).not.toContain('proposes a tested contract.')
    fireEvent.click(screen.getByRole('button', { name: /Backend.*Coordinate the complete checkout feature/ }))
    expect(screen.getByRole('log', { name: 'Backend chat' }).textContent).toContain('Backend proposes a tested contract.')
    expect((screen.getByLabelText('Message recipient') as HTMLSelectElement).value).toBe('backend')
  })

  it('stops during credential lookup and ignores that operation when another run starts', async () => {
    let finishCredentials!: (value: string | null) => void
    let finishRun!: (value: TeamRunResult) => void
    resolveApiKeyForRun.mockImplementationOnce(() => new Promise((resolve) => { finishCredentials = resolve }))
    const run = vi.fn((_params: TeamRunParams, _options?: TeamRunOptions) => new Promise<TeamRunResult>((resolve) => { finishRun = resolve }))
    const view = setup(run)
    await sendBrief()
    await waitFor(() => expect(resolveApiKeyForRun).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: 'Stop bot run' }))
    await screen.findByText('Stopped before contacting the model.')
    expect(run).not.toHaveBeenCalled()
    expect(view.state().sessionRunActive).toBe(false)
    await sendBrief('A new brief')
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    await act(async () => finishCredentials(null))
    expect(view.state().sessionRunActive).toBe(true)
    expect(screen.getByRole('button', { name: 'Stop bot run' })).toBeTruthy()
    await act(async () => finishRun(result(run.mock.calls[0]![0])))
    await screen.findByText('4 of 4 chats finished.')
    expect(view.state().sessionRunActive).toBe(false)
    expect(localStorage.getItem(BOT_SESSIONS_KEY)).not.toContain('Coordinate the complete checkout feature')
  })

  it('requires an explicit shared-review choice before sending peer findings', async () => {
    const view = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Shared review' }))
    fireEvent.change(screen.getByLabelText('Shared team brief'), { target: { value: 'Compare the service contracts' } })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Send to bots' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Send to bots' }))
    await screen.findByText('Cross-review complete.')
    expect(view.run.mock.calls[0]?.[0].isolated).not.toBe(true)
    expect(view.run.mock.calls[0]?.[1]?.botHistories).toBeUndefined()
    expect(view.run.mock.calls[0]?.[1]?.maxIterations).toBeLessThanOrEqual(6)
    expect(screen.getByRole('region', { name: 'Shared team discussion' })).toBeTruthy()
  })

  it('creates Muse from a template without contacting a provider', () => {
    const view = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Create a bot' }))
    fireEvent.change(screen.getByLabelText('Start from a template'), { target: { value: 'Muse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save bot' }))
    expect(screen.getByRole('button', { name: 'Configure Muse' })).toBeTruthy()
    expect(view.run).not.toHaveBeenCalled()
  })
})
