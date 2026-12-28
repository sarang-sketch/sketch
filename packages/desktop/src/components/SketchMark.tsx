import styles from './SketchMark.module.css'

// One continuous stroke: the same S and terminals as the static brand mark.
const SKETCH_STROKE = 'M28 16V11H17a6 6 0 0 0 0 12h6a3 3 0 1 1 0 6H12v-5'

/** The real Sketch mark, optionally drawing itself and turning while a run works. */
export function SketchMark({ size = 28, className = '', animated = false }: {
  size?: number
  className?: string
  animated?: boolean
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" className={[styles.mark, animated ? styles.animated : '', className].filter(Boolean).join(' ')} aria-hidden="true" focusable="false" data-animated={animated || undefined}>
      <rect width="40" height="40" rx="11" fill="var(--accent-fill)" />
      <g className={styles.glyph} stroke="var(--text-on-accent)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        {animated && <path d={SKETCH_STROKE} className={styles.guide} />}
        <path d={SKETCH_STROKE} pathLength="100" className={styles.ink} />
      </g>
    </svg>
  )
}
