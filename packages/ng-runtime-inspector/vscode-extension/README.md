# ng-runtime-inspector VS Code extension

This extension adds an in-editor dashboard for telemetry collected by the local `ng-inspector` CLI.

## Development

1. Open this folder in VS Code.
2. Run `npm install`.
3. Press `F5` to launch an Extension Development Host.
4. In the Angular application terminal, run `npm run inspector`.
5. In the Extension Development Host, run **ng-runtime-inspector: Open Dashboard** from the Command Palette.

## Package as a VSIX

```powershell
npm install
npm run package
```

Install the generated `.vsix` with **Extensions: Install from VSIX...** or:

```powershell
code --install-extension ng-runtime-inspector-0.3.0.vsix
```

Before publishing to the VS Code Marketplace, replace `publisher` in `package.json` with your Marketplace publisher ID.
