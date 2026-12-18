#!/usr/bin/env node
'use strict';

const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { WebSocketServer, WebSocket } = require('ws');
const si = require('systeminformation');

const VERSION = '0.3.0';
const DEFAULT_PORT = 4317;
const MAX_EVENTS = 600;
const ALLOWED_NAMES = new Set([
  'app.started', 'app.agent.connected', 'app.agent.stopped', 'navigation',
  'runtime.error', 'runtime.unhandled-rejection', 'http.request',
  'performance.longtask', 'performance.resource', 'performance.navigation',
  'browser.metrics', 'memory.possible-growth', 'custom.event',
  'inspector.process.metrics', 'system.metrics', 'system.processes',
  'system.network', 'system.disk', 'vscode.host.metrics',
]);

function argValue(args, flag, fallback) {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

function isLocalHost(value) {
  const host = String(value || '').toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost');
}

function sanitizeEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.slice(0, 80) : '';
  if (!ALLOWED_NAMES.has(name) && !name.startsWith('custom.')) return null;
  const data = raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? raw.data : {};
  // Enforce an upper bound and JSON-only content. Do not accept blobs or deeply nested objects.
  const safeData = {};
  const nestedArrayFields = {
    topProcesses: ['name', 'pid', 'cpuPercent', 'memoryBytes', 'memoryPercent', 'state', 'browser', 'browserRole'],
    appGroups: ['name', 'processCount', 'cpuPercent', 'memoryBytes'],
    browserGroups: ['name', 'processCount', 'browserInstances', 'cpuPercent', 'memoryBytes', 'activeConnections'],
    chromeBreakdown: ['role', 'processCount', 'cpuPercent', 'memoryBytes', 'activeConnections'],
  };
  for (const [key, value] of Object.entries(data).slice(0, 30)) {
    const safeKey = key.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 60);
    if (typeof value === 'string') safeData[safeKey] = value.replace(/[\r\n\t]/g, ' ').slice(0, 300);
    else if (typeof value === 'number' && Number.isFinite(value)) safeData[safeKey] = value;
    else if (typeof value === 'boolean' || value === null) safeData[safeKey] = value;
    else if (Array.isArray(value) && nestedArrayFields[safeKey]) {
      const allowed = new Set(nestedArrayFields[safeKey]);
      safeData[safeKey] = value.slice(0, 18).filter((item) => item && typeof item === 'object' && !Array.isArray(item)).map((item) => {
        const safeItem = {};
        for (const [field, entry] of Object.entries(item)) {
          if (!allowed.has(field)) continue;
          if (typeof entry === 'string') safeItem[field] = entry.replace(/[\r\n\t]/g, ' ').slice(0, 100);
          else if (typeof entry === 'number' && Number.isFinite(entry)) safeItem[field] = entry;
          else if (typeof entry === 'boolean' || entry === null) safeItem[field] = entry;
        }
        return safeItem;
      });
    } else if (Array.isArray(value)) safeData[safeKey] = value.slice(0, 20).filter((item) => ['string', 'number', 'boolean'].includes(typeof item)).map((item) => String(item).slice(0, 80));
  }
  return {
    name,
    timestamp: Number.isFinite(raw.timestamp) ? raw.timestamp : Date.now(),
    data: safeData,
  };
}

function openBrowser(url) {
  let command;
  let args;
  if (process.platform === 'win32') { command = 'cmd'; args = ['/c', 'start', '', url]; }
  else if (process.platform === 'darwin') { command = 'open'; args = [url]; }
  else { command = 'xdg-open'; args = [url]; }
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
  } catch { /* Opening a browser is optional. */ }
}


function readCpuTimes() {
  return os.cpus().reduce((total, cpu) => {
    for (const [key, value] of Object.entries(cpu.times)) total[key] = (total[key] || 0) + value;
    return total;
  }, {});
}

function calculateCpuPercent(previous, current) {
  if (!previous || !current) return null;
  const totalDelta = Object.keys(current).reduce((sum, key) => sum + Math.max(0, current[key] - (previous[key] || 0)), 0);
  const idleDelta = Math.max(0, (current.idle || 0) - (previous.idle || 0));
  if (!totalDelta) return null;
  return Number(Math.max(0, Math.min(100, (1 - idleDelta / totalDelta) * 100)).toFixed(1));
}

