import {
  DestroyRef,
  Inject,
  Injectable,
  InjectionToken,
  isDevMode,
  makeEnvironmentProviders,
  provideAppInitializer,
  inject,
} from '@angular/core';
import type { EnvironmentProviders } from '@angular/core';
import {
  HttpErrorResponse,
  HttpResponse,
} from '@angular/common/http';
import type { HttpEvent, HttpInterceptorFn } from '@angular/common/http';
import { tap } from 'rxjs';
import {
  DEFAULT_INSPECTOR_ENDPOINT,
} from './inspector.types';
import type { InspectorMetadata, InspectorEvent, NgRuntimeInspectorOptions } from './inspector.types';

const INSPECTOR_OPTIONS = new InjectionToken<NgRuntimeInspectorOptions>('NG_RUNTIME_INSPECTOR_OPTIONS');

function cleanPath(pathname: string): string {
  return pathname
    .split('/')
    .map((part) => {
      if (/^[0-9]+$/.test(part) || /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(part) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(part) || /^[a-z0-9_-]{32,}$/i.test(part)) return ':id';
      return part.slice(0, 80);
    })
    .join('/')
    .slice(0, 240);
}

function safeUrl(input: string): string {
  try {
    const url = new URL(input, typeof location !== 'undefined' ? location.origin : 'http://localhost');
    return `${url.origin}${cleanPath(url.pathname)}`;
  } catch {
    return '[unavailable-url]';
  }
}

function safeMessage(value: unknown): string {
  const message = value instanceof Error ? value.message : String(value ?? 'Unknown error');
  return message.replace(/[\r\n\t]+/g, ' ').slice(0, 300);
}

function safeEventName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9._-]/g, '-').slice(0, 80) || 'custom.event';
}

@Injectable()
class InspectorTransport {
  private socket?: WebSocket;
  private retryTimer?: number;
  private retryDelay = 500;
  private readonly pending: InspectorEvent[] = [];
  private closed = false;

  constructor(@Inject(INSPECTOR_OPTIONS) private readonly options: NgRuntimeInspectorOptions) {}

  connect(): void {
    if (this.closed || typeof WebSocket === 'undefined') return;
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) return;

    try {
      const socket = new WebSocket(this.options.endpoint ?? DEFAULT_INSPECTOR_ENDPOINT);
      this.socket = socket;
      socket.onopen = () => {
        this.retryDelay = 500;
        while (this.pending.length && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify(this.pending.shift()));
        }
        this.emit('app.agent.connected', { transport: 'websocket' });
      };
      socket.onmessage = () => {
        // The browser agent intentionally does not execute commands received from the collector.
      };
      socket.onerror = () => socket.close();
      socket.onclose = () => {
        if (!this.closed) this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  emit(name: string, data: Record<string, unknown> = {}): void {
    if (this.options.enabled === false || !isDevMode()) return;
    const event: InspectorEvent = {
      name: safeEventName(name),
      timestamp: Date.now(),
      data,
    };
    const socket = this.socket;
    if (socket?.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify(event));
        return;
      } catch {
        // Retain a bounded queue while reconnecting.
      }
    }
    this.pending.push(event);
    if (this.pending.length > 100) this.pending.shift();
    this.connect();
  }

  stop(): void {
    this.closed = true;
    if (this.retryTimer !== undefined && typeof window !== 'undefined') window.clearTimeout(this.retryTimer);
    this.socket?.close();
    this.pending.length = 0;
  }

  private scheduleReconnect(): void {
    if (this.closed || typeof window === 'undefined' || this.retryTimer !== undefined) return;
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = undefined;
      this.connect();
    }, this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 10_000);
  }
}

@Injectable()
class InspectorAgent {
  private readonly observers: PerformanceObserver[] = [];
  private sampleTimer?: number;
  private lastPath = '';
  private memorySamples: number[] = [];
  private leakWarningActive = false;
  private started = false;
  private originalPushState?: History['pushState'];
  private originalReplaceState?: History['replaceState'];

