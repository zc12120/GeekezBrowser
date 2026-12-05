# Windows window interaction regression

Run from an interactive Windows desktop with Node.js and the project's Electron dependencies installed:

```powershell
npm run build
npm run test:window
```

The test creates a fresh profile under `test-results/window-*`, seeds 48 synthetic environments, and loads the production main process, preload and renderer. It never opens or migrates an existing profile. Browser launches and external update requests are intercepted; WebDAV history uses synthetic IPC results. No browser environment or remote server is launched for these checks.

The test probes Windows `WM_NCHITTEST`, which catches failures that CSS computed styles and DOM clicks cannot detect. It covers list/grid scrolling, long names, empty searches, filters, themes, languages, zoom, resize, maximize/restore, minimize/restore, close-to-tray/reopen, modal scrolling, nested WebDAV history, pointer input, renderer reload, and watermark defaults/persistence. It also performs a real Windows mouse drag after scrolling, restoring the window and pointer afterward. Keep the desktop available during the test. JSON results and a screenshot remain in the ignored output directory.

`GEEKEZ_ELECTRON_EXECUTABLE` optionally selects a compatible Electron runtime. Otherwise the runner uses the installed `electron` dependency. Windows is required for native hit testing and mouse verification; this is not proof of macOS or Linux behavior.

For packaging validation, set `GEEKEZ_TEST_APP_ASAR` to an archive under this repository's `dist` directory. The runner loads that archive in the same isolated profile. `GEEKEZ_TEST_PACKAGED_SMOKE=1` limits this pass to startup, watermark default, and list/grid scroll hit tests.

## Regression and fix

Before the fix, scrolling the environment list to 250 px changed title-bar hits from `HTCAPTION` (2) to `HTCLIENT` (1). Broad `app-region: no-drag` rules on scrollable cards, buttons and settings fields allowed offscreen rectangles to subtract from the drag region. See [Electron issue 52063](https://github.com/electron/electron/issues/52063).

Only controls inside the draggable header need explicit exclusions. Normal content is already non-draggable. The title strip is a fixed sibling after the Vue application; modal backdrops start below the native title bar and exclude their content as one fixed region. Keep HTML `.no-drag` classes used by environment reorder gestures: those classes have a separate purpose from Electron's CSS window regions.
