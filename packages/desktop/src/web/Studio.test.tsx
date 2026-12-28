import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConfirmProvider } from '../components/ConfirmDialog'
import { AppStateProvider, DEFAULT_EDITOR_SETTINGS } from '../state/AppState'
import { PREVIOUS, readDraft } from './draft'
import { blank, initialProject, snapshot, STORE } from './project'
import { sourceArchive } from './archive'
import { Studio } from './Studio'

vi.mock('../editor/CodeEditor', () => ({ CodeEditor: () => null }))

function open() {
  const initial = readDraft()
  render(<AppStateProvider initial={initialProject(initial.project)}>
    <ConfirmProvider><Studio initial={initial} /></ConfirmProvider>
  </AppStateProvider>)
}

function command(label: string) {
  fireEvent.click(screen.getByLabelText('Search files and commands'))
  fireEvent.click(screen.getByText(label))
}

const current = snapshot({ ...blank, 'notes.md': 'save me' }, 'notes.md', DEFAULT_EDITOR_SETTINGS, false)
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

it('opens the source of a runtime error and ignores locations outside the current project', async () => {
  localStorage.setItem(STORE, current)
  open()
  fireEvent.click(screen.getByText('Run'))
  const frame = await screen.findByTitle('Project output') as HTMLIFrameElement
  function report(name: string) {
    fireEvent(window, new MessageEvent('message', {
      origin: 'null', source: frame.contentWindow,
      data: { kind: 'sketch-output', level: 'error', text: 'Missing value', location: { name, line: 1, column: 4 } },
    }))
  }
  report('../outside.js')
  expect(screen.queryByTitle('Open source location')).toBeNull()
  report('main.js')
  fireEvent.click(screen.getByText('main.js:1'))
  fireEvent(window, new Event('pagehide'))
  expect(readDraft().project?.active).toBe('main.js')
})

describe('browser draft recovery', () => {
  it('imports source ZIPs only after confirmation, with execution paused and the old draft recoverable', async () => {
    localStorage.setItem(STORE, current)
    open()
    const files = { ...blank, 'main.js': 'console.log("imported")', 'more.txt': 'hello' }
    const bytes = sourceArchive(files)
    const zip = { name: 'example.ZIP', size: bytes.length, arrayBuffer: async () => bytes.buffer }
    fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [zip] } })
    const confirm = await screen.findByText('Import')
    expect(localStorage.getItem(STORE)).toBe(current)
    fireEvent.click(confirm)
    await screen.findByText('Project loaded. Choose Run to start the preview.')
    expect(screen.queryByTitle('Project output')).toBeNull()
    fireEvent(window, new Event('pagehide'))
    expect(readDraft().project?.files).toEqual(files)
    expect(readDraft().project?.live).toBe(false)
    expect(readDraft(PREVIOUS).project?.files['notes.md']).toBe('save me')
  })

  it('restores the previous project after reload without running its code', async () => {
    localStorage.setItem(STORE, current)
    open()
    command('Reset to Solar Drift')
    fireEvent.click(screen.getByText('Reset'))
    await screen.findByTitle('Project output')
    fireEvent(window, new Event('pagehide'))
    expect(readDraft().project?.files['landscape.js']).toBeTruthy()
    expect(readDraft(PREVIOUS).project?.files['notes.md']).toBe('save me')
    cleanup()
    open()
    command('Restore previous project: untitled')
    fireEvent.click(screen.getByText('Restore'))
    await screen.findByText('Project loaded. Choose Run to start the preview.')
    expect(screen.queryByTitle('Project output')).toBeNull()
    fireEvent(window, new Event('pagehide'))
    expect(readDraft().project).toMatchObject({ active: 'notes.md', live: false, files: { 'notes.md': 'save me' } })
    expect(readDraft(PREVIOUS).project?.files['landscape.js']).toBeTruthy()
    fireEvent.click(screen.getByText('Run'))
    expect(screen.getByTitle('Project output').getAttribute('srcdoc')).toContain('Hello, world!')
  })

  it('refuses a stale write on pagehide even before a storage event arrives', () => {
    localStorage.setItem(STORE, current)
    open()
    fireEvent.click(screen.getByLabelText('Create file'))
    fireEvent.change(screen.getByLabelText('File name'), { target: { value: 'extra.js' } })
    fireEvent.click(screen.getByText('Create file'))
    const newer = snapshot(blank, 'main.js', DEFAULT_EDITOR_SETTINGS)
    localStorage.setItem(STORE, newer)
    fireEvent(window, new Event('pagehide'))
    expect(screen.getByRole('alert').textContent).toContain('Another tab')
    expect(localStorage.getItem(STORE)).toBe(newer)
  })

  it('keeps unreadable data intact instead of autosaving the example over it', () => {
    localStorage.setItem(STORE, '{')
    open()
    fireEvent(window, new Event('pagehide'))
    expect(localStorage.getItem(STORE)).toBe('{')
    expect(screen.getByRole('alert').textContent).toContain('could not be read')
  })

  it('allows cancellation if the browser cannot save a recovery copy', async () => {
    localStorage.setItem(STORE, current)
    open()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    command('New blank project')
    fireEvent.click(screen.getByText('Create'))
    await screen.findByText('Continue without a backup?')
    fireEvent.click(screen.getByText('Cancel'))
    await waitFor(() => expect(screen.queryByText('Continue without a backup?')).toBeNull())
    expect(localStorage.getItem(STORE)).toBe(current)
    expect(screen.getByLabelText('Close notes.md')).toBeTruthy()
  })
})