  private readonly onPopState = (): void => this.reportNavigation();
  private readonly onError = (event: ErrorEvent): void => {
    this.transport.emit('runtime.error', {
      message: safeMessage(event.message),
      file: event.filename ? safeUrl(event.filename) : undefined,
      line: event.lineno || undefined,
      column: event.colno || undefined,
    });
  };
  private readonly onUnhandledRejection = (event: PromiseRejectionEvent): void => {
    this.transport.emit('runtime.unhandled-rejection', { message: safeMessage(event.reason) });
  };

  constructor(
    private readonly transport: InspectorTransport,
    @Inject(INSPECTOR_OPTIONS) private readonly options: NgRuntimeInspectorOptions,
    destroyRef: DestroyRef,
  ) {
    destroyRef.onDestroy(() => this.stop());
  }

  start(): void {
    if (this.started || this.options.enabled === false || !isDevMode() || typeof window === 'undefined') return;
    this.started = true;
    this.transport.connect();
    this.transport.emit('app.started', {
      path: cleanPath(location.pathname),
      instrumentation: ['navigation', 'runtime-errors', 'performance', 'browser-memory', 'http-interceptor'],
    });

    if (this.options.trackNavigation !== false) this.attachNavigation();
    if (this.options.trackErrors !== false) this.attachErrors();
    this.attachPerformance();
    this.sampleTimer = window.setInterval(() => this.sampleBrowserMetrics(), Math.max(1000, this.options.sampleIntervalMs ?? 2000));
    this.sampleBrowserMetrics();
  }

  stop(): void {
    if (!this.started || typeof window === 'undefined') return;
    this.started = false;
    if (this.sampleTimer !== undefined) window.clearInterval(this.sampleTimer);
    window.removeEventListener('popstate', this.onPopState);
    window.removeEventListener('error', this.onError);
    window.removeEventListener('unhandledrejection', this.onUnhandledRejection);
    if (this.originalPushState) history.pushState = this.originalPushState;
    if (this.originalReplaceState) history.replaceState = this.originalReplaceState;
    this.observers.forEach((observer) => observer.disconnect());
    this.observers.length = 0;
    this.transport.emit('app.agent.stopped');
    this.transport.stop();
  }

  private attachNavigation(): void {
    this.lastPath = location.pathname;
    window.addEventListener('popstate', this.onPopState);
    this.originalPushState = history.pushState.bind(history);
    this.originalReplaceState = history.replaceState.bind(history);
    const agent = this;
    history.pushState = function (...args: Parameters<History['pushState']>): void {
      agent.originalPushState?.(...args);
      agent.reportNavigation();
    };
    history.replaceState = function (...args: Parameters<History['replaceState']>): void {
      agent.originalReplaceState?.(...args);
      agent.reportNavigation();
    };
    this.reportNavigation();
  }

  private reportNavigation(): void {
    const path = cleanPath(location.pathname);
    if (path === this.lastPath) return;
    const previous = this.lastPath;
    this.lastPath = path;
    this.transport.emit('navigation', { from: previous, to: path });
  }

  private attachErrors(): void {
    window.addEventListener('error', this.onError);
    window.addEventListener('unhandledrejection', this.onUnhandledRejection);
  }

  private attachPerformance(): void {
    if (typeof PerformanceObserver === 'undefined') return;
    const supported = PerformanceObserver.supportedEntryTypes ?? [];
    if (this.options.trackLongTasks !== false && supported.includes('longtask')) {
      this.observe('longtask', (entry) => {
        this.transport.emit('performance.longtask', { durationMs: Math.round(entry.duration), startTimeMs: Math.round(entry.startTime) });
      });
    }
    if (this.options.trackResources !== false && supported.includes('resource')) {
      this.observe('resource', (entry) => {
        const resource = entry as PerformanceResourceTiming;
        this.transport.emit('performance.resource', {
          url: safeUrl(resource.name),
          type: resource.initiatorType,
          durationMs: Math.round(resource.duration),
          transferBytes: resource.transferSize || 0,
        });
      });
    }
    if (supported.includes('navigation')) {
      this.observe('navigation', (entry) => {
        this.transport.emit('performance.navigation', {
          durationMs: Math.round(entry.duration),
          transferBytes: (entry as PerformanceNavigationTiming).transferSize || 0,
        });
      });
    }
  }

