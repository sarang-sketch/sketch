import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import styles from './IdeLayout.module.css'
import ActivityBar from './ide/ActivityBar'
import SidePanel from './ide/SidePanel'
import EditorArea from './EditorArea'
import IdeChatSidebar from '../panels/ide/IdeChatSidebar'
import BottomPanel from './BottomPanel'
import { ResizeHandle } from './ResizeHandle'
import { useAppDispatch, useAppState } from '../state/AppState'
import { useWindowWidth } from '../lib/useWindowWidth'
import { codeAgentVisible, NARROW_CODE_AGENT_PX } from '../lib/workbenchLayout'
import { GitPullRequest, X } from './Icons'

const DiffReview = lazy(() => import('../panels/DiffReview').then((m) => ({ default: m.DiffReview })))

const CHAT_WIDTH_KEY = 'sketch.layout.chatWidth.v1'
const DEFAULT_CHAT_WIDTH = 360
export const NARROW_CHAT_PX = NARROW_CODE_AGENT_PX
export const NARROW_SIDE_PX = 760

function readChatWidth(): number {
  try {
    const value = Number(window.localStorage.getItem(CHAT_WIDTH_KEY))
    return Number.isFinite(value) && value >= 280 ? Math.min(value, 760) : DEFAULT_CHAT_WIDTH
  } catch { return DEFAULT_CHAT_WIDTH }
}

export function IdeLayout() {
  const state = useAppState()
  const { ideActivePanel, bottomPanelOpen, bottomPanelHeight, appearance, focusMode, projectRoot, reviewRunId } = state
  const dispatch = useAppDispatch()
  const width = useWindowWidth()
  const [height, setHeight] = useState(() => window.innerHeight)
  const [chatWidth, setChatWidth] = useState(readChatWidth)
  const [maximized, setMaximized] = useState(false)
  const overlayRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const resize = () => setHeight(window.innerHeight)
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  useEffect(() => {
    try { window.localStorage.setItem(CHAT_WIDTH_KEY, String(chatWidth)) } catch { /* Usable without storage. */ }
  }, [chatWidth])

  const chatFloats = width < NARROW_CHAT_PX
  const sideFloats = width < NARROW_SIDE_PX
  const showSide = ideActivePanel !== null && !focusMode
  const showChat = !focusMode && codeAgentVisible(state, width)
  const showBottom = bottomPanelOpen && !focusMode && reviewRunId === null
  const chatOverlayOpen = chatFloats && showChat
  const sideOverlayOpen = sideFloats && showSide && !chatOverlayOpen
  const topActivity = appearance.activityBar === 'top'
  const showActivity = appearance.activityBar !== 'hidden' && !focusMode
  const agentLeft = appearance.agentPosition === 'left'
  const maxChatWidth = Math.max(300, Math.min(760, width - 560))
  const maxBottom = Math.max(120, height - 220)
  const closeAgentOverlay = () => {
    dispatch({ type: 'CLOSE_CODE_AGENT_OVERLAY' })
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[title="Toggle Agent Chat"]')?.focus())
  }
  useEffect(() => {
    if (!chatFloats && state.codeAgentOverlay) dispatch({ type: 'CLOSE_CODE_AGENT_OVERLAY' })
  }, [chatFloats, state.codeAgentOverlay, dispatch])
  useEffect(() => {
    if (chatOverlayOpen) overlayRef.current?.querySelector<HTMLButtonElement>('[aria-label="Close panel"]')?.focus()
  }, [chatOverlayOpen])

  return (
    <div className={styles.layout} data-narrow={chatFloats ? 'true' : 'false'} data-chat-overlay={chatOverlayOpen ? 'true' : undefined} data-sidebar={appearance.sidebarPosition} data-agent={appearance.agentPosition} data-activity={appearance.activityBar}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return
        if (chatOverlayOpen) closeAgentOverlay()
        else if (sideOverlayOpen) dispatch({ type: 'TOGGLE_IDE_SIDE_PANEL' })
      }}>
      {showActivity && topActivity && <ActivityBar />}
      <div className={styles.workbenchRow}>
        {showActivity && !topActivity && <div className={styles.activitySlot}><ActivityBar /></div>}
        {showSide && (sideFloats ? sideOverlayOpen : true) && <div className={styles.sideSlot + (sideFloats ? ' ' + styles.floatingSide : '')} inert={chatOverlayOpen}><SidePanel /></div>}
        {sideOverlayOpen && <button type="button" className={styles.scrim} aria-label="Close the side panel" onClick={() => dispatch({ type: 'TOGGLE_IDE_SIDE_PANEL' })} />}
        <div className={styles.mainContent}>
          <div className={styles.editorColumn} inert={chatOverlayOpen || sideOverlayOpen}>
            <div className={styles.editorSection} hidden={reviewRunId !== null || maximized && showBottom}><EditorArea /></div>
            {reviewRunId !== null && <section className={styles.review} aria-label="Run changes">
              <header><GitPullRequest size={15} /><h1>Run changes</h1><button title="Close run review" aria-label="Close run review" onClick={() => dispatch({ type: 'CLOSE_RUN_REVIEW' })}><X size={15} /></button></header>
              <Suspense fallback={<div role="status" className={styles.loading}>Opening changes…</div>}><DiffReview key={(projectRoot ?? '') + ':' + reviewRunId} /></Suspense>
            </section>}
            {showBottom && (
              <div className={styles.bottomSection} style={maximized ? { flex: 1, height: 'auto' } : { height: Math.min(bottomPanelHeight, maxBottom) }}>
                {!maximized && <ResizeHandle orientation="horizontal" size={Math.min(bottomPanelHeight, maxBottom)} min={120} max={maxBottom} direction={-1} defaultSize={250} onResize={(size) => dispatch({ type: 'SET_BOTTOM_PANEL_HEIGHT', payload: size })} label="Resize the bottom panel" className={styles.bottomHandle} />}
                <BottomPanel maximized={maximized} onToggleMaximize={() => setMaximized((m) => !m)} />
              </div>
            )}
          </div>
          {chatOverlayOpen && <button type="button" className={styles.chatScrim} aria-label="Dismiss Code agent" onClick={closeAgentOverlay} />}
          {showChat && (
            <aside ref={overlayRef} className={styles.chatSlot + (chatFloats ? ' ' + styles.floatingChat : '')} aria-label="Code agent" style={{ width: chatFloats ? Math.min(chatWidth, Math.max(260, width - 64)) : Math.min(chatWidth, maxChatWidth) }}>
              {!chatFloats && <ResizeHandle orientation="vertical" size={Math.min(chatWidth, maxChatWidth)} min={280} max={maxChatWidth} direction={agentLeft ? 1 : -1} defaultSize={DEFAULT_CHAT_WIDTH} onResize={setChatWidth} label="Resize the chat panel" className={styles.chatHandle} />}
              <IdeChatSidebar onClose={chatFloats ? closeAgentOverlay : undefined} />
            </aside>
          )}
        </div>
      </div>
    </div>
  )
}

export default IdeLayout
