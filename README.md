[![Sketch — open Solar Drift in the live editor](docs/assets/solar-drift.svg)](https://sarang-sketch.github.io/sketch/)

# Sketch

**An open-source code editor with a live browser playground and a local-first desktop IDE.**

Change a line of JavaScript and watch it run beside your code. Open a repository on desktop to
work with Git, terminals, and an optional coding agent. You can start editing without an account,
a model, or an API key.

[![CI](https://github.com/sarang-sketch/sketch/actions/workflows/ci.yml/badge.svg)](https://github.com/sarang-sketch/sketch/actions/workflows/ci.yml)
[![Native packages](https://github.com/sarang-sketch/sketch/actions/workflows/package.yml/badge.svg)](https://github.com/sarang-sketch/sketch/actions/workflows/package.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

[**Open the live editor ↗**](https://sarang-sketch.github.io/sketch/) · [Run locally](#run-locally) · [Run the desktop IDE](#run-the-desktop-ide) ·
[Choose a model](#choose-a-model) · [Contribute](CONTRIBUTING.md)

## Try the web editor

Open [Solar Drift](https://sarang-sketch.github.io/sketch/) in your browser. In `main.js`, change `waves: 48` to
`waves: 12`. The canvas redraws and the console reports the new layer count. Try changing
the colors in `scene.sun`, then switch to the phone viewport.

| To… | Use… |
| --- | --- |
| Open a file or command | **Ctrl+K** or the search box |
| Find a symbol across files | **Ctrl+Shift+F**, then select a matching line |
| Run only when you choose | Switch **Live** to **Manual**, then press **Ctrl+Enter** |
| Start over or reopen a project | Click the project name at the top left |
| Continue in the desktop IDE | **Export → Download source ZIP**, then extract it and open the folder |
| Reopen a ZIP or a Sketch project | Click the project name → **Import source ZIP or Sketch project** |
| Share a page anyone can open | **Export → Download standalone HTML** |

The browser saves one draft and, when space permits, the project it replaced. Use **Restore
previous project** to switch back. Export a copy before clearing site data. Imported and
restored projects open with execution paused.

The web editor supports flat HTML, CSS and JavaScript projects. For packages, local folders,
Git, a shell or AI tools, use desktop. See the [web guide](docs/WEB_IDE.md) for limits,
hosting and the project format.

## Run locally

Install Git and Node.js 22, then clone the preview branch:

```sh
git clone -b feat/sketch-studio https://github.com/sarang-sketch/sketch.git
cd sketch
npm ci
npm run build:core
npm run dev
```

Open **[127.0.0.1:5173](http://127.0.0.1:5173/)**. Browser drafts are local to each site.
Use **Export** to move a project between the hosted editor and your local copy.

## Run the desktop IDE

From the same checkout, after building core, install the [native prerequisites](#requirements)
and run:

```sh
npm run tauri -w @sketch/desktop -- dev
```

Sketch opens in **Code**. Open a folder, use **Ctrl+P** to jump to a file, or press **F5** to
see the project's run targets. Try **Split** on a Markdown file to preview unsaved edits,
or open a change in Source Control to compare it with Git.

**Cowork** brings together conversations, editable workflows, specialist bots and run history.
Your draft and attached files follow you between Code and Cowork. Review an agent's proposed
edits, inspect the checks it ran and see which model answered.

[Desktop guide](docs/DESKTOP_GUIDE.md) · [Build installers](PACKAGING.md) · [Release verification](RELEASES.md)

### Requirements

| Target | Tools |
| --- | --- |
| Browser editor, engine and JavaScript tests | Node.js 22, npm and Git. Install ripgrep for fast project search. |
| Windows desktop | Rust stable, Visual Studio Build Tools with **Desktop development with C++**, WebView2 |
| macOS desktop | Rust stable and Xcode Command Line Tools |
| Linux desktop | Rust stable, WebKitGTK 4.1 and the [native build dependencies](.github/workflows/package.yml) |

For frontend development, `npm run dev:desktop` serves the desktop UI with a loopback engine
bridge on port 1420. Native file, terminal and credential commands require the Tauri app.

## Choose a model

Open **Settings → Models** on desktop. Connect a local model with [Ollama](docs/OLLAMA_SETUP.md)
or choose a hosted provider. A hosted model receives the prompt and the context included with
the request. Provider keys entered in the desktop UI use the OS credential store.

Start with **Ask** to explore a repository with read-only tools. For changes, give the agent
a concrete task and inspect the resulting diff. The engine records the plan, tool calls,
edits and verification results in the project's `.sketch/` directory. Check results depend
on the commands configured for that project.

**Offline Mode** restricts the engine's network access. It cannot control programs you launch
in a terminal. Shell commands and project scripts run with your user permissions.

[Agent loop](docs/AGENT_ENGINE.md) · [Offline Mode](docs/OFFLINE_MODE.md) ·
[Privacy](PRIVACY.md) · [Security model](docs/SECURITY_MODEL.md)

## Verify a checkout

```sh
npm ci
npm run build
npm run check:bundle -w @sketch/desktop
npm run build:web
npm run typecheck
npm test
npm run bench:check
```

Build before typechecking: the desktop workspace consumes the engine's generated declarations.
The test suites use local fixtures and scripted responses. The benchmark measures regressions on
synthetic tasks, not the quality of a hosted model.

## Explore the source

| Area | Starting point |
| --- | --- |
| Browser playground | [Studio](packages/desktop/src/web) · [Example project](packages/desktop/src/web/starter) |
| Desktop workbench | [Editor](packages/desktop/src/editor) · [Panels](packages/desktop/src/panels) · [Native host](packages/desktop/src-tauri) |
| Engine and CLI | [Core](packages/core/src) · [Architecture](docs/SKETCH_ARCHITECTURE.md) · [Project memory](docs/PROJECT_MEMORY.md) |
| Extensions | [Skills](docs/SKILLS_SYSTEM.md) · [MCP servers](docs/MCP_IMPLEMENTATION.md) · [Extension contracts](EXTENSIBILITY.md) |

Sketch is pre-1.0. Native installers currently lack OS code signing. The Run panel launches tasks;
there is no integrated step debugger. See [packaging](PACKAGING.md) for platform validation.

To report a bug, include the surface, steps and expected behavior in
[a new issue](https://github.com/sarang-sketch/sketch/issues/new/choose).
Report vulnerabilities [privately](SECURITY.md). For changes, read the
[contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md).

[Apache License 2.0](LICENSE). Bundled Inter and JetBrains Mono fonts are distributed under
the SIL Open Font License.
