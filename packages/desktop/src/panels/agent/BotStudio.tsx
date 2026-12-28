import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { AlertCircle, ArrowUp, Bot, Check, ChevronDown, Code, Copy, Database, Folder, GitBranch, MessageSquare, Pencil, Plus, Server, Shield, Stop, Trash, Users, X } from '../../components/Icons'
import { useConfirm } from '../../components/ConfirmDialog'
import { Markdown } from '../../components/Markdown'
import { basename } from '../../editor/paths'
import { useEngineStatus, useSketchClient, useSketchEvents } from '../../lib/ClientProvider'
import type { ProviderSettingsEntry } from '../../lib/contracts'
import { resolveApiKeyForRun } from '../../lib/secrets'
import { useAppDispatch, useAppState, scrubSecrets } from '../../state/AppState'
import { BOT_HISTORY_CLEARED, BOT_PROFILES_KEY, BOT_SESSIONS_KEY, BOT_TEMPLATES, DEFAULT_BOTS, MAX_BOT_INSTRUCTIONS, MAX_BOT_PROFILES, MAX_BOT_SESSIONS, botThreadHistory, implementationBrief, normalizeProfiles, normalizeSessions, sameWorkspace, teamHistory, type BotProfile, type SavedBotSession, type SavedTeamMessage } from './bots/catalog'
import styles from './BotStudio.module.css'

const botIcons = { frontend: Code, backend: Server, database: Database, pipelines: GitBranch }
const statusLabels: Record<string, string> = { idle: 'Ready', queued: 'Queued', working: 'Researching', discussing: 'Cross-reviewing', done: 'Finished', failed: 'Incomplete', cancelled: 'Stopped' }
interface LiveBot { status: string; text?: string }
const parseSaved = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null } }
const friendlyError = (error: unknown): string => scrubSecrets(error instanceof Error ? error.message : String(error)).slice(0, 800)
const newSwarmId = () => 'swarm-' + crypto.randomUUID()

