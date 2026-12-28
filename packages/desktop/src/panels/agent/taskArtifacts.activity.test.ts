import { describe, expect, it } from 'vitest'
import type { ChatMessage, Conversation } from '../../state/AppState'
import { artifactsFrom, latestArtifactsFrom, runFilePath } from './taskArtifacts'

const conversation: Conversation = { id: 'task', title: 'Update app', root: 'C:/project', createdAt: 1, messages: [] }
const reply = (id: string, path: string, root = 'C:/project', timestamp = 1): ChatMessage => ({
  id, role: 'agent', content: '', timestamp, root, runId: 'run-' + id,
  files: [{ path, added: timestamp, removed: 0, created: false, state: 'applied' }],
})

describe('all files in a Cowork task', () => {
  it('keeps the latest change to a repeated Windows path without conflating nested projects', () => {
    const old = reply('old', 'src/app.ts', 'C:/project', 1)
    const latest = reply('new', 'SRC/APP.ts', 'c:/PROJECT', 2)
    const nested = reply('nested', 'src/app.ts', 'C:/project/other', 3)
    const files = latestArtifactsFrom([old, latest, nested], conversation)
    expect(files).toHaveLength(2)
    expect(files.map((file) => file.runId)).toEqual(['run-nested', 'run-new'])
    expect(files[1]).toMatchObject({ path: 'SRC/APP.ts', added: 2 })
  })

  it('preserves applied and proposed outcomes within a mixed run', () => {
    const message = reply('mixed', 'applied.ts')
    message.filesState = 'proposed'
    message.files!.push({ path: 'pending.ts', added: 1, removed: 0, created: false, state: 'proposed' })
    expect(artifactsFrom(message, conversation).map((file) => file.state)).toEqual(['applied', 'proposed'])
    expect(artifactsFrom({ ...message, filesState: 'undone' }, conversation).map((file) => file.state)).toEqual(['undone', 'undone'])
  })

  it('refuses cross-project live file links even when a traversal stays inside the parent workspace', () => {
    expect(runFilePath('C:/workspace', 'C:/workspace/app', 'src/main.ts')).toBe('C:/workspace/app/src/main.ts')
    expect(runFilePath('C:/workspace', 'C:/workspace/app', '../other/main.ts')).toBeNull()
    expect(runFilePath('C:/workspace', 'D:/other', 'main.ts')).toBeNull()
    expect(runFilePath(null, 'C:/workspace', 'main.ts')).toBeNull()
  })
})
