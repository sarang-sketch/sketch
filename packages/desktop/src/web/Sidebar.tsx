import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, FilePlus, FolderOpen, MoreHorizontal, Search, Upload, X } from '../components/Icons'
import { FileIcon } from './Controls'
import { findMatches, projectName, ROOT } from './project'
import s from './Studio.module.css'

export function Sidebar({ files, active, search, select, edit, create, load, close }: {
  files: Record<string, string>; active: string; search: boolean
  select(path: string, line?: number, column?: number): void
  edit(name: string): void; create(): void; load(): void; close(): void
}) {
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [outline, setOutline] = useState(true)
  const matches = useMemo(() => findMatches(files, query), [files, query])
  const symbols = useMemo(() => {
    const found = []
    const lines = (files[active] ?? '').split('\n')
    for (let i = 0; i < lines.length && found.length < 100; i++) {
      const match = /^(?:export )?(?:async )?(function|class|const|let|var)\s+([\w$]+)/.exec(lines[i])
      if (match) found.push({ line: i + 1, label: match[2], fn: match[1] === 'function' })
    }
    return found
  }, [active, files])

  return <aside className={s.sidebar} aria-label={search ? 'Project search' : 'Explorer'}>
    <header>{search ? 'Search' : 'Explorer'}<div className={s.spacer} />
      {!search && <>
        <button className={s.icon} onClick={create} aria-label="New file" title="New file"><FilePlus size={15} /></button>
        <button className={s.icon} onClick={load} aria-label="Import project" title="Import source ZIP or Sketch project"><Upload size={15} /></button>
      </>}
      <button className={s.icon} onClick={close} aria-label="Close sidebar"><X size={15} /></button>
    </header>
    {search ? <>
      <div className={s.filter}><Search size={14} /><input autoFocus placeholder="Search in files" aria-label="Search in files" value={query}
        onChange={e => setQuery(e.target.value)} onKeyDown={e => {
          if (e.key === 'Enter' && matches[0]) select(ROOT + matches[0].name, matches[0].line, matches[0].column)
        }} /></div>
      {query && <p>{matches.length}{matches.length === 150 && '+'} matching {matches.length === 1 ? 'line' : 'lines'}</p>}
      <div className={s.tree}>{matches.map(hit =>
        <button className={s.hit} key={hit.name + ':' + hit.line} onClick={() => select(ROOT + hit.name, hit.line, hit.column)}>
          <b>{hit.name}:{hit.line}</b><span>{hit.text}</span>
        </button>)}</div>
    </> : <>
      <div className={s.tree}>
        <button className={s.folder} onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}>
          {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}<FolderOpen size={16} /><span>{projectName(files['index.html'])}</span>
        </button>
        {!collapsed && Object.keys(files).map(name =>
          <div className={s.file} key={name} data-selected={name === active}>
            <button title={name} onClick={() => select(ROOT + name)} onContextMenu={e => { e.preventDefault(); edit(name) }}>
              <FileIcon name={name} /><span>{name}</span>
            </button>
            <button className={s.icon} onClick={() => edit(name)} aria-label={'Actions for ' + name}><MoreHorizontal /></button>
          </div>)}
      </div>
      {symbols.length > 0 && <div className={s.outline}>
        <button className={s.folder} aria-expanded={outline} onClick={() => setOutline(!outline)}>
          {outline ? <ChevronDown size={14} /> : <ChevronRight size={14} />}Outline
        </button>
        {outline && symbols.map(sym => <button key={sym.line} className={s.symbol} onClick={() => select(ROOT + active, sym.line, 1)}>
          <b data-fn={sym.fn}>{sym.fn ? 'ƒ' : '◇'}</b>{sym.label}
        </button>)}
      </div>}
    </>}
  </aside>
}
