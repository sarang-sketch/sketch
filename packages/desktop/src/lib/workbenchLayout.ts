import type { AppAction, AppState } from '../state/AppState'

export const NARROW_COWORK_PX = 760
export const NARROW_CODE_AGENT_PX = 1000

export function coworkSidebarVisible(state: AppState, width: number): boolean {
  return width < NARROW_COWORK_PX ? state.coworkSidebarOverlay : !state.sidebarCollapsed
}

export function toggleSidebar(state: AppState, width: number): AppAction {
  if (state.mode === 'ide') return { type: 'TOGGLE_IDE_SIDE_PANEL' }
  return width < NARROW_COWORK_PX
    ? { type: 'SET_COWORK_SIDEBAR_OVERLAY', payload: !state.coworkSidebarOverlay }
    : { type: 'TOGGLE_SIDEBAR' }
}

export function codeAgentVisible(state: AppState, width: number): boolean {
  return width < NARROW_CODE_AGENT_PX ? state.codeAgentOverlay : !state.rightPanelCollapsed
}

export function toggleCodeAgent(width: number): AppAction {
  return { type: 'TOGGLE_RIGHT_PANEL', payload: width < NARROW_CODE_AGENT_PX ? 'overlay' : undefined }
}
