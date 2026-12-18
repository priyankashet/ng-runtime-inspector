# Architecture

```text
Angular browser application
  ├─ provideNgRuntimeInspector()
  ├─ ngRuntimeInspectorInterceptor (optional)
  ├─ navigation / error / PerformanceObserver listeners
  └─ browser heap sampler (if browser API is exposed)
             │ WebSocket to 127.0.0.1:4317/telemetry
             ▼
Local ng-inspector CLI
  ├─ HTTP dashboard: http://127.0.0.1:4317
  ├─ WebSocket event collector
  ├─ machine memory + CPU/load sampler
  ├─ inspector process memory sampler
  └─ bounded in-memory event buffer
             ▲
             │ WebSocket (extension host connects)
             │
VS Code extension
  ├─ extension-host process memory/CPU sampler
  └─ Webview dashboard panel
```

The collector has no cloud endpoint. It listens on loopback only, checks local origins, caps inbound WebSocket payload size, validates event names and bounds the event history. No remote command channel is exposed to the Angular page.

The memory measurements refer to distinct processes/contexts. They must not be conflated: browser JS heap, VS Code extension-host process, CLI collector process and OS-wide memory are separate measurements.


## System telemetry (0.2.0)

The local CLI uses `systeminformation` on the Node side to sample process CPU/RSS, process counts, system network-interface byte counters, active connection counts, memory/swap and disk IOPS. Process snapshots are grouped by executable name for an estimated application inventory. The raw command/parameter fields are used transiently only to infer Chromium process roles; they are never forwarded to the dashboard. Events are sanitized and limited before broadcast.

Optional Chrome page instrumentation is enabled only when the user supplies `--chrome-debug-port`. The collector contacts the local `/json/list` endpoint and attaches to page targets to read `Network.loadingFinished.encodedDataLength`. It does not retain target URLs or titles. CDP is a high-privilege debugging interface, so users should use an isolated Chrome profile and keep the port bound to loopback.

Process group counts are not counts of desktop windows. System network throughput is interface-level and not per-process. Optional CDP traffic counters are approximate and begin after attachment.
