import { ChevronDown, ChevronRight } from './Icons'
import { SketchMark } from './SketchMark'
import styles from './ThinkingIndicator.module.css'

interface ThinkingIndicatorProps {
  stage?: string
  compact?: boolean
  active?: boolean
  expanded?: boolean
  controls?: string
  onClick?: () => void
}

/** A steady disclosure target around the animated brand mark and live run status. */
export function ThinkingIndicator({
  stage = 'Thinking…', compact = false, active = true, expanded = false, controls, onClick,
}: ThinkingIndicatorProps) {
  const content = <>
    <SketchMark size={compact ? 26 : 30} animated={active} />
    <span className={styles.content}>
      <span className={styles.stage} role="status" aria-live="polite" aria-atomic="true">{stage}</span>
      {onClick && <span className={styles.hint}>{expanded ? 'Hide activity and files' : 'View activity and files'}</span>}
    </span>
    {onClick && <span className={styles.chevron}>{expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</span>}
  </>
  const className = [styles.container, compact ? styles.compact : ''].filter(Boolean).join(' ')
  return onClick
    ? <button type="button" className={className} onClick={onClick} aria-expanded={expanded} aria-controls={controls} title={expanded ? 'Hide activity and changed files' : 'Show activity and changed files'}>{content}</button>
    : <div className={className}>{content}</div>
}
