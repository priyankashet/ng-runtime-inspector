# ng-runtime-inspector

**A local-first Angular runtime, browser performance and system telemetry inspector with a polished VS Code dashboard.**

> Observe the runtime. Understand the footprint. Find the pressure points.

This repository contains one npm package (`ng-runtime-inspector`), a local telemetry CLI/dashboard, and a VS Code extension that presents the same telemetry inside the editor.

## Dashboard experience

The dashboard uses a responsive dark observability workspace with a persistent navigation rail, live connection state, metric cards, memory trend chart, system-health snapshot, application inventory, browser footprint, network and disk panels, top-process table, event vocabulary and a live activity timeline. The same dashboard template is used in the browser and the VS Code webview so both views stay visually consistent.

## What it monitors

| Area | Telemetry | Where it comes from |
|---|---|---|
| Angular app | app connection, route path, manually named events | Angular agent |
| HTTP activity | method, sanitized endpoint, status, duration, success | Optional Angular `HttpInterceptorFn` |
| Runtime | uncaught window errors, unhandled promise rejections | Browser event listeners |
| Browser performance | long tasks, resource timing, navigation timing | PerformanceObserver (browser support varies) |
| Browser memory | JS heap used/allocated/limit where exposed | Chromium `performance.memory` (non-standard and not available in every browser) |
| Possible leak trend | sustained heap growth heuristic | Browser heap samples; not a definitive leak detector |
| Computer | total/free/used memory, swap, CPU load, CPU count and OS | Local Node collector |
| Application inventory | estimated unique executable groups, process count, top process CPU and resident memory | Local OS process table |
| Browsers | Chrome/Edge/Brave/Firefox process counts, aggregate CPU and RSS; Chrome process roles where the OS exposes command metadata | Local OS process table |
| Chrome pages and network | optional page-target count and observed transfer bytes/request count after CDP attaches | Opt-in local Chrome DevTools Protocol session |
| Network | primary interface download/upload rates, cumulative bytes and connection counts | Local OS network counters |
| Disk | system-wide read/write I/O operations per second | Local OS disk counters |
| VS Code | extension-host RSS, V8 heap, CPU sample | VS Code extension process |
| Inspector collector | collector Node process RSS and heap | Local Node collector |

**Important process distinction:** the inspector cannot automatically read the private memory of an unrelated Node server or another desktop process. The system-memory card is machine-wide; the VS Code card is the extension-host process; the collector metric is the inspector process; the browser heap is the Angular page when the browser exposes it. Angular SSR/server-process instrumentation is not included in this first version.

## Quick start in an Angular application

### 1. Install the npm package

```bash
npm install ng-runtime-inspector
```

### 2. Add the provider

For a standalone Angular app, add this to `src/app/app.config.ts`:

```typescript
import { ApplicationConfig } from '@angular/core';
import { provideNgRuntimeInspector } from 'ng-runtime-inspector';

export const appConfig: ApplicationConfig = {
  providers: [
    provideNgRuntimeInspector(),
  ],
};
```

Or use the Angular schematic to add the provider automatically:

```bash
ng add ng-runtime-inspector
```

The agent is enabled only in Angular development mode by default. It is disabled in production mode and can be explicitly disabled with `provideNgRuntimeInspector({ enabled: false })`.

### 3. Add HTTP request visibility (optional)

If the app uses Angular `HttpClient`, register the functional interceptor alongside the app's existing interceptors:

```typescript
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ngRuntimeInspectorInterceptor } from 'ng-runtime-inspector';

// Add this to the providers array. Keep any existing interceptors in the same list.
provideHttpClient(withInterceptors([
  ngRuntimeInspectorInterceptor,
  // ...your existing interceptors
]));
```

If the app already calls `provideHttpClient(...)`, add `ngRuntimeInspectorInterceptor` to its existing `withInterceptors([...])` list. Do not register a second `provideHttpClient` call unnecessarily.

### 4. Start the local collector

In the Angular workspace terminal:

```bash
npm run inspector
```

This starts a local-only collector at `http://127.0.0.1:4317` and opens the browser dashboard. Start or refresh the Angular app. The dashboard should begin showing events. System process, browser, network-interface and disk I/O snapshots are collected by the local Node process; these OS-level events are not sent from the Angular browser agent.

Options:

```bash
npm run inspector -- --no-open
npm run inspector -- --port 4320
npm run inspector -- --chrome-debug-port 9222
```

### 5. Optional: Chrome page and transfer monitoring

By default, the inspector reports Chrome process counts, process-role breakdown where available, CPU, resident memory and active connection counts. To additionally count page targets and observe network transfer sizes, launch a **separate Chrome profile** with remote debugging enabled, then start the inspector with the matching port.

Windows PowerShell example (adjust the Chrome executable path if needed):

```powershell
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
& $chrome --remote-debugging-port=9222 --user-data-dir="$env:TEMP\ng-runtime-inspector-chrome"
```

Then, in the Angular workspace:

```powershell
npm run inspector -- --chrome-debug-port 9222
```

