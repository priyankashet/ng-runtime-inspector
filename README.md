# ng-runtime-inspector

**A local-first Angular runtime, browser performance and system observability toolkit — with a browser dashboard, an npm package, and a VS Code extension.**

> Observe the runtime. Understand the footprint. Find the pressure points.

This repository is a small monorepo containing both the reusable product and a separate Angular demo application. It is intended to be easy to clone, build, demonstrate and extend as an open-source developer tool.

## Repository contents

```text
ng-runtime-inspector/
├── packages/
│   └── ng-runtime-inspector/       # Product: Angular npm package + local collector + VS Code extension
│       ├── projects/ng-runtime-inspector/  # Angular library source
│       ├── cli/                    # Local telemetry collector and browser dashboard
│       ├── schematics/             # ng add schematic
│       ├── vscode-extension/       # VS Code extension source
│       └── scripts/                # Build / packaging helpers
├── apps/
│   └── angular-demo/               # Separate Angular app that exercises the package
├── docs/                           # Architecture and design notes
├── .github/workflows/ci.yml        # Build checks
├── LICENSE
└── README.md
```

## What the project does

`ng-runtime-inspector` gives Angular developers a live view of three different layers:

1. **The Angular application in the browser** — routes, HTTP activity (when the interceptor is registered), runtime errors, rejected promises, long tasks, resource timing and browser JavaScript heap samples where the browser exposes them.
2. **The computer running the collector** — machine memory, CPU/load, process inventory, grouped application process usage, browser process groups, network-interface throughput, active connections and disk I/O.
3. **Developer tooling** — the VS Code extension-host process and the collector process, including process memory and CPU samples.

The same polished dark dashboard is available in a regular browser at `http://127.0.0.1:4317` and inside a VS Code webview after installing the extension.

### Main capabilities

| Area | What is visible | Source / limitation |
|---|---|---|
| Angular app | App connection, route path and custom telemetry labels | Angular agent running in the app's browser tab |
| HTTP requests | Method, sanitized endpoint, status, success/failure and duration | Optional `HttpInterceptorFn`; request/response bodies, query strings and headers are not collected |
| Runtime errors | Window errors and unhandled promise rejections | Browser event listeners; messages are truncated |
| Performance | Long tasks, navigation timing and resource timing | Browser `PerformanceObserver`; browser support varies |
| Browser memory | JS heap used, allocated and limit | Chromium `performance.memory`; non-standard and unavailable in some browsers |
| Possible leak trend | Sustained upward heap trend warning | Heuristic only; it does not prove a memory leak |
| System inventory | Total process count, estimated application groups and top process CPU/RSS | Local OS process table via `systeminformation` |
| Browser footprint | Chrome, Edge, Brave and Firefox process groups | Process counts are **not** browser-window or tab counts |
| Chrome breakdown | Main, renderer, GPU, utility and other roles where process metadata allows | Chromium process-role classification is best-effort |
| Chrome pages / transfer | Page target count and observed transfer bytes / request count | Optional Chrome DevTools Protocol (CDP), enabled explicitly; best-effort from attach time |
| Network | Interface download/upload rate, cumulative bytes and active connections | Machine/interface-wide, not attributed to a specific app |
| Disk | Aggregate read/write IOPS and busy percentage where provided by the OS | Machine-wide counters |
| VS Code | Extension-host RSS, V8 heap and CPU | VS Code extension process itself |
| Collector | Collector RSS, V8 heap and CPU | Local `ng-inspector` Node process |

### Important definitions

- **App group count** is an estimate based on executable names in the process list. It is not a count of visible desktop windows.
- **Chrome process count** can be much larger than the number of Chrome windows because Chromium uses multiple processes for renderers, GPU work, extensions and utilities.
- **Chrome page count** is reported only when CDP is connected to a dedicated Chrome debugging profile.
- **Machine network throughput** measures the selected network interface. It is not per-process or Chrome-only bandwidth.
- **Chrome observed transfer bytes** are best-effort CDP `Network.loadingFinished` observations from the time the inspector attaches. They are not a complete network accounting meter.
- **Process RSS** is resident memory used by the process. It is not the same as the browser's JavaScript heap.
- **Possible memory growth** is a warning to investigate, not a diagnosis. Garbage collection, caching and normal workload can also cause heap growth.

