import { useMemo, useState } from 'react'
import { Activity, AlertCircle, CheckCircle, ChevronDown, Files, Folder, Search, X } from '../../components/Icons'
import { RunFileList, RunReceiptLine, StepList } from '../../components/RunCards'
import { SketchMark } from '../../components/SketchMark'
import { useFileActions } from '../../editor/useFileActions'
import { basename } from '../../editor/paths'
import { useOptionalAgentSession } from '../../lib/AgentSession'
import { useOptionalSketchEvents } from '../../lib/ClientProvider'
import type { SketchEvent } from '../../lib/contracts'
import { currentActivity, stepsFor } from '../../lib/runSummary'
import { useAppDispatch, useAppState, type ChatMessage } from '../../state/AppState'
import { artifactPath, artifactsFrom, latestArtifactsFrom } from './taskArtifacts'
import styles from './TaskDetails.module.css'

const NO_EVENTS: readonly SketchEvent[] = []

export function TaskDetails({ id, onClose, onAttention }: { id: string; onClose: () => void; onAttention: () => void }) {
  const { projectRoot, chatMessages, conversations, activeConversationId } = useAppState()
  const dispatch = useAppDispatch()
  const actions = useFileActions()
  const session = useOptionalAgentSession()
  const allEvents = useOptionalSketchEvents()
  const events = session?.liveEvents ?? NO_EVENTS
  const outputEvents = allEvents.length > 0 ? allEvents : events
  const [selectedRun, setSelectedRun] = useState('all')
  const [query, setQuery] = useState('')
  const conversation = conversations.find((item) => item.id === activeConversationId) ?? null
  const finished = useMemo(() => chatMessages.filter((msg) => msg.role === 'agent' && msg.runId).reverse(), [chatMessages])
  const liveId = session?.activeRunId ?? null
  const live = liveId !== null
  const selected = finished.find((run) => run.id === selectedRun) ?? (live ? null : finished[0] ?? null)
  const taskRoot = conversation?.root ?? projectRoot

  const liveMessage = useMemo<ChatMessage | null>(() => {
    if (liveId === null) return null
    const start = events.find((event) => event.kind === 'run_started')
    const declared = start?.payload['root']
    const root = typeof declared === 'string' ? declared : taskRoot
    return {
      id: 'live:' + liveId, runId: liveId, role: 'agent', content: '',
      timestamp: start?.ts ?? events[0]?.ts ?? 0,
      ...(root !== null ? { root } : {}),
    }
  }, [liveId, events, taskRoot])

  const files = useMemo(() => {
    if (selectedRun === 'all') return latestArtifactsFrom(
      liveMessage ? [...chatMessages, liveMessage] : chatMessages, conversation, outputEvents,
    )
    const message = selected ?? liveMessage
    return message ? artifactsFrom(message, conversation, outputEvents) : []
  }, [selectedRun, chatMessages, liveMessage, selected, conversation, outputEvents])
  const shown = useMemo(() => {
    const search = query.trim().toLowerCase()
    return search === '' ? files : files.filter((file) => file.path.toLowerCase().includes(search))
  }, [files, query])
  const progress = useMemo(() => stepsFor(events, Infinity), [events])
  const steps = selected ? selected.steps ?? [] : progress
  const showingLive = live && selected === null
  const needsApproval = session?.pendingApproval != null
  const needsAnswer = session?.pendingQuestion != null
  const stopping = liveId !== null && session?.wasStopped(liveId) === true
  const status = selected ? session?.wasStopped(selected.runId) ? 'Stopped' : selected.ok === false ? 'Incomplete' : 'Finished' :
    live ? stopping ? 'Stopping…' : currentActivity(events) : 'No runs yet'
  const working = showingLive && !stopping && !status.startsWith('Waiting for your') &&
    !events.some((event) => event.kind === 'run_completed' || event.kind === 'run_failed')
  const runCount = finished.length + Number(live)

  return (
    <section className={styles.inspector} id={id} aria-label="Task details">
      <header className={styles.header}>
        <h2>Task details</h2>
        <button type="button" className={styles.iconButton} aria-label="Close task details" title="Close task details" onClick={onClose}><X size={15} /></button>
      </header>
      <div className={styles.scroll}>
        <div className={styles.scope} title={taskRoot ?? undefined}><Folder size={15} /><span>{taskRoot ? basename(taskRoot) || taskRoot : 'No project open'}</span></div>
        {(needsApproval || needsAnswer) && <button type="button" className={styles.attention} onClick={onAttention}>
          <AlertCircle size={16} /><span>{needsApproval ? 'Review command approval' : 'Answer the agent'}</span><ChevronDown size={14} />
        </button>}
        {runCount > 0 && <label className={styles.runPicker}>
          <span>Run</span>
          <select value={selectedRun === 'all' ? 'all' : selected?.id ?? ''} onChange={(event) => { setSelectedRun(event.target.value); setQuery('') }}>
            <option value="all">All runs ({runCount})</option>
            {live && <option value="">Live run</option>}
            {finished.map((run, index) => <option key={run.id} value={run.id}>{finished.length - index}. {run.runMode === 'plan' ? 'Plan' : 'Run'} · {new Date(run.timestamp).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</option>)}
          </select>
        </label>}
        <section className={styles.group} aria-label="Run activity">
          <h3><Activity size={15} />Activity{selectedRun === 'all' && runCount > 1 && <span>Latest run</span>}</h3>
          <p className={styles.runStatus} data-running={working}><SketchMark size={20} animated={working} /><span>{status}</span></p>
          {steps.length > 0 && <div className={styles.activityScroll}><StepList steps={steps} /></div>}
          {selected?.receipt && <RunReceiptLine receipt={selected.receipt} />}
        </section>
        <section className={styles.group} aria-label="Run outputs">
          <h3><Files size={15} />Files{files.length > 0 && <span>{files.length}</span>}</h3>
          {selectedRun === 'all' && files.length > 0 && <p className={styles.filesNote}>All files in this task. Counts show the latest change to each file.</p>}
          {(files.length > 4 || query !== '') && <label className={styles.fileSearch}><Search size={13} /><input type="search" aria-label="Filter changed files" placeholder="Find a file…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>}
          {shown.length === 0
            ? <p className={styles.empty}>{query !== '' ? 'No files match this search.' : showingLive ? 'Files appear here as Sketch changes them.' : 'No files recorded for this run.'}</p>
            : <RunFileList key={selectedRun} files={shown}
                canOpenFile={(file) => artifactPath(projectRoot, file) !== null}
                onOpenFile={(file) => {
                  const path = artifactPath(projectRoot, file)
                  if (path === null) return
                  dispatch({ type: 'SET_MODE', payload: 'ide' })
                  void actions.openPath(path)
                }}
                canReviewFile={(file) => file.runId !== null && artifactPath(projectRoot, file) !== null}
                onReviewFile={(file) => dispatch({ type: 'OPEN_RUN_REVIEW', payload: file.runId })}
              />}
        </section>
        {!!selected?.receipt?.checks.length && <section className={styles.group} aria-label="Verification">
          <h3><CheckCircle size={15} />Checks</h3>
          <ul className={styles.checks}>{selected.receipt.checks.map((check) => <li key={check.name} data-ok={check.ok}>{check.ok ? <CheckCircle size={13} /> : <AlertCircle size={13} />}{check.name}<span>{check.ok ? 'Passed' : 'Failed'}</span></li>)}</ul>
        </section>}
      </div>
    </section>
  )
}