The inspector connects only to `127.0.0.1`, counts page targets, and observes `Network.loadingFinished` transfer-size events after attachment. It does not collect page titles, URLs, request headers, bodies or cookies. Transfer bytes are a best-effort CDP observation from the time monitoring starts, not a complete billable network-usage meter. Remote debugging grants powerful control over that Chrome profile; use a dedicated temporary profile and do not expose the debugging port to a network.

When using a custom port, pass the same endpoint to the Angular provider:

```typescript
provideNgRuntimeInspector({ endpoint: 'ws://127.0.0.1:4320/telemetry' })
```

### 6. Use custom event labels (optional)

```typescript
import { inject } from '@angular/core';
import { NgRuntimeInspector } from 'ng-runtime-inspector';

export class SearchComponent {
  private readonly inspector = inject(NgRuntimeInspector);

  onSearchSubmitted(resultCount: number): void {
    this.inspector.track('search.submitted', {
      resultCount,
      hasFilter: true,
    });
  }
}
```

Custom string metadata is truncated. Do not pass passwords, access tokens, user-entered search text, request/response bodies, cookies or other sensitive information.

## VS Code dashboard

The npm package does not and should not silently install editor extensions during `npm install`. VS Code extensions are distributed separately. Install the VS Code extension once, then use it with any Angular workspace that has the npm agent installed.

### Run the extension locally

1. Open `vscode-extension/` in a second VS Code window.
2. Run `npm install` inside that folder.
3. Press `F5` to launch an Extension Development Host.
4. In the Angular project, run `npm run inspector`.
5. In the Extension Development Host, run **ng-runtime-inspector: Open Dashboard** from the Command Palette.

### Build a VSIX

```bash
cd vscode-extension
npm install
npm run package
```

Install the generated VSIX using **Extensions: Install from VSIX...** or:

```bash
code --install-extension ng-runtime-inspector-0.3.0.vsix
```

Before publishing to the VS Code Marketplace, replace `publisher` in `vscode-extension/package.json` with your Marketplace publisher ID.

## Development / build

This workspace follows the Angular 22 dependency versions used by the companion projects:

- Angular framework: `^22.3.4`
- Angular CLI/build: `^22.3.2`
- TypeScript: `^6.0.3`
- RxJS: `^7.8.1`

```bash
npm install
npm run build
```

The Angular package is written to `dist/ng-runtime-inspector`. The build script then copies the CLI, dashboard and schematic into the publishable package directory.

To create a package tarball locally:

```bash
npm run pack:package
```

Inspect the generated tarball before publishing. The package has not yet been published to npm; `ng-runtime-inspector` is the proposed package name and must be checked with `npm view ng-runtime-inspector name` before publication.

## Privacy and safety defaults

- The collector binds to `127.0.0.1`, not a public network interface.
- Events are kept in an in-memory ring buffer and are not uploaded to a cloud service.
- The collector accepts local-origin connections only.
- HTTP telemetry omits query strings, headers and request/response bodies. Numeric and UUID path segments are normalised to `:id`.
- The browser agent does not capture keystrokes, form values, DOM text, cookies, local storage or credentials.
- The VS Code extension reports its own extension-host process metrics. The local collector separately reads OS process metadata to provide aggregate process names, PIDs, CPU and resident-memory metrics. It does not capture raw command lines, executable paths, usernames, window titles or file contents.
- Network interface byte counters are machine/interface-level. They are not attributed to Chrome unless the optional Chrome DevTools Protocol monitor is enabled; even then, observed transfer sizes are best-effort and begin only after attachment.
- Browser process count is not browser-window count. Chrome has a multi-process architecture; process roles such as renderer, GPU and utility are not equivalent to tabs or windows.
- The package does not execute installation scripts and does not install a VS Code extension automatically.

## What “memory leak” means here

A browser heap increase can be caused by normal caching, workload, delayed garbage collection or app behaviour. The current warning is intentionally labelled **possible sustained heap growth**. Confirm a suspected leak with repeatable actions, browser heap snapshots and retained-object comparison. The extension-host RSS trend is observable, but this release does not run a heap-snapshot profiler.

## Current scope and limitations

This is an initial open-source MVP. It captures browser-side Angular telemetry, process inventory and top process CPU/RSS, browser process groups, machine network-interface throughput, disk IOPS, machine-wide memory/load, VS Code extension-host metrics and local collector metrics. It does not inspect another process's heap objects, prove memory leaks, profile Angular Signals internals, capture every console message, or provide per-process network byte accounting outside the optional Chrome CDP page instrumentation. Process grouping is an estimate based on executable names and should not be read as a count of visible desktop windows. Browser heap telemetry depends on browser support.

## Suggested next improvements

For a stronger production-grade developer tool, the next roadmap should add Core Web Vitals (LCP, INP and CLS), route-level performance budgets, API latency percentiles (p50/p95/p99), resource waterfall and failed-request correlation, repeatable heap snapshot comparison, optional Node.js/SSR instrumentation, Docker container monitoring, and exportable diagnostic reports. These should be opt-in, documented, and local-first by default.

## License

MIT. See [LICENSE](./LICENSE).
