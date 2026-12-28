// What a run is doing, and what it did — rendered from engine events.
//
// `LiveRun` shows an in-flight run: a present-tense status line ("Reading the
// project…"), each step as it lands, and Stop. `RunSteps` and `ChangedFilesCard`
// show a finished run from what its message recorded: the steps, and the files it
// changed with Undo (auto-apply) or Accept / Reject (review mode). Nothing here is a
// placeholder: an empty step list renders nothing at all.

import { useEffect, useId, useMemo, useState } from 'react'
import type { SketchEvent } from '../lib/contracts'
import { changedFiles, currentActivity, filesForMessage, fileStateFor, latestProgressUpdate, stepsFor, type RunFileDetails } from '../lib/runSummary'
import type { ChatMessage, RunFilesState, RunReceipt, RunStepSummary } from '../state/AppState'
import { ThinkingIndicator } from './ThinkingIndicator'
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Code,
  FileCode,
  FileText,
  Files,
  Folder,
  Search,
  Sparkles,
  Stop,
  Terminal,
  Undo,
  X,
  Zap,
} from './Icons'
import styles from './RunCards.module.css'

function StepIcon({ step }: { step: RunStepSummary }) {
  if (step.ok === false) return <AlertTriangle size={12} />
  switch (step.kind) {
    case 'read':
      return <FileText size={12} />
    case 'list':
      return <Folder size={12} />
    case 'search':
      return <Search size={12} />
    case 'edit':
      return <FileCode size={12} />
    case 'verify':
      return <Check size={12} />
    case 'think':
    case 'plan':
      return <Brain size={12} />
    case 'index':
      return <Zap size={12} />
    case 'command':
      return <Terminal size={12} />
    case 'skill':
      return <Sparkles size={12} />
    default:
      return <ChevronRight size={12} />
  }
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`
  const seconds = Math.round(ms / 1000)
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

function formatTokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n)
}

/**
 * The proof line under a reply: which checks really ran and how they ended, which
 * commands ran and what they exited with, and what the run cost in calls, tokens and
 * time — all read from the run's own events, never from what the model said.
 */
export function RunReceiptLine({ receipt }: { receipt: RunReceipt }) {
  const failed = receipt.checks.filter((check) => !check.ok)
  const failedCommands = receipt.commands.filter((command) => command.exitCode !== 0)
  const parts: string[] = []
  // Which model actually answered this message. The receipt carries the model the
  // PROVIDER named (a router alias when one resolved); when the provider named none we
  // only know the requested model, and it is labelled "(requested)" so the two are not
  // confused. This is the "history shows which model answered each message" guarantee.
  if (receipt.models.length > 0) {
    const names = receipt.models.join(', ')
    parts.push(receipt.modelsAnswered ? names : `${names} (requested)`)
  }
  if (receipt.durationMs !== null) parts.push(formatDuration(receipt.durationMs))
  if (receipt.modelCalls > 0) {
    // Logical calls, plus the automatic-retry count when any call was retried, so the
    // receipt shows the retries without inflating the call count.
    const retrySuffix = receipt.retries > 0 ? ` (${receipt.retries} retr${receipt.retries === 1 ? 'y' : 'ies'})` : ''
    parts.push(`${receipt.modelCalls} model call${receipt.modelCalls === 1 ? '' : 's'}${retrySuffix}`)
  }
  const tokens = receipt.tokens.in + receipt.tokens.out
  // Tokens are shown with their honesty: an estimate is marked, a call the provider gave
  // no usage for is "unknown" and NEVER shown as 0.
  if (tokens > 0) parts.push(`${formatTokens(tokens)}${receipt.tokensEstimated ? ' ~' : ' '}tokens${receipt.tokensEstimated ? ' (estimated)' : ''}`.replace('  ', ' '))
  if (receipt.tokensUnknownCalls > 0) {
    parts.push(`tokens unknown for ${receipt.tokensUnknownCalls} of ${receipt.modelCalls} call${receipt.modelCalls === 1 ? '' : 's'}`)
  }
  if (receipt.commands.length > 0) {
    parts.push(`${receipt.commands.length} command${receipt.commands.length === 1 ? '' : 's'} run${failedCommands.length > 0 ? ` (${failedCommands.length} non-zero)` : ''}`)
  }
  if (parts.length === 0 && receipt.checks.length === 0) return null
  return (
    <div className={styles.receipt} aria-label="What this run verifiably did">
      {receipt.checks.length > 0 &&
        (failed.length === 0 ? (
          <span className={styles.receiptOk} title={receipt.checks.map((c) => c.name).join(', ')}>
            <Check size={11} /> Verified: {receipt.checks.map((c) => c.name).join(', ')}
          </span>
        ) : (
          <span className={styles.receiptBad} title={failed.map((c) => c.name).join(', ')}>
            <AlertTriangle size={11} /> {failed.length} of {receipt.checks.length} check{receipt.checks.length === 1 ? '' : 's'} failed: {failed.map((c) => c.name).join(', ')}
          </span>
        ))}
      {parts.length > 0 && <span className={styles.receiptMeta}>{parts.join(' · ')}</span>}
    </div>
  )
}

export function StepList({ steps }: { steps: readonly RunStepSummary[] }) {
  if (steps.length === 0) return null
  return (
    <ul className={styles.steps}>
      {steps.map((step, index) => (
        <li
          key={index}
          className={`${styles.step} ${step.ok === false ? styles.stepBad : ''} ${step.kind === 'think' ? styles.stepThink : ''}`}
        >
          <span className={styles.stepIcon}>
            <StepIcon step={step} />
          </span>
          <span className={styles.stepText}>{step.text}</span>
        </li>
      ))}
    </ul>
  )
}

/** A finished run's steps, folded by default so the answer stays the focus. */
export function RunSteps({ steps }: { steps: readonly RunStepSummary[] }) {
  const [open, setOpen] = useState(false)
  if (steps.length === 0) return null
  return (
    <div className={styles.stepsFold}>
      <button type="button" className={styles.foldBtn} onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {steps.length} step{steps.length === 1 ? '' : 's'}
      </button>
      {open && <StepList steps={steps} />}
    </div>
  )
}

function elapsedLabel(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return seconds + 's'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes + 'm ' + String(seconds % 60).padStart(2, '0') + 's'
  return Math.floor(minutes / 60) + 'h ' + String(minutes % 60).padStart(2, '0') + 'm'
}

function ElapsedTime({ events }: { events: readonly SketchEvent[] }) {
  const [mountedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const start = events.find((event) => event.kind === 'run_started')?.ts ?? mountedAt
  const end = events.find((event) => event.kind === 'run_completed' || event.kind === 'run_failed')?.ts
  useEffect(() => {
    if (end !== undefined) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [end])
  const label = elapsedLabel((end ?? now) - start)
  return <span className={styles.elapsed} aria-live="off" title="Elapsed run time" aria-label={'Elapsed run time: ' + label}>{label}</span>
}

const FILE_STATES: Record<RunFilesState, string> = {
  applied: 'Changed', proposed: 'Proposed', accepted: 'Accepted', undone: 'Undone', rejected: 'Rejected',
}

function filesLabel(files: readonly RunFileDetails[], state?: RunFilesState): string {
  const count = files.length + ' file' + (files.length === 1 ? '' : 's')
  if (state === 'undone') return 'Changes to ' + count + ' were undone'
  if (state === 'rejected') return 'Proposed changes to ' + count + ' were rejected'
  const proposed = files.filter((file) => fileStateFor(file, state) === 'proposed').length
  if (proposed === files.length) return 'Proposed changes to ' + count
  if (proposed > 0) return count + ': ' + (files.length - proposed) + ' changed, ' + proposed + ' proposed'
  return 'Changed ' + count
}

function FileTotals({ files }: { files: readonly RunFileDetails[] }) {
  if (files.some((file) => file.countsKnown === false)) return null
  const added = files.reduce((sum, file) => sum + file.added, 0)
  const removed = files.reduce((sum, file) => sum + file.removed, 0)
  if (added === 0 && removed === 0) return null
  return <span className={styles.totals} aria-label={added + ' line' + (added === 1 ? '' : 's') + ' added, ' + removed + ' line' + (removed === 1 ? '' : 's') + ' removed'}>
    <span className={styles.fileAdd}>+{added}</span><span className={styles.fileDel}>−{removed}</span>
  </span>
}

interface FileListProps<T extends RunFileDetails> {
  files: readonly T[]
  state?: RunFilesState
  onOpenFile?: (file: T) => void
  canOpenFile?: (file: T) => boolean
  onReviewFile?: (file: T) => void
  canReviewFile?: (file: T) => boolean
}

/** Every file is inspectable, including saved runs whose source-code preview is gone. */
export function RunFileList<T extends RunFileDetails>({ files, state, onOpenFile, canOpenFile, onReviewFile, canReviewFile }: FileListProps<T>) {
  const [openFiles, setOpenFiles] = useState<Set<string>>(() => new Set())
  const listId = useId()
  return (
    <ul className={styles.files}>
      {files.map((file, index) => {
        // The producing message changes when a live run finishes; the file does not.
        const root = 'root' in file && typeof file.root === 'string' ? file.root : ''
        const key = root + '\0' + file.path
        const open = openFiles.has(key)
        const preview = file.preview ?? []
        const outcome = fileStateFor(file, state)
        const readable = outcome === 'applied' || outcome === 'accepted'
        const openable = onOpenFile !== undefined && (canOpenFile?.(file) ?? true)
        const detailId = listId + '-' + index
        return <li key={key} className={styles.fileItem}>
          <button type="button" className={styles.fileRow} onClick={() => setOpenFiles((previous) => {
            const next = new Set(previous)
            if (next.has(key)) next.delete(key)
            else next.add(key)
            return next
          })} aria-expanded={open} aria-controls={detailId} aria-label={(open ? 'Hide' : 'Show') + ' changes in ' + file.path} title={file.path}>
            <FileCode size={14} />
            <span className={styles.filePath}>{file.path}</span>
            {outcome !== 'applied' && <span className={styles.fileState} data-state={outcome}>{FILE_STATES[outcome]}</span>}
            {file.created && <span className={styles.fileNew}>New</span>}
            {file.countsKnown === false ? <span className={styles.fileState}>Changed</span> : <>
              <span className={styles.fileAdd}>+{file.added}</span><span className={styles.fileDel}>−{file.removed}</span>
            </>}
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
          {open && <div id={detailId} className={styles.fileDetail}>
            <div className={styles.fileDetailHead}>
              <span>{outcome === 'proposed' ? 'Proposed · not written yet' : FILE_STATES[outcome]}</span>
              {readable && openable && <button type="button" className={styles.openFileBtn} onClick={() => onOpenFile?.(file)}><Code size={12} />Open in Code</button>}
              {outcome === 'proposed' && onReviewFile && (canReviewFile?.(file) ?? true) && <button type="button" className={styles.openFileBtn} onClick={() => onReviewFile(file)}><FileCode size={12} />Review changes</button>}
            </div>
            {preview.length > 0 ? <pre className={styles.preview} tabIndex={0} aria-label={'Diff for ' + file.path}><code>
              {preview.map((line, lineIndex) => <span key={lineIndex} className={line === null ? styles.previewGap :
                line.kind === 'add' ? styles.previewAdd : line.kind === 'del' ? styles.previewDel : styles.previewSame}>
                {line === null ? '⋯' : (line.kind === 'add' ? '+ ' : line.kind === 'del' ? '− ' : '  ') + line.text}
              </span>)}
            </code></pre> : <p className={styles.empty}>
              {file.countsKnown !== false && file.added === 0 && file.removed === 0
                ? 'No net line changes.'
                : 'No inline diff is available for this recorded change.'}
            </p>}
            {file.previewTruncated && <p className={styles.previewNotice}>Preview shortened to 160 lines. {outcome === 'proposed' ? 'Review changes for the full patch.' : 'Open in Code for the full file.'}</p>}
            {readable && !openable && <p className={styles.previewNotice}>Open the original project to view this file in Code.</p>}
          </div>}
        </li>
      })}
    </ul>
  )
}

/** An in-flight run: animated brand, real status, elapsed time, and inspectable files. */
export function LiveRun({
  events, onStop, stopping, compact = false, onOpenFile, canOpenFile, onReview,
}: {
  events: readonly SketchEvent[]
  onStop: () => void
  stopping: boolean
  compact?: boolean
  onOpenFile?: (file: RunFileDetails) => void
  canOpenFile?: (file: RunFileDetails) => boolean
  onReview?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const detailsId = useId()
  const steps = useMemo(() => stepsFor(events, Infinity), [events])
  const files = useMemo(() => changedFiles(events), [events])
  const update = useMemo(() => latestProgressUpdate(events), [events])
  const status = stopping ? 'Stopping…' : currentActivity(events)
  const ended = events.some((event) => event.kind === 'run_completed' || event.kind === 'run_failed')
  const waiting = status === 'Waiting for your approval' || status === 'Waiting for your answer'
  const working = !stopping && !ended && !waiting
  return <section className={styles.live} aria-label="Live Sketch run" data-waiting={waiting || undefined}>
    <div className={styles.liveHead}>
      <ThinkingIndicator stage={status} compact={compact} active={working} expanded={expanded} controls={detailsId} onClick={() => setExpanded((open) => !open)} />
      <ElapsedTime events={events} />
      <button type="button" className={styles.stopBtn} onClick={onStop} disabled={stopping || ended}><Stop size={10} />{stopping ? 'Stopping' : 'Stop'}</button>
    </div>
    {update && <p className={styles.liveUpdate}><span>Latest update</span>{update}</p>}
    <div className={styles.liveSummary}>
      <button type="button" className={styles.filesToggle} onClick={() => setExpanded((open) => !open)} aria-expanded={expanded} aria-controls={detailsId}>
        <Files size={13} /><span>{files.length === 0 ? 'No file changes yet' : filesLabel(files)}</span><FileTotals files={files} />
      </button>
      {steps.length > 0 && <span className={styles.stepCount}>{steps.length} step{steps.length === 1 ? '' : 's'}</span>}
    </div>
    {expanded && <div id={detailsId} className={styles.liveDetails} role="region" aria-label="Run activity and files">
      <section className={styles.detailSection} aria-label="Changed files">
        <h4>Files <span>{files.length}</span></h4>
        {files.length > 0
          ? <RunFileList files={files} onOpenFile={onOpenFile} canOpenFile={canOpenFile} onReviewFile={onReview ? () => onReview() : undefined} />
          : <p className={styles.empty}>Files appear here as Sketch changes them. Proposed edits are marked separately.</p>}
      </section>
      <section className={styles.detailSection} aria-label="Live activity">
        <h4>Activity <span>{steps.length}</span></h4>
        {steps.length > 0 ? <StepList steps={steps} /> : <p className={styles.empty}>Waiting for the first activity from this run.</p>}
        <p className={styles.currentStep}><span data-active={working} />{status}</p>
      </section>
    </div>}
  </section>
}

/** A finished run's complete file list stays available after the animation ends. */
export function ChangedFilesCard({
  message, events, onUndo, onAccept, onReject, onReview, onOpenFile, canOpenFile, actionsAvailable = true,
}: {
  message: ChatMessage
  events: readonly SketchEvent[]
  onUndo: () => void | Promise<void>
  onAccept: () => void | Promise<void>
  onReject: () => void | Promise<void>
  onReview: () => void
  onOpenFile?: (file: RunFileDetails) => void
  canOpenFile?: (file: RunFileDetails) => boolean
  actionsAvailable?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const detailsId = useId()
  const files = useMemo(() => filesForMessage(message, events), [message, events])
  if (files.length === 0) return null
  const state = message.filesState ?? 'applied'
  const proposed = files.some((file) => fileStateFor(file, state) === 'proposed')
  const applied = files.some((file) => fileStateFor(file, state) === 'applied')
  const run = async (fn: () => void | Promise<void>) => {
    setBusy(true)
    try { await fn() } finally { setBusy(false) }
  }
  return <div className={styles.filesCard}>
    <button type="button" className={styles.filesHead} onClick={() => setExpanded((open) => !open)} aria-expanded={expanded} aria-controls={detailsId}>
      <Files size={14} /><span>{filesLabel(files, state)}</span><FileTotals files={files} />{expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
    </button>
    {expanded && <div id={detailsId}>
      <RunFileList files={files} state={state} onOpenFile={onOpenFile} canOpenFile={canOpenFile} onReviewFile={actionsAvailable ? () => onReview() : undefined} />
      {actionsAvailable && (applied && state === 'applied' || proposed || state === 'accepted') && <div className={styles.fileActions}>
        {applied && state === 'applied' && <button type="button" className={styles.actionBtn} disabled={busy} onClick={() => void run(onUndo)}><Undo size={12} />Undo changes</button>}
        {proposed && <>
          <button type="button" className={styles.actionBtn + ' ' + styles.primary} disabled={busy} onClick={() => void run(onAccept)}><Check size={12} />Accept all</button>
          <button type="button" className={styles.actionBtn} disabled={busy} onClick={() => void run(onReject)}><X size={12} />Reject</button>
          <button type="button" className={styles.actionBtn} disabled={busy} onClick={onReview}>Review hunk by hunk</button>
        </>}
        {state === 'accepted' && <span className={styles.settled}><Check size={12} />Applied</span>}
      </div>}
    </div>}
  </div>
}
