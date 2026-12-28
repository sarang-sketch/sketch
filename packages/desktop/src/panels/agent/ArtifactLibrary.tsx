import { useEffect, useMemo, useState } from 'react'
import { ArrowUp, Files, Folder, Search } from '../../components/Icons'
import { Markdown } from '../../components/Markdown'
import { readForEditor } from '../../editor/fileIo'
import { basename } from '../../editor/paths'
import { useFileActions } from '../../editor/useFileActions'
import { useFileIo } from '../../editor/FileIoProvider'
import { useAppDispatch, useAppState } from '../../state/AppState'
import { ArtifactAction, ArtifactRows } from './ArtifactRows'
import { artifactPath, artifactsFrom, ARTIFACT_STATES, type TaskArtifact } from './taskArtifacts'
import styles from './TaskDetails.module.css'

const PAGE_SIZE = 40
const PREVIEW_LIMIT = 24_000

function ArtifactPreview({ item, path, root }: { item: TaskArtifact; path: string | null; root: string | null }) {
  const { files } = useAppState()
  const io = useFileIo()
  const [disk, setDisk] = useState<Awaited<ReturnType<typeof readForEditor>> | null>(null)
  const current = path !== null ? files[path]?.content : undefined
  const readable = item.state === 'applied' || item.state === 'accepted'
  useEffect(() => {
    if (!readable || path === null || root === null || current !== undefined) return
    let disposed = false
    void readForEditor(io, root, path).then((result) => { if (!disposed) setDisk(result) })
    return () => { disposed = true }
  }, [io, root, path, readable, current])

  if (!readable) return <p className={styles.empty}>{item.state === 'proposed' ? 'Review the proposed patch in Code.' : 'There is no preview for this output.'}</p>
  if (path === null) return null
  const content = current ?? (disk?.ok ? disk.content : undefined)
  if (content === undefined) return <p className={styles.empty} role="status">{disk?.ok === false ? disk.message : 'Opening preview…'}</p>
  return (
    <div className={styles.preview}>
      <div className={styles.previewLabel}>{current !== undefined ? 'Editor buffer' : 'Current file on disk'}</div>
      {/\.md(?:own)?$/i.test(item.path) ? <Markdown text={content.slice(0, PREVIEW_LIMIT)} /> : <pre>{content.slice(0, PREVIEW_LIMIT) || '(Empty file)'}</pre>}
      {content.length > PREVIEW_LIMIT && <p className={styles.empty}>Preview shortened. Open in Code for the full file.</p>}
    </div>
  )
}

export function ArtifactLibrary() {
  const { conversations, projectRoot, sessionRunActive } = useAppState()
  const dispatch = useAppDispatch()
  const files = useFileActions()
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [selected, setSelected] = useState<string | null>(null)
  const artifacts = useMemo(() => conversations.flatMap((item) => item.messages.flatMap((message) => artifactsFrom(message, item)))
    .sort((a, b) => b.timestamp - a.timestamp), [conversations])
  const shown = useMemo(() => {
    const search = query.trim().toLowerCase()
    return search === '' ? artifacts : artifacts.filter((item) => (item.path + ' ' + (item.conversation?.title ?? '')).toLowerCase().includes(search))
  }, [artifacts, query])
  const item = shown.find((file) => file.id === selected)
  const path = item ? artifactPath(projectRoot, item) : null

  return (
    <section className={styles.library} aria-label="Artifacts">
      <header className={styles.libraryHeader}>
        <div><h1>Artifacts</h1><p>Files created, changed, or proposed by your tasks.</p></div>
        {artifacts.length > 0 && <label className={styles.search}><Search size={16} /><input aria-label="Search artifacts" placeholder="Find a file or task" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE) }} /></label>}
      </header>
      {shown.length === 0 ? <div className={styles.libraryEmpty}>
        <Files size={26} />
        <h2>{artifacts.length === 0 ? 'No artifacts yet' : 'No matching artifacts'}</h2>
        <p>{artifacts.length === 0 ? 'Files produced by a task will appear here.' : 'Try another file or task name.'}</p>
        {artifacts.length === 0 && <button className={styles.action} onClick={() => dispatch({ type: 'FOCUS_COMPOSER' })}>Back to task<ArrowUp size={13} /></button>}
      </div> : <div className={styles.libraryColumns}>
        <div className={styles.libraryList}>
          <ArtifactRows items={shown.slice(0, limit)} selected={selected} onSelect={(file) => setSelected(file.id)} />
          {limit < shown.length && <button type="button" className={styles.action} onClick={() => setLimit((count) => count + PAGE_SIZE)}>Show more</button>}
        </div>
        {item && <article className={styles.libraryDetail} aria-label="Artifact preview">
          <div className={styles.previewTitle}><span><strong>{basename(item.path)}</strong><small>{ARTIFACT_STATES[item.state]} · {item.path}</small></span>
            <ArtifactAction item={item} workspace={path !== null} onOpen={() => {
              if (path === null) return
              dispatch({ type: 'SET_MODE', payload: 'ide' })
              void files.openPath(path)
            }} onReview={() => dispatch({ type: 'OPEN_RUN_REVIEW', payload: item.runId })} />
          </div>
          {item.conversation && <button type="button" className={styles.origin} title={item.root ?? undefined} disabled={sessionRunActive} onClick={() => {
            if (!item.conversation) return
            dispatch({ type: 'SET_CONVERSATION', payload: item.conversation.id })
            dispatch({ type: 'SET_AGENT_VIEW', payload: 'new_task' })
          }}><Folder size={13} />{item.conversation.title}</button>}
          <ArtifactPreview key={item.id + ':' + (path ?? '') + ':' + (projectRoot ?? '')} item={item} path={path} root={projectRoot} />
        </article>}
      </div>}
    </section>
  )
}
