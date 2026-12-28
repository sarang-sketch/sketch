import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appReducer, initialAppState, loadPersistedState, savePersistedState, type AppState } from '../state/AppState'
import { codeAgentVisible, coworkSidebarVisible, NARROW_CODE_AGENT_PX, NARROW_COWORK_PX, toggleCodeAgent, toggleSidebar } from './workbenchLayout'

const state = (overrides: Partial<AppState> = {}): AppState => ({ ...initialAppState, ...overrides })
beforeEach(() => localStorage.clear())
afterEach(() => localStorage.clear())

describe('responsive Cowork sidebar', () => {
  it('uses the saved preference at the desktop boundary and an explicit overlay below it', () => {
    const open = state({ sidebarCollapsed: false, coworkSidebarOverlay: false })
    expect(coworkSidebarVisible(open, NARROW_COWORK_PX)).toBe(true)
    expect(coworkSidebarVisible(open, NARROW_COWORK_PX - 1)).toBe(false)
    const collapsed = state({ sidebarCollapsed: true, coworkSidebarOverlay: true })
    expect(coworkSidebarVisible(collapsed, NARROW_COWORK_PX)).toBe(false)
    expect(coworkSidebarVisible(collapsed, NARROW_COWORK_PX - 1)).toBe(true)
  })

  it.each([true, false])('opens and closes a narrow overlay without changing sidebarCollapsed=%s', (sidebarCollapsed) => {
    const original = state({ mode: 'agent', sidebarCollapsed, coworkSidebarOverlay: false })
    const opened = appReducer(original, toggleSidebar(original, 600))
    expect(coworkSidebarVisible(opened, 600)).toBe(true)
    expect(opened.sidebarCollapsed).toBe(sidebarCollapsed)
    const closed = appReducer(opened, toggleSidebar(opened, 600))
    expect(coworkSidebarVisible(closed, 600)).toBe(false)
    expect(closed.sidebarCollapsed).toBe(sidebarCollapsed)
    expect(coworkSidebarVisible(closed, 1440)).toBe(!sidebarCollapsed)
  })

  it('changes the desktop preference only for a desktop sidebar action', () => {
    const original = state({ mode: 'agent', sidebarCollapsed: false })
    expect(toggleSidebar(original, 1440)).toEqual({ type: 'TOGGLE_SIDEBAR' })
    expect(appReducer(original, toggleSidebar(original, 1440)).sidebarCollapsed).toBe(true)
  })

  it('targets the Code side panel independently of Cowork width and preference', () => {
    const original = state({ mode: 'ide', sidebarCollapsed: true, coworkSidebarOverlay: true, ideActivePanel: 'explorer' })
    expect(toggleSidebar(original, 600)).toEqual({ type: 'TOGGLE_IDE_SIDE_PANEL' })
    const changed = appReducer(original, toggleSidebar(original, 600))
    expect(changed.ideActivePanel).toBeNull()
    expect(changed.sidebarCollapsed).toBe(true)
    expect(changed.coworkSidebarOverlay).toBe(true)
  })
})

describe('responsive Code agent', () => {
  it('uses explicit visibility below 1000px and the saved pane preference at 1000px', () => {
    const open = state({ rightPanelCollapsed: false, codeAgentOverlay: false })
    expect(codeAgentVisible(open, NARROW_CODE_AGENT_PX)).toBe(true)
    expect(codeAgentVisible(open, NARROW_CODE_AGENT_PX - 1)).toBe(false)
    const collapsed = state({ rightPanelCollapsed: true, codeAgentOverlay: true })
    expect(codeAgentVisible(collapsed, NARROW_CODE_AGENT_PX)).toBe(false)
    expect(codeAgentVisible(collapsed, NARROW_CODE_AGENT_PX - 1)).toBe(true)
  })

  it.each([true, false])('toggles and dismisses a narrow agent without changing rightPanelCollapsed=%s', (rightPanelCollapsed) => {
    const original = state({ mode: 'ide', rightPanelCollapsed, codeAgentOverlay: false })
    expect(toggleCodeAgent(900)).toEqual({ type: 'TOGGLE_RIGHT_PANEL', payload: 'overlay' })
    const opened = appReducer(original, toggleCodeAgent(900))
    expect(codeAgentVisible(opened, 900)).toBe(true)
    expect(opened.rightPanelCollapsed).toBe(rightPanelCollapsed)
    const dismissed = appReducer(opened, { type: 'CLOSE_CODE_AGENT_OVERLAY' })
    expect(codeAgentVisible(dismissed, 900)).toBe(false)
    expect(dismissed.rightPanelCollapsed).toBe(rightPanelCollapsed)
    expect(codeAgentVisible(dismissed, 1440)).toBe(!rightPanelCollapsed)
  })

  it('persists a desktop toggle and keeps its overlay state separate', () => {
    const original = state({ mode: 'ide', rightPanelCollapsed: false, codeAgentOverlay: true })
    const changed = appReducer(original, toggleCodeAgent(1440))
    expect(changed.rightPanelCollapsed).toBe(true)
    expect(changed.codeAgentOverlay).toBe(true)
    expect(codeAgentVisible(changed, 1440)).toBe(false)
  })
})