const WINDOWS_SYSTEM_PROCESSES = new Set([
  'system', 'registry', 'smss.exe', 'csrss.exe', 'wininit.exe', 'services.exe', 'lsass.exe',
  'winlogon.exe', 'svchost.exe', 'fontdrvhost.exe', 'dwm.exe', 'spoolsv.exe', 'conhost.exe',
  'dllhost.exe', 'runtimebroker.exe', 'sihost.exe', 'taskhostw.exe', 'searchindexer.exe',
  'searchhost.exe', 'wmiapsrv.exe', 'wmiprvse.exe', 'ctfmon.exe', 'securityhealthservice.exe',
]);
const UNIX_SYSTEM_PROCESSES = new Set([
  'kernel_task', 'launchd', 'windowserver', 'loginwindow', 'mds', 'mdworker', 'syslogd',
  'systemd', 'init', 'kthreadd', 'kworker', 'dbus-daemon', 'journald', 'udevd', 'Xorg',
  'wayland', 'pipewire', 'pulseaudio', 'sshd', 'cron', 'agetty', 'cupsd',
]);

function cleanProcessName(value) {
  const name = String(value || 'unknown').split(/[\\/]/).pop().trim();
  return name.slice(0, 80) || 'unknown';
}

function displayAppName(value) {
  const base = cleanProcessName(value).replace(/\.(exe|app|bin)$/i, '').replace(/[-_.]+/g, ' ').trim();
  return base.replace(/\b\w/g, (char) => char.toUpperCase()).slice(0, 60) || 'Unknown';
}

function identifyBrowser(name) {
  const value = cleanProcessName(name).toLowerCase();
  if (value === 'chrome' || value === 'chrome.exe' || value.includes('google chrome')) return 'Chrome';
  if (value === 'msedge.exe' || value === 'msedge' || value.includes('microsoft edge')) return 'Edge';
  if (value === 'brave.exe' || value === 'brave' || value.includes('brave browser')) return 'Brave';
  if (value === 'firefox.exe' || value === 'firefox' || value.includes('firefox')) return 'Firefox';
  return null;
}

function identifyBrowserRole(proc, browserPids) {
  const args = `${proc.command || ''} ${proc.params || ''}`.toLowerCase();
  if (/--type=renderer/.test(args)) return 'Renderer';
  if (/--type=gpu-process/.test(args)) return 'GPU';
  if (/--type=utility/.test(args)) return 'Utility';
  if (/--type=broker/.test(args)) return 'Broker';
  if (/--type=crashpad-handler/.test(args) || /crashpad_handler/.test(args)) return 'Crash handler';
  if (/--type=zygote/.test(args)) return 'Zygote';
  if (/--extension-process/.test(args)) return 'Extension';
  if (browserPids && browserPids.has(Number(proc.parentPid))) return 'Other subprocess';
  return 'Browser';
}

function isLikelySystemProcess(name) {
  const clean = cleanProcessName(name).toLowerCase();
  if (WINDOWS_SYSTEM_PROCESSES.has(clean)) return true;
  if (UNIX_SYSTEM_PROCESSES.has(clean)) return true;
  return /^(kworker|ksoftirqd|migration|rcu_|kswapd|systemd-|dbus-daemon)/i.test(clean);
}

function round(value, digits = 1) {
  const number = Number(value);
  return Number.isFinite(number) ? Number(number.toFixed(digits)) : 0;
}

function connectionCountByPid(connections) {
  const counts = new Map();
  for (const connection of connections || []) {
    if (!connection || !Number.isFinite(Number(connection.pid))) continue;
    const state = String(connection.state || '').toLowerCase();
    if (state && !['established', 'connected'].includes(state)) continue;
    const pid = Number(connection.pid);
    counts.set(pid, (counts.get(pid) || 0) + 1);
  }
  return counts;
}

