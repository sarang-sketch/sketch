import type { SketchEvent } from '../types.js'
import type { ProviderConfig } from '../types.js'

/** User-defined specialists; instructions are task context, never a permission grant. */
export interface TeamBotInput {
  id: string
  name: string
  role: string
  instructions: string
}

export interface TeamRunParams {
  root: string
  goal: string
  bots: TeamBotInput[]
  /** Choose before submitting so Stop works before the first event. */
  teamId?: string
  /** Run selected specialists as separate chats with no peer review or shared history. */
  isolated?: boolean
  /** Private transcript for each isolated bot. No bot receives another lane's history. */
  botHistories?: Record<string, Array<{ role: 'user' | 'assistant'; content: string }>>
  /** Optional per-bot providers and per-call credentials for isolated chats. */
  botProviders?: Record<string, ProviderConfig>
}

export interface TeamMessage {
  id: string
  from: string
  /** `team` for shared findings, the originating specialist id for a private reply. */
  to: string
  text: string
  round: 1 | 2
  runId: string
}

export interface TeamBotResult extends TeamBotInput {
  status: 'done' | 'failed' | 'cancelled'
  text: string
  runIds: string[]
}

export interface TeamRunResult {
  teamId: string
  root: string
  goal: string
  ok: boolean
  cancelled: boolean
  bots: TeamBotResult[]
  messages: TeamMessage[]
  /** A reviewable brief; no implementation starts as a side effect. */
  summary: string
  limits: { maxParallel: 2; rounds: 1 | 2; maxCalls: number; maxIterationsPerRun: number }
  /** Team events only; sub-run events remain in their own log slices. */
  events: SketchEvent[]
}
