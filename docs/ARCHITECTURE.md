# Architecture

```text
Angular demo / any instrumented Angular app
  ├─ provideNgRuntimeInspector()
  ├─ optional ngRuntimeInspectorInterceptor
  ├─ navigation, runtime-error and PerformanceObserver listeners
  ├─ browser heap sampler (where supported)
  └─ optional application-defined NgRuntimeInspector.track() events
              │ WebSocket: 127.0.0.1:4317/telemetry
              ▼
Local ng-inspector Node collector
  ├─ HTTP dashboard: http://127.0.0.1:4317
  ├─ bounded, in-memory WebSocket event buffer
  ├─ OS system memory / CPU / process inventory sampler
  ├─ network-interface / active connection sampler
  ├─ disk I/O sampler
  ├─ optional local Chrome DevTools Protocol observer
  └─ collector process RSS / V8 heap metrics
              ▲
              │ WebSocket: loopback endpoint
              │
VS Code extension host
  ├─ extension-host RSS / V8 heap / CPU sampler
  └─ webview forwards collector events to the shared dashboard
```

## Package layout

- `projects/ng-runtime-inspector`: Angular library source, provider, interceptor and public API.
- `cli/index.cjs`: local-only HTTP / WebSocket collector and OS metrics sampling.
- `cli/dashboard.html`: shared dark observability dashboard.
- `schematics/ng-add`: adds the inspector provider to a supported Angular app configuration.
- `vscode-extension`: VS Code extension wrapper and dashboard webview.
- `scripts/prepare-dist.cjs`: assembles the library output, CLI, schematic, README and licence into the npm package folder.

## Measurement boundaries

The following values refer to distinct contexts and should not be added together as if they were one heap:

- Browser JS heap: one instrumented Angular browser page; browser support varies.
- Browser process RSS: Chromium/Edge/etc OS processes, including renderer/GPU/utility where detected.
- VS Code extension host RSS: the VS Code extension host process.
- Collector RSS: the local `ng-inspector` Node process.
- System used memory: machine-wide OS memory accounting.

Process grouping is based on executable names and browser process metadata. It is not a desktop-window enumeration API. Interface throughput and disk I/O are system-wide measurements. Per-process network transfer is not available from the default OS sampler.

## Local security model

The CLI binds to loopback only, checks local host/origin values for WebSocket upgrades, caps incoming payload sizes, sanitizes event payloads and keeps a bounded in-memory buffer. The Angular agent does not execute commands received from the collector. Optional CDP is explicit because Chrome remote debugging grants high privilege over the selected profile.
