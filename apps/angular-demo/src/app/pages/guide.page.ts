import { Component } from '@angular/core';

@Component({
  standalone: true,
  selector: 'demo-guide-page',
  template: `
    <header class="page-head"><div><div class="eyebrow">GETTING STARTED</div><h1>Run the inspector beside this app</h1><p>The demo app creates browser telemetry. The separate local collector turns that telemetry into the full system dashboard.</p></div></header>
    <section class="steps">
      <article><span class="step-number">01</span><div><h2>Build the npm package</h2><p>From the repository root, build the Angular library and prepare its CLI files.</p><pre>cd packages/ng-runtime-inspector
npm install
npm run build</pre></div></article>
      <article><span class="step-number">02</span><div><h2>Install the package in the demo</h2><p>The demo references the locally built package using a file dependency.</p><pre>cd ../../apps/angular-demo
npm install</pre></div></article>
      <article><span class="step-number">03</span><div><h2>Start the local collector</h2><p>Run this from the Angular demo folder. The dashboard opens in your browser on the loopback address.</p><pre>npx ng-inspector start</pre><p class="hint">Default dashboard: http://127.0.0.1:4317</p></div></article>
      <article><span class="step-number">04</span><div><h2>Start the Angular demo</h2><p>Open a second terminal in the demo app and run the development server.</p><pre>npm start</pre><p class="hint">Demo app: http://localhost:4200</p></div></article>
      <article><span class="step-number">05</span><div><h2>Open the VS Code dashboard (optional)</h2><p>Install the extension from VSIX or launch its Extension Development Host. The extension connects to the same local collector.</p><pre>cd packages/ng-runtime-inspector/vscode-extension
npm install
npm run package</pre></div></article>
    </section>
    <section class="privacy"><span>✓</span><div><b>Privacy by design</b><p>This starter binds the collector to 127.0.0.1, keeps a bounded event buffer in memory and does not upload telemetry. The browser agent is active in Angular development mode only. Do not add secrets or personal data to custom event metadata.</p></div></section>
  `,
  styles: [`
    :host{display:block}.page-head{margin-bottom:20px}.eyebrow{color:#55dfcc;font-size:9px;letter-spacing:.18em;font-weight:800;margin-bottom:8px}h1{font-size:27px;letter-spacing:-.045em;margin:0}.page-head p{font-size:12px;color:#91a5bf;margin:8px 0 0}.steps{display:grid;gap:10px}.steps article{display:grid;grid-template-columns:36px 1fr;gap:13px;padding:16px;border:1px solid #ffffff13;border-radius:13px;background:linear-gradient(145deg,#14243a,#101d30)}.step-number{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:#52dfcd16;color:#60e4d2;font-size:10px;font-weight:800}.steps h2{font-size:12px;margin:0 0 4px}.steps p{font-size:10px;color:#91a5bf;margin:0 0 10px;line-height:1.6}.steps pre{white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid #ffffff12;background:#081422;border-radius:8px;padding:11px;color:#aee8db;font:10px/1.7 ui-monospace,SFMono-Regular,Consolas,monospace;margin:0 0 7px}.steps .hint{color:#6fdacb;margin:2px 0 0}.privacy{display:flex;gap:12px;margin-top:14px;padding:16px;border:1px solid #45dec928;background:#45dec90c;border-radius:12px}.privacy>span{display:grid;place-items:center;width:25px;height:25px;flex:none;border-radius:50%;background:#5de1a01b;color:#73e9af}.privacy b{font-size:11px;color:#b9f2df}.privacy p{font-size:10px;color:#91a5bf;line-height:1.7;margin:5px 0 0}@media(max-width:700px){h1{font-size:23px}}
  `],
})
export class GuidePage {}
