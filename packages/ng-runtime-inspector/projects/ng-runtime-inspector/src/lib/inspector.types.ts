export interface NgRuntimeInspectorOptions {
  /** WebSocket URL exposed by `npx ng-inspector start`. Defaults to localhost. */
  endpoint?: string;
  /** Disable instrumentation. The agent is also disabled when Angular is in production mode. */
  enabled?: boolean;
  /** Browser memory/resource sampling interval in milliseconds. Defaults to 2000. */
  sampleIntervalMs?: number;
  /** Collect PerformanceResourceTiming entries. Defaults to true. */
  trackResources?: boolean;
  /** Collect Long Tasks where supported by the browser. Defaults to true. */
  trackLongTasks?: boolean;
  /** Collect window errors and unhandled promise rejections. Defaults to true. */
  trackErrors?: boolean;
  /** Collect URL path changes. Defaults to true. */
  trackNavigation?: boolean;
}

export interface InspectorEvent {
  name: string;
  timestamp: number;
  data: Record<string, unknown>;
}

export type InspectorMetadataValue = string | number | boolean | null;
export type InspectorMetadata = Record<string, InspectorMetadataValue>;

export const DEFAULT_INSPECTOR_ENDPOINT = 'ws://127.0.0.1:4317/telemetry';