function buildProcessSnapshot(processInfo, connections) {
  const list = Array.isArray(processInfo?.list) ? processInfo.list : [];
  const pidConnections = connectionCountByPid(connections);
  const browserPids = new Set(list.filter((proc) => identifyBrowser(proc.name || proc.command)).map((proc) => Number(proc.pid)));
  const appMap = new Map();
  const browserMap = new Map();
  const chromeRoles = new Map();
  const normalized = list.map((proc) => {
    const name = cleanProcessName(proc.name || proc.command);
    const browser = identifyBrowser(name);
    const browserRole = browser ? identifyBrowserRole(proc, browserPids) : null;
    // systeminformation reports memRss in KiB; convert it to bytes for a consistent dashboard API.
    const memoryBytes = Math.max(0, Number(proc.memRss) || 0) * 1024;
    const cpuPercent = Math.max(0, Number(proc.cpu) || 0);
    const activeConnections = pidConnections.get(Number(proc.pid)) || 0;
    const safe = { name, pid: Number(proc.pid) || 0, cpuPercent: round(cpuPercent, 2), memoryBytes, memoryPercent: round(proc.mem, 2), state: String(proc.state || 'unknown').slice(0, 20), browser, browserRole };

    if (!isLikelySystemProcess(name)) {
      const key = name.toLowerCase();
      const group = appMap.get(key) || { name: displayAppName(name), processCount: 0, cpuPercent: 0, memoryBytes: 0 };
      group.processCount += 1; group.cpuPercent += cpuPercent; group.memoryBytes += memoryBytes; appMap.set(key, group);
    }
    if (browser) {
      const group = browserMap.get(browser) || { name: browser, processCount: 0, browserInstances: 0, cpuPercent: 0, memoryBytes: 0, activeConnections: 0 };
      group.processCount += 1; group.cpuPercent += cpuPercent; group.memoryBytes += memoryBytes; group.activeConnections += activeConnections;
      if (browserRole === 'Browser') group.browserInstances += 1;
      browserMap.set(browser, group);
      if (browser === 'Chrome') {
        const role = browserRole || 'Other';
        const roleGroup = chromeRoles.get(role) || { role, processCount: 0, cpuPercent: 0, memoryBytes: 0, activeConnections: 0 };
        roleGroup.processCount += 1; roleGroup.cpuPercent += cpuPercent; roleGroup.memoryBytes += memoryBytes; roleGroup.activeConnections += activeConnections;
        chromeRoles.set(role, roleGroup);
      }
    }
    return { ...safe, activeConnections };
  });

  const appGroups = [...appMap.values()].sort((a, b) => b.memoryBytes - a.memoryBytes).slice(0, 12).map((item) => ({ ...item, cpuPercent: round(item.cpuPercent, 2) }));
  const browserGroups = [...browserMap.values()].sort((a, b) => b.memoryBytes - a.memoryBytes).map((item) => ({ ...item, cpuPercent: round(item.cpuPercent, 2) }));
  const chromeBreakdown = [...chromeRoles.values()].sort((a, b) => b.memoryBytes - a.memoryBytes).map((item) => ({ ...item, cpuPercent: round(item.cpuPercent, 2) }));
  const topProcesses = normalized.sort((a, b) => b.memoryBytes - a.memoryBytes).slice(0, 16);
  const chrome = browserGroups.find((item) => item.name === 'Chrome') || { processCount: 0, browserInstances: 0, cpuPercent: 0, memoryBytes: 0, activeConnections: 0 };
  return {
    totalProcessCount: Number(processInfo?.all) || list.length,
    runningProcessCount: Number(processInfo?.running) || 0,
    appGroupCount: appMap.size,
    browserGroups,
    chromeProcessCount: chrome.processCount,
    chromeBrowserInstances: chrome.browserInstances,
    chromeCpuPercent: chrome.cpuPercent,
    chromeMemoryBytes: chrome.memoryBytes,
    chromeActiveConnections: chrome.activeConnections,
    chromeBreakdown,
    appGroups,
    topProcesses,
  };
}

const chromeDebuggerState = {
  targets: new Map(),
  observedTransferBytes: 0,
  completedRequests: 0,
};

