import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { SketchClient } from './client'
import type { SketchEvent } from './contracts'
import { SketchClientProvider, useOptionalEventPublisher, useOptionalEventRecovery, useSketchEvents } from './ClientProvider'

const event = (id: string, kind: SketchEvent['kind'], ts: number, runId = 'run'): SketchEvent => ({ id, kind, ts, runId, payload: {} })
afterEach(() => cleanup())

function mount() {
  let emit: (event: SketchEvent) => void = () => {}
  let recover: (events: readonly SketchEvent[]) => void = () => {}
  let publish: (event: SketchEvent) => void = () => {}
  let observed: SketchEvent[] = []
  const client = {
    transport: 'mock', ping: async () => ({ ok: true, version: 'test', transport: 'mock' }),
    subscribe: (handler: (event: SketchEvent) => void) => { emit = handler; return () => {} },
  } as unknown as SketchClient
  function Probe() { observed = useSketchEvents(); recover = useOptionalEventRecovery(); publish = useOptionalEventPublisher(); return null }
  render(<SketchClientProvider client={client}><Probe /></SketchClientProvider>)
  return {
    emit: (item: SketchEvent) => act(() => emit(item)),
    publish: (item: SketchEvent) => act(() => publish(item)),
    recover: (items: SketchEvent[]) => act(() => recover(items)),
    events: () => observed,
  }
}

describe('recovering an interrupted event stream', () => {
  it('inserts a missing proposal before an acceptance, even at the same timestamp', () => {
    const h = mount()
    const start = event('start', 'run_started', 1)
    const proposal = event('proposal', 'edit_proposed', 2)
    const acceptance = event('acceptance', 'edit_accepted', 2)
    h.emit(start)
    h.emit(acceptance)
    h.recover([start, proposal, acceptance])
    expect(h.events().map((item) => item.id)).toEqual(['start', 'proposal', 'acceptance'])
    h.emit(proposal)
    h.recover([start, proposal, acceptance])
    expect(h.events()).toHaveLength(3)
  })

  it('retains local review decisions and unrelated runs when recovering older engine events', () => {
    const h = mount()
    const start = event('start', 'run_started', 1)
    const other = event('other', 'run_started', 2, 'other')
    const proposed = event('proposal', 'edit_proposed', 3)
    const completed = event('done', 'run_completed', 4)
    const review = event('review', 'edit_accepted', 5)
    h.emit(start); h.emit(other); h.emit(completed); h.publish(review)
    h.recover([start, proposed, completed])
    expect(h.events().filter((item) => item.runId === 'run').map((item) => item.id)).toEqual(['start', 'proposal', 'done', 'review'])
    expect(h.events().filter((item) => item.runId === 'other')).toEqual([other])
  })

  it('keeps observed predecessors when a recovery response contains only a suffix', () => {
    const h = mount()
    const start = event('start', 'run_started', 1)
    const complete = event('complete', 'run_completed', 2)
    h.emit(start)
    h.recover([complete])
    expect(h.events().map((item) => item.id)).toEqual(['start', 'complete'])
  })
})
