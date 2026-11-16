// Isolated HTTP/runtime verification. Never uses an existing service or vault.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = await fs.mkdtemp(path.join(tmpdir(), 'diary-runtime-verification-'));
process.env.DIARY_WORKBENCH_DATA = root;
const { createServer } = await import('vite');
let server;
try {
  const polling = process.argv.includes('--polling-baseline');
  const started = performance.now();
  server = await createServer({ root: app, configFile: path.join(app, 'vite.config.mjs'), server: {
    host: '127.0.0.1', port: 0, strictPort: false,
    ...(polling ? { watch: { usePolling: true, interval: 300 } } : {}),
  } });
  await server.listen();
  const port = server.httpServer.address().port;
  assert.notEqual(port, 8185);
  const url = `http://127.0.0.1:${port}`;
  for (const route of ['/', '/src/main.jsx', '/src/App.jsx', '/src/controls.jsx', '/src/Review.jsx']) {
    const response = await fetch(url + route, { signal: AbortSignal.timeout(30000) });
    assert.equal(response.status, 200, route);
    await response.text();
  }
  await server.environments.client.depsOptimizer?.scanProcessing;
  await delay(2000);
  const cpuStarted = process.cpuUsage(), idleStarted = performance.now();
  await delay(5000);
  const cpu = process.cpuUsage(cpuStarted), idleMs = performance.now() - idleStarted;
  const latencies = [];
  for (let i = 0; i < 30; i++) {
    const start = performance.now();
    const response = await fetch(url + '/api/diary/session', { signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200);
    const session = await response.json();
    assert.equal(session.engine, 'codex-app-server');
    assert.deepEqual(session.jobs, []);
    assert.equal(session.workspace.mode, 'local-test');
    latencies.push(performance.now() - start);
  }
  latencies.sort((a, b) => a - b);
  console.log(JSON.stringify({ watch: server.config.server.watch, port, startupAndWarmupMs: Math.round(idleStarted - started),
    idleCpuPercent: +((cpu.user + cpu.system) / (idleMs * 1000) * 100).toFixed(2),
    sessionRequests: latencies.length, sessionMedianMs: +latencies[15].toFixed(2), sessionMaxMs: +latencies.at(-1).toFixed(2),
    blankIsolatedLibrary: true,
  }));
} finally {
  await server?.close();
  await fs.rm(root, { recursive: true, force: true });
}