/** Profiles are local instructions; actual specialist work is always an explicit engine call. */
export function BotStudio() {
  const state = useAppState()
  const dispatch = useAppDispatch()
  const client = useSketchClient()
  const engine = useEngineStatus()
  const events = useSketchEvents()
  const confirm = useConfirm()
  const id = useId()
  const [profiles, setProfiles] = useState(() => normalizeProfiles(parseSaved(BOT_PROFILES_KEY)))
  const [sessions, setSessions] = useState(() => normalizeSessions(parseSaved(BOT_SESSIONS_KEY)))
  const [workspaceMode, setWorkspaceMode] = useState<'team' | 'swarm'>('swarm')
  const [activeLane, setActiveLane] = useState('frontend')
  const [swarmId, setSwarmId] = useState(() => normalizeSessions(parseSaved(BOT_SESSIONS_KEY)).find((session) => session.kind === 'swarm' && sameWorkspace(state.projectRoot, session.root))?.swarmId ?? newSwarmId())
  const [selectedBots, setSelectedBots] = useState<string[]>(DEFAULT_BOTS.map((bot) => bot.id))
  const [editing, setEditing] = useState<BotProfile | null>(null)
  const [selectedSession, setSelectedSession] = useState<string | null>(null)
  const [teamTab, setTeamTab] = useState('team')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [recipient, setRecipient] = useState('frontend')
  const draftKey = workspaceMode === 'swarm' ? `swarm:${recipient}` : 'team'
  const draft = drafts[draftKey] ?? ''
  const setDraft = (value: string) => setDrafts((previous) => ({ ...previous, [draftKey]: value }))
  const [activeTeam, setActiveTeam] = useState<string | null>(null)
  const [liveGoal, setLiveGoal] = useState('')
  const [liveBots, setLiveBots] = useState<BotProfile[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [stopping, setStopping] = useState(false)
  const active = useRef<{ id: string; root: string; started: boolean; stopRequested: boolean } | null>(null)
  const latestRoot = useRef(state.projectRoot)
  latestRoot.current = state.projectRoot
  const input = useRef<HTMLTextAreaElement>(null)
  const busy = activeTeam !== null
  const tab = workspaceMode === 'swarm' ? activeLane : teamTab
  const projectSessions = useMemo(() => sessions.filter((session) => sameWorkspace(state.projectRoot, session.root)), [sessions, state.projectRoot])
  const laneThreadId = `${swarmId}-${activeLane}`
  const selected = workspaceMode === 'swarm'
    ? projectSessions.find((session) => session.id === laneThreadId && session.kind === 'swarm') ?? null
    : projectSessions.find((session) => session.id === selectedSession && session.kind !== 'swarm') ?? null
  const globalProvider = state.providers.find((entry) => entry.id === state.selectedProvider)
  const laneProfile = profiles.find((bot) => bot.id === activeLane) ?? profiles[0] ?? DEFAULT_BOTS[0]!
  const providerFor = (bot: BotProfile) => {
    const entry = bot.providerId ? state.providers.find((item) => item.id === bot.providerId) : globalProvider
    if (!entry) return undefined
    const model = bot.model && bot.providerId ? bot.model : entry.id === state.selectedProvider && state.selectedModel ? state.selectedModel : entry.model
    return model === entry.model ? entry : { ...entry, model }
  }
  const chosenBots = profiles.filter((bot) => recipient === 'team' ? selectedBots.includes(bot.id) : bot.id === recipient).slice(0, 4)
  const recipientProfile = profiles.find((bot) => bot.id === recipient) ?? laneProfile
  const provider = workspaceMode === 'swarm' && recipient !== 'team' ? providerFor(recipientProfile) : globalProvider
  const model = workspaceMode === 'team' ? state.selectedModel ?? provider?.model : provider?.model
  const needsModel = workspaceMode === 'swarm' ? chosenBots.some((bot) => !providerFor(bot)) : !provider
  const available = typeof client.teamRun === 'function'
  const disabledReason = !state.projectRoot ? 'Open a project to give your bots a shared workspace.'
    : !available ? 'This engine does not support bot teams. Restart Sketch with the updated engine.'
    : engine.state !== 'ready' ? 'Connect the engine before starting a team.'
    : chosenBots.length === 0 ? 'Select a bot to send this message.'
    : needsModel ? 'Choose a connected model for each selected bot.'
    : state.sessionRunActive && !busy ? 'Finish or stop the current task first.'
    : null

  // The page owns this run. Leaving it cancels its team rather than leaving an invisible bill.
  useEffect(() => () => {
    const running = active.current
    active.current = null
    if (running?.started) void client.cancel(running.id).catch(() => {})
    if (running) dispatch({ type: 'SET_SESSION_RUN_ACTIVE', payload: false })
  }, [client, dispatch, state.projectRoot])
  useEffect(() => {
    setDrafts({})
    setSelectedSession(null); setTeamTab('team'); setActiveLane('frontend'); setRecipient(workspaceMode === 'swarm' ? 'frontend' : 'team'); setEditing(null)
    setSwarmId(projectSessions.find((session) => session.kind === 'swarm')?.swarmId ?? newSwarmId())
    setActiveTeam(null); setLiveGoal(''); setLiveBots([]); setError(''); setNotice(''); setStopping(false)
  }, [client, state.projectRoot])
  useEffect(() => {
    const refreshHistory = () => {
      if (active.current) return
      setSessions(normalizeSessions(parseSaved(BOT_SESSIONS_KEY)))
      setSelectedSession(null)
    }
    window.addEventListener(BOT_HISTORY_CLEARED, refreshHistory)
    return () => window.removeEventListener(BOT_HISTORY_CLEARED, refreshHistory)
  }, [])

  const live = useMemo(() => {
    const bots: Record<string, LiveBot> = {}
    const messages: SavedTeamMessage[] = []
    for (const event of events) {
      const value = event.payload as Record<string, unknown>
      if (!activeTeam || event.runId !== activeTeam) continue
      if (value.teamId !== event.runId) continue
      if (event.kind === 'team_status' && typeof value.botId === 'string' && typeof value.status === 'string') {
        bots[value.botId] = { status: value.status, text: typeof value.text === 'string' ? value.text : undefined }
      }
      if (event.kind === 'team_message' && typeof value.from === 'string' && typeof value.text === 'string') {
        messages.push({ id: typeof value.id === 'string' ? value.id : event.id, from: value.from, to: typeof value.to === 'string' ? value.to : 'team', text: value.text.slice(0, 24_000), round: value.round === 2 ? 2 : 1 })
      }
    }
    return { bots, messages: messages.slice(-12) }
  }, [events, activeTeam])
  const outputs = busy ? liveBots.map((bot) => ({ ...bot, ...live.bots[bot.id], text: live.messages.filter((message) => message.from === bot.id).map((message) => message.text).join('\n\n') })) : selected?.bots ?? []
  const messages = busy ? live.messages : selected?.messages ?? []
  const shownBot = outputs.find((bot) => bot.id === tab) ?? (workspaceMode === 'swarm' ? selected?.bots.find((bot) => bot.id === activeLane) : undefined)
  const visibleLane = tab === activeLane ? selected?.bots[0] : undefined
  const availableLanes = visibleLane && !profiles.some((bot) => bot.id === visibleLane.id) ? [...profiles, visibleLane] : profiles
  const chatTabs = workspaceMode === 'swarm'
    ? availableLanes.map((bot) => {
      const saved = projectSessions.find((session) => session.id === `${swarmId}-${bot.id}` && session.kind === 'swarm')
      return { ...bot, status: busy && liveBots.some((entry) => entry.id === bot.id) ? live.bots[bot.id]?.status ?? 'queued' : saved?.bots[0]?.status ?? 'idle' }
    })
    : [{ id: 'team', name: 'Team', status: 'idle' }, ...outputs.map((bot) => ({ ...bot, status: bot.status ?? 'queued' }))]
  const activeStatus = chatTabs.find((bot) => bot.id === tab)?.status ?? 'idle'
  const activeTurn = workspaceMode === 'swarm' && busy && liveBots.some((bot) => bot.id === tab)
  const recentSessions = projectSessions.filter((session) => workspaceMode === 'swarm' ? session.kind === 'swarm' : session.kind !== 'swarm')
  const selectedCount = chosenBots.length
  const budget = state.agentPrefs.maxUsd
  const laneBudget = (budget / Math.max(1, selectedCount)).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 3 })

  const persist = <T,>(key: string, value: T, update: (next: T) => void): boolean => {
    try { localStorage.setItem(key, JSON.stringify(value)); update(value); return true }
    catch { setError('This device could not save the changes. Free some local storage and try again.'); return false }
  }
  const saveProfile = (event: FormEvent) => {
    event.preventDefault()
    if (!editing?.name.trim() || !editing.role.trim() || !editing.instructions.trim()) { setError('Give your bot a name, role and instructions.'); return }
    const exists = profiles.some((bot) => bot.id === editing.id)
    if (!exists && profiles.length >= MAX_BOT_PROFILES) { setError('You can save up to 12 bots. Remove a custom bot before adding another.'); return }
    const next = normalizeProfiles(exists ? profiles.map((bot) => bot.id === editing.id ? editing : bot) : [...profiles, editing])
    if (persist(BOT_PROFILES_KEY, next, setProfiles)) { setEditing(null); setError(''); setNotice('Bot saved on this device.'); }
  }
  const toggleBot = (botId: string) => {
    if (busy) return
    if (!selectedBots.includes(botId) && selectedBots.length === 4) { setNotice('Choose up to four bots. Deselect one to make room.'); return }
    setSelectedBots((old) => old.includes(botId) ? old.filter((value) => value !== botId) : [...old, botId]); setNotice('')
  }
  const newTask = () => {
    if (busy) return
    setSelectedSession(null); setTeamTab('team'); setDraft(''); setRecipient('team'); setNotice(''); setError(''); input.current?.focus()
  }
  const newSwarm = () => {
    if (busy) return
    setDrafts({})
    setSwarmId(newSwarmId()); setActiveLane('frontend'); setRecipient('frontend'); setNotice(''); setError(''); input.current?.focus()
  }
  const setMode = (next: 'team' | 'swarm') => {
    if (busy || next === workspaceMode) return
    setWorkspaceMode(next); setRecipient(next === 'swarm' ? activeLane : 'team'); setNotice(''); setError('')
  }
  const changeRecipient = (next: string) => {
    if (workspaceMode === 'team') { setRecipient(next); return }
    setRecipient(next)
    if (next !== 'team') setActiveLane(next)
  }
  const selectTab = (botId: string) => {
    if (workspaceMode === 'team') { setTeamTab(botId); return }
    changeRecipient(botId)
  }
  const openSession = (session: SavedBotSession) => {
    if (busy) return
    setDrafts({})
    setWorkspaceMode(session.kind === 'swarm' ? 'swarm' : 'team')
    if (session.kind === 'swarm' && session.swarmId && session.laneId) {
      setSwarmId(session.swarmId); setActiveLane(session.laneId); setRecipient(session.laneId)
    } else { setSelectedSession(session.id); setTeamTab('team'); setRecipient('team') }
    setError(''); setNotice('')
  }
  const startSwarm = async (goal: string, chosen: BotProfile[]) => {
    const root = state.projectRoot
    if (!root || !client.teamRun || !chosen.length || active.current) return
    const groupId = swarmId
    const teamId = 'swarm-run-' + crypto.randomUUID()
    const createdAt = new Date().toISOString()
    const botProviders: Record<string, ProviderSettingsEntry> = Object.create(null)
    for (const bot of chosen) {
      const entry = providerFor(bot)
      if (!entry) return
      botProviders[bot.id] = entry
    }
    const operation = { id: teamId, root, started: false, stopRequested: false }
    active.current = operation
    setActiveTeam(teamId)
    setLiveGoal(goal)
    setLiveBots(chosen)
    setError('')
    setNotice(chosen.length === 1 ? 'Starting ' + chosen[0]?.name + '…' : 'Starting ' + chosen.length + ' chats. Up to two run at once.')
    setStopping(false)
    dispatch({ type: 'SET_SESSION_RUN_ACTIVE', payload: true })
    try {
      const histories: Record<string, Array<{ role: 'user' | 'assistant'; content: string }>> = Object.create(null)
      const botApiKeys: Record<string, string> = Object.create(null)
      const credentials = new Map<string, Promise<string | null>>()
      await Promise.all(chosen.map(async (bot) => {
        const botProvider = botProviders[bot.id]!
        const id = `${groupId}-${bot.id}`
        const previous = projectSessions.find((session) => session.id === id && session.kind === 'swarm') ?? null
        histories[bot.id] = botThreadHistory(previous)
        let credential = credentials.get(botProvider.id)
        if (!credential) {
          credential = resolveApiKeyForRun(botProvider.id, () => {
            if (active.current === operation) setNotice('The stored credential could not be read. The engine will check whether this model can run without it.')
          })
          credentials.set(botProvider.id, credential)
        }
        const apiKey = await credential
        if (apiKey) botApiKeys[bot.id] = apiKey
      }))
      if (operation.stopRequested || active.current !== operation) return
      operation.started = true
      setDraft('')
      const result = await client.teamRun({ root, goal, bots: chosen, teamId, isolated: true }, {
        botProviders,
        maxIterations: Math.min(6, state.agentPrefs.maxIterations),
        botHistories: histories,
        botApiKeys,
        budget: { maxCalls: 24, maxTokens: 160_000, maxUsd: state.agentPrefs.maxUsd, onBreach: 'stop' },
      })
      if (active.current !== operation || !sameWorkspace(latestRoot.current, root)) return
      const withoutChosen = sessions.filter((item) => !chosen.some((bot) => item.id === `${groupId}-${bot.id}`))
      const completed = chosen.map((bot) => {
        const id = `${groupId}-${bot.id}`
        const previous = projectSessions.find((session) => session.id === id && session.kind === 'swarm') ?? null
        const output = result.bots.find((entry) => entry.id === bot.id)
        const answer = output?.text || (output?.status === 'cancelled' ? 'This turn was stopped.' : 'This chat did not finish. Review the run and retry here.')
        const [saved] = normalizeSessions([{
          id, swarmId: groupId, laneId: bot.id, kind: 'swarm', root,
          goal: previous?.goal ?? goal, createdAt: previous?.createdAt ?? createdAt,
          summary: answer, ok: output?.status === 'done', cancelled: output?.status === 'cancelled',
          bots: [{ ...bot, status: output?.status ?? 'failed', text: answer }],
          messages: result.messages.filter((message) => message.from === bot.id),
          history: [...(previous?.history ?? []), { role: 'user', content: goal }, { role: 'assistant', content: answer }],
        }])
        return saved
      }).filter((lane): lane is NonNullable<typeof lane> => lane !== undefined)
      const next = [...completed, ...withoutChosen].slice(0, MAX_BOT_SESSIONS)
      setSessions(next)
      if (!persist(BOT_SESSIONS_KEY, next, setSessions)) return
      if (sameWorkspace(latestRoot.current, root)) setNotice(operation.stopRequested
        ? `${completed.length} chat${completed.length === 1 ? '' : 's'} saved. Any unfinished lanes were stopped.`
        : `${completed.filter((lane) => lane.ok).length} of ${completed.length} chats finished.`)
    } catch (err) {
      if (active.current === operation) { setError(friendlyError(err)); setDraft(goal) }
    } finally {
      if (active.current === operation) {
        active.current = null
        setActiveTeam(null)
        setStopping(false)
        dispatch({ type: 'SET_SESSION_RUN_ACTIVE', payload: false })
      }
    }
  }
  const start = async (event?: FormEvent) => {
    event?.preventDefault()
    const root = state.projectRoot
    if (active.current || disabledReason || !draft.trim() || !root || !client.teamRun) return
    const isSwarm = workspaceMode === 'swarm'
    const chosen = chosenBots
    if (!chosen.length) { setError('Choose at least one bot.'); return }
    const teamId = 'team-' + crypto.randomUUID()
    const goal = draft.trim().slice(0, 8_000)
    if (isSwarm) { await startSwarm(goal, chosen); return }
    if (!provider) return
    const history = teamHistory(selected)
    active.current = { id: teamId, root, started: false, stopRequested: false }
    setActiveTeam(teamId); setLiveGoal(goal); setLiveBots(chosen); setTeamTab(recipient); setError(''); setNotice(''); setStopping(false)
    dispatch({ type: 'SET_SESSION_RUN_ACTIVE', payload: true })
    try {
      const apiKey = await resolveApiKeyForRun(provider.id, () => {
        if (active.current?.id === teamId) setNotice('The stored credential could not be read. The engine will check whether this model can run without it.')
      })
      if (active.current?.id !== teamId) return
      active.current.started = true
      setDraft('')
      const result = await client.teamRun({ root, goal, bots: chosen, teamId }, {
        provider: model && model !== provider.model ? { ...provider, model } : provider,
        ...(apiKey ? { apiKey } : {}),
        maxIterations: Math.min(6, state.agentPrefs.maxIterations), contextBudgetTokens: 6_000, history,
        budget: { maxCalls: 40, maxTokens: 160_000, maxUsd: state.agentPrefs.maxUsd, onBreach: 'stop' },
      })
      if (active.current?.id !== teamId || !sameWorkspace(latestRoot.current, root)) return
      const [saved] = normalizeSessions([{
        id: result.teamId,
        root,
        goal,
        createdAt: new Date().toISOString(),
        summary: result.summary,
        ok: result.ok,
        cancelled: result.cancelled,
        bots: result.bots,
        messages: result.messages,
        kind: 'team',
      }])
      if (!saved) throw new Error('The team returned an unreadable result. Check the engine log.')
      const next = [saved, ...sessions.filter((item) => item.id !== saved.id)].slice(0, MAX_BOT_SESSIONS)
      setSessions(next)
      setSelectedSession(saved.id); setRecipient('team'); setTeamTab('team')
      if (persist(BOT_SESSIONS_KEY, next, setSessions)) setNotice(saved.cancelled ? 'Team stopped. Completed findings are kept below.' : saved.ok ? 'Cross-review complete.' : 'Some bots could not finish. Review their results before continuing.')
    } catch (err) {
      if (active.current?.id === teamId) { setError(friendlyError(err)); setDraft(goal); }
    } finally {
      if (active.current?.id === teamId) {
        active.current = null; setActiveTeam(null); setStopping(false)
        dispatch({ type: 'SET_SESSION_RUN_ACTIVE', payload: false })
      }
    }
  }
  const stop = async () => {
    if (!active.current || active.current.stopRequested) return
    const operation = active.current
    operation.stopRequested = true
    if (!active.current.started) {
      active.current = null; setActiveTeam(null)
      dispatch({ type: 'SET_SESSION_RUN_ACTIVE', payload: false }); setNotice('Stopped before contacting the model.'); return
    }
    setStopping(true)
    try {
      const result = await client.cancel(operation.id)
      if (active.current !== operation) return
      if (!result.cancelled) { operation.stopRequested = false; setNotice(result.detail || 'The team has already finished.'); setStopping(false); }
    } catch (err) { if (active.current === operation) { operation.stopRequested = false; setError('Could not stop the team: ' + friendlyError(err)); setStopping(false) } }
  }
  const handoff = () => {
    if (!selected?.ok || busy || state.sessionRunActive || !sameWorkspace(selected.root, state.projectRoot)) return
    dispatch({ type: 'NEW_CONVERSATION' })
    dispatch({ type: 'SET_AGENT_PREFS', payload: { mode: 'agent' } })
    dispatch({ type: 'SEED_COMPOSER', payload: { text: implementationBrief(selected) } })
    dispatch({ type: 'FOCUS_COMPOSER' })
  }
  const onComposerKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void start(); }
  }
  const clearHistory = async () => {
    const root = state.projectRoot
    if (busy || !root) return
    const answer = await confirm({
      title: 'Clear bot history?',
      message: 'Delete the saved bot conversations for this project from this device.',
      buttons: [{ id: 'clear', label: 'Clear history', kind: 'danger' }, { id: 'cancel', label: 'Cancel' }],
    })
    if (answer !== 'clear' || active.current || !sameWorkspace(latestRoot.current, root)) return
    const next = sessions.filter((session) => !sameWorkspace(root, session.root))
    if (persist(BOT_SESSIONS_KEY, next, setSessions)) {
      setSelectedSession(null)
      if (workspaceMode === 'swarm') newSwarm()
      else newTask()
      setNotice('Saved bot conversations for this project cleared.')
    }
  }
  const copyHandoff = async () => {
    if (!selected) return
    try {
      await navigator.clipboard.writeText(implementationBrief(selected))
      setNotice('Handoff copied.')
    } catch { setError('Could not copy the handoff.') }
  }

  return (
    <section className={styles.page} aria-label="Bot studio">
      <header className={styles.header}>
        <div className={styles.title}><Users size={21} /><h1>Bots &amp; teams</h1></div>
        <div className={styles.headerActions}>
          <div className={styles.workspaceToggle} role="group" aria-label="Bot workspace">
            <button type="button" aria-pressed={workspaceMode === 'swarm'} onClick={() => setMode('swarm')} disabled={busy}>Swarm</button>
            <button type="button" aria-pressed={workspaceMode === 'team'} onClick={() => setMode('team')} disabled={busy}>Shared review</button>
          </div>
          <button type="button" className={styles.secondary} disabled={busy} onClick={workspaceMode === 'swarm' ? newSwarm : newTask}><Plus size={14} />{workspaceMode === 'swarm' ? 'New swarm' : 'New team task'}</button>
        </div>
      </header>
      <div className={styles.workspace}>
        <aside className={styles.roster} aria-label="Your bots">
          <div className={styles.rosterHeading}><h2>{workspaceMode === 'swarm' ? 'Independent lanes' : 'Your team'}</h2><span>{selectedBots.length}/4 selected</span></div>
          <div className={styles.botList}>{profiles.map((bot) => {
            const Icon = botIcons[bot.id as keyof typeof botIcons] ?? Bot
            return <div className={styles.botRow} key={bot.id} data-selected={selectedBots.includes(bot.id)}>
              <label><input type="checkbox" checked={selectedBots.includes(bot.id)} disabled={busy} onChange={() => toggleBot(bot.id)} /><span className={styles.botIcon}><Icon size={17} /></span><span><strong>{bot.name}</strong><small>{bot.role}</small></span></label>
              <button type="button" className={styles.iconButton} aria-label={'Configure ' + bot.name} title={'Configure ' + bot.name} disabled={busy} onClick={() => { setEditing({ ...bot }); setError(''); }}><Pencil size={13} /></button>
            </div>
          })}</div>
          <button type="button" className={styles.addBot} disabled={busy || profiles.length >= MAX_BOT_PROFILES} onClick={() => { setEditing({ id: 'bot-' + crypto.randomUUID(), name: '', role: '', instructions: '' }); setError(''); }}><Plus size={14} />Create a bot</button>
          {editing && <form className={styles.profileEditor} aria-label="Configure bot" onSubmit={saveProfile}>
            <div className={styles.rosterHeading}><h2>{profiles.some((bot) => bot.id === editing.id) ? 'Configure bot' : 'Create bot'}</h2><button type="button" className={styles.iconButton} aria-label="Close bot configuration" onClick={() => setEditing(null)}><X size={14} /></button></div>
            {!profiles.some((bot) => bot.id === editing.id) && (
              <label>Start from a template
                <select value="" onChange={(event) => {
                  const template = BOT_TEMPLATES.find((item) => item.name === event.target.value)
                  if (template) setEditing({ ...editing, ...template })
                }}>
                  <option value="">Choose a template…</option>
                  {BOT_TEMPLATES.map((template) => <option key={template.name}>{template.name}</option>)}
                </select>
              </label>
            )}
            <label>Name<input maxLength={40} value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} autoFocus required /></label>
            <label>Role<input maxLength={80} value={editing.role} onChange={(event) => setEditing({ ...editing, role: event.target.value })} required /></label>
            <label>Instructions<textarea rows={7} maxLength={MAX_BOT_INSTRUCTIONS} value={editing.instructions} onChange={(event) => setEditing({ ...editing, instructions: event.target.value })} required /></label>
            <label>Provider for this bot
              <select value={editing.providerId ?? ''} onChange={(event) => setEditing({ ...editing, providerId: event.target.value || undefined, model: undefined })}>
                <option value="">Workspace default{globalProvider ? ' · ' + globalProvider.label : ''}</option>
                {editing.providerId && !state.providers.some((entry) => entry.id === editing.providerId) && <option value={editing.providerId}>Unavailable provider</option>}
                {state.providers.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
              </select>
            </label>
            {editing.providerId && <label>Model override
              <input maxLength={200} placeholder={providerFor({ ...editing, model: undefined })?.model ?? 'Provider model ID'} value={editing.model ?? ''} onChange={(event) => setEditing({ ...editing, model: event.target.value })} />
            </label>}
            <p>Saved on this device. Model overrides apply in Swarm.</p>
            <div className={styles.profileActions}><button type="submit" className={styles.primary}><Check size={13} />Save bot</button>{DEFAULT_BOTS.some((bot) => bot.id === editing.id)
              ? <button type="button" className={styles.textButton} onClick={() => setEditing({ ...DEFAULT_BOTS.find((bot) => bot.id === editing.id)! })}>Reset instructions</button>
              : profiles.some((bot) => bot.id === editing.id) && <button type="button" className={styles.textButton} onClick={() => {
                if (persist(BOT_PROFILES_KEY, profiles.filter((bot) => bot.id !== editing.id), setProfiles)) {
                  setSelectedBots((old) => old.filter((botId) => botId !== editing.id))
                  setEditing(null); setNotice('Custom bot deleted.')
                }
              }}><Trash size={12} />Delete</button>}</div>
          </form>}
          {projectSessions.length > 0 && (
            <section className={styles.recent} aria-label="Saved bot conversations">
              <div className={styles.rosterHeading}>
                <h2>{workspaceMode === 'swarm' ? 'Recent chats' : 'Recent reviews'}</h2>
                <button type="button" className={styles.iconButton} disabled={busy} aria-label="Clear this project's bot history" title="Clear this project's bot history" onClick={() => { void clearHistory() }}><Trash size={13} /></button>
              </div>
              {recentSessions.map((session) => (
                <button type="button" key={session.id} className={styles.recentTask} disabled={busy} aria-current={selected?.id === session.id ? 'true' : undefined} onClick={() => openSession(session)}>
                  <MessageSquare size={13} />
                  <span>{session.kind === 'swarm' ? <strong>{session.bots[0]?.name}</strong> : null}{session.goal}</span>
                </button>
              ))}
            </section>
          )}
        </aside>
        <main className={styles.main}>
          <div className={styles.conversation}>
            {(selected || busy || workspaceMode === 'swarm') ? <>
              {workspaceMode === 'team' && (
                <div className={styles.taskHeading}>
                  <div className={styles.scope}><Folder size={13} />{state.projectRoot ? basename(state.projectRoot) : 'No project'}</div>
                  <h2>{busy ? liveGoal : selected?.goal}</h2>
                </div>
              )}
              <div className={styles.tabs} role="tablist" aria-label={workspaceMode === 'swarm' ? 'Independent chats' : 'Team views'}>
                {chatTabs.map((bot, index) => (
                  <button type="button" key={bot.id} id={id + '-tab-' + bot.id} role="tab" aria-selected={tab === bot.id} aria-controls={id + '-panel'}
                    tabIndex={tab === bot.id ? 0 : -1} onClick={() => selectTab(bot.id)}
                    onKeyDown={(event) => {
                      const last = chatTabs.length - 1
                      const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key]
                      if (next === undefined || !chatTabs[next]) return
                      event.preventDefault()
                      const nextId = chatTabs[next].id
                      selectTab(nextId)
                      document.getElementById(id + '-tab-' + nextId)?.focus()
                    }}
                  >
                    {bot.id === 'team' ? <Users size={13} /> : <i className={styles.statusDot} data-status={bot.status} aria-label={statusLabels[bot.status]} title={statusLabels[bot.status]} />}
                    {bot.name}
                  </button>
                ))}
              </div>
              <div className={styles.results} id={id + '-panel'} role="tabpanel" aria-labelledby={id + '-tab-' + tab} tabIndex={0}>
                {tab === 'team' && workspaceMode !== 'swarm' ? <>
                  {busy && <div className={styles.progress} role="status"><span className={styles.liveMark} /><span>{stopping ? 'Stopping the team…' : messages.some((message) => message.round === 2) ? 'Bots are reviewing one another’s findings.' : 'Your specialists are inspecting the project.'}<small>Up to two bots work at once. Each receives the team’s findings for cross-review.</small></span></div>}
                  {messages.length > 0 && <section className={styles.discussion} aria-label="Shared team discussion">{messages.map((message, index) => <details className={styles.message} key={message.id + '-' + index} open={message.round === 2}><summary><span className={styles.messageAvatar}>{(outputs.find((bot) => bot.id === message.from)?.name ?? message.from).slice(0, 1)}</span><strong>{outputs.find((bot) => bot.id === message.from)?.name ?? message.from}</strong><span>to team</span><small>{message.round === 2 ? 'Cross-review' : 'Findings'}</small><ChevronDown size={13} /></summary><Markdown text={message.text} /></details>)}</section>}
                  {!busy && selected?.summary && <section className={styles.summary}><h3>Team handoff</h3><Markdown text={selected.summary} /></section>}
                </> : (shownBot || workspaceMode === 'swarm') && (
                  <section className={styles.botOutput}>
                    <div className={styles.botOutputHead}>
                      <div>
                        <h3>{shownBot?.name ?? laneProfile.name}</h3>
                        <span>{shownBot?.role ?? laneProfile.role}</span>
                        {workspaceMode === 'swarm' && <span className={styles.laneModel}>{providerFor(laneProfile)?.model ?? 'No model connected'}</span>}
                      </div>
                      <span className={styles.outcome} data-ok={activeStatus === 'done'} role="status">{statusLabels[activeStatus] ?? activeStatus}</span>
                    </div>
                    {workspaceMode === 'swarm' ? (
                      <div className={styles.transcript} role="log" aria-label={laneProfile.name + ' chat'}>
                        {selected?.history?.map((turn, index) => (
                          <div className={styles.turn} key={index} data-author={turn.role}>
                            <strong>{turn.role === 'user' ? 'You' : shownBot?.name ?? laneProfile.name}</strong>
                            <Markdown text={turn.content} />
                          </div>
                        ))}
                        {activeTurn && (
                          <>
                            <div className={styles.turn} data-author="user"><strong>You</strong><Markdown text={liveGoal} /></div>
                            {shownBot?.text && <div className={styles.turn}><strong>{shownBot.name}</strong><Markdown text={shownBot.text} /></div>}
                          </>
                        )}
                        {!selected?.history?.length && !activeTurn && <p className={styles.waiting}>Ask {laneProfile.name} to inspect the project, make a plan, or review a change.</p>}
                      </div>
                    ) : shownBot?.text ? <Markdown text={shownBot.text} /> : <p className={styles.waiting}>Findings will appear here when the bot finishes its turn.</p>}
                  </section>
                )}
                {!busy && selected && (
                  <div className={styles.handoffActions}>
                    <button type="button" className={styles.primary} disabled={state.sessionRunActive || !selected.ok} onClick={handoff}><ArrowUp size={14} />Draft implementation</button>
                    <button type="button" className={styles.secondary} onClick={() => { void copyHandoff() }}><Copy size={13} />Copy handoff</button>
                    <span>Review the prompt in a new task before starting implementation.</span>
                  </div>
                )}
              </div>
            </> : <div className={styles.welcome}><span className={styles.welcomeIcon}><Users size={30} /></span><h2>One goal.<br />A few good specialists.</h2><p>Give your team a brief. They inspect the project, share findings, and cross-check how the pieces fit.</p><div className={styles.example}><span>Try a shared brief</span><button type="button" onClick={() => { setDraft('Plan a complete feature for this project. Coordinate the interface, API, data model and integration checks. Identify the contracts each specialist needs from the others.'); input.current?.focus(); }}>Plan a feature across the whole stack<ArrowUp size={14} /></button></div></div>}
          </div>
          <div className={styles.composerArea}>
            {error && <p className={styles.error} role="alert"><AlertCircle size={14} />{error}</p>}
            {notice && <p className={styles.notice} role="status">{notice}</p>}
            {disabledReason && !busy && <p className={styles.hint}>{disabledReason}{needsModel && state.projectRoot && <button type="button" onClick={() => dispatch({ type: 'OPEN_SETTINGS', payload: 'models' })}>Model settings</button>}</p>}
            <form className={styles.composer} onSubmit={(event) => { void start(event); }}>
              <textarea ref={input} aria-label={workspaceMode === 'swarm' ? 'Independent chat brief' : 'Shared team brief'}
                placeholder={workspaceMode === 'swarm' ? recipient === 'team' ? 'Send the same brief to each selected bot…' : 'Message ' + recipientProfile.name + '…' : 'What should the team review?'}
                value={draft} maxLength={8_000} rows={3} disabled={busy} onChange={(event) => setDraft(event.target.value)} onKeyDown={onComposerKey} />
              <div className={styles.composerBar}>
                <label className={styles.recipient}>
                  <Users size={13} />
                  <select aria-label="Message recipient" value={recipient} disabled={busy} onChange={(event) => changeRecipient(event.target.value)}>
                    <option value="team">{workspaceMode === 'swarm' ? 'Selected bots' : 'Team'} ({selectedBots.length})</option>
                    {availableLanes.map((bot) => <option value={bot.id} key={bot.id}>{bot.name}</option>)}
                  </select>
                  <ChevronDown size={12} />
                </label>
                {(workspaceMode === 'team' || recipient !== 'team') && (
                  <span className={styles.model} title={model}>{model ?? 'Choose a model'}</span>
                )}
                {busy ? (
                  <button type="button" className={styles.send} aria-label="Stop bot run" title="Stop bot run" disabled={stopping} onClick={() => { void stop() }}><Stop size={14} /></button>
                ) : (
                  <button type="submit" className={styles.send} aria-label="Send to bots" title={disabledReason ?? 'Send to bots'} disabled={!!disabledReason || !draft.trim()}><ArrowUp size={17} /></button>
                )}
              </div>
            </form>
            <p className={styles.composerNote}>
              <Shield size={11} />
              {workspaceMode === 'swarm'
                ? <>Independent chats · Read only{selectedCount > 0 && ' · ' + laneBudget + ' per chat'}</>
                : <>Shared findings · Read only · ${budget.toFixed(2)} total limit</>}
            </p>
          </div>
        </main>
      </div>
    </section>
  )
}