describe('ephemeral layout state', () => {
  it('clears narrow overlays when switching workspaces or entering focus mode', () => {
    const original = state({ mode: 'agent', sidebarCollapsed: true, rightPanelCollapsed: true, coworkSidebarOverlay: true, codeAgentOverlay: true })
    const switched = appReducer(original, { type: 'SET_MODE', payload: 'ide' })
    expect(switched).toMatchObject({ mode: 'ide', coworkSidebarOverlay: false, codeAgentOverlay: false, sidebarCollapsed: true, rightPanelCollapsed: true })
    const focused = appReducer(original, { type: 'TOGGLE_FOCUS_MODE' })
    expect(focused).toMatchObject({ focusMode: true, coworkSidebarOverlay: false, codeAgentOverlay: false })
    expect(appReducer(original, { type: 'SET_MODE', payload: 'agent' })).toBe(original)
  })

  it('opens the Code agent and exits focus mode for explicit composer actions', () => {
    const original = state({ mode: 'ide', focusMode: true, rightPanelCollapsed: true })
    const changed = appReducer(original, { type: 'FOCUS_COMPOSER' })
    expect(changed.focusMode).toBe(false)
    expect(codeAgentVisible(changed, 900)).toBe(true)
    expect(codeAgentVisible(changed, 1440)).toBe(true)
    expect(changed.composerFocusNonce).toBe(original.composerFocusNonce + 1)
  })

  it('saves desktop preferences and task-detail preferences without reopening overlays or a past review', () => {
    const original = state({
      mode: 'ide', sidebarCollapsed: true, rightPanelCollapsed: false,
      codeAgentOverlay: true, coworkSidebarOverlay: true, reviewRunId: 'past-run', sessionRunActive: true,
      appearance: { ...initialAppState.appearance, taskDetails: 'closed', taskDetailsPosition: 'left', taskDetailsWidth: 404 },
    })
    savePersistedState(original)
    const restored = loadPersistedState()
    expect(restored).toMatchObject({ sidebarCollapsed: true, rightPanelCollapsed: false, appearance: { taskDetails: 'closed', taskDetailsPosition: 'left', taskDetailsWidth: 404 } })
    for (const key of ['codeAgentOverlay', 'coworkSidebarOverlay', 'reviewRunId', 'sessionRunActive']) expect(restored).not.toHaveProperty(key)
    const reloaded = state(restored)
    expect(codeAgentVisible(reloaded, 900)).toBe(false)
    expect(coworkSidebarVisible(reloaded, 600)).toBe(false)
    expect(codeAgentVisible(reloaded, 1440)).toBe(true)
  })

  it('exits focus mode and closes overlays when opening a selected run review', () => {
    const changed = appReducer(state({ mode: 'agent', focusMode: true, codeAgentOverlay: true, coworkSidebarOverlay: true }), { type: 'OPEN_RUN_REVIEW', payload: 'run-2' })
    expect(changed).toMatchObject({ mode: 'ide', focusMode: false, reviewRunId: 'run-2', codeAgentOverlay: false, coworkSidebarOverlay: false })
    expect(appReducer(changed, { type: 'CLOSE_RUN_REVIEW' }).reviewRunId).toBeNull()
  })
})