function attachChromeTarget(target, port) {
  if (!target || !target.id || !target.webSocketDebuggerUrl || chromeDebuggerState.targets.has(target.id)) return;
  let targetUrl;
  try { targetUrl = new URL(target.webSocketDebuggerUrl); } catch { return; }
  if (!['localhost', '127.0.0.1', '::1'].includes(targetUrl.hostname) || Number(targetUrl.port) !== port) return;
  // Never retain or forward the target's URL/title; only use its opaque ID to attach to Network events.
  targetUrl.hostname = '127.0.0.1';
  const socket = new WebSocket(targetUrl.toString(), { handshakeTimeout: 1000, maxPayload: 1024 * 1024 });
  const entry = { socket, connected: false };
  chromeDebuggerState.targets.set(target.id, entry);
  socket.on('open', () => {
    entry.connected = true;
    socket.send(JSON.stringify({ id: 1, method: 'Network.enable', params: {} }));
  });
  socket.on('message', (raw) => {
    try {
      const message = JSON.parse(raw.toString());
      if (message.method === 'Network.loadingFinished') {
        const bytes = Number(message.params?.encodedDataLength);
        if (Number.isFinite(bytes) && bytes > 0) chromeDebuggerState.observedTransferBytes += bytes;
        chromeDebuggerState.completedRequests += 1;
      }
    } catch { /* Ignore malformed DevTools messages. */ }
  });
  const remove = () => {
    if (chromeDebuggerState.targets.get(target.id) === entry) chromeDebuggerState.targets.delete(target.id);
  };
  socket.on('close', remove);
  socket.on('error', remove);
}

function closeChromeTarget(targetId) {
  const entry = chromeDebuggerState.targets.get(targetId);
  if (!entry) return;
  chromeDebuggerState.targets.delete(targetId);
  try { entry.socket.close(); } catch { /* Already closed. */ }
}

function readChromePageCount(port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return Promise.resolve({ available: false, pageCount: null });
  return new Promise((resolve) => {
    const request = http.get({ hostname: '127.0.0.1', port, path: '/json/list', timeout: 700 }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        if (body.length < 512000) body += chunk.slice(0, 512000 - body.length);
      });
      response.on('end', () => {
        try {
          const targets = JSON.parse(body);
          if (!Array.isArray(targets)) return resolve({ available: false, pageCount: null });
          const pages = targets.filter((target) => target && target.type === 'page');
          const activeIds = new Set(pages.map((target) => target.id));
          for (const target of pages) attachChromeTarget(target, port);
          for (const targetId of [...chromeDebuggerState.targets.keys()]) {
            if (!activeIds.has(targetId)) closeChromeTarget(targetId);
          }
          resolve({ available: true, pageCount: pages.length });
        } catch { resolve({ available: false, pageCount: null }); }
      });
    });
    request.on('timeout', () => { request.destroy(); resolve({ available: false, pageCount: null }); });
    request.on('error', () => resolve({ available: false, pageCount: null }));
  });
}

