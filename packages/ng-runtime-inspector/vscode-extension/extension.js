'use strict';

const vscode = require('vscode');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const WebSocket = require('ws');

let socket;
let reconnectTimer;
let metricsTimer;
let panel;
let panelMessageDisposable;
let disposed = false;
let collectorEvents = [];
let cpuBaseline = process.cpuUsage();
let cpuTimestamp = Date.now();
const endpoint = () => vscode.workspace.getConfiguration('ngRuntimeInspector').get('endpoint', 'ws://127.0.0.1:4317/telemetry');

function activate(context) {
  disposed = false;
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 80);
  status.text = '$(pulse) ng-inspector';
  status.tooltip = 'Open Angular Runtime Inspector dashboard';
  status.command = 'ngRuntimeInspector.openDashboard';
  status.show();
  context.subscriptions.push(status);

  context.subscriptions.push(vscode.commands.registerCommand('ngRuntimeInspector.openDashboard', () => openDashboard(context)));
  connectCollector();
  metricsTimer = setInterval(sendHostMetrics, 2000);
  context.subscriptions.push({ dispose: () => {
    disposed = true;
    clearInterval(metricsTimer);
    clearTimeout(reconnectTimer);
    socket?.close();
    panel?.dispose();
  }});
}

function connectCollector() {
  if (disposed || (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING))) return;
  try {
    socket = new WebSocket(endpoint(), { handshakeTimeout: 1500 });
    socket.on('open', () => {
      if (panel) panel.webview.postMessage({ kind: 'connection', connected: true });
      sendHostMetrics();
    });
    socket.on('message', (raw) => {
      try {
        const message = JSON.parse(raw.toString());
        if (message.kind === 'snapshot' && Array.isArray(message.events)) collectorEvents = message.events.slice(-150);
        else if (message.kind === 'event' && message.event) {
          collectorEvents.push(message.event);
          if (collectorEvents.length > 600) collectorEvents.shift();
        }
        if (panel) panel.webview.postMessage(message);
      } catch { /* Ignore malformed collector messages. */ }
    });
    socket.on('close', () => {
      if (panel) panel.webview.postMessage({ kind: 'connection', connected: false });
      scheduleReconnect();
    });
    socket.on('error', () => socket.close());
  } catch {
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (disposed || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    connectCollector();
  }, 1800);
}

function sendHostMetrics() {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  const memory = process.memoryUsage();
  const now = Date.now();
  const elapsedMicros = Math.max(1, (now - cpuTimestamp) * 1000);
  const cpu = process.cpuUsage(cpuBaseline);
  const cpuPercent = Math.max(0, Math.min(100, ((cpu.user + cpu.system) / elapsedMicros) * 100));
  cpuBaseline = process.cpuUsage();
  cpuTimestamp = now;
  const event = {
    name: 'vscode.host.metrics',
    timestamp: now,
    data: {
      rssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed,
      heapTotalBytes: memory.heapTotal,
      externalBytes: memory.external,
      cpuPercent: Number(cpuPercent.toFixed(1)),
      processLabel: 'VS Code extension host process',
      platform: process.platform,
      cpuCount: os.cpus().length,
    },
  };
  try { socket.send(JSON.stringify(event)); } catch { /* Reconnect handler handles transport failures. */ }
}

function openDashboard(context) {
  if (panel) {
    panel.reveal(vscode.ViewColumn.Active);
    connectCollector();
    return;
  }
  panel = vscode.window.createWebviewPanel(
    'ngRuntimeInspectorDashboard',
    'ng-runtime-inspector',
    vscode.ViewColumn.Active,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] },
  );
  panel.webview.html = dashboardHtml(context);
  panelMessageDisposable = panel.webview.onDidReceiveMessage((message) => {
    if (message && message.command === 'ready') {
      panel?.webview.postMessage({ kind: 'snapshot', events: collectorEvents });
      panel?.webview.postMessage({ kind: 'connection', connected: !!socket && socket.readyState === WebSocket.OPEN });
    }
  }, undefined, context.subscriptions);
  panel.onDidDispose(() => { panelMessageDisposable?.dispose(); panelMessageDisposable = undefined; panel = undefined; }, null, context.subscriptions);
  connectCollector();
}

function dashboardHtml(context) {
  const nonce = randomBytes(18).toString('base64');
  const dashboardPath = path.join(context.extensionPath, 'dashboard.html');
  let html = fs.readFileSync(dashboardPath, 'utf8');
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'none'; img-src data:;`;
  html = html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${csp}">`);
  html = html.replace('<script>', `<script nonce="${nonce}">`);
  return html;
}

function deactivate() {
  disposed = true;
  clearInterval(metricsTimer);
  clearTimeout(reconnectTimer);
  socket?.close();
  panel?.dispose();
}

module.exports = { activate, deactivate };
