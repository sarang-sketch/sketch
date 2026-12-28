import { canonicalPath, isWithinRoot } from '../../../editor/paths'
import { scrubSecrets } from '../../../state/AppState'

export interface BotProfile {
  id: string
  name: string
  role: string
  instructions: string
  /** Optional provider override used by this specialist's isolated chat. */
  providerId?: string
  model?: string
}

export const BOT_PROFILES_KEY = 'sketch.bots.profiles.v1'
export const BOT_SESSIONS_KEY = 'sketch.bots.sessions.v1'
export const BOT_HISTORY_CLEARED = 'sketch:bot-history-cleared'
export const MAX_BOT_PROFILES = 12
export const MAX_BOT_SESSIONS = 12
export const MAX_BOT_INSTRUCTIONS = 6_000
const MAX_SAVED_TURNS = 20
const MAX_HISTORY_CHARS = 48_000

export const DEFAULT_BOTS: readonly BotProfile[] = [
  { id: 'frontend', name: 'Frontend', role: 'Interface engineer', instructions: 'Inspect the current frontend and this chat’s request. Propose an accessible, responsive interface that follows the project\'s existing design system. Identify exact components, loading states, keyboard interactions, tests, and integration contracts. State API or data assumptions for a human to verify.' },
  { id: 'backend', name: 'Backend', role: 'Service engineer', instructions: 'Inspect the current services and this chat’s request. Propose server changes with explicit API request and response contracts, validation, authentication, error handling, and tests. State data assumptions for a human to verify.' },
  { id: 'database', name: 'Database', role: 'Data engineer', instructions: 'Inspect the project\'s actual persistence layer and this chat’s request. Propose schemas, safe migration steps, indexes, access rules, and meaningful data tests. Identify rollback and compatibility concerns. Do not run migrations or modify data.' },
  { id: 'pipelines', name: 'Pipelines', role: 'Integration engineer', instructions: 'Inspect the project\'s build, checks, environment setup and service connections for this request. Propose an end-to-end verification sequence and identify missing configuration by name only. Never include credential values. Do not deploy or run commands.' },
]

export const BOT_TEMPLATES: readonly Omit<BotProfile, 'id'>[] = [
  { name: 'Muse', role: 'Product sounding board', instructions: 'Use the codebase to understand the existing product. Offer two or three concrete ways to improve the requested workflow, show their tradeoffs, and recommend the smallest useful experiment. Describe accessibility and how to tell if the change helps.' },
  { name: 'Reviewer', role: 'Code reviewer', instructions: 'Review the affected code for correctness, regressions, accessibility when relevant, and missing tests. Report actionable findings with project paths, impact and verification steps. Keep facts and assumptions separate.' },
  { name: 'Release coach', role: 'Release reviewer', instructions: 'Read the build, release and migration files. Prepare a checklist for verification, rollout and rollback. Identify manual checks and required configuration without exposing credential values.' },
]

const clean = (value: unknown, limit: number): string => typeof value === 'string' ? scrubSecrets(value).slice(0, limit) : ''
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Untrusted local storage may contain an older shape or an interrupted write. */
export function normalizeProfiles(value: unknown): BotProfile[] {
  const profiles = new Map(DEFAULT_BOTS.map((bot) => [bot.id, { ...bot }]))
  if (Array.isArray(value)) for (const entry of value.slice(0, MAX_BOT_PROFILES)) {
    if (!object(entry)) continue
    const id = clean(entry.id, 64)
    const name = clean(entry.name, 40).trim()
    const role = clean(entry.role, 80).trim()
    const instructions = clean(entry.instructions, MAX_BOT_INSTRUCTIONS).trim()
    if (id === 'team' || !/^[a-zA-Z0-9_-]{1,40}$/.test(id) || !name || !role || !instructions) continue
    const providerId = clean(entry.providerId, 80).trim()
    const model = clean(entry.model, 200).trim()
    profiles.set(id, { id, name, role, instructions, ...(providerId ? { providerId, ...(model ? { model } : {}) } : {}) })
  }
  return [...profiles.values()].slice(0, MAX_BOT_PROFILES)
}

export interface SavedBotOutput {
  id: string
  name: string
  role: string
  status: 'done' | 'failed' | 'cancelled'
  text: string
}
export interface SavedTeamMessage {
  id: string
  from: string
  to: string
  text: string
  round: number
}
export interface SavedBotSession {
  id: string
  root: string
  goal: string
  createdAt: string
  summary: string
  ok: boolean
  cancelled: boolean
  bots: SavedBotOutput[]
  messages: SavedTeamMessage[]
  /** Persistent specialist chat. Each lane stores its own transcript. */
  kind?: 'team' | 'swarm'
  laneId?: string
  swarmId?: string
  history?: Array<{ role: 'user' | 'assistant'; content: string }>
}