  private observe(type: string, callback: (entry: PerformanceEntry) => void): void {
    try {
      const observer = new PerformanceObserver((list) => list.getEntries().forEach(callback));
      observer.observe({ type, buffered: true });
      this.observers.push(observer);
    } catch {
      // Browser does not support this entry type or observe option.
    }
  }

  private sampleBrowserMetrics(): void {
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    const payload: Record<string, unknown> = {
      path: cleanPath(location.pathname),
      visibility: document.visibilityState,
      online: navigator.onLine,
      resourceCount: performance.getEntriesByType('resource').length,
    };
    if (memory) {
      payload['heapUsedBytes'] = memory.usedJSHeapSize;
      payload['heapTotalBytes'] = memory.totalJSHeapSize;
      payload['heapLimitBytes'] = memory.jsHeapSizeLimit;
      this.checkHeapTrend(memory.usedJSHeapSize);
    } else {
      payload['heapAvailable'] = false;
    }
    this.transport.emit('browser.metrics', payload);
  }

  private checkHeapTrend(heapUsed: number): void {
    this.memorySamples.push(heapUsed);
    if (this.memorySamples.length > 12) this.memorySamples.shift();
    if (this.memorySamples.length < 10) return;
    const first = this.memorySamples[0];
    const last = this.memorySamples[this.memorySamples.length - 1];
    const risingSteps = this.memorySamples.slice(1).filter((value, index) => value >= this.memorySamples[index]).length;
    const growth = last - first;
    const possibleLeak = growth > 20 * 1024 * 1024 && growth / Math.max(first, 1) > 0.2 && risingSteps >= 8;
    if (possibleLeak && !this.leakWarningActive) {
      this.leakWarningActive = true;
      this.transport.emit('memory.possible-growth', {
        severity: 'warning',
        growthBytes: growth,
        sampleWindow: this.memorySamples.length,
        message: 'Sustained browser heap growth detected. This is a heuristic signal, not proof of a memory leak.',
      });
    } else if (!possibleLeak && growth < 8 * 1024 * 1024) {
      this.leakWarningActive = false;
    }
  }
}

/**
 * Inject this service and call track() to add safe, application-specific events to the inspector timeline.
 * Avoid sending tokens, passwords, user-entered text, request bodies, or other sensitive values.
 */
@Injectable()
export class NgRuntimeInspector {
  constructor(private readonly transport: InspectorTransport) {}

  track(name: string, metadata: InspectorMetadata = {}): void {
    const safeMetadata: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(metadata).slice(0, 20)) {
      if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
        safeMetadata[key.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 50)] = value;
      } else if (typeof value === 'string') {
        safeMetadata[key.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 50)] = value.slice(0, 80);
      }
    }
    this.transport.emit(`custom.${safeEventName(name)}`, { metadata: safeMetadata });
  }
}

/** Add this functional interceptor to provideHttpClient(withInterceptors([...])). */
export const ngRuntimeInspectorInterceptor: HttpInterceptorFn = (request, next) => {
  const transport = inject(InspectorTransport, { optional: true });
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const endpoint = safeUrl(request.url);
  const method = request.method;

  return next(request).pipe(
    tap({
      next: (event: HttpEvent<unknown>) => {
        if (event instanceof HttpResponse) {
          transport?.emit('http.request', {
            method,
            endpoint,
            status: event.status,
            durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
            ok: event.ok,
          });
        }
      },
      error: (error: unknown) => {
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        transport?.emit('http.request', {
          method,
          endpoint,
          status,
          durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt),
          ok: false,
          error: error instanceof HttpErrorResponse ? `HTTP ${error.status}` : safeMessage(error),
        });
      },
    }),
  );
};

/** Enables the browser agent in Angular development mode. */
export function provideNgRuntimeInspector(options: NgRuntimeInspectorOptions = {}): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: INSPECTOR_OPTIONS, useValue: options },
    InspectorTransport,
    InspectorAgent,
    NgRuntimeInspector,
    provideAppInitializer(() => inject(InspectorAgent).start()),
  ]);
}
