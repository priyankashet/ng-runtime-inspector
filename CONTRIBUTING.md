# Contributing

Thanks for contributing to ng-runtime-inspector.

## Development checklist

1. Keep the collector local-first and bind to loopback by default.
2. Collect the minimum metadata required for a metric. Never add keystroke, form-value, credential, cookie, request-body or response-body collection.
3. Sanitize and bound any new event before it reaches the dashboard.
4. Document browser, operating-system and permission limitations.
5. Preserve the distinction between machine-wide metrics, process RSS and browser JavaScript heap.
6. Keep the Angular npm package and VS Code extension version numbers aligned when releasing.
7. Add or update demo scenarios for user-visible features.
8. Run the package and demo build commands from the root README.

## Pull requests

Include a concise problem statement, implementation notes, screenshots for significant dashboard changes, platform/browser testing notes and any privacy implications.
