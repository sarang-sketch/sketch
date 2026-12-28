// The Cowork surface: conversations on the left, the chosen view on the right.
//
// On a narrow window the conversation list floats over the chat instead of squeezing
// it, and closes itself when the window gets narrow, so the chat stays usable at any
// size — the same rule the Code surface follows (IdeLayout.tsx).

import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';

import styles from './AgentLayout.module.css';
import { ConversationSidebar } from '../panels/agent/ConversationSidebar';
import { AgentChat } from '../panels/agent/AgentChat';
import { useAppDispatch, useAppState } from '../state/AppState';
import { useWindowWidth } from '../lib/useWindowWidth';
import { ResizeHandle } from './ResizeHandle';
import { Activity, ChevronRight, PanelLeft, PanelRight, Sparkles } from './Icons';
import { useOptionalAgentSession } from '../lib/AgentSession';
import { NARROW_COWORK_PX } from '../lib/workbenchLayout';

const CoworkProjects = lazy(() => import('../panels/agent/CoworkProjects').then((m) => ({ default: m.CoworkProjects })));
const WorkflowLibrary = lazy(() => import('../panels/agent/WorkflowLibrary').then((m) => ({ default: m.WorkflowLibrary })));
const SkillsMarketplace = lazy(() => import('../panels/SkillsMarketplace').then((m) => ({ default: m.SkillsMarketplace })));
const TaskLog = lazy(() => import('../panels/TaskLog').then((m) => ({ default: m.TaskLog })));
const AgentTimelinePanel = lazy(() => import('../ui/panels/AgentTimeline').then((m) => ({ default: m.AgentTimelinePanel })));
const AgentConsolePanel = lazy(() => import('../ui/panels/AgentConsole').then((m) => ({ default: m.AgentConsolePanel })));
const McpTools = lazy(() => import('../panels/McpTools').then((m) => ({ default: m.McpTools })));
const MemoryPanel = lazy(() => import('../panels/MemoryPanel').then((m) => ({ default: m.MemoryPanel })));
const TaskDetails = lazy(() => import('../panels/agent/TaskDetails').then((m) => ({ default: m.TaskDetails })));
const ArtifactLibrary = lazy(() => import('../panels/agent/ArtifactLibrary').then((m) => ({ default: m.ArtifactLibrary })));
const BotStudio = lazy(() => import('../panels/agent/BotStudio').then((m) => ({ default: m.BotStudio })));