export function normalizeSessions(value: unknown): SavedBotSession[] {
  if (!Array.isArray(value)) return []
  const sessions: SavedBotSession[] = []
  const seen = new Set<string>()
  for (const entry of value.slice(0, MAX_BOT_SESSIONS)) {
    if (!object(entry)) continue
    const id = clean(entry.id, 100)
    const root = clean(entry.root, 2_048)
    const goal = clean(entry.goal, 8_000)
    const createdAt = clean(entry.createdAt, 40)
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || seen.has(id) || !root || !goal.trim() || !Number.isFinite(Date.parse(createdAt))) continue
    const bots: SavedBotOutput[] = []
    if (Array.isArray(entry.bots)) for (const item of entry.bots.slice(0, 4)) {
      if (!object(item) || !['done', 'failed', 'cancelled'].includes(String(item.status))) continue
      const botId = clean(item.id, 64)
      const name = clean(item.name, 40)
      if (!botId || !name) continue
      bots.push({ id: botId, name, role: clean(item.role, 80), status: item.status as SavedBotOutput['status'], text: clean(item.text, 24_000) })
    }
    const messages: SavedTeamMessage[] = []
    if (Array.isArray(entry.messages)) for (const item of entry.messages.slice(-12)) {
      if (!object(item)) continue
      messages.push({ id: clean(item.id, 140), from: clean(item.from, 64), to: clean(item.to, 64), text: clean(item.text, 24_000), round: item.round === 2 ? 2 : 1 })
    }
    const kind = entry.kind === 'swarm' ? 'swarm' : 'team'
    const laneId = clean(entry.laneId, 64)
    const swarmId = clean(entry.swarmId, 100)
    if (kind === 'swarm' && (!/^[a-zA-Z0-9_-]{1,40}$/.test(laneId) || !swarmId || id !== `${swarmId}-${laneId}` || bots.length !== 1 || bots[0]?.id !== laneId)) continue
    const history: Array<{ role: 'user' | 'assistant'; content: string }> = []
    let remaining = MAX_HISTORY_CHARS
    if (kind === 'swarm' && Array.isArray(entry.history)) for (const turn of entry.history.slice(-MAX_SAVED_TURNS).reverse()) {
      if (!object(turn) || (turn.role !== 'user' && turn.role !== 'assistant') || remaining <= 0) continue
      const content = clean(turn.content, Math.min(remaining, 12_000))
      if (!content.trim()) continue
      history.unshift({ role: turn.role, content })
      remaining -= content.length
    }
    seen.add(id)
    sessions.push({ id, root: canonicalPath(root), goal, createdAt, bots, messages: kind === 'swarm' ? messages.filter((message) => message.from === laneId) : messages, summary: clean(entry.summary, 32_000), ok: entry.ok === true, cancelled: entry.cancelled === true,
      kind, ...(laneId ? { laneId } : {}), ...(swarmId ? { swarmId } : {}), ...(history.length ? { history } : {}) })
  }
  return sessions
}

export function sameWorkspace(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && isWithinRoot(a, b) && isWithinRoot(b, a)
}

export function teamHistory(session: SavedBotSession | null): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (!session || session.kind === 'swarm') return []
  return [
    { role: 'user', content: session.goal.slice(0, 8_000) },
    { role: 'assistant', content: [session.summary, ...session.bots.map((bot) => bot.name + ':\n' + bot.text)].join('\n\n').slice(0, 24_000) },
  ]
}

/** History from exactly one specialist chat; peer and team transcripts are excluded. */
export function botThreadHistory(session: SavedBotSession | null): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (!session || session.kind !== 'swarm' || !Array.isArray(session.history)) return []
  return session.history.slice(-12).map((turn) => ({ role: turn.role, content: turn.content.slice(0, 24_000) }))
}

export function implementationBrief(session: SavedBotSession): string {
  const goal = session.kind === 'swarm' ? session.history?.slice().reverse().find((turn) => turn.role === 'user')?.content ?? session.goal : session.goal
  const findings = session.kind === 'swarm' ? [] : [session.summary]
  return [
    'Implement the plan below. Inspect the current files first, preserve unrelated changes, and verify the result.',
    'Goal\n' + goal,
    ...findings,
    ...session.bots.map((bot) => bot.name + ' (' + bot.status + '):\n' + bot.text),
  ].join('\n\n').slice(0, 60_000)
}
