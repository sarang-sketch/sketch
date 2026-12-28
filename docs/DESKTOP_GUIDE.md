# Sketch desktop guide

## Customize the workspace

Open **Customize layout** in the title bar for **Build**, **Review** and **Write** layouts, panel
visibility and focus mode. **Appearance & customization** opens the live settings preview:

- Choose dark, light or system appearance; graphite, midnight or warm stone surfaces; a preset or
  custom accent; compact or comfortable spacing; interface font and text size.
- Move the project sidebar and Code agent to either side. Place the activity bar on the side, at
  the top, or hide it. Resize panel dividers to suit your window.
- Adjust Cowork's conversation width and plain, dotted or grid background. Toggle the status bar,
  starter tips and reduced motion.

Preferences are saved on this device and included in **Settings → Export settings**. Built-in Monaco
and terminal colors follow the palette. Editor font and custom editor themes have separate settings.
Use **Ctrl+L** to focus the composer outside the editor or terminal, **Ctrl+K** for commands in Cowork
or inline edits in Code, and **Ctrl+Shift+L** to enter or leave focus mode.

## Cowork and Code

Cowork → **Bots & teams** provides independent Frontend, Backend, Database and
Pipelines chats, with separate histories and drafts, configurable providers and
models, and visible per-chat budget allocations. Create personal bots from Muse,
Reviewer or Release coach templates. Bots inspect and plan using read-only tools;
**Draft implementation** prepares a reviewed editing task. **Shared review** is
an explicit alternative that exchanges findings between specialists. The
composer's access dropdown selects Ask, Plan, Allow commands or Turbo.

Switch to **Code** for the editor, project tree, source control and terminal. Your unsent
draft and attached files follow you between views in the same window.

- **Editor.** IntelliSense, hover, go to definition, rename and formatting for TypeScript,
  JavaScript, JSON, CSS and HTML (Monaco's own language services, loaded on first use), with a
  **Problems** panel and live error/warning counts. Tabs reorder by drag, close on middle-click and
  have Close Others / to the Right / Saved / All. A tab with unsaved edits is never closed — or the
  window quit from the title bar — without Save / Don't Save / Cancel. Auto save, format on save,
  word wrap, minimap, sticky scroll, font zoom and indentation live in **Settings → Editor**.
  Choose **Split** on a Markdown file to preview unsaved edits beside the source. Open tabs come back after a restart.
- **Explorer.** New file (`a/b.ts` creates the folders), new folder, rename (F2), move by drag, and
  delete to the operating system's trash — contained to the project by real path in the engine,
  never overwriting anything.
- **Terminal.** Start a shell in the current folder after confirming trust. The native app uses
  a pseudo-terminal, with input, resizing, multiple sessions and Ctrl+C. Your shell runs with
  your normal permissions and can change directory outside the project.
- **Run.** The project's own scripts — package.json (with npm, pnpm, yarn or bun), Makefile targets,
  Python, Cargo and Go entry points — one click each, in their own terminal tab.
- **Source control.** Stage/unstage one or all, discard, Commit All, branch switch and create,
  pull (fast-forward only), push (publishing a new branch), fetch, recent commits, a coloured diff,
  and a commit message drafted by your model from the staged diff.
- **Side-by-side diff.** Double-click a change in Source Control (or use its compare button, the
  **Changes** toggle above the editor, or *Git: Open Changes*) to see it side by side or inline,
  with previous/next change (Alt+F5), and unchanged lines folded on request. It makes git's own
  comparisons: your edits against what is staged or committed, and what is staged against the last
  commit. For your edits the right-hand side is the file's own tab — type there, Ctrl+S saves it,
  and the arrows beside each change put it back.
- **Light and dark themes.** *Settings → Editor → Color theme*: Dark, Light, or Match system
  (follows the operating system, live). The window, the code editor, diffs and the terminal all
  switch at once, and the window opens in your theme. Text in the light theme meets WCAG AA
  contrast; see [CONTRIBUTING.md](../CONTRIBUTING.md#colours-and-the-light-theme) for how it is made.
- **Find and Replace in Files.** Finds exactly what you type — or a regular expression — with
  Match Case, Whole Word and Regex toggles and "files to include / exclude" boxes (`src, *.ts`).
  Replace previews every change in place, asks before Replace All, saves any open tab with unsaved
  edits first, and offers **Undo** afterwards. One file, or one line, at a time works too.
  Ctrl+Shift+F searches, Ctrl+Shift+H replaces. What is highlighted is exactly what is replaced:
  the same engine matcher produces both.
- **Always in step with the disk.** Files changed outside the editor — a formatter or `git switch`
  in the terminal, a pull, a discard, an agent's command, another program — reload in their tabs
  as soon as the command finishes or the window comes back to the front, and while a long-running
  command prints (a dev server rebuilding, `tsc --watch`), every few seconds. A tab with unsaved
  edits is never overwritten: it keeps your text and says the file changed. A deleted file keeps
  its tab until you save it again or close it. The Explorer, Source Control and Quick Open follow
  too.
- **Search** opens each match at its line and column. Ctrl+P, Ctrl+Shift+P, Ctrl+Shift+F, Ctrl+B,
  Ctrl+J and the other usual shortcuts work; the full list is in Settings. Panels resize, and on a
  narrow window the side panel and chat (and Cowork's conversation list) float over the main view
  instead of crushing it.
- **Edit with AI (Ctrl+K).** Select code (or put the caret on a line), say what should change, and
  the change comes back as a diff over the editor: Ctrl+Enter accepts it as one undoable edit, Esc
  rejects it, and editing the instruction asks again. Nothing is written until you accept, and if
  the code changed while the model was writing, it is not applied. With no selection, new code goes
  on a line below the caret. **Problems** has a ✨ Fix on every problem that does the same on the
  problem's lines, generating at once.
- **Changes since the last commit, in the gutter.** Added, changed and deleted lines are marked as
  you type, against the file in `HEAD`. Alt+F5 / Shift+Alt+F5 move between them, and **Revert This
  Change** (right-click, or the Edit menu) puts one back as it was committed.
- **Clickable terminal output.** A dev server's URL opens in your browser; `src/app.ts:12:5`,
  `app.ts(12,5)`, stack-trace locations and Python tracebacks open the file at that line.
- **A desktop window, not a web page.** The title bar moves the window, the taskbar shows the file
  and folder (`● App.tsx — my-app — Sketch`), Ctrl+O opens a folder, **File → Open Recent** lists
  the folders you used, and F5 opens Run. Closing the window any way at all — the ✕, Alt+F4, the
  taskbar or the Dock — asks first when a file has unsaved edits. The web view's own behaviour is
  switched off in the installed app: F5/Ctrl+R no longer reload it, Ctrl+F no longer opens a
  browser find bar, the mouse's back button and a file dropped on the window cannot navigate away
  from it, and right-click shows Sketch's menus (or Cut/Copy/Paste in a text field) instead of the
  browser's.