export const AgentLayout: React.FC = () => {
  const { sidebarCollapsed, coworkSidebarOverlay, agentView, appearance, focusMode, activeConversationId, conversations, chatMessages } = useAppState();
  const dispatch = useAppDispatch();
  const session = useOptionalAgentSession();
  const width = useWindowWidth();
  const narrow = width < NARROW_COWORK_PX;

  const [mobileDetails, setMobileDetails] = useState(false);
  const detailsId = useId();
  const detailsTrigger = useRef<HTMLButtonElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const inTask = agentView === 'new_task';
  const conversation = conversations.find((c) => c.id === activeConversationId);
  const hasTask = chatMessages.length > 0 || session?.activeRunId != null;
  const sidebarWidth = sidebarCollapsed ? 0 : appearance.sidebarWidth;
  const detailMax = Math.max(260, Math.min(440, width - sidebarWidth - 600));
  const detailWidth = Math.min(appearance.taskDetailsWidth, detailMax);
  const detailsFloat = width < sidebarWidth + 890;
  const showSidebar = !focusMode && (narrow ? coworkSidebarOverlay : !sidebarCollapsed);
  const wideDetails = appearance.taskDetails === 'open' || (appearance.taskDetails === 'auto' && hasTask);
  const showDetails = inTask && !focusMode && (detailsFloat ? mobileDetails && !(narrow && showSidebar) : wideDetails);
  const DetailsIcon = appearance.taskDetailsPosition === 'left' ? PanelLeft : PanelRight;

  useEffect(() => {
    if (!inTask || !detailsFloat || focusMode || coworkSidebarOverlay) setMobileDetails(false);
  }, [inTask, detailsFloat, focusMode, coworkSidebarOverlay]);
  useEffect(() => {
    if (!narrow && coworkSidebarOverlay) dispatch({ type: 'SET_COWORK_SIDEBAR_OVERLAY', payload: false });
  }, [narrow, coworkSidebarOverlay, dispatch]);

  const closeSidebar = () => dispatch({ type: 'SET_COWORK_SIDEBAR_OVERLAY', payload: false });
  const closeDetails = () => {
    if (detailsFloat) setMobileDetails(false);
    else dispatch({ type: 'SET_APPEARANCE', payload: { taskDetails: 'closed' } });
    requestAnimationFrame(() => detailsTrigger.current?.focus());
  };

  const renderMainContent = () => {
    switch (agentView) {
      case 'bots':
        return <BotStudio />;
      case 'projects':
        return <CoworkProjects />;
      case 'workflows':
        return <WorkflowLibrary />;
      case 'tools':
        return <McpTools />;
      case 'memory':
        return <MemoryPanel />;
      case 'artifacts':
        return <ArtifactLibrary />;
      case 'runs':
      case 'scheduled':
        return <TaskLog />;
      case 'customize':
        return <SkillsMarketplace />;
      case 'timeline':
        return <AgentTimelinePanel />;
      case 'console':
        return <AgentConsolePanel />;
      case 'new_task':
      default:
        return <AgentChat />;
    }
  };

  return (
    <div ref={shellRef} className={styles.layout} data-sidebar={appearance.sidebarPosition} data-details={appearance.taskDetailsPosition}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        if (detailsFloat && showDetails) closeDetails();
        else if (narrow && showSidebar) closeSidebar();
      }}>
      {showSidebar && (
        <div className={`${styles.sidebar} ${narrow ? styles.sidebarFloating : ''}`}>
          <ConversationSidebar onNavigate={narrow ? closeSidebar : undefined} />
          {!narrow && <ResizeHandle orientation="vertical" size={appearance.sidebarWidth} min={200} max={360} direction={appearance.sidebarPosition === 'left' ? 1 : -1} defaultSize={244} onResize={(sidebarWidth) => dispatch({ type: 'SET_APPEARANCE', payload: { sidebarWidth } })} label="Resize the conversation sidebar" className={styles.resizeHandle} />}
        </div>
      )}
      {narrow && showSidebar && <button type="button" className={styles.scrim} aria-label="Close the conversation list" onClick={closeSidebar} />}
      <div className={styles.stage}>
        <div className={styles.main} inert={narrow && showSidebar || detailsFloat && showDetails}>
          {inTask && <header className={styles.taskBar}>
            <div className={styles.taskName}><Sparkles size={15} /><span>Tasks</span><ChevronRight size={12} /><strong title={conversation?.title}>{conversation?.title ?? 'New task'}</strong></div>
            {!focusMode && <button type="button" ref={detailsTrigger} className={styles.detailsToggle} aria-expanded={showDetails} aria-controls={showDetails ? detailsId : undefined} onClick={() => {
              if (detailsFloat) setMobileDetails((open) => !open);
              else dispatch({ type: 'SET_APPEARANCE', payload: { taskDetails: wideDetails ? 'closed' : 'open' } });
            }}>
              <DetailsIcon size={15} /><span>Task details</span>{(session?.pendingApproval || session?.pendingQuestion) && <Activity size={13} className={styles.attentionMark} aria-label="Input needed" />}
            </button>}
          </header>}
          <Suspense fallback={<div className={styles.loading} role="status">Opening workspace…</div>}>{renderMainContent()}</Suspense>
        </div>
        {detailsFloat && showDetails && <button type="button" className={styles.scrim} aria-label="Dismiss task details" onClick={closeDetails} />}
        {showDetails && <aside className={styles.details + (detailsFloat ? ' ' + styles.detailsFloating : '')} style={{ width: detailsFloat ? appearance.taskDetailsWidth : detailWidth }}>
          {!detailsFloat && <ResizeHandle orientation="vertical" size={detailWidth} min={260} max={detailMax} direction={appearance.taskDetailsPosition === 'left' ? 1 : -1} defaultSize={288} onResize={(taskDetailsWidth) => dispatch({ type: 'SET_APPEARANCE', payload: { taskDetailsWidth } })} label="Resize task details" className={styles.detailsHandle} />}
          <Suspense fallback={<div className={styles.loading} role="status">Opening task details…</div>}>
            <TaskDetails key={activeConversationId ?? 'draft'} id={detailsId} onClose={closeDetails} onAttention={() => {
              if (detailsFloat) setMobileDetails(false);
              if (session?.pendingApproval) {
                requestAnimationFrame(() => {
                  const action = shellRef.current?.querySelector<HTMLButtonElement>('[aria-label="Command approval"] button');
                  action?.focus();
                });
              } else dispatch({ type: 'FOCUS_COMPOSER' });
            }} />
          </Suspense>
        </aside>}
      </div>
    </div>
  );
};
