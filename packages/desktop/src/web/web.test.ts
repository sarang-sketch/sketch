import { describe, expect, it } from 'vitest'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { readSourceArchive, sourceArchive } from './archive'
import { DEFAULT_EDITOR_SETTINGS } from '../state/AppState'
import { blank, findMatches, initialProject, projectName, readProject, ROOT, snapshot, sourceFiles, starter } from './project'
import { buildPage, readMessage } from './preview'

describe('browser project portability', () => {
  it('extracts as ordinary UTF-8 files with original references, newlines and unlinked files intact', () => {
    const files = { ...blank, 'main.js': 'console.log("🌊")\r\n', 'my notes.md': 'Δ', 'empty.css': '' }
    const unzipped = unzipSync(sourceArchive(files))
    expect(Object.fromEntries(Object.entries(unzipped).map(([name, bytes]) => [name, strFromU8(bytes)]))).toEqual(files)
  })
  it('does not create a ZIP that loses a file on a case-insensitive desktop', () => {
    expect(() => sourceArchive({ ...blank, 'Main.js': 'different' })).toThrow(/Main.js.*main.js/)
    expect(() => sourceArchive({ ...blank, 'AUX.notes.md': '' })).toThrow(/AUX.notes.md/)
  })
  it('reopens the entire exported project, including empty files, BOMs and CRLF', () => {
    const files = { ...starter, 'notes.md': '\uFEFF東京 🌅\r\n', 'empty.css': '' }
    expect(readSourceArchive(sourceArchive(files))).toEqual({ files, active: 'main.js' })
    expect(readSourceArchive(sourceArchive({ 'index.html': '' })).active).toBe('index.html')
  })
  it('refuses broken, ambiguous, nested or non-text sources without returning a partial project', () => {
    const page = { 'index.html': strToU8('<title>Test</title>') }
    expect(() => readSourceArchive(new Uint8Array(3))).toThrow(/ZIP/)
    expect(() => readSourceArchive(zipSync({ 'test.js': strToU8('') }))).toThrow(/index.html/)
    for (const name of ['../file.js', 'folder/file.js', 'INDEX.html', 'NUL.txt']) {
      expect(() => readSourceArchive(zipSync({ ...page, [name]: strToU8('') }))).toThrow(/Rename/)
    }
    expect(() => readSourceArchive(zipSync({ ...page, 'raw.bin': new Uint8Array([255]) }))).toThrow(/UTF-8/)
  })
  it('bounds ZIP entries and expanded bytes as well as decoded characters', () => {
    const page = { 'index.html': strToU8('') }
    const more = Object.fromEntries(Array.from({ length: 100 }, (_, n) => [n + '.txt', strToU8('')]))
    expect(() => readSourceArchive(zipSync({ ...page, ...more }))).toThrow(/100 text files/)
    const large = (size: number) => zipSync({ ...page, 'big.txt': new Uint8Array(size).fill(65) })
    expect(() => readSourceArchive(large(4_500_001))).toThrow(/Choose a ZIP/)
    expect(() => readSourceArchive(large(1_500_001))).toThrow(/1.5 million/)
  })
  it('restores a multi-file edit, active document, manual preview, and editor settings', () => {
    const edited = { ...starter, 'main.js': 'console.log("Δ")', 'notes.md': 'hello' }
    const json = snapshot(edited, 'notes.md', { ...DEFAULT_EDITOR_SETTINGS, fontSize: 19 }, false)
    const saved = readProject(json)
    const state = initialProject(saved)
    expect(saved.live).toBe(false)
    expect(state.activeFile).toBe(ROOT + 'notes.md')
    expect(state.editorSettings?.fontSize).toBe(19)
    expect(sourceFiles(state.files!)).toEqual(edited)
  })
  it('refuses partial imports or files that would escape a flat project', () => {
    for (const files of [{}, { ...blank, '../x.js': '' }, { ...blank, 'x.js': 123 }, { ...blank, 'big.txt': 'x'.repeat(1500001) }]) {
      expect(() => readProject(JSON.stringify({ version: 1, files }))).toThrow()
    }
  })
  it('reveals the one-based line and column in a different source file', () => {
    expect(findMatches({ ...blank, 'test.js': 'one\r\n  two' }, 'TWO')).toMatchObject([{ name: 'test.js', line: 2, column: 3 }])
    expect(projectName(starter['index.html'])).toBe('solar-drift')
  })
  it('makes a portable page without a console bridge or lost body attributes', () => {
    const files = { ...blank, 'main.js': 'console.log("</script>🌊")',
      'index.html': blank['index.html'].replace('<body>', '<body class="night">').replace('main.js', './main.js?v=1') }
    const html = buildPage(files, false)
    const page = new DOMParser().parseFromString(html, 'text/html')
    expect(page.body.className).toBe('night')
    expect(decodeURIComponent(page.querySelector('script')!.src.split(',')[1])).toBe(files['main.js'])
    expect(page.querySelector('link')?.href).toMatch(/^data:text\/css/)
    expect(html).not.toContain('postMessage')
    expect(html).not.toContain('data-sketch-source')
    expect(buildPage(files)).toContain('data-sketch-source="main.js"')
  })
  it('applies the preview policy before any project scripts and drops messages from other frames', () => {
    const html = buildPage({ 'index.html': '<script>console.log(42)</script>' })
    expect(html.indexOf('default-src')).toBeGreaterThan(0)
    expect(html.indexOf('default-src')).toBeLessThan(html.indexOf('console.log(42)'))
    const data = { kind: 'sketch-output', text: 'ok', level: 'log' }
    const event = new MessageEvent('message', { origin: 'null', source: window, data })
    expect(readMessage(event, window)?.text).toBe('ok')
    expect(readMessage(event, {} as Window)).toBeNull()
    expect(readMessage(new MessageEvent('message', { origin: 'https://example.org', data, source: window }), window)).toBeNull()
  })
})
