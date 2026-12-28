// What's New — the list the title bar's popover shows.
//
// Each entry points to its implementation in the public source tree.

export interface WhatsNewEntry {
  /** One short, plain sentence shown in the popover. */
  text: string
  /** Path relative to packages/ (for maintainers, not shown). */
  source: string
}

export const WHATS_NEW: readonly WhatsNewEntry[] = [
  {
    text: 'Choose Split on a Markdown file to see your edits rendered alongside the source, even before saving.',
    source: 'desktop/src/components/EditorArea.tsx',
  },
  {
    text: 'Use consistent controls, keyboard-friendly menus and dialogs, and clearer alerts in both light and dark themes.',
    source: 'desktop/src/styles/components.css',
  },
  {
    text: 'Choose access from one dropdown, and use independent specialist chats with your own bot instructions and models.',
    source: 'desktop/src/panels/agent/BotStudio.tsx',
  },
  {
    text: 'Personalize colors, fonts, density and pane placement, or choose a layout for writing and review.',
    source: 'desktop/src/styles/appearance.ts',
  },
  {
    text: 'Start with an editable workflow, save your own, and keep your draft when switching between Code and Cowork.',
    source: 'desktop/src/panels/agent/WorkflowLibrary.tsx',
  },
  {
    text: 'Use the Code agent’s Context tab to attach open files and reach project memory, skills and tools.',
    source: 'desktop/src/panels/ide/IdeChatSidebar.tsx',
  },
  // W2 — workspace/paths: the open folder is the one workspace; selecting a conversation
  // no longer moves the root (fix-workspace-paths.md invariants 1–2, B-001).
  {
    text: 'The folder you open stays your workspace: opening a past conversation no longer changes it.',
    source: 'desktop/src/panels/agent/ConversationSidebar.tsx',
  },
  // W5/W4 — honest completion + the model receipt (fix-agent-engine.md inv.1 B-003,
  // fix-ai-providers.md the answered-model receipt).
  {
    text: 'A run only says it is done when its edits actually applied, and reads as Stopped when you stop it.',
    source: 'core/src/loop/agent.ts',
  },
  {
    text: 'Each reply shows the model that answered and what it cost, even when a router picks a different one.',
    source: 'core/src/cost/ledger.ts',
  },
  // W5 — Ask mode is read-only at the tool layer (fix-agent-engine.md invariant 2).
  {
    text: 'Ask mode is now read-only: it can read and search your project but never edits or runs commands.',
    source: 'core/src/capabilities/vocabulary.ts',
  },
  // W6 — chat: copy and retry under a reply; rename conversations (fix-chat-panel.md inv.3, inv.6).
  {
    text: 'Copy or retry any reply, and rename or delete a conversation from the Recents list.',
    source: 'desktop/src/panels/agent/AgentChat.tsx',
  },
  // W7 — skills can be removed; MCP servers add/approve/test/list (fix-skills-mcp.md).
  {
    text: 'Install a skill from the curated registry and uninstall it again, and add and test your own MCP servers.',
    source: 'desktop/src/panels/SkillsMarketplace.tsx',
  },
  // W8 — git one parser; run detects scripts; terminal stops cleanly (fix-editor-workbench.md).
  {
    text: 'Choose a project script in Run and follow its output in the terminal.',
    source: 'desktop/src/panels/ide/RunPanel.tsx',
  },
  // W9 — settings grouped, keys protected, settings export/import (this item).
  {
    text: 'Settings are grouped clearly, API keys stay masked, and you can export or import your preferences.',
    source: 'desktop/src/settingsIo.ts',
  },
]
