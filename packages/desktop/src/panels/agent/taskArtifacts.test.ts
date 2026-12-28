import { describe, expect, it } from 'vitest'
import type { ChatMessage, Conversation } from '../../state/AppState'
import { artifactPath, artifactsFrom, type TaskArtifact } from './taskArtifacts'

const reply: ChatMessage = {
  id: 'reply-1', role: 'agent', content: 'Implemented the screen.', timestamp: 123,
  runId: 'run-1', root: 'C:/workspace/apps/web', filesState: 'proposed',
  files: [{ path: 'src/App.tsx', added: 12, removed: 4, created: false }],
}
const conversation: Conversation = {
  id: 'conversation-1', title: 'Build checkout', root: 'C:/workspace', createdAt: 1, messages: [reply],
}
const artifact = (overrides: Partial<TaskArtifact> = {}): TaskArtifact => ({
  ...artifactsFrom(reply, conversation)[0]!, ...overrides,
})

describe('artifacts derived from saved runs', () => {
  it('retains the producing run and nested root instead of using the current conversation root', () => {
    const [item] = artifactsFrom(reply, conversation)
    expect(item).toMatchObject({
      id: 'reply-1:src/App.tsx', path: 'src/App.tsx', added: 12, removed: 4, created: false,
      root: 'C:/workspace/apps/web', runId: 'run-1', state: 'proposed', timestamp: 123,
      conversation: { id: 'conversation-1', title: 'Build checkout' },
    })
    expect(reply.files).toEqual([{ path: 'src/App.tsx', added: 12, removed: 4, created: false }])
  })

  it('makes old replies usable without inventing a run or workspace', () => {
    const old: ChatMessage = { id: 'old', role: 'agent', content: '', timestamp: 1, files: reply.files }
    expect(artifactsFrom(old, conversation)[0]).toMatchObject({ root: 'C:/workspace', runId: null, state: 'applied' })
    expect(artifactsFrom(old, null)[0]).toMatchObject({ root: null, runId: null, conversation: null })
    expect(artifactPath('C:/workspace', artifactsFrom(old, null)[0]!)).toBeNull()
  })

  it('does not treat user attachments, system notices, or text-only replies as output files', () => {
    expect(artifactsFrom({ ...reply, role: 'user' }, conversation)).toEqual([])
    expect(artifactsFrom({ ...reply, role: 'system' }, conversation)).toEqual([])
    expect(artifactsFrom({ ...reply, files: undefined }, conversation)).toEqual([])
  })

  it('keeps repeated edits to the same file distinct across runs', () => {
    const first = artifactsFrom(reply, conversation)[0]!
    const next = artifactsFrom({ ...reply, id: 'reply-2', runId: 'run-2', filesState: 'undone' }, conversation)[0]!
    expect(next.id).not.toBe(first.id)
    expect(next).toMatchObject({ path: first.path, runId: 'run-2', state: 'undone' })
  })
})

describe('workspace-safe artifact paths', () => {
  it('resolves relative paths against the original nested run folder', () => {
    expect(artifactPath('C:/workspace', artifact())).toBe('C:/workspace/apps/web/src/App.tsx')
    expect(artifactPath('C:/workspace', artifact({ path: './src/old/../App.tsx' }))).toBe('C:/workspace/apps/web/src/App.tsx')
  })

  it('accepts an absolute file only when it remains in the run root', () => {
    expect(artifactPath('C:/workspace', artifact({ path: 'C:/workspace/apps/web/src/App.tsx' }))).toBe('C:/workspace/apps/web/src/App.tsx')
    expect(artifactPath('C:/workspace', artifact({ path: 'C:/workspace/apps/api/server.ts' }))).toBeNull()
    expect(artifactPath('C:/workspace', artifact({ path: 'D:/private/secret.txt' }))).toBeNull()
  })

  it('refuses sibling, parent, prefix-collision and missing workspace roots', () => {
    for (const root of ['C:/elsewhere', 'C:/workspace-other', 'C:/', 'C:/work']) {
      expect(artifactPath('C:/workspace', artifact({ root })), root).toBeNull()
    }
    expect(artifactPath('C:/workspace/apps/web/src', artifact())).toBeNull()
    expect(artifactPath(null, artifact())).toBeNull()
    expect(artifactPath('C:/workspace', artifact({ root: null }))).toBeNull()
    expect(artifactPath('', artifact())).toBeNull()
  })

  it('rejects relative traversal even when the destination remains elsewhere in the workspace', () => {
    for (const path of ['../api/server.ts', '..\\api\\server.ts', '../../README.md', '../../../../private.txt']) {
      expect(artifactPath('C:/workspace', artifact({ path })), path).toBeNull()
    }
  })

  it('handles Windows drive, slash and case differences without rejecting the same workspace', () => {
    expect(artifactPath('c:\\WORKSPACE', artifact({ root: 'C:\\Workspace\\apps\\web', path: 'src\\App.tsx' }))).toBe('C:/Workspace/apps/web/src/App.tsx')
    expect(artifactPath('C:/workspace', artifact({ root: 'c:/WORKSPACE/apps/web', path: 'c:/workspace/APPS/WEB/src/App.tsx' }))).toBe('C:/workspace/APPS/WEB/src/App.tsx')
  })

  it('never treats the root directory itself as a file, regardless of spelling', () => {
    for (const root of ['C:/workspace', 'C:\\workspace', 'C:/workspace/', 'c:/WORKSPACE']) {
      for (const path of ['', '.', './src/..', 'C:/WORKSPACE']) {
        expect(artifactPath('C:/workspace', artifact({ root, path })), root + ' + ' + path).toBeNull()
      }
    }
  })

  it('keeps POSIX roots case sensitive', () => {
    expect(artifactPath('/workspace', artifact({ root: '/workspace/web', path: 'src/app.ts' }))).toBe('/workspace/web/src/app.ts')
    expect(artifactPath('/workspace', artifact({ root: '/Workspace/web', path: 'src/app.ts' }))).toBeNull()
  })
})
