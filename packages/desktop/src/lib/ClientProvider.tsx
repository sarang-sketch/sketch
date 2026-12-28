// React access to the client seam.
//
// This provider owns the single `SketchClient` instance and the single
// subscription to its event stream. Components read the interface out of context
// and never learn which transport is live. Because the accumulated event log
// lives here, a panel that mounts mid-run still sees the whole run — which is
// what lets the Timeline reconstruct a run from events alone (Req 27.2).
//
// Validates: Requirements 13.1, 13.3, 13.6, 14.2

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { SketchEvent } from './contracts'
import type { PingResult, SketchClient } from './client'
import { createSketchClient } from './factory'

export interface EngineStatus {
  state: 'connecting' | 'ready' | 'error'
  ping: PingResult | null
  /** Populated only in the 'error' state. Named so a panel can say what failed. */
  error: string | null
}

interface ClientContextValue {
  client: SketchClient
  events: SketchEvent[]
  status: EngineStatus
  publish: (event: SketchEvent) => void
  recover: (events: readonly SketchEvent[]) => void
}

const ClientContext = createContext<ClientContextValue | null>(null)

export interface SketchClientProviderProps {
  children: ReactNode
  /** Injected in tests. Production passes nothing and the factory decides. */
  client?: SketchClient
}

export function SketchClientProvider({ children, client: injected }: SketchClientProviderProps) {
  // The factory is called exactly once per provider. No component may do this.
  const client = useMemo(() => injected ?? createSketchClient(), [injected])

  const [events, setEvents] = useState<SketchEvent[]>([])
  const [status, setStatus] = useState<EngineStatus>({
    state: 'connecting',
    ping: null,
    error: null,
  })

  // One subscription for the whole app. Appends in emission order; deduplicates
  // by event id so a transport that redelivers cannot double-render a run.
  const seen = useRef<Set<string>>(new Set())
  const append = useCallback((event: SketchEvent) => {
    if (seen.current.has(event.id)) return
    seen.current.add(event.id)
    setEvents((prev) => [...prev, event])
  }, [])

  // A final response can recover frames lost or delayed on the event transport.
  // Insert missing predecessors before their observed successors; appending them
  // would put an acceptance before its proposal and make a written file look pending.
  const recover = useCallback((recovered: readonly SketchEvent[]) => {
    if (recovered.length === 0) return
    const byRun = new Map<string, SketchEvent[]>()
    const indexes = new Map<string, Map<string, number>>()
    for (const event of recovered) {
      const run = byRun.get(event.runId) ?? []
      const order = indexes.get(event.runId) ?? new Map<string, number>()
      if (order.has(event.id)) continue
      order.set(event.id, run.length)
      run.push(event)
      byRun.set(event.runId, run)
      indexes.set(event.runId, order)
      seen.current.add(event.id)
    }
    setEvents((previous) => {
      const next: SketchEvent[] = []
      const cursors = new Map<string, number>()
      for (const observed of previous) {
        const run = byRun.get(observed.runId)
        if (run === undefined) { next.push(observed); continue }
        const at = indexes.get(observed.runId)!.get(observed.id)
        const cursor = cursors.get(observed.runId) ?? 0
        let through = at === undefined ? cursor : at + 1
        if (at === undefined) {
          while (through < run.length && run[through]!.ts < observed.ts) through++
        }
        if (through > cursor) next.push(...run.slice(cursor, through))
        cursors.set(observed.runId, Math.max(cursor, through))
        // UI-originated review decisions are not in the engine response; retain them.
        if (at === undefined) next.push(observed)
      }
      for (const [runId, run] of byRun) next.push(...run.slice(cursors.get(runId) ?? 0))
      return next
    })
  }, [])

  useEffect(() => {
    const unsubscribe = client.subscribe(append)
    return unsubscribe
  }, [client, append])

  // Startup liveness check (Req 13.6).
  useEffect(() => {
    let cancelled = false
    client
      .ping()
      .then((ping) => {
        if (cancelled) return
        setStatus({
          state: ping.ok ? 'ready' : 'error',
          ping,
          error: ping.ok ? null : `${ping.transport} transport reported not ok`,
        })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setStatus({
          state: 'error',
          ping: null,
          error: err instanceof Error ? err.message : String(err),
        })
      })
    return () => {
      cancelled = true
    }
  }, [client])

  const value = useMemo<ClientContextValue>(
    () => ({ client, events, status, publish: append, recover }),
    [client, events, status, append, recover],
  )

  return <ClientContext.Provider value={value}>{children}</ClientContext.Provider>
}

function useClientContext(): ClientContextValue {
  const ctx = useContext(ClientContext)
  if (!ctx) {
    throw new Error('useSketchClient must be used inside <SketchClientProvider>')
  }
  return ctx
}

/** The engine, as an interface. Never a concrete implementation. */
export function useSketchClient(): SketchClient {
  return useClientContext().client
}

/** Optional variant of useSketchClient that returns null if outside a provider. */
export function useOptionalSketchClient(): SketchClient | null {
  const ctx = useContext(ClientContext)
  return ctx?.client ?? null
}

/** Every event seen so far, in emission order. The Timeline's only input. */
export function useSketchEvents(): SketchEvent[] {
  return useClientContext().events
}

/**
 * Events when there is a provider, an empty log when there is not.
 *
 * For a component that WATCHES the stream rather than existing to render it — the
 * editor reconciling engine writes, for instance. Such a component is still usable
 * (and testable) in a tree with no engine attached; it simply has nothing to
 * reconcile. `useSketchEvents` keeps throwing, so a panel whose whole purpose is the
 * log still fails loudly when it is mounted wrong.
 */
const NO_EVENTS: SketchEvent[] = []
export function useOptionalSketchEvents(): SketchEvent[] {
  return useContext(ClientContext)?.events ?? NO_EVENTS
}

export function useEngineStatus(): EngineStatus {
  return useClientContext().status
}

/**
 * Append an event this window originated to the same log every panel reads.
 *
 * The review surface has to emit `edit_accepted` / `edit_rejected` when a reviewer
 * settles a hunk (Requirement 16.3), and those decisions are made HERE, not by the
 * engine: the user clicked, the file layer wrote, and the event describes what
 * actually happened. It goes through the same dedupe-and-append path a transport
 * event does, so the Timeline, the Git provider and the editor's reconciler all see
 * it exactly as they see the engine's own.
 *
 * WHAT THIS IS NOT: a way to fake engine activity. Every caller must have performed
 * the thing it reports. And the honest limit — the protocol has no "append to the
 * run log" method (packages/core/src/rpc/methods.ts), so a UI-originated event lives
 * in this window's log and does not reach the project's JSONL file. Persisting it
 * needs an engine method, which is an engine change.
 */
export function useEventPublisher(): (event: SketchEvent) => void {
  return useClientContext().publish
}

/** Publisher when there is a provider, a no-op when there is not. */
const NO_PUBLISH = (): void => {}
export function useOptionalEventPublisher(): (event: SketchEvent) => void {
  return useContext(ClientContext)?.publish ?? NO_PUBLISH
}

/** Restore the engine's authoritative event order after transport gaps. */
const NO_RECOVER = (_events: readonly SketchEvent[]): void => {}
export function useOptionalEventRecovery(): (events: readonly SketchEvent[]) => void {
  return useContext(ClientContext)?.recover ?? NO_RECOVER
}
