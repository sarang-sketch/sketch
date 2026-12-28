import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { MemoryEventStore } from '../src/events/index.js'
import { runTask } from '../src/loop/agent.js'
import { DiskFileWriter } from '../src/orchestrator/file-writer.js'
import { PlanWriter } from '../src/plan/index.js'
import { FakeChatAdapter } from '../src/providers/fake.js'

it('records actual file creation and deliberate public progress for the live file inspector', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sketch-progress-'))
  try {
    await writeFile(join(root, 'existing-empty.ts'), '')
    const events = new MemoryEventStore({ secrets: [] })
    const update = 'Updating the helper and its usage note, then checking the result.'
    const adapter = new FakeChatAdapter({ script: [
      JSON.stringify({ action: 'plan', artifacts: { prd: 'Update the helper and usage note.' } }),
      JSON.stringify({ action: 'think', text: update }),
      JSON.stringify({ action: 'edit', edits: [
        { path: 'existing-empty.ts', search: '', replace: 'export const ready = true\n' },
        { path: 'new-note.md', search: '', replace: '# Ready\n' },
      ] }),
      JSON.stringify({ action: 'done', text: 'Updated both files.' }),
    ] })
    const result = await runTask({ id: 'task', prompt: 'Update the helper.', verify: [] }, {
      adapter, root, events, files: new DiskFileWriter(),
      plan: new PlanWriter({ baseDir: root, events }), maxIterations: 6,
    })
    expect(result.ok).toBe(true)
    const proposed = result.events.find((event) => event.kind === 'edit_proposed')!
    expect(proposed.payload.edits).toEqual([
      expect.objectContaining({ path: 'existing-empty.ts', created: false, diff: expect.any(String) }),
      expect.objectContaining({ path: 'new-note.md', created: true, diff: expect.any(String) }),
    ])
    expect(result.events.find((event) => event.kind === 'think')?.payload).toMatchObject({ text: update, degraded: false })
    expect(await readFile(join(root, 'existing-empty.ts'), 'utf8')).toBe('export const ready = true\n')
    expect(await readFile(join(root, 'new-note.md'), 'utf8')).toBe('# Ready\n')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
