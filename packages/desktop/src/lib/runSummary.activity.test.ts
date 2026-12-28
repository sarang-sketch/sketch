import { describe, expect, it } from 'vitest'
import type { SketchEvent } from './contracts'
import { changedFiles, currentActivity, filesForMessage, latestProgressUpdate, recordedFiles, stepsFor } from './runSummary'

let sequence = 0
const event = (kind: SketchEvent['kind'], payload: Record<string, unknown> = {}, runId = 'run'): SketchEvent => ({
  id: 'activity-' + ++sequence, ts: sequence * 100, kind, payload, runId,
})
const patch = (before: string, after: string) => '--- a/file\n+++ b/file\n@@ -1,1 +1,1 @@\n' +
  (before ? before.split('\n').map((line) => '-' + line).join('\n') + '\n' : '') +
  (after ? after.split('\n').map((line) => '+' + line).join('\n') + '\n' : '')
const proposal = (path: string, before = 'before', after = 'after', extra: Record<string, unknown> = {}) =>
  event('edit_proposed', { edits: [{ path, diff: patch(before, after), wholeFile: true, ...extra }] })

describe('real file outcomes in live and saved activity', () => {
  it('keeps an edit proposed until the engine confirms the write', () => {
    const proposed = proposal('src/app.ts')
    expect(changedFiles([proposed])[0]).toMatchObject({ path: 'src/app.ts', state: 'proposed' })
    expect(changedFiles([proposed, event('edit_accepted', { path: 'src/app.ts', created: false })])[0])
      .toMatchObject({ state: 'applied', added: 1, removed: 1, created: false })
  })

  it('does not list failed writes as changed files', () => {
    expect(changedFiles([proposal('refused.ts'), event('edit_rejected', { path: 'refused.ts', reason: 'write failed' })])).toEqual([])
    expect(changedFiles([event('edit_proposed', { edits: [{ path: 'no-patch.ts' }] })])).toEqual([])
  })

  it('preserves the successful version when a later edit to that file fails', () => {
    const files = changedFiles([
      proposal('app.ts', 'one\ntwo', 'one\nTWO'),
      event('edit_accepted', { path: 'app.ts', created: false }),
      proposal('app.ts', 'one\nTWO', 'one\nWRONG\nextra'),
      event('edit_rejected', { path: 'app.ts', reason: 'disk is read only' }),
    ])
    expect(files).toHaveLength(1)
    expect(files[0]).toMatchObject({ state: 'applied', added: 1, removed: 1 })
    expect(files[0]!.preview.some((line) => line?.text.includes('WRONG'))).toBe(false)
  })

  it('scopes reviewer verdicts to their exact proposal and run', () => {
    const first = proposal('app.ts', 'a', 'b')
    const second = proposal('app.ts', 'a', 'c')
    const unrelated = event('edit_rejected', { path: 'app.ts', proposalId: second.id }, 'other-run')
    const rejectSecond = event('edit_rejected', { path: 'app.ts', proposalId: second.id })
    const acceptFirst = event('edit_accepted', { path: './app.ts', proposalId: first.id })
    const [file] = changedFiles([first, second, unrelated, rejectSecond, acceptFirst])
    expect(file).toMatchObject({ state: 'applied', added: 1, removed: 1 })
    expect(file!.preview.some((line) => line?.kind === 'add' && line.text === 'b')).toBe(true)
    expect(file!.preview.some((line) => line?.kind === 'add' && line.text === 'c')).toBe(false)
  })

  it('uses actual existence rather than calling every empty file new', () => {
    const proposed = proposal('empty.ts', '', 'hello', { created: false })
    expect(changedFiles([proposed])[0]!.created).toBe(false)
    expect(changedFiles([proposed, event('edit_accepted', { path: 'empty.ts', created: false })])[0]!.created).toBe(false)
    expect(changedFiles([proposal('new.ts', '', 'hello', { created: true })])[0]!.created).toBe(true)
  })

  it('records confirmed writes even when their patch was unavailable, without inventing counts', () => {
    expect(changedFiles([event('edit_accepted', { path: 'written.ts', created: true })])).toEqual([{
      path: 'written.ts', created: true, added: 0, removed: 0, state: 'applied', countsKnown: false, preview: [],
    }])
  })

  it('shows every changed file without a list cap, and deduplicates redelivered events', () => {
    const events = Array.from({ length: 85 }, (_, index) => proposal('file-' + index + '.ts')).flatMap((proposed) => [
      proposed, proposed, event('edit_accepted', { path: (proposed.payload.edits as Array<{ path: string }>)[0]!.path }),
    ])
    const files = changedFiles(events)
    expect(files).toHaveLength(85)
    expect(files[84]!.path).toBe('file-84.ts')
  })

  it('keeps previews bounded and marks a shortened diff explicitly', () => {
    const after = Array.from({ length: 210 }, (_, index) => 'line ' + index).join('\n')
    const [file] = changedFiles([proposal('large.ts', '', after, { created: true })])
    expect(file).toMatchObject({ added: 210, removed: 0, previewTruncated: true })
    expect(file!.preview).toHaveLength(160)
  })

  it('persists file outcomes without copying source code into conversation storage', () => {
    const files = recordedFiles([proposal('file.ts', 'original source', 'new source'), event('edit_accepted', { path: 'file.ts' })])
    expect(files[0]).toMatchObject({ path: 'file.ts', state: 'applied', added: 1, removed: 1 })
    expect(JSON.stringify(files)).not.toContain('source')
    expect(files[0]).not.toHaveProperty('preview')
  })

  it('uses saved metadata after restart, and never resurrects a rejected proposal from it', () => {
    const proposed = proposal('file.ts')
    const message = { id: 'reply', role: 'agent' as const, content: '', timestamp: 1, runId: 'run', filesState: 'proposed' as const,
      files: [{ path: 'file.ts', added: 1, removed: 1, created: false }] }
    expect(filesForMessage(message, [])).toEqual(message.files)
    const rejected = [proposed, event('edit_rejected', { path: 'file.ts', proposalId: proposed.id })]
    expect(filesForMessage(message, rejected)).toEqual([])
    expect(filesForMessage({ ...message, filesState: 'rejected' }, rejected)).toEqual(message.files)
  })
})

