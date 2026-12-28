import { useRef, useState, type ReactNode } from 'react'
import { AlertCircle, Check, Code, FileText, Search, X } from '../components/Icons'
import { useDialogFocus } from '../lib/useDialogFocus'
import { fuzzyFilter } from '../lib/fuzzy'
import { validName } from './project'
import s from './Studio.module.css'

export function FileIcon({ name }: { name: string }) {
  if (/\.js$/i.test(name)) return <span className={s.js}>JS</span>
  if (/\.css$/i.test(name)) return <b className={s.css}>#</b>
  if (/\.html$/i.test(name)) return <Code size={16} className={s.html} />
  return <FileText size={15} className={s.md} />
}

export function Dialog({ title, close, children }: { title: string; close(): void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogFocus(ref, true, close, { initialFocus: () => ref.current?.querySelector('input') ?? null })
  return <div className={s.backdrop} onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <div role="dialog" aria-modal="true" aria-label={title} ref={ref} className={s.dialog}>
      <header>{title}<button className={s.icon} aria-label="Close dialog" onClick={close}><X /></button></header>
      {children}
    </div>
  </div>
}

export type Command = { label: string; run(): void; icon?: ReactNode; key?: string }

export function Commands({ commands, close, title }: { commands: Command[]; close(): void; title: string }) {
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const results = fuzzyFilter(commands, query, row => row.label, 110)
  function choose(action: Command) { close(); action.run() }
  return <Dialog title={title} close={close}>
    <div className={s.filter}><Search /><input aria-label="Filter commands" placeholder="Search…" value={query}
      onChange={e => { setQuery(e.target.value); setAt(0) }}
      onKeyDown={e => {
        if (!results.length) return
        if (e.key === 'Enter') choose(results[at] ?? results[0])
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        const index = (at + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
        setAt(index)
        document.getElementById('command-' + index)?.scrollIntoView({ block: 'nearest' })
      }} /></div>
    <div className={s.options}>
      {results.map((item, i) => <button key={i} id={'command-' + i} className={s.row} data-selected={i === at}
        onClick={() => choose(item)} onMouseMove={() => setAt(i)}>
        {item.icon ?? <Code size={15} />}{item.label}{item.key && <kbd>{item.key}</kbd>}
      </button>)}
      {!results.length && <p>No results for “{query}”.</p>}
    </div>
  </Dialog>
}

export function NameDialog({ names, old, close, submit }: { names: string[]; old?: string; close(): void; submit(name: string): void }) {
  const [name, setName] = useState(old ?? '')
  const error = !validName(name) ? 'Use a filename with an extension, without folders.'
    : names.includes(name) ? 'That file already exists.' : ''
  return <Dialog title={old ? 'Rename file' : 'New file'} close={close}>
    <form className={s.form} onSubmit={e => { e.preventDefault(); if (!error) { submit(name); close() } }}>
      <input aria-label="File name" value={name} onChange={e => setName(e.target.value)} placeholder="example.js" />
      {error && name && name !== old && <p role="alert"><AlertCircle />{error}</p>}
      <button className={s.primary} disabled={!!error}><Check size={15} />{old ? 'Rename' : 'Create file'}</button>
    </form>
  </Dialog>
}
