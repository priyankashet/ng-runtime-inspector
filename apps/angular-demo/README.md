# Angular demo application

This application is a test harness for `ng-runtime-inspector`.

## Prerequisite

Build the local package first:

```powershell
cd ../../packages/ng-runtime-inspector
npm install
npm run build
```

Then install and run the demo:

```powershell
cd ../../apps/angular-demo
npm install
npm start
```

Open `http://localhost:4200`.

In a second terminal from this folder, start the local inspector collector:

```powershell
npm run inspector
```

This script runs the collector source from the sibling `packages/ng-runtime-inspector` folder. It does not download a package from the npm registry, so it works before the package is published.

Open `http://127.0.0.1:4317` to view the telemetry dashboard.

## Demo scenarios

- Successful local mock HTTP request.
- Expected HTTP 503 mock response.
- Synthetic window error event.
- Synthetic unhandled-rejection event.
- Short main-thread task (long-task observer support varies).
- Temporary browser memory probe that releases itself after eight seconds.
- Router navigation events.
- Custom `NgRuntimeInspector.track()` labels.

The mock API interceptor returns local in-memory responses; no external API is contacted.
