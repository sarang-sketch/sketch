import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, ChevronDown, ChevronRight, Code, Download, Eye, FilePlus, Files, Globe, Keyboard, Moon, PanelRight, Pencil, Play, Refresh, Search, Settings, Sun, Terminal, Trash, Undo, Upload, X } from '../components/Icons'
import { useConfirm } from '../components/ConfirmDialog'
import { SketchMark } from '../components/SketchMark'
import { makeFileEntry, useAppDispatch, useAppState } from '../state/AppState'
import { CodeEditor } from '../editor/CodeEditor'
import { runEditorAction } from '../editor/editorBridge'
import { useWindowWidth } from '../lib/useWindowWidth'
import { Commands, FileIcon, NameDialog, type Command } from './Controls'
import { Preview, OutputPanel, usePreview, type Panel } from './Output'
import { Sidebar } from './Sidebar'
import { buildPage } from './preview'
import { readSourceArchive, sourceArchive } from './archive'
import { blank, projectName, download, MAX_FILES, ROOT, readProject, snapshot, sourceFiles, starter } from './project'
import { useDraft, type readDraft } from './draft'
import s from './Studio.module.css'

type Popup = 'commands' | 'project' | 'export' | 'settings' | 'new' | 'file' | 'rename' | null
type Side = 'files' | 'search' | null