function startServer(args) {
  const port = Number(argValue(args, '--port', DEFAULT_PORT));
  const chromeDebugPortRaw = argValue(args, '--chrome-debug-port', '');
  const chromeDebugPort = chromeDebugPortRaw ? Number(chromeDebugPortRaw) : null;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error('Invalid port. Choose a number between 1024 and 65535.');
    process.exitCode = 1;
    return;
  }
  const dashboardPath = path.join(__dirname, 'dashboard.html');
  const events = [];
  const clients = new Set();
  const serverStartedAt = Date.now();
  let previousCpu = readCpuTimes();

  function rememberAndBroadcast(event) {
    events.push(event);
    if (events.length > MAX_EVENTS) events.shift();
    const message = JSON.stringify({ kind: 'event', event });
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) client.send(message);
    }
  }

  const server = http.createServer((req, res) => {
    const requestUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    if (!isLocalHost(req.headers.host?.split(':')[0])) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Local connections only.');
      return;
    }
    if (requestUrl.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, version: VERSION, startedAt: serverStartedAt, eventCount: events.length }));
      return;
    }
    if (requestUrl.pathname === '/api/state') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': 'http://127.0.0.1:' + port });
      res.end(JSON.stringify({ events: events.slice(-150) }));
      return;
    }
    if (requestUrl.pathname !== '/' && requestUrl.pathname !== '/index.html') {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    fs.readFile(dashboardPath, (error, content) => {
      if (error) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end('Dashboard asset is missing. Reinstall ng-runtime-inspector.');
        return;
      }
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'self' 'unsafe-inline' ws://127.0.0.1:" + port + "; connect-src 'self' ws://127.0.0.1:" + port + "; img-src 'self' data:;",
        'x-content-type-options': 'nosniff',
      });
      res.end(content);
    });
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  server.on('upgrade', (request, socket, head) => {
    const origin = request.headers.origin;
    const originHost = origin ? (() => { try { return new URL(origin).hostname; } catch { return ''; } })() : '';
    const requestHost = request.headers.host?.split(':')[0];
    if (!isLocalHost(requestHost) || (origin && !isLocalHost(originHost)) || !String(request.url).startsWith('/telemetry')) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  });

  wss.on('connection', (ws) => {
    clients.add(ws);
    ws.send(JSON.stringify({ kind: 'snapshot', events: events.slice(-150) }));
    ws.on('message', (message) => {
      try {
        if (Buffer.byteLength(message) > 16 * 1024) return;
        const event = sanitizeEvent(JSON.parse(message.toString()));
        if (event) rememberAndBroadcast(event);
      } catch { /* Ignore malformed or oversized telemetry. */ }
    });
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));
  });

  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}`;
    console.log('\n  ng-runtime-inspector is running');
    console.log(`  Dashboard: ${url}`);
    console.log(`  Telemetry: ws://127.0.0.1:${port}/telemetry`);
    if (chromeDebugPort) console.log(`  Chrome DevTools page counting: 127.0.0.1:${chromeDebugPort}`);
    console.log('  Local-only collector. Telemetry is kept in memory and is not uploaded.');
    console.log('  Press Ctrl+C to stop.\n');
    if (!args.includes('--no-open')) openBrowser(url);
  });

  let collectingProcesses = false;
  let latestChromeActiveConnections = 0;
  let latestChromePageCount = null;
  async function collectProcessSnapshot() {
    if (collectingProcesses) return;
    collectingProcesses = true;
    try {
      const [processInfo, connections] = await Promise.all([
        si.processes(),
        si.networkConnections().catch(() => []),
      ]);
      const snapshot = buildProcessSnapshot(processInfo, connections);
      const chromeTargets = await readChromePageCount(chromeDebugPort);
      latestChromeActiveConnections = snapshot.chromeActiveConnections;
      latestChromePageCount = chromeTargets.available ? chromeTargets.pageCount : null;
      rememberAndBroadcast({
        name: 'system.processes', timestamp: Date.now(),
        data: {
          ...snapshot,
          chromePageCount: chromeTargets.pageCount,
          chromeDebugAvailable: chromeTargets.available,
          chromeDebugPort: chromeDebugPort || null,
          chromeObservedTransferBytes: chromeDebuggerState.observedTransferBytes,
          chromeObservedRequests: chromeDebuggerState.completedRequests,
        },
      });
    } catch (error) {
      rememberAndBroadcast({ name: 'system.processes', timestamp: Date.now(), data: { collectionError: String(error?.message || 'Process collection unavailable').slice(0, 120) } });
    } finally {
      collectingProcesses = false;
    }
  }

  let collectingNetwork = false;
  async function collectNetworkSnapshot() {
    if (collectingNetwork) return;
    collectingNetwork = true;
    try {
      const [networkStats, connections] = await Promise.all([
        si.networkStats().catch(() => []),
        si.networkConnections().catch(() => []),
      ]);
      const primary = Array.isArray(networkStats) ? networkStats.find((item) => item && item.iface && !/^(lo|loopback)$/i.test(item.iface)) || networkStats[0] : null;
      const active = Array.isArray(connections) ? connections.filter((item) => ['established', 'listen', 'connected'].includes(String(item.state || '').toLowerCase())) : [];
      const chromeConnections = latestChromeActiveConnections;
      rememberAndBroadcast({
        name: 'system.network', timestamp: Date.now(),
        data: {
          interface: primary?.iface || '—', operstate: primary?.operstate || 'unknown',
          receivedBytesPerSec: Number.isFinite(primary?.rx_sec) ? Math.max(0, primary.rx_sec) : null,
          sentBytesPerSec: Number.isFinite(primary?.tx_sec) ? Math.max(0, primary.tx_sec) : null,
          receivedTotalBytes: Number.isFinite(primary?.rx_bytes) ? primary.rx_bytes : null,
          sentTotalBytes: Number.isFinite(primary?.tx_bytes) ? primary.tx_bytes : null,
          activeConnectionCount: active.length, chromeActiveConnectionCount: chromeConnections,
          chromeObservedTransferBytes: chromeDebuggerState.observedTransferBytes, chromeObservedRequests: chromeDebuggerState.completedRequests,
          chromePageCount: latestChromePageCount,
        },
      });
    } catch { /* Network counters may be unavailable on restricted systems. */ }
    finally { collectingNetwork = false; }
  }

  let collectingDisk = false;
  async function collectDiskSnapshot() {
    if (collectingDisk) return;
    collectingDisk = true;
    try {
      const data = await si.disksIO();
      rememberAndBroadcast({
        name: 'system.disk', timestamp: Date.now(),
        data: {
          readOpsPerSec: Number.isFinite(data?.rIO_sec) ? Math.max(0, data.rIO_sec) : null,
          writeOpsPerSec: Number.isFinite(data?.wIO_sec) ? Math.max(0, data.wIO_sec) : null,
          totalOpsPerSec: Number.isFinite(data?.tIO_sec) ? Math.max(0, data.tIO_sec) : null,
          busyPercent: Number.isFinite(data?.busyPercent) ? data.busyPercent : null,
        },
      });
    } catch { /* Disk counters are optional on some systems. */ }
    finally { collectingDisk = false; }
  }

  const metricsTimer = setInterval(async () => {
    const memory = process.memoryUsage();
    const currentCpu = readCpuTimes();
    const cpuPercent = calculateCpuPercent(previousCpu, currentCpu);
    previousCpu = currentCpu;
    const [systemMemory, currentLoad] = await Promise.all([
      si.mem().catch(() => null),
      si.currentLoad().catch(() => null),
    ]);
    const total = Number(systemMemory?.total) || os.totalmem();
    const free = Number(systemMemory?.free) || os.freemem();
    rememberAndBroadcast({
      name: 'inspector.process.metrics', timestamp: Date.now(),
      data: {
        rssBytes: memory.rss, heapUsedBytes: memory.heapUsed, heapTotalBytes: memory.heapTotal,
        externalBytes: memory.external, arrayBuffersBytes: memory.arrayBuffers,
      },
    });
    rememberAndBroadcast({
      name: 'system.metrics', timestamp: Date.now(),
      data: {
        totalMemoryBytes: total, freeMemoryBytes: free, usedMemoryBytes: Number(systemMemory?.used) || total - free,
        swapTotalBytes: Number(systemMemory?.swaptotal) || 0, swapUsedBytes: Number(systemMemory?.swapused) || 0,
        cpuCount: os.cpus().length, cpuPercent: Number.isFinite(currentLoad?.currentLoad) ? round(currentLoad.currentLoad, 1) : cpuPercent,
        load1m: Number.isFinite(currentLoad?.avgLoad) ? round(currentLoad.avgLoad, 2) : os.loadavg()[0], platform: process.platform,
        processLabel: 'Inspector collector process',
      },
    });
  }, 2000);
  const processTimer = setInterval(collectProcessSnapshot, 5000);
  const networkTimer = setInterval(collectNetworkSnapshot, 2000);
  const diskTimer = setInterval(collectDiskSnapshot, 5000);
  collectProcessSnapshot();
  collectNetworkSnapshot();
  collectDiskSnapshot();

  const shutdown = () => {
    clearInterval(metricsTimer);
    clearInterval(processTimer);
    clearInterval(networkTimer);
    clearInterval(diskTimer);
    for (const targetId of [...chromeDebuggerState.targets.keys()]) closeChromeTarget(targetId);
    for (const client of clients) client.close(1001, 'Inspector stopped');
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') console.error(`Port ${port} is already in use. Stop the other inspector or choose --port.`);
    else console.error(error.message);
    process.exitCode = 1;
  });
}

const [command, ...args] = process.argv.slice(2);
if (!command || command === 'help' || command === '--help') {
  console.log(`ng-runtime-inspector ${VERSION}\n\nUsage:\n  ng-inspector start [--port 4317] [--chrome-debug-port 9222] [--no-open]\n  ng-inspector --version\n\nStarts a local-only telemetry collector and dashboard.`);
} else if (command === '--version' || command === '-v') {
  console.log(VERSION);
} else if (command === 'start') {
  startServer(args);
} else {
  console.error(`Unknown command: ${command}`);
  process.exitCode = 1;
}
