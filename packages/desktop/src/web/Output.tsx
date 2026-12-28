import { useEffect, useRef, useState } from 'react'
import { AlertCircle, ChevronDown, ChevronRight, Eye, Info, Maximize, PanelRight, Refresh, Terminal, Trash, X } from '../components/Icons'
import { ResizeHandle } from '../components/ResizeHandle'
import { useAppState } from '../state/AppState'
import { buildPage, readMessage, type Message } from './preview'
import { ROOT } from './project'
import s from './Studio.module.css'

export function usePreview(files: Record<string, string>, autoRun: boolean, visible: boolean) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [logs, setLogs] = useState<Message[]>([])
  const [live, setLive] = useState(autoRun)
  const [page, setPage] = useState<{ html: string; input: typeof files; id: number } | null>(null)
  function run() {
    const html = buildPage(files)
    setLogs([])
    setPage(previous => ({ html, input: files, id: (previous?.id ?? 0) + 1 }))
  }
  function reset(automatic: boolean) {
    setPage(null)
    setLogs([])
    setLive(automatic)
  }
  useEffect(() => {
    if (!visible || !live || page?.input === files) return
    const timer = setTimeout(run, page ? 500 : 0)
    return () => clearTimeout(timer)
  }, [files, live, visible, page])
  useEffect(() => {
    const message = (event: MessageEvent) => {
      const row = readMessage(event, frame.current?.contentWindow ?? null)
      if (row) setLogs(previous => [...previous.slice(-199), row])
    }
    window.addEventListener('message', message)
    return () => window.removeEventListener('message', message)
  }, [])
  return { frame, logs, live, setLive, run, reset, page, clear: () => setLogs([]) }
}

type Output = ReturnType<typeof usePreview>

export function Preview({ output, fullscreen, expand, hide, narrow, width, max, resize }: {
  output: Output; fullscreen: boolean; expand(): void; hide(): void; narrow: boolean
  width: number; max: number; resize(n: number): void
}) {
  const [phone, setPhone] = useState(false)
  const { page, frame, live, setLive, run } = output
  return <section aria-label="Preview" data-full={fullscreen} className={s.preview} style={fullscreen ? undefined : { width }}>
    {!fullscreen && <ResizeHandle orientation="vertical" size={width} min={280} max={max} direction={-1}
      onResize={resize} defaultSize={Math.round(window.innerWidth * 0.39)} label="Resize preview" className={s.splitter} />}
    <div className={s.previewBar}>
      <Eye size={16} />Preview
      <button className={s.live} aria-pressed={live} onClick={() => setLive(!live)} title="Toggle automatic preview updates">
        <i />{live ? 'Live' : 'Manual'}
      </button>
      <div className={s.spacer} />
      <button className={s.icon} onClick={run} title="Reload preview" aria-label="Reload preview"><Refresh size={15} /></button>
      {!narrow && <>
        <button className={s.icon} aria-pressed={phone} onClick={() => setPhone(!phone)} title="Phone viewport" aria-label="Phone viewport">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="5.5" y="2" width="13" height="20" rx="2"/><path d="M10 18.5h4"/></svg>
        </button>
        <button className={s.icon} onClick={expand} title={fullscreen ? 'Restore split view' : 'Maximize preview'} aria-label={fullscreen ? 'Restore split view' : 'Maximize preview'}>{fullscreen ? <PanelRight /> : <Maximize size={15} />}</button>
      </>}
      <button className={s.icon} onClick={hide} title="Close preview" aria-label="Close preview"><X /></button>
    </div>
    <div className={s.viewport} data-phone={phone}>
      {page && <iframe key={page.id} ref={frame} sandbox="allow-scripts" referrerPolicy="no-referrer" title="Project output" srcDoc={page.html} />}
    </div>
  </section>
}

export type Panel = 'console' | 'problems' | null
export function OutputPanel({ output, panel, setPanel, reveal }: {
  output: Output; panel: Panel; setPanel(p: Panel): void; reveal(path: string, line: number, col: number): void
}) {
  const { diagnostics, files } = useAppState()
  const rows = Object.entries(diagnostics).flatMap(([path, items]) => items.map(item => ({ ...item, path })))
  const [height, setHeight] = useState(162)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (panel === 'console' && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [panel, output.logs])
  return <section className={s.output} style={{ height: panel ? height : 36 }}>
    {panel && <ResizeHandle orientation="horizontal" direction={-1} size={height} min={90} max={Math.max(100, window.innerHeight - 290)}
      defaultSize={162} label="Resize console" onResize={setHeight} className={s.topHandle} />}
    <div className={s.panelBar}>
      <button aria-pressed={panel === 'console'} onClick={() => setPanel(panel === 'console' ? null : 'console')}><Terminal size={15} />Console</button>
      <button aria-pressed={panel === 'problems'} onClick={() => setPanel(panel === 'problems' ? null : 'problems')}>Problems <span>{rows.length}</span></button>
      <div className={s.spacer} />
      {panel === 'console' && <button className={s.icon} onClick={output.clear} title="Clear console" aria-label="Clear console"><Trash size={14} /></button>}
      <button className={s.icon} onClick={() => setPanel(panel ? null : 'console')} aria-label={panel ? 'Collapse panel' : 'Expand panel'}>{panel ? <ChevronDown /> : <ChevronRight />}</button>
    </div>
    {panel && <div className={s.log} ref={list}>
      {panel === 'console' ? output.logs.length ? output.logs.map((row, i) => {
        const at = row.location
        const file = at && files[ROOT + at.name]
        return <div key={i} className={s.logLine} data-level={row.level}>
          <time>{row.time}</time>{row.level === 'log' ? <ChevronRight size={14} /> : row.level === 'info' ? <Info size={14} /> : <AlertCircle size={14} />}
          <span>{row.text}</span>
          {at && file && file.content === output.page?.input[at.name] &&
            <button className={s.location} onClick={() => reveal(file.path, at.line, at.column)}
              title="Open source location">{file.name}:{at.line}</button>}
        </div>
      }) : <p>Console output will appear here.</p>
        : rows.length ? rows.map((row, i) => <button key={i} className={s.logLine} data-level={row.severity}
          onClick={() => reveal(row.path, row.line, row.column)}><AlertCircle size={14} />{files[row.path]?.name}:{row.line} {row.message}</button>)
          : <p>No problems reported by the editor.</p>}
    </div>}
  </section>
}