export function Studio({ initial }: { initial: ReturnType<typeof readDraft> }) {
  const autoRun = initial.project?.live ?? true
  const state = useAppState()
  const dispatch = useAppDispatch()
  const ask = useConfirm()
  const width = useWindowWidth()
  const narrow = width < 710
  const [side, setSide] = useState<Side>(width < 1050 ? null : 'files')
  const [popup, setPopup] = useState<Popup>(null)
  const [target, setTarget] = useState('')
  const [panel, setPanel] = useState<Panel>('console')
  const [showPreview, setShowPreview] = useState(!narrow && autoRun)
  const [expanded, setExpanded] = useState(false)
  const [previewSize, setPreviewSize] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const files = useMemo(() => sourceFiles(state.files), [state.files])
  const active = state.activeFile ? state.files[state.activeFile]?.name ?? '' : ''
  const settings = state.editorSettings
  const projectTitle = projectName(files['index.html'])
  const output = usePreview(files, autoRun, showPreview)
  const full = showPreview && (expanded || narrow)
  const max = Math.max(280, width - (side && width >= 1050 ? 655 : 430))
  const [tabs, setTabs] = useState(() => [...new Set([active, 'index.html', 'style.css'])].filter(name => name in files))
  const raw = useMemo(() => snapshot(files, active, settings, output.live), [files, active, settings, output.live])
  const draft = useDraft(initial, raw, Object.values(files).reduce((n, file) => n + file.length, 0))
  const theme = settings.colorTheme === 'light'
  const close = () => setPopup(null)
  const openImport = () => input.current?.click()
  const toggleTheme = () => dispatch({ type: 'SET_EDITOR_SETTINGS', payload: { colorTheme: theme ? 'dark' : 'light' } })
  const togglePanel = () => { setPanel(panel && !full ? null : 'console'); setExpanded(false); if (narrow) setShowPreview(false) }
  const toggleSide = (value: Side) => { setSide(side === value ? null : value); setExpanded(false); if (narrow) setShowPreview(false) }
  const run = () => { setNotice(''); setShowPreview(true); if (narrow) setSide(null); output.run() }
  const togglePreview = () => { setExpanded(false); if (showPreview) setShowPreview(false); else run() }

  function select(path: string, line?: number, column?: number) {
    const name = path.slice(ROOT.length)
    setTabs(list => list.includes(name) ? list : [...list, name])
    dispatch({ type: 'SET_ACTIVE_FILE', payload: path })
    if (line) dispatch({ type: 'REVEAL_IN_EDITOR', payload: { path, line, column } })
    setExpanded(false)
    if (narrow) setShowPreview(false)
    if (width < 1050) setSide(null)
  }
  function removeTab(name: string) {
    const rest = tabs.filter(t => t !== name)
    setTabs(rest)
    if (active === name) {
      const next = rest[Math.min(tabs.indexOf(name), rest.length - 1)]
      dispatch({ type: 'SET_ACTIVE_FILE', payload: next ? ROOT + next : null })
    }
  }
  async function confirm(title: string, label: string, message: string) {
    return (await ask({ title, message, buttons: [{ id: 'ok', label, kind: 'danger' }, { id: 'cancel', label: 'Cancel' }] })) === 'ok'
  }
  async function replace(next: Record<string, string>, name: string, action: 'Import' | 'Restore' | 'Create' | 'Reset') {
    const manual = action === 'Import' || action === 'Restore'
    if (!await confirm(action + ' ' + projectName(next['index.html']) + '?', action,
      'This replaces your current files. Sketch keeps one previous project in this browser.')) return
    const problem = draft.checkpoint()
    if (problem === draft.conflict) { setNotice(problem); return }
    if (problem && !await confirm('Continue without a backup?', action,
      problem + ' Replacing the project may permanently discard your current files.')) return
    draft.allowReplacement()
    setNotice(manual ? 'Project loaded. Choose Run to start the preview.' : '')
    dispatch({ type: 'CLOSE_FILES', payload: state.openFiles })
    for (const [file, text] of Object.entries(next)) dispatch({ type: 'OPEN_FILE', payload: makeFileEntry(ROOT + file, text) })
    setTabs([])
    select(ROOT + (Object.hasOwn(next, name) ? name : 'index.html'))
    output.reset(!manual)
    setShowPreview(!manual && !narrow)
  }
  async function load(file: File) {
    try {
      if (file.size > 10_000_000) throw new Error('Choose a smaller Sketch project.')
      const data = /\.zip$/i.test(file.name)
        ? readSourceArchive(new Uint8Array(await file.arrayBuffer()))
        : readProject(await file.text())
      await replace(data.files, data.active, 'Import')
    } catch (error) {
      setNotice(error instanceof SyntaxError ? 'Choose a source ZIP or a Sketch project JSON file.'
        : error instanceof Error ? error.message : String(error))
    }
  }
  function create() {
    if (Object.keys(files).length >= MAX_FILES) setNotice('This project has reached 100 files.')
    else setPopup('new')
  }
  function updateFile(name: string) {
    const rename = popup === 'rename'
    if (rename) {
      dispatch({ type: 'CLOSE_FILE', payload: ROOT + target })
      setTabs(list => list.filter(t => t !== target))
    }
    dispatch({ type: 'OPEN_FILE', payload: makeFileEntry(ROOT + name, rename ? files[target] : '') })
    select(ROOT + name)
  }
  useEffect(() => {
    document.title = (active ? active + ' · ' : '') + projectTitle + ' — Sketch'
    document.querySelector('[data-active-tab="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [active, projectTitle])

  const exportProject = () => download(projectTitle + '.sketch.json', raw, 'application/json')
  function exportSources() {
    try {
      download(projectTitle + '.zip', sourceArchive(files), 'application/zip')
    } catch (error) {
      void ask({
        title: 'Could not export source files',
        message: (error instanceof Error ? error.message : 'Could not create the ZIP.') +
          ' You can still download the Sketch project to keep all edits.',
        buttons: [{ id: 'close', label: 'Close' }],
      })
    }
  }
  const exports: Command[] = [
    { label: 'Download source ZIP', icon: <Code />, run: exportSources },
    { label: 'Download standalone HTML', icon: <Globe />, run: () => download(projectTitle + '.html', buildPage(files, false), 'text/html') },
    { label: 'Download Sketch project', icon: <Download />, run: exportProject },
    ...(active ? [{ label: 'Download ' + active, icon: <FileIcon name={active} />, run: () => download(active, files[active], 'text/plain') }] : []),
  ]
  const project: Command[] = [
    { label: 'New blank project', icon: <Code />, run: () => void replace(blank, 'index.html', 'Create') },
    { label: 'New file', icon: <FilePlus />, run: create },
    { label: 'Import source ZIP or Sketch project', icon: <Upload />, run: openImport },
    ...exports,
    { label: 'Reset to Solar Drift', icon: <Refresh />, run: () => void replace(starter, 'main.js', 'Reset') },
  ]
  const previous = draft.previous
  if (previous) project.push({
    label: 'Restore previous project: ' + projectName(previous.files['index.html']), icon: <Undo />,
    run: () => void replace(previous.files, previous.active, 'Restore'),
  })
  const prefs: Command[] = [
    { label: theme ? 'Use dark theme' : 'Use light theme', icon: theme ? <Moon /> : <Sun />, run: toggleTheme },
    { label: (settings.wordWrap ? 'Disable' : 'Enable') + ' word wrap', key: 'Alt Z', run: () => dispatch({ type: 'SET_EDITOR_SETTINGS', payload: { wordWrap: !settings.wordWrap } }) },
    { label: (settings.minimap ? 'Hide' : 'Show') + ' minimap', run: () => dispatch({ type: 'SET_EDITOR_SETTINGS', payload: { minimap: !settings.minimap } }) },
    ...[1, -1].map(delta => ({
      label: (delta > 0 ? 'Increase' : 'Decrease') + ' font size (' + settings.fontSize + ' px)',
      run: () => dispatch({ type: 'SET_EDITOR_SETTINGS', payload: { fontSize: settings.fontSize + delta } }),
    })),
  ]
  const commands: Command[] = [
    ...Object.keys(files).map(name => ({ label: name, icon: <FileIcon name={name} />, run: () => select(ROOT + name) })),
    { label: 'Run project', key: 'Ctrl Enter', icon: <Play />, run },
    { label: 'Toggle preview', icon: <Eye />, run: togglePreview },
    { label: 'Toggle console', icon: <Terminal />, key: 'Ctrl J', run: togglePanel },
    { label: 'Search in files', icon: <Search />, key: 'Ctrl Shift F', run: () => { setSide('search'); setExpanded(false); if (narrow) setShowPreview(false) } },
    { label: 'Format document', key: 'Shift Alt F', run: () => runEditorAction('editor.action.formatDocument') },
    { label: 'Find in file', key: 'Ctrl F', run: () => runEditorAction('actions.find') },
    { label: 'Go to line', key: 'Ctrl G', run: () => runEditorAction('editor.action.gotoLine') },
    ...project, ...prefs,
  ]
  const actions: Command[] = [
    { label: 'Open ' + target, icon: <FileIcon name={target} />, run: () => select(ROOT + target) },
    { label: 'Download file', icon: <Download />, run: () => download(target, files[target], 'text/plain') },
  ]
  if (target !== 'index.html') actions.push(
    { label: 'Rename file', icon: <Pencil />, run: () => setPopup('rename') },
    { label: 'Delete file', icon: <Trash />, run: async () => {
      if (await confirm('Delete ' + target + '?', 'Delete', 'This removes the file from your saved project.')) {
        dispatch({ type: 'CLOSE_FILE', payload: ROOT + target })
        removeTab(target)
      }
    } },
  )
  const menus = {
    commands: { title: 'Files and commands', commands },
    project: { title: 'Project', commands: project },
    export: { title: 'Export', commands: exports },
    file: { title: target, commands: actions },
    settings: { title: 'Editor settings', commands: prefs },
  }
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.isComposing || document.querySelector('[role="dialog"],[role="alertdialog"]')) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (mod && ['k', 'p'].includes(key)) setPopup('commands')
      else if (mod && key === 's') { if (draft.save()) setNotice('Saved in this browser.') }
      else if (mod && key === 'enter') run()
      else if (mod && key === 'j') togglePanel()
      else if (mod && key === 'b') toggleSide('files')
      else if (mod && key === 'f' && e.shiftKey) { setSide('search'); setExpanded(false); if (narrow) setShowPreview(false) }
      else if (mod && key === ',') setPopup('settings')
      else if (e.altKey && key === 'z') prefs[1].run()
      else if (key === 'escape' && side && width < 1050) setSide(null)
      else if (key === 'escape' && full) { setExpanded(false); if (narrow) setShowPreview(false) }
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', keys, true)
    return () => window.removeEventListener('keydown', keys, true)
  })

  return <div className={s.app}>
    <header className={s.header}>
      <strong><SketchMark size={26} />Sketch</strong><span className={s.slash}>/</span>
      <button className={s.project} onClick={() => setPopup('project')}><span>{projectTitle}</span><ChevronDown size={14} /></button>
      <button className={s.command} aria-label="Search files and commands" onClick={() => setPopup('commands')}>
        <Search size={15} /><span>Search files and commands</span><kbd>Ctrl K</kbd>
      </button>
      <div className={s.spacer} />
      <button className={s.icon} onClick={togglePreview} aria-pressed={showPreview} title="Toggle preview" aria-label="Toggle preview"><PanelRight size={18} /></button>
      <button className={s.secondary} onClick={() => setPopup('export')} aria-label="Export"><Download size={15} /><span>Export</span></button>
      <button className={s.primary} onClick={run} title="Run (Ctrl+Enter)"><Play size={14} fill="currentColor" />Run</button>
    </header>
    <input hidden type="file" accept=".zip,.json" ref={input} onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = '' }} />
    {draft.error ? <div className={s.notice} role="alert">
      {draft.error}
      <button className={s.secondary} onClick={exportProject}>Export copy</button>
    </div> : notice && <div className={s.notice} role="status">{notice}<button className={s.icon} aria-label="Dismiss" onClick={() => setNotice('')}><X /></button></div>}
    <main className={s.main}>
      <nav className={s.rail} aria-label="Workbench tools">
        <button className={s.icon} title="Explorer (Ctrl+B)" aria-label="Explorer" aria-pressed={side === 'files'} onClick={() => toggleSide('files')}><Files size={21} /></button>
        <button className={s.icon} title="Search (Ctrl+Shift+F)" aria-label="Search" aria-pressed={side === 'search'} onClick={() => toggleSide('search')}><Search size={21} /></button>
        <button className={s.icon} title="Toggle console (Ctrl+J)" aria-label="Toggle console" onClick={togglePanel}><Terminal size={20} /></button>
        <div className={s.spacer} />
        <button className={s.icon} title="Files and commands (Ctrl+K)" aria-label="Files and commands" onClick={() => setPopup('commands')}><Keyboard size={20} /></button>
        <button className={s.icon} title="Change theme" aria-label="Change theme" onClick={toggleTheme}>{theme ? <Moon size={19} /> : <Sun size={20} />}</button>
        <button className={s.icon} title="Editor settings" aria-label="Editor settings" onClick={() => setPopup('settings')}><Settings size={20} /></button>
      </nav>
      {side && !full && <>
        {width < 1050 && <button className={s.scrim} aria-label="Dismiss sidebar" onClick={() => setSide(null)} />}
        <Sidebar files={files} active={active} search={side === 'search'} select={select} create={create} load={openImport}
          edit={name => { setTarget(name); setPopup('file') }} close={() => setSide(null)} />
      </>}

      <section aria-label="Code editor" className={s.editor} style={full ? { display: 'none' } : undefined}>
        <div className={s.tabs}>
          {tabs.map(name => <div key={name} className={s.tab} data-active-tab={active === name}>
            <button aria-pressed={active === name} onClick={() => select(ROOT + name)}><FileIcon name={name} />{name}</button>
            <button aria-label={'Close ' + name} onClick={() => removeTab(name)}><X size={13} /></button>
          </div>)}
          <button className={s.icon} title="New file" aria-label="Create file" onClick={create}><FilePlus size={15} /></button>
        </div>
        {active && <div className={s.crumb}><span>{projectTitle}</span><ChevronRight size={13} /><FileIcon name={active} />{active}</div>}
        <div className={s.source}>
          <CodeEditor standalone />
          {!active && <button className={s.empty} onClick={() => setPopup('commands')}><Search />Open a file <kbd>Ctrl K</kbd></button>}
        </div>
        <OutputPanel output={output} panel={panel} setPanel={setPanel} reveal={select} />
      </section>
      {showPreview && <Preview output={output} fullscreen={full} narrow={narrow}
        expand={() => setExpanded(!expanded)} hide={togglePreview}
        width={Math.min(max, previewSize ?? Math.round(width * 0.39))} max={max} resize={setPreviewSize} />}
    </main>
    <footer className={s.status}>
      <button onClick={() => { setPanel('problems'); setExpanded(false); if (narrow) setShowPreview(false) }} title="Show problems"><AlertCircle size={13} />{Object.values(state.diagnostics).flat().length} problems</button>
      <span>{draft.saved ? <Check size={14} /> : null}{draft.saved ? 'Saved locally' : draft.error ? 'Not saved' : 'Saving…'}</span>
      <div className={s.spacer} />
      {active && <>
        <span>Ln {state.cursor?.line ?? 1}, Col {state.cursor?.column ?? 1}</span><span>Spaces: {settings.tabSize}</span><span>UTF-8</span>
        <span><Code size={14} />{({ javascript: 'JavaScript', html: 'HTML', css: 'CSS', markdown: 'Markdown' } as Record<string, string>)[state.files[ROOT + active].language] ?? state.files[ROOT + active].language}</span>
      </>}
      <a href="https://github.com/sarang-sketch/sketch" target="_blank" rel="noreferrer">GitHub ↗</a>
    </footer>
    {popup && (popup === 'new' || popup === 'rename'
      ? <NameDialog names={Object.keys(files)} old={popup === 'rename' ? target : undefined} close={close} submit={updateFile} />
      : <Commands key={popup} {...menus[popup]} close={close} />)}
  </div>
}
