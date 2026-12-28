import { afterEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { METHODS } from '../src/rpc/methods.js'
import { createMethodContext, EXCLUSIVE_METHODS } from '../src/rpc/server.js'
import { createEngineExtensionRegistry } from '../src/extensions/index.js'
import type { ChatAdapter, Message, ProviderConfig, SketchEvent } from '../src/types.js'
import type { TeamRunResult } from '../src/team/types.js'

const roots: string[] = []
afterEach(async () => { for (const root of roots.splice(0)) await rm(root, { force: true, recursive: true, maxRetries: 10, retryDelay: 50 }) })
async function tempRoot() { const root = await mkdtemp(join(tmpdir(), 'sketch-team-')); roots.push(root); return root }
const descriptor = { id: 'team-test', name: 'Team test', kind: 'openai-compatible' as const, defaultBaseUrl: '', needsKey: false, serverless: false }
const provider = { id: descriptor.id, kind: descriptor.kind, baseUrl: '', model: 'team-test' }
const bots = ['frontend', 'backend', 'database', 'pipelines'].map((id) => ({ id, name: id, role: id, instructions: 'Inspect the contracts and coordinate.' }))
const done = (text: string) => JSON.stringify({ action: 'done', text })
function context(root: string, factory: (config: ProviderConfig) => ChatAdapter, events: SketchEvent[] = []) {
  return createMethodContext('team-test', { writeFrame: (frame) => { if ('kind' in frame && frame.kind === 'event') events.push(frame.event) }, writeErr: () => {}, env: {}, cwd: () => root, secrets: new Set(),
    extensions: createEngineExtensionRegistry({ providers: [{ descriptor, factory }] }),
  })
}

describe('team-run', () => {
  it('runs one specialist as a private one-round chat with no peer discussion', async () => {
    const root = await tempRoot()
    const seen: Message[][] = []
    const ctx = context(root, () => ({ id: descriptor.id, model: 'team-test', chat: async (messages) => {
      seen.push(messages.map((message) => ({ ...message })))
      return { text: done('Use an accessible form and name the assumptions to verify.'), usage: { in: 10, out: 10 } }
    } }))
    const result = await METHODS['team-run']!({ root, goal: 'Improve the checkout screen', bots: [bots[0]], provider, teamId: 'private-frontend' }, ctx) as TeamRunResult
    const prompts = seen.flatMap((turn) => turn.filter((message) => message.role === 'user').map((message) => message.content))
    expect(result.ok).toBe(true)
    expect(result.limits.rounds).toBe(1)
    expect(result.bots[0]?.runIds).toHaveLength(1)
    expect(result.messages).toHaveLength(1)
    expect(prompts.join('\n')).toContain('This chat is independent.')
    expect(prompts.join('\n')).not.toContain('<team-discussion>')
    expect(prompts.join('\n')).not.toContain('handoff addressed to the other specialists')
  })

  it('uses real project tools, runs at most two specialists together, and exchanges every first-round answer', async () => {
    const root = await tempRoot()
    await writeFile(join(root, 'contract.txt'), 'The API returns customer_id, never email.')
    const events: SketchEvent[] = []
    const seen: Message[][] = []
    let active = 0
    let maxActive = 0
    const ctx = context(root, () => {
      let turn = 0
      return { id: descriptor.id, model: 'team-test', chat: async (messages) => {
        seen.push(messages.map((message) => ({ ...message })))
        active++; maxActive = Math.max(active, maxActive)
        await new Promise((resolve) => setTimeout(resolve, 10))
        active--
        if (turn++ === 0) return { text: JSON.stringify({ action: 'tool', name: 'read_file', args: { path: 'contract.txt' } }), usage: { in: 10, out: 10 } }
        const prompt = messages.find((message) => message.role === 'user')?.content ?? ''
        const name = /You are (.*), the /.exec(prompt)?.[1] ?? 'unknown'
        return { text: done(name + ' findings: use customer_id; handoff to peers.'), usage: { in: 10, out: 10 } }
      } }
    }, events)
    const result = await METHODS['team-run']!({ root, goal: 'Build customer management', bots, provider, teamId: 'team-contracts' }, ctx) as TeamRunResult
    expect(result.ok).toBe(true)
    expect(result.cancelled).toBe(false)
    expect(maxActive).toBe(2)
    expect(result.messages).toHaveLength(8)
    expect(result.bots.every((bot) => bot.runIds.length === 2 && bot.status === 'done')).toBe(true)
    const discussions = seen.filter((messages) => messages.some((message) => message.content.includes('<team-discussion>')))
    expect(discussions.length).toBe(8)
    for (const messages of discussions) {
      const prompt = messages.find((message) => message.role === 'user')!.content
      for (const bot of bots) expect(prompt).toContain(bot.name + ' findings: use customer_id')
    }
    expect(seen.some((messages) => messages.some((message) => message.content.includes('The API returns customer_id')))).toBe(true)
    expect(events.some((event) => event.kind === 'tool_called')).toBe(true)
    expect(events.filter((event) => event.kind === 'team_message')).toHaveLength(8)
    expect(events.filter((event) => event.kind === 'team_status' && event.payload['botId'] === 'frontend').map((event) => event.payload['status'])).toEqual(['queued', 'working', 'done', 'discussing', 'done'])
    expect(result.summary).toContain('No implementation or verification commands were executed')
    expect(result.limits).toEqual({ maxParallel: 2, rounds: 2, maxCalls: 24, maxIterationsPerRun: 3 })
    expect((await METHODS.cancel!({ runId: result.teamId }, ctx) as { cancelled: boolean }).cancelled).toBe(false)
    expect(EXCLUSIVE_METHODS.has('team-run')).toBe(false)
  })

  it('isolates lane histories, provider credentials and private project records', async () => {
    const root = await tempRoot()
    await mkdir(join(root, '.sketch', 'events'), { recursive: true })
    await writeFile(join(root, '.sketch', 'events', 'saved-reply.txt'), 'a previous chat that must stay private')
    await writeFile(join(root, 'contract.ts'), 'export const version = 2')
    const observed = new Map<string, { transcript: string; key?: string }>()
    const ctx = context(root, (config) => {
      let turn = 0
      return { id: descriptor.id, model: config.model, chat: async (messages) => {
        const transcript = messages.map((message) => message.content).join('\n')
        observed.set(config.model, { transcript, key: config.apiKey })
        const path = turn++ === 0 ? '.sketch/events/saved-reply.txt' : 'contract.ts'
        if (turn <= 2) return { text: JSON.stringify({ action: 'tool', name: 'read_file', args: { path } }) }
        return { text: done(config.model + ' finished'), usage: { in: 10, out: 10 } }
      } }
    })
    const result = await METHODS['team-run']!({
      root, goal: 'Review the new public contract', bots: bots.slice(0, 2), isolated: true, maxIterations: 3,
      budget: { maxCalls: 6, onBreach: 'stop' },
      botHistories: {
        frontend: [{ role: 'user', content: 'frontend prior turn only' }],
        backend: [{ role: 'assistant', content: 'backend prior turn only' }],
      },
      botProviders: {
        frontend: { ...provider, model: 'fe-model', apiKey: 'frontend-fixture-key' },
        backend: { ...provider, model: 'be-model', apiKey: 'backend-fixture-key' },
      },
    }, ctx) as TeamRunResult
    expect(result.ok).toBe(true)
    expect(result.limits).toMatchObject({ maxCalls: 6, rounds: 1, maxIterationsPerRun: 3 })
    expect(result.summary).toBe('')
    expect(result.messages).toHaveLength(2)
    expect(result.messages.every((message) => message.from === message.to)).toBe(true)
    expect(JSON.stringify(result)).not.toContain('fixture-key')
    expect(observed.get('fe-model')?.key).toBe('frontend-fixture-key')
    expect(observed.get('be-model')?.key).toBe('backend-fixture-key')
    expect(observed.get('fe-model')?.transcript).toContain('frontend prior turn only')
    expect(observed.get('fe-model')?.transcript).not.toContain('backend prior turn only')
    expect(observed.get('be-model')?.transcript).toContain('backend prior turn only')
    expect(observed.get('be-model')?.transcript).not.toContain('frontend prior turn only')
    for (const { transcript } of observed.values()) {
      expect(transcript).toContain('export const version = 2')
      expect(transcript).not.toContain('a previous chat that must stay private')
      expect(transcript).not.toContain('<team-discussion>')
    }
  })

  it('cannot be turned into a write or command run by caller options or malicious model actions', async () => {
    const root = await tempRoot()
    await writeFile(join(root, 'untouched.txt'), 'original')
    const actions = [
      JSON.stringify({ action: 'plan', artifacts: { prd: '# Write unsafe files' } }),
      JSON.stringify({ action: 'verify' }),
      JSON.stringify({ action: 'edit', edits: [{ path: 'untouched.txt', search: 'original', replace: 'changed' }] }),
      done('The access boundary was retained.'),
    ]
    const events: SketchEvent[] = []
    const ctx = context(root, () => { let turn = 0; return { id: descriptor.id, model: 'team-test', chat: async () => ({ text: actions[turn++] ?? done('done'), usage: { in: 10, out: 10 } }) } }, events)
    const result = await METHODS['team-run']!({ root, goal: 'Review', bots: bots.slice(0, 1), provider,
      maxIterations: 4, commands: 'auto', readOnly: false, autoIndex: true, rememberRun: true, verifyPolicy: true,
    }, ctx) as TeamRunResult
    expect(result.ok).toBe(true)
    expect(await readFile(join(root, 'untouched.txt'), 'utf8')).toBe('original')
    expect(events.some((event) => ['plan_written', 'verify_started', 'edit_accepted', 'repo_indexed', 'memory_superseded'].includes(event.kind))).toBe(false)
    expect(await readdir(join(root, '.sketch'))).not.toContain('plan')
    expect(await readdir(join(root, '.sketch'))).not.toContain('snapshots')
  })

  it('stops active provider calls and never starts queued specialists after cancel', async () => {
    const root = await tempRoot()
    const events: SketchEvent[] = []
    let started = 0
    let signalStarted!: () => void
    const twoStarted = new Promise<void>((resolve) => { signalStarted = resolve })
    const ctx = context(root, () => ({ id: descriptor.id, model: 'team-test', chat: async (_messages, options) => {
      started++
      if (started === 2) signalStarted()
      await new Promise<void>((_resolve, reject) => {
        const abort = () => reject(new Error('stopped'))
        if (options?.signal?.aborted) abort()
        else options?.signal?.addEventListener('abort', abort, { once: true })
      })
      return { text: done('unreachable') }
    } }), events)
    const running = METHODS['team-run']!({ root, goal: 'Review contracts', bots, provider, teamId: 'stop-team' }, ctx)
    await twoStarted
    expect(await METHODS.cancel!({ runId: 'stop-team' }, ctx)).toMatchObject({ cancelled: true })
    const result = await running as TeamRunResult
    expect(started).toBe(2)
    expect(result.cancelled).toBe(true)
    expect(result.ok).toBe(false)
    expect(result.bots.every((bot) => bot.status === 'cancelled')).toBe(true)
    expect(events.some((event) => event.runId === 'stop-team' && event.kind === 'team_status' && event.payload['status'] === 'cancelled')).toBe(true)
    expect(await METHODS.cancel!({ runId: 'stop-team' }, ctx)).toMatchObject({ cancelled: false })
  })

  it('preserves failures and continues other specialists without labeling the whole team successful', async () => {
    const root = await tempRoot()
    const ctx = context(root, () => ({ id: descriptor.id, model: 'team-test', chat: async (messages) => {
      if (messages.some((message) => message.content.includes('You are database,'))) throw new Error('provider unavailable for database')
      return { text: done('Other specialist findings') }
    } }))
    const result = await METHODS['team-run']!({ root, goal: 'Review', bots, provider }, ctx) as TeamRunResult
    expect(result.ok).toBe(false)
    expect(result.bots.find((bot) => bot.id === 'database')?.status).toBe('failed')
    expect(result.bots.filter((bot) => bot.status === 'done')).toHaveLength(3)
    expect(result.messages).toHaveLength(7)
  })

  it.each([
    { bots: [] }, { bots: [...bots, bots[0]] }, { bots: [bots[0], bots[0]] },
    { bots: [{ ...bots[0], id: '../outside' }] }, { bots: [{ ...bots[0], instructions: 3 }] },
    { maxIterations: 0 }, { maxIterations: 7 }, { maxIterations: 1.2 },
    { budget: { maxCalls: 3, onBreach: 'stop' } }, { contextBudgetTokens: 20_000 },
    { teamId: '../../escape' }, { goal: ' ' },
    { isolated: true, history: [{ role: 'user', content: 'shared context' }] },
    { isolated: true, botHistories: { unrelated: [] } },
  ])('rejects malformed team input before contacting a model: %j', async (bad) => {
    const root = await tempRoot()
    let called = false
    const ctx = context(root, () => ({ id: descriptor.id, model: 'team-test', chat: async () => { called = true; return { text: done('never') } } }))
    await expect(METHODS['team-run']!({ root, goal: 'Review', bots, provider, ...bad }, ctx)).rejects.toMatchObject({ name: 'InvalidParamsError' })
    expect(called).toBe(false)
  })
})
