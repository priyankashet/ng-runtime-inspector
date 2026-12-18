import { Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { NgRuntimeInspector } from 'ng-runtime-inspector';

@Component({
  standalone: true,
  selector: 'demo-overview-page',
  template: `
    <section class="page-head">
      <div><div class="eyebrow">INTERACTIVE TEST BENCH</div><h1>Runtime telemetry playground</h1><p>Trigger controlled activity in this Angular app and watch it appear in the inspector dashboard.</p></div>
      <div class="live-badge"><i></i> Agent provider configured</div>
    </section>

    <section class="intro-card">
      <div class="intro-copy"><div class="intro-label">YOUR TEST APPLICATION</div><h2>Make activity. Observe the signals.</h2><p>This demo uses a local mock API and deliberately triggered browser events. Nothing is sent to a third-party service.</p><div class="intro-tags"><span>Angular 22</span><span>Signals</span><span>RxJS</span><span>HttpClient</span><span>Local telemetry</span></div></div>
      <div class="intro-art"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="core">◈</div><span class="orbit-label label-a">HTTP</span><span class="orbit-label label-b">MEMORY</span><span class="orbit-label label-c">RUNTIME</span></div>
    </section>

    <section class="stats-grid">
      <article class="stat-card"><div class="stat-kicker"><span class="stat-icon cyan">↗</span> MOCK API</div><strong>{{ requestCount() }}</strong><small>Requests triggered in this demo</small></article>
      <article class="stat-card"><div class="stat-kicker"><span class="stat-icon violet">≋</span> CUSTOM EVENTS</div><strong>{{ eventCount() }}</strong><small>Actions labelled via inspector.track()</small></article>
      <article class="stat-card"><div class="stat-kicker"><span class="stat-icon amber">▤</span> MEMORY PROBE</div><strong>{{ heapProbeActive() ? 'Active' : 'Idle' }}</strong><small>{{ heapProbeActive() ? 'Temporary references are allocated' : 'No demo allocation retained' }}</small></article>
      <article class="stat-card"><div class="stat-kicker"><span class="stat-icon green">◎</span> LAST ACTION</div><strong class="last-action">{{ lastAction() }}</strong><small>Local test action status</small></article>
    </section>

    <section class="section-head"><div><h2>Run a diagnostic scenario</h2><p>Each button creates a known event so you can confirm instrumentation is working.</p></div><span class="section-note">SAFE DEMO ACTIONS</span></section>
    <section class="action-grid">
      <article class="action-card"><div class="action-icon cyan">↗</div><h3>Successful HTTP request</h3><p>Calls a local mock endpoint. The HTTP interceptor records method, sanitized route, status and duration.</p><button class="btn-primary" type="button" (click)="runSuccess()" [disabled]="busy()">{{ busy() ? 'Request running…' : 'Send successful request' }}</button></article>
      <article class="action-card"><div class="action-icon red">!</div><h3>Failed HTTP request</h3><p>Returns a controlled 503 response. Check the failed request event and status code in the inspector.</p><button class="btn-secondary" type="button" (click)="runFailure()" [disabled]="busy()">Trigger HTTP 503</button></article>
      <article class="action-card"><div class="action-icon amber">ϟ</div><h3>Runtime error</h3><p>Dispatches a synthetic window error event. It does not crash the demo application.</p><button class="btn-secondary" type="button" (click)="triggerRuntimeError()">Emit runtime error</button></article>
      <article class="action-card"><div class="action-icon violet">⌁</div><h3>Unhandled rejection</h3><p>Dispatches a synthetic unhandled-rejection event to exercise the browser error listener.</p><button class="btn-secondary" type="button" (click)="triggerRejection()">Emit rejected promise event</button></article>
      <article class="action-card"><div class="action-icon blue">◷</div><h3>Main-thread long task</h3><p>Blocks the main thread briefly. Long-task reporting depends on browser PerformanceObserver support.</p><button class="btn-secondary" type="button" (click)="runLongTask()">Run 140 ms task</button></article>
      <article class="action-card"><div class="action-icon green">▤</div><h3>Temporary memory probe</h3><p>Retains a temporary set of strings for up to 8 seconds. Release it immediately with the second button.</p><div class="button-row"><button class="btn-secondary" type="button" (click)="allocateHeapProbe()" [disabled]="heapProbeActive()">Allocate probe</button><button class="btn-quiet" type="button" (click)="releaseHeapProbe()" [disabled]="!heapProbeActive()">Release</button></div></article>
    </section>

    <section class="result-panel"><div class="result-heading"><div><h2>Demo activity</h2><p>Local status for the scenarios above. Open the inspector dashboard to see the full telemetry stream.</p></div><span class="status-chip" [class.success]="lastStatus() === 'success'" [class.warning]="lastStatus() === 'warning'">{{ lastStatusLabel() }}</span></div><div class="result-message">{{ message() }}</div><div class="result-foot"><span>Custom event count: <b>{{ eventCount() }}</b></span><span>HTTP scenarios: <b>{{ requestCount() }}</b></span></div></section>
  `,
  styleUrl: './overview.page.css',
})
export class OverviewPage {
  private readonly http = inject(HttpClient);
  private readonly inspector = inject(NgRuntimeInspector);
  private readonly destroyRef = inject(DestroyRef);
  private heapProbe: string[] = [];
  private heapProbeTimer?: number;

  readonly requestCount = signal(0);
  readonly eventCount = signal(0);
  readonly heapProbeActive = signal(false);
  readonly busy = signal(false);
  readonly lastAction = signal('Ready');
  readonly lastStatus = signal<'ready' | 'success' | 'warning'>('ready');
  readonly message = signal('Choose a scenario above. Its telemetry will appear in the separate ng-runtime-inspector dashboard.');

  constructor() {
    this.destroyRef.onDestroy(() => this.releaseHeapProbe());
  }

  runSuccess(): void {
    this.busy.set(true);
    this.requestCount.update((value) => value + 1);
    this.track('http.success');
    this.http.get<{ ok: boolean; message: string }>('/demo-api/health').subscribe({
      next: (result) => this.setResult('HTTP 200 received', result.message, 'success'),
      error: (error: unknown) => this.setResult('Unexpected mock API error', this.errorMessage(error), 'warning'),
      complete: () => this.busy.set(false),
    });
  }

  runFailure(): void {
    this.busy.set(true);
    this.requestCount.update((value) => value + 1);
    this.track('http.failure');
    this.http.get('/demo-api/failure').subscribe({
      next: () => this.setResult('Unexpected response', 'The failure endpoint should return HTTP 503.', 'warning'),
      error: (error: unknown) => {
        this.setResult('Expected HTTP 503 captured', this.errorMessage(error), 'warning');
        this.busy.set(false);
      },
      complete: () => this.busy.set(false),
    });
  }

  triggerRuntimeError(): void {
    this.track('runtime.error');
    window.dispatchEvent(new ErrorEvent('error', { message: 'Synthetic demo error from Runtime Inspector Playground' }));
    this.setResult('Synthetic runtime error emitted', 'Check the runtime.error event in the inspector activity timeline.', 'warning');
  }

  triggerRejection(): void {
    this.track('runtime.unhandled-rejection');
    const event = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.defineProperty(event, 'reason', { value: new Error('Synthetic rejected promise from the demo playground') });
    window.dispatchEvent(event);
    this.setResult('Synthetic rejection event emitted', 'Check the runtime.unhandled-rejection event in the inspector timeline.', 'warning');
  }

  runLongTask(): void {
    this.track('performance.long-task');
    const startedAt = performance.now();
    while (performance.now() - startedAt < 140) {
      // Intentional short main-thread task for performance instrumentation testing.
    }
    const duration = Math.round(performance.now() - startedAt);
    this.setResult('Main-thread task completed', `The demo blocked the main thread for approximately ${duration} ms. Browser long-task support varies.`, 'success');
  }

  allocateHeapProbe(): void {
    this.heapProbe = Array.from({ length: 120_000 }, (_, index) => `ngri-memory-probe-${index}-${'x'.repeat(36)}`);
    this.heapProbeActive.set(true);
    this.track('memory.probe.allocated', { entries: this.heapProbe.length });
    this.setResult('Temporary allocation created', 'A temporary set of strings is retained for up to 8 seconds. Release it sooner with the Release button.', 'success');
    this.heapProbeTimer = window.setTimeout(() => this.releaseHeapProbe(), 8000);
  }

  releaseHeapProbe(): void {
    if (this.heapProbeTimer !== undefined) window.clearTimeout(this.heapProbeTimer);
    this.heapProbeTimer = undefined;
    if (!this.heapProbe.length) {
      this.heapProbeActive.set(false);
      return;
    }
    const releasedEntries = this.heapProbe.length;
    this.heapProbe.length = 0;
    this.heapProbeActive.set(false);
    this.track('memory.probe.released', { entries: releasedEntries });
    this.setResult('Temporary references released', 'The demo dropped its references. The browser may reclaim memory later during garbage collection.', 'success');
  }

  private track(action: string, metadata: Record<string, string | number | boolean> = {}): void {
    this.eventCount.update((value) => value + 1);
    this.lastAction.set(action);
    this.inspector.track('demo.action', { action, ...metadata });
  }

  private setResult(title: string, detail: string, status: 'success' | 'warning'): void {
    this.busy.set(false);
    this.lastAction.set(title);
    this.lastStatus.set(status);
    this.message.set(detail);
  }

  private errorMessage(error: unknown): string {
    if (typeof error === 'object' && error !== null && 'status' in error) {
      return `The local mock endpoint returned status ${String((error as { status: unknown }).status)}.`;
    }
    return error instanceof Error ? error.message : 'Unknown error';
  }

  lastStatusLabel(): string {
    return this.lastStatus() === 'success' ? 'Scenario completed' : this.lastStatus() === 'warning' ? 'Diagnostic event sent' : 'Ready';
  }
}
