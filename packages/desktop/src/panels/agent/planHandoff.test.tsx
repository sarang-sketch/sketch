import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AppStateProvider, DEFAULT_AGENT_PREFS, useAppState, type AppState, type ChatMessage, type Conversation } from '../../state/AppState'
import { SketchClientProvider } from '../../lib/ClientProvider'
import type { RunOptions, SketchClient } from '../../lib/client'
import type { ProviderSettingsEntry, RunResult, Task } from '../../lib/contracts'
import { AgentChat } from './AgentChat'

vi.mock('../../lib/secrets', () => ({ resolveApiKeyForRun: vi.fn(async () => null) }))

const provider: ProviderSettingsEntry = {
  id: 'local', kind: 'openai-compatible', label: 'Local model', model: 'test-model', baseUrl: 'http://127.0.0.1:1/v1',
}
const request: ChatMessage = { id: 'request', role: 'user', content: 'Plan a checkout form', timestamp: 1 }
const plan: ChatMessage = {
  id: 'plan', role: 'agent', content: '1. Add checkout fields.\n2. Validate and test.',
  timestamp: 2, runId: 'plan-run', root: 'C:/workspace/apps/web', runMode: 'plan', ok: true,
}
const conversation: Conversation = {
  id: 'checkout', title: 'Checkout', createdAt: 1, root: 'C:/workspace/apps/web', messages: [request, plan],
}

function mount(overrides: Partial<AppState> = {}) {
  const run = vi.fn(async (_task: Task, _options?: RunOptions): Promise<RunResult> => ({
    runId: 'new-run', ok: true, finalText: 'Completed.', iterations: 1, verify: [], events: [],
  }))
  const client = {
    transport: 'mock', ping: async () => ({ ok: true, version: 'test', transport: 'mock' }), run,
    subscribe: () => () => {},
  } as unknown as SketchClient
  function Probe() {
    const state = useAppState()
    return <output data-testid="review-target">{state.mode + ':' + (state.reviewRunId ?? '')}</output>
  }
  render(
    <SketchClientProvider client={client}>
      <AppStateProvider initial={{
        mode: 'agent', projectRoot: 'C:/workspace',
        providerSettingsPath: 'C:/test/providers.json', providers: [provider], selectedProvider: 'local', selectedModel: 'test-model',
        agentPrefs: { ...DEFAULT_AGENT_PREFS, mode: 'plan' },
        conversations: [conversation], activeConversationId: conversation.id, chatMessages: conversation.messages,
        ...overrides,
      }}>
        <AgentChat />
        <Probe />
      </AppStateProvider>
    </SketchClientProvider>,
  )
  return run
}

beforeEach(() => { localStorage.clear(); Element.prototype.scrollIntoView = vi.fn() })
afterEach(() => { cleanup(); localStorage.clear() })

describe('read-only plan handoff', () => {
  it('prepares an editable implementation request and waits for Send before execution', async () => {
    const run = mount()
    expect(screen.getByText('Sketch plan')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Agent mode and access: Plan' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Draft implementation' }))
    const input = screen.getByLabelText('Message the agent') as HTMLTextAreaElement
    await waitFor(() => expect(input.value).toContain('Implement the plan in the previous reply'))
    expect(screen.getByRole('button', { name: 'Agent mode and access: Allow commands' })).toBeDefined()
    expect(run).not.toHaveBeenCalled()
    expect(screen.getByText('Sketch plan')).toBeDefined()

    fireEvent.change(input, { target: { value: input.value + '\nKeep the existing payment API.' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    expect(run.mock.calls[0]![0].prompt).toContain('Keep the existing payment API.')
    expect(run.mock.calls[0]![1]).toMatchObject({ commands: 'ask', root: 'C:/workspace/apps/web' })
    expect(run.mock.calls[0]![1]?.readOnly).toBeUndefined()
    expect(run.mock.calls[0]![1]?.history).toEqual([
      { role: 'user', content: request.content }, { role: 'assistant', content: plan.content },
    ])
  })

  it('retries a plan read-only even when the current mode is Turbo', async () => {
    const run = mount({ agentPrefs: { ...DEFAULT_AGENT_PREFS, mode: 'auto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Retry this request' }))
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    expect(run.mock.calls[0]![1]).toMatchObject({ readOnly: true, autoIndex: false, rememberRun: false, root: 'C:/workspace/apps/web' })
    expect(run.mock.calls[0]![1]?.commands).toBeUndefined()
    expect(run.mock.calls[0]![0].prompt).toContain('Do not implement the plan or run commands.')
    expect(run.mock.calls[0]![0].prompt).toContain(request.content)
  })

  it.each([
    ['no open project', { projectRoot: null }],
    ['a different project', { projectRoot: 'C:/other' }],
    ['a failed plan', { chatMessages: [request, { ...plan, ok: false }] }],
    ['a normal agent reply', { chatMessages: [request, { ...plan, runMode: 'agent' as const }] }],
    ['a newer message after the plan', { chatMessages: [request, plan, { id: 'newer', role: 'user' as const, content: 'Wait for the API design.', timestamp: 3 }] }],
  ] satisfies Array<[string, Partial<AppState>]>)('does not offer an implementation handoff with %s', (_label, overrides) => {
    const run = mount(overrides)
    expect(screen.queryByRole('button', { name: 'Draft implementation' })).toBeNull()
    expect(run).not.toHaveBeenCalled()
  })

  it('opens the producing run in Code review without starting a model call', () => {
    const proposed: ChatMessage = {
      ...plan, id: 'proposal', runId: 'edit-run', runMode: 'agent', filesState: 'proposed',
      files: [{ path: 'src/Checkout.tsx', added: 8, removed: 1, created: false }],
    }
    const run = mount({ chatMessages: [request, proposed] })
    fireEvent.click(screen.getByRole('button', { name: /Proposed changes to 1 file/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Review hunk by hunk' }))
    expect(screen.getByTestId('review-target').textContent).toBe('ide:edit-run')
    expect(run).not.toHaveBeenCalled()
  })
})
