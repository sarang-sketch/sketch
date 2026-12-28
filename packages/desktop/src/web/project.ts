import { makeFileEntry, DEFAULT_EDITOR_SETTINGS, normalizeEditorSettings, type AppState } from '../state/AppState'
import { DEFAULT_APPEARANCE } from '../styles/appearance'
import html from './starter/index.html?raw'
import main from './starter/main.js?raw'
import landscape from './starter/landscape.js?raw'
import css from './starter/style.css?raw'

export const STORE = 'sketch.studio.draft.v1'
export const ROOT = '/solar-drift/'
export const ENTRY = ROOT + 'index.html'
export const LIMIT = 1_500_000
export const MAX_FILES = 100
export const blank: Record<string, string> = {
  'index.html': `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Untitled</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main>Hello, world!</main>
  <script src="main.js"></script>
</body>
</html>`,
  'style.css': 'body { font: 1.25rem system-ui; margin: 2rem; }\n',
  'main.js': "console.log('Ready')\n",
}

export function projectName(source: string) {
  const title = /<title\b[^>]*>([^<]*)<\/title>/i.exec(source)?.[1] ?? ''
  return title.toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 42) || 'untitled'
}

export const starter: Record<string, string> = {
  'index.html': html, 'style.css': css, 'main.js': main, 'landscape.js': landscape,
  'README.md': `# Solar Drift

A sunset over moving waves, drawn with the Canvas API.

- In main.js, change the colors in scene.sun or the number of waves.
- In style.css, experiment with the control layout.
- In landscape.js, edit the shape of the waves.

To add a file, create it in Explorer and reference it from index.html
with a script src or stylesheet link. Use plain JavaScript and local
filenames. The preview does not fetch packages or external assets.

Run: Ctrl+Enter. Search: Ctrl+Shift+F. Commands: Ctrl+K.
Export HTML for a standalone page, or a source ZIP to edit in Sketch or on desktop.
`,
}

export function validName(name: string) {
  return /^[\w-][\w. -]{0,90}\.[a-z0-9]{1,12}$/i.test(name)
}

export function validateFiles(input: unknown): asserts input is Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Object.hasOwn(input, 'index.html')) {
    throw new Error('Choose a project containing index.html at the top level.')
  }
  const files = Object.entries(input)
  if (files.length > MAX_FILES || files.some(([name, value]) => !validName(name) || typeof value !== 'string') ||
      files.reduce((size, [, value]) => size + (value as string).length, 0) > LIMIT) {
    throw new Error('Use up to 100 text files and 1.5 million characters per project, without subfolders.')
  }
}

export function readProject(raw: string) {
  // JSON may encode one character as six bytes (e.g. a control character).
  if (raw.length > 10_000_000) throw new Error('Project is too large to import.')
  const data = JSON.parse(raw)
  if (data?.version !== 1) throw new Error('Choose a version 1 Sketch project.')
  const files: unknown = data.files
  validateFiles(files)
  return { files, active: String(data.active ?? ''), settings: normalizeEditorSettings(data.settings), live: data.live !== false }
}

export function initialProject(saved?: ReturnType<typeof readProject>): Partial<AppState> {
  const sources = saved?.files ?? starter
  const files = Object.fromEntries(Object.entries(sources).map(([name, text]) => [ROOT + name, makeFileEntry(ROOT + name, text)]))
  const active = saved?.active ?? 'main.js'
  return {
    projectRoot: ROOT.slice(0, -1), mode: 'ide', files, openFiles: Object.keys(files),
    activeFile: files[ROOT + active] ? ROOT + active : ENTRY,
    editorSettings: saved?.settings ?? { ...DEFAULT_EDITOR_SETTINGS, minimap: false, fontSize: 14, stickyScroll: false },
    appearance: { ...DEFAULT_APPEARANCE, accentColor: '#b7a1ff', surface: 'midnight' },
  }
}

export function sourceFiles(files: AppState['files']): Record<string, string> {
  return Object.fromEntries(Object.values(files).map(file => [file.name, file.content]))
}

export function snapshot(files: Record<string, string>, active: string, settings: AppState['editorSettings'], live = true) {
  return JSON.stringify({ version: 1, files, active, settings, live })
}

export function findMatches(files: Record<string, string>, term: string) {
  const hits: { name: string; line: number; column: number; text: string }[] = []
  if (!term) return hits
  const query = term.toLowerCase()
  for (const [name, source] of Object.entries(files)) {
    const lines = source.split('\n')
    for (let index = 0; index < lines.length; index++) {
      const text = lines[index]
      const offset = text.toLowerCase().indexOf(query)
      if (offset !== -1) hits.push({ name, line: index + 1, column: offset + 1, text: text.trim().slice(0, 150) })
      if (hits.length >= 150) return hits
    }
  }
  return hits
}

export function download(name: string, content: BlobPart, type: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}