describe('public progress and truthful lifecycle labels', () => {
  it('shows only deliberate public updates, not raw replies or provider reasoning', () => {
    const events = [
      event('think', { text: 'Checking the login flow before changing the session handler.', degraded: false }),
      event('llm_response', { reasoning_content: 'private provider data' }),
      event('think', { text: 'unparseable JSON response', degraded: true }),
    ]
    expect(latestProgressUpdate(events)).toBe('Checking the login flow before changing the session handler.')
    expect(latestProgressUpdate([events[1]!, events[2]!])).toBeNull()
  })

  it('resumes after an answer and stops showing a completed check as still running', () => {
    const ask = event('ask', { question: 'Which folder?' })
    expect(currentActivity([ask])).toBe('Waiting for your answer')
    expect(currentActivity([ask, event('ask_answered')])).toBe('Resuming…')
    expect(currentActivity([event('verify_started', { name: 'unit' }), event('verify_result', { name: 'unit', ok: true })]))
      .toBe('Reviewing check results…')
    expect(currentActivity([event('run_failed', { reason: 'aborted' })])).toBe('Stopped')
    expect(currentActivity([event('run_completed')])).toBe('Finished')
  })

  it('retains every live step while keeping persisted activity compact', () => {
    const events = Array.from({ length: 90 }, (_, index) => event('tool_called', {
      name: 'read_file', phase: 'result', detail: { path: 'src/file-' + index + '.ts' }, ok: true,
    }))
    expect(stepsFor(events)).toHaveLength(60)
    expect(stepsFor(events, Infinity)).toHaveLength(90)
    expect(stepsFor(events, Infinity)[0]!.text).toBe('Read src/file-0.ts')
  })
})
