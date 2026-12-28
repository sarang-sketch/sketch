# Sketch in the browser

[Open the live editor](https://sarang-sketch.github.io/sketch/) or [run it locally](../README.md#run-locally).
The browser editor is a static app. It does not start the desktop engine,
open your filesystem, or send projects to a model.

## Edit a project

The starter, [Solar Drift](../packages/desktop/src/web/starter), draws a sunset with a canvas.
`main.js` defines the colors, motion and controls. `landscape.js` draws the sky and waves.
Use **Explorer → Outline** to jump to `paintWaves`. The canvas respects the system preference
for reduced motion; the play button can start it explicitly.

1. Click the project name and select **New blank project**. This creates `index.html`,
   `style.css` and `main.js`. Change the HTML title to name your project.
2. Create a file with the plus icon in Explorer. Reference it from `index.html` with
   `<script src="effects.js"></script>` or `<link rel="stylesheet" href="theme.css">`.
   Use exact filenames. Renaming a file does not rewrite its references.
3. Open **Console** for logs, warnings and runtime errors. When a script error includes a
   source location, click its filename and line to open the code. Editing that script hides
   the old link until the next run. **Problems** lists editor diagnostics separately.
4. Drag the divider to resize the preview. On narrow screens **Run** opens the result
   in place of the editor. Close the preview to get back to the source.

The web editor accepts up to 100 text files and 1.5 million characters total, in one folder.
`index.html` is the entry point. Use ordinary JavaScript and local script and stylesheet
references. The preview does not resolve package imports, build TypeScript, or bundle images
and CSS imports. Use the desktop app for projects with build tools.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Files and commands | Ctrl+K or Ctrl+P |
| Project search | Ctrl+Shift+F |
| Explorer / console | Ctrl+B / Ctrl+J |
| Run / save in this browser | Ctrl+Enter / Ctrl+S |
| Settings / word wrap | Ctrl+, / Alt+Z |
| Close a menu or leave expanded preview | Esc |

On macOS use Command in place of Ctrl. If the browser reserves a shortcut, use the toolbar
or the command search.

## Save and recover

Closing a tab in the editor keeps the underlying file. Use its **…** menu to rename,
download or delete it. Browser storage belongs to the site's origin: changing host, port,
profile or browser starts a separate draft.

- **Download source ZIP** saves every current file, including edits and files with closed tabs.
  Reopen it with **Import source ZIP or Sketch project**, or extract it into an empty folder
  and use **Open Folder** in Sketch desktop. The files
  keep their original names and relative references. If two names differ only by case or a
  name is reserved on Windows, rename the file before exporting or save a Sketch project.
- **Download Sketch project** saves versioned JSON with `version: 1`, a `files` map of filenames
  to source text, the `active` filename, editor `settings` and the `live` preference.
- **Import source ZIP or Sketch project** checks the files before asking to replace the draft.
  For ZIPs, put `index.html` and the other UTF-8 files directly at the top level, without a
  containing folder. Use unique, portable names. Both formats keep your local editor
  preferences and open with automatic execution off. Select **Run** to start the preview.
- **Download standalone HTML** embeds directly referenced local scripts and stylesheets in one
  HTML file. It has no Sketch console bridge or preview restrictions. The source project is
  the right format for editing again.
- **Restore previous project** reopens the last project replaced by New, Import, Restore or
  Reset. It is a single recovery slot, not a history of individual edits. If a second tab has
  changed the draft, export any edits you want to keep before reloading the stale tab.

Clearing site data removes the draft and its recovery copy. See [Privacy](../PRIVACY.md)
for details of storage, the preview sandbox and its limits.

## Build or host the static editor

From the repository root after `npm ci`:

```sh
npm run build:core
npm run build:web
npm run preview:web
```

Serve the contents of `packages/desktop/dist-web/` over HTTP or HTTPS. Keep the directory
structure, including the workers, fonts and JavaScript chunks. The build uses relative asset
paths so it can live under a subdirectory. The [CI workflow](../.github/workflows/ci.yml)
also produces a **sketch-web** artifact. Only deploy the static output, never the desktop
development bridge.

For GitHub Pages, choose **GitHub Actions** as the publishing source. Allow the publishing
branch in the `github-pages` environment and set the repository Actions variable
`SKETCH_PAGES_BRANCH` to that branch's name. The next push to that branch publishes the
same **sketch-web** artifact after CI passes. Pull requests, tags and repositories without
the variable only run verification. When moving from a preview branch to `main`, switch the
variable before merging and remove the preview branch from the environment.
