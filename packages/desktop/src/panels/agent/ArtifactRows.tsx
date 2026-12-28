import { ChevronRight, Code, FileCode } from '../../components/Icons'
import { basename } from '../../editor/paths'
import { ARTIFACT_STATES, type TaskArtifact } from './taskArtifacts'
import styles from './TaskDetails.module.css'

export function ArtifactRows({ items, selected, onSelect }: {
  items: TaskArtifact[]
  selected?: string | null
  onSelect: (item: TaskArtifact) => void
}) {
  return (
    <ul className={styles.fileList}>
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" className={styles.file} aria-pressed={selected === undefined ? undefined : selected === item.id} onClick={() => onSelect(item)} title={item.path}>
            <FileCode size={16} />
            <span className={styles.fileName}>
              <strong>{basename(item.path)}</strong>
              <small>{item.path === basename(item.path) ? ARTIFACT_STATES[item.state] : item.path}</small>
            </span>
            {item.created ? <span className={styles.fileBadge}>New</span> : <span className={styles.changeCounts}><b>+{item.added}</b> <b>−{item.removed}</b></span>}
            <ChevronRight size={13} />
          </button>
        </li>
      ))}
    </ul>
  )
}

export function ArtifactAction({ item, workspace, onOpen, onReview }: {
  item: TaskArtifact
  workspace: boolean
  onOpen: () => void
  onReview: () => void
}) {
  if (item.state === 'rejected' || item.state === 'undone') return null
  if (!workspace) return <p className={styles.empty}>Open the original project to view this output.</p>
  if (item.state === 'proposed' && item.runId === null) return null
  return item.state === 'proposed'
    ? <button type="button" className={styles.action} onClick={onReview}><FileCode size={14} />Review in Code</button>
    : <button type="button" className={styles.action} onClick={onOpen}><Code size={14} />Open in Code</button>
}