## Dashboard design

The dashboard is designed as a compact developer observability workspace:

- Persistent navigation and collector connection status.
- High-level metric cards for Angular app, browser heap, machine memory, VS Code host, HTTP activity, errors, long tasks and captured events.
- Browser heap and extension-host memory trend chart.
- Machine health snapshot (CPU, logical cores, load, operating system and collector memory).
- Estimated application inventory with top process usage.
- Browser-family summary and Chrome process-role breakdown.
- Network and disk activity panels.
- Event vocabulary and live activity timeline.
- A local-first privacy indicator and explanatory memory-growth warning.

The Angular demo is a separate, responsive application with its own clean dark UI. It provides controlled actions that make it easy to see telemetry in the inspector dashboard.

## Requirements

- Node.js 22.x recommended (Node.js 20+ is required by the published CLI package metadata).
- npm 10 or newer recommended.
- Angular 22 dependency set used by this repository:
  - Angular framework: `^22.3.4`
  - Angular CLI/build: `^22.3.2`
  - TypeScript: `^6.0.3`
  - RxJS: `^7.8.1`
- Windows, macOS or Linux. Some OS-level process/network/disk metrics may be unavailable or permission-limited depending on platform.

## Quick start: run the included demo

The demo must be run alongside the local collector. Use two terminals.

### Terminal 1 — build the npm product

From the repository root:

```bash
cd packages/ng-runtime-inspector
npm install
npm run build
```

This builds the Angular library and prepares the publishable package folder:

```text
packages/ng-runtime-inspector/dist/ng-runtime-inspector/
```

### Terminal 2 — install and run the demo application

From the repository root:

```bash
cd apps/angular-demo
npm install
npm start
```

Open the demo app at:

```text
http://localhost:4200
```

The demo uses a local mock API interceptor. It does not require a third-party API or external backend. If you rebuild the package and want the demo to consume the new output, run `npm install` in `apps/angular-demo` again so its local file dependency is refreshed.

### Terminal 3 — start the telemetry collector

From the demo application's folder (after the inspector package dependencies have been installed in `packages/ng-runtime-inspector`):

```bash
npm run inspector
```

This runs the repository-local CLI source directly. Do not use `npx ng-inspector` for this checkout unless you have built the local package and reinstalled it into the demo app; otherwise `npx` may try to fetch a non-published CLI package from npm.

Open the inspector dashboard at:

```text
http://127.0.0.1:4317
```

The Angular agent connects to the collector over `ws://127.0.0.1:4317/telemetry`. Leave the collector running while you interact with the demo.

### Try the demo actions

Open **Overview** in the demo app and try:

| Demo action | What to look for in the inspector |
|---|---|
| Send successful request | `http.request` with HTTP 200 and request duration |
| Trigger HTTP 503 | `http.request` with a failure status |
| Emit runtime error | `runtime.error` event |
| Emit rejected promise event | `runtime.unhandled-rejection` event |
| Run 140 ms task | `performance.longtask` if the browser supports long-task observation |
| Allocate probe | Browser heap trend may rise where heap metrics are exposed |
| Release probe | The demo drops its references; garbage collection may happen later |
| Move between demo pages | `navigation` events |

The memory probe is temporary and automatically releases its references after eight seconds. It is not an intentional permanent leak.

## Use the npm package in your own Angular application

After the package has been built, you can install from the local `dist` folder while developing:

```bash
npm install ../../packages/ng-runtime-inspector/dist/ng-runtime-inspector
```

Run that command from your Angular application's root folder, adjusting the relative path for your project layout.

When the package is published to npm, the normal install command will be:

```bash
npm install ng-runtime-inspector
```

The npm package name is proposed. Check that it is available before publishing:

```bash
npm view ng-runtime-inspector name
```

### Enable the Angular agent

For a standalone Angular app, add the provider to `src/app/app.config.ts`:

```typescript
import { ApplicationConfig } from '@angular/core';
import { provideNgRuntimeInspector } from 'ng-runtime-inspector';

export const appConfig: ApplicationConfig = {
  providers: [
    provideNgRuntimeInspector(),
  ],
};
```

Keep the application's existing providers. Add `provideNgRuntimeInspector()` to the existing `providers` array; do not replace your app configuration.

The agent runs only when Angular is in development mode by default. Disable it explicitly with:

```typescript
provideNgRuntimeInspector({ enabled: false })
```

### Enable HTTP request instrumentation (optional)

If the application already uses Angular `HttpClient`, add the inspector interceptor to the existing functional interceptor list:

```typescript
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ngRuntimeInspectorInterceptor } from 'ng-runtime-inspector';

provideHttpClient(withInterceptors([
  ngRuntimeInspectorInterceptor,
  // keep your existing interceptors here
]));
```

Do not add a second `provideHttpClient()` call if the application already configures it. Extend the existing call instead.

### Start the collector

From the Angular application's root folder:

```bash
npm run inspector
```

Options:

```bash
npm run inspector -- --no-open
npm run inspector -- --port 4320
npm run inspector -- --chrome-debug-port 9222
```

If you use a custom collector port, configure the same telemetry endpoint in the Angular provider:

```typescript
provideNgRuntimeInspector({
  endpoint: 'ws://127.0.0.1:4320/telemetry',
});
```

### Track safe custom events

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

Only pass small, non-sensitive metadata. Do not pass passwords, tokens, cookies, user-entered text, personal data, request/response bodies or secrets.

## Optional Chrome page and transfer monitoring

The default system inventory shows Chrome process count, process-role breakdown (where available), aggregate CPU/RSS and connection count. It does not know how many visible Chrome windows or tabs are open.

To show page-target count and best-effort transfer observations, launch a **separate Chrome profile** with remote debugging enabled. Do not enable remote debugging on a profile containing sensitive sessions unless you understand the implications.

Windows PowerShell example (adjust the executable path if Chrome is installed elsewhere):

```powershell
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
& $chrome --remote-debugging-port=9222 --user-data-dir="$env:TEMP\ng-runtime-inspector-chrome"
```

Then run:

```powershell
npm run inspector -- --chrome-debug-port 9222
```

The collector connects only to `127.0.0.1`, counts page targets and reads `Network.loadingFinished.encodedDataLength`. It does not store or forward page titles, URLs, request headers, bodies or cookies. Remote debugging is a powerful interface; keep it on loopback and use a dedicated disposable profile.

## VS Code extension

The VS Code extension provides the same dashboard inside the editor. It connects to the same local collector; it does not silently install itself when the npm package is installed.

### Run the extension from source

1. Open `packages/ng-runtime-inspector/vscode-extension` in a separate VS Code window.
2. Run `npm install` in that directory.
3. Press `F5` to launch an Extension Development Host.
4. In the demo app terminal, run `npm run inspector`.
5. In the Extension Development Host, open the Command Palette and run **ng-runtime-inspector: Open Dashboard**.

### Package and install a VSIX

```powershell
cd packages/ng-runtime-inspector/vscode-extension
npm install
npm run package
```

Then install the generated file:

```powershell
code --install-extension ng-runtime-inspector-0.3.0.vsix
```

Alternatively, use **Extensions: Install from VSIX...** in VS Code.

Before publishing to the VS Code Marketplace, replace `publisher` in `vscode-extension/package.json` with your actual Marketplace publisher ID. npm and VS Code Marketplace are separate distribution channels.

## Build, package and publish the npm library

Build the package:

```bash
cd packages/ng-runtime-inspector
npm install
npm run build
```

Create a local tarball for testing:

```bash
npm run pack:package
```

This creates an `ng-runtime-inspector-0.3.0.tgz` tarball in the package workspace folder. Install that tarball in another Angular application with:

```bash
npm install "C:\path\to\ng-runtime-inspector-0.3.0.tgz"
```

After local testing, check package-name availability, log in to npm and publish from the generated package folder:

```bash
npm view ng-runtime-inspector name
npm login
cd dist/ng-runtime-inspector
npm publish --access public
```

Publishing is not performed by this repository. Review the generated package contents and your npm account details before publishing. If the name is taken, choose a new package name or an npm scope you control and update the package metadata consistently.

## GitHub: push both projects together

The recommended approach is one GitHub monorepo. It keeps the npm package, VS Code extension and demo app versioned together.

1. Create an empty GitHub repository named `ng-runtime-inspector` (do not initialise it with a README, licence or `.gitignore`, because these files are already in this repository).
2. Open PowerShell in the extracted `ng-runtime-inspector` repository root — the folder containing this README.
3. Run:

```powershell
git init
git branch -M main
git add .
git status
git commit -m "Initial commit: ng-runtime-inspector and Angular demo"
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/ng-runtime-inspector.git
git push -u origin main
```

Replace `YOUR_GITHUB_USERNAME` with your GitHub username and use the exact URL shown by GitHub's **Code → HTTPS** menu. A URL on its own is not a PowerShell command; it belongs after `git remote add origin`.

If `origin` already exists, use `git remote set-url origin <your-repository-url>` instead of adding it again. Never commit access tokens or passwords.

## Local build checks

From the package workspace:

```bash
cd packages/ng-runtime-inspector
npm install
npm run build
```

From the demo app (after the package build has completed):

```bash
cd apps/angular-demo
npm install
npm run build
```

The GitHub Actions workflow runs these build steps on pushes and pull requests. No claim is made here that a build has passed in your local environment; run the commands above after extracting the archive.

## Privacy and security defaults

- The collector binds to `127.0.0.1`; it is not intended to be exposed as a public service.
- Telemetry is kept in a bounded in-memory event buffer. There is no cloud ingestion endpoint or account requirement.
- The collector validates event names and payload size and sanitizes fields before broadcasting.
- The Angular agent does not capture keystrokes, form values, DOM text, cookies, local storage or credentials.
- HTTP instrumentation omits query strings, request/response bodies and headers. Numeric and UUID path segments are normalised to `:id`.
- The collector does not forward raw process command lines, executable paths, user names, window titles or file contents. Raw process metadata may be used transiently to classify browser process roles.
- Network throughput is interface-level. The tool does not claim per-process network byte accounting.
- The VS Code extension reports the extension host that runs this extension; it does not inspect the private memory of arbitrary VS Code extensions.
- The tool does not inspect arbitrary process heap objects or prove memory leaks.
- The optional Chrome DevTools Protocol connection has powerful debugging access. Enable it only on a dedicated local Chrome profile and never expose its port to a network.

## Current scope and roadmap

This is an initial open-source MVP. Implemented areas include browser-side Angular telemetry, process inventory, browser process grouping, machine-wide memory/CPU/network/disk signals, optional Chrome CDP page/transfer observations, VS Code extension-host metrics, a local dashboard and a reproducible Angular demo.

Suggested next improvements:

- Core Web Vitals: LCP, INP and CLS.
- API latency percentiles: p50, p95 and p99, plus endpoint grouping.
- Resource waterfall and failed-request correlation.
- Repeatable browser heap snapshot comparison and retained-object investigation workflow.
- Optional Node.js / Angular SSR instrumentation.
- Docker/container resource monitoring.
- Exportable diagnostic bundles and performance budgets.
- Unit and integration test coverage across Windows, macOS and Linux.

## Contributing

Issues and pull requests are welcome. Before contributing, read `docs/ARCHITECTURE.md`, keep new telemetry opt-in where appropriate, document platform/browser limitations, and avoid adding any credential or personal-data collection. See `CONTRIBUTING.md` for the local contribution checklist.

## License

MIT. See [LICENSE](./LICENSE).
