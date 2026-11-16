import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const execute = promisify(execFile);
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('normal launcher uses production React without JSX debug stacks and keeps the local API working', async () => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'diary-production-launch-'));
  const reservation = createServer();
  await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const env = { ...process.env, DIARY_WORKBENCH_DATA: root, DIARY_WORKBENCH_PORT: String(port) };
  delete env.NODE_ENV;
  const child = spawn(process.execPath, [path.join(app, 'scripts/start-local.mjs')], { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const exited = new Promise(resolve => child.once('exit', resolve));
  try {
    const deadline = Date.now() + 15000;
    while (!output.includes('已启动') && child.exitCode === null && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(output, /已启动/);
    const response = await fetch(`http://127.0.0.1:${port}/api/diary/session`);
    assert.equal(response.status, 200);
    const session = await response.json();
    assert.equal(session.engine, 'codex-app-server');
    assert.equal(session.imagePolicy, 'single-version-v1');
    const picture = new PNG({ width: 80, height: 40 });
    for (let i = 0; i < picture.data.length; i += 4) { picture.data[i] = 200; picture.data[i + 1] = i % 255; picture.data[i + 2] = 100; picture.data[i + 3] = 255; }
    const bytes = PNG.sync.write(picture);
    const headers = { 'Content-Type': 'application/octet-stream', 'x-image-name': 'test.png', 'x-diary-token': session.token };
    const processed = await fetch(`http://127.0.0.1:${port}/api/diary/image-process`, { method: 'POST', headers, body: bytes });
    assert.equal(processed.status, 200); assert.match(processed.headers.get('Content-Type'), /^image\//);
    assert.ok((await processed.arrayBuffer()).byteLength <= bytes.length);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/diary/image-process`, { method: 'POST', headers: { ...headers, 'x-diary-token': 'wrong' }, body: bytes })).status, 403);
    const source = await (await fetch(`http://127.0.0.1:${port}/src/controls.jsx`)).text();
    assert.doesNotMatch(source, /jsxDEV|jsx-dev-runtime|\$RefreshReg\$/);
    assert.match(source, /jsx-runtime/);
    assert.match(source, /weekDates/);
  } finally {
    child.kill('SIGTERM');
    await exited;
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('real launcher exits nonzero promptly on denied storage and never announces a started service', async () => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'diary-launch-regression-'));
  const reservation = createServer();
  await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  assert.notEqual(port, 8185);
  try {
    await fs.mkdir(path.join(root, 'jobs'));
    await fs.chmod(path.join(root, 'jobs'), 0o500);
    await assert.rejects(execute(process.execPath, [path.join(app, 'scripts/start-local.mjs')], {
      cwd: app, timeout: 8000,
      env: { ...process.env, DIARY_WORKBENCH_DATA: root, DIARY_WORKBENCH_PORT: String(port) },
    }), error => {
      assert.equal(error.code, 1);
      assert.equal(error.killed, false);
      assert.match(error.stderr, /工作台未启动.*EACCES/);
      assert.ok(error.stderr.includes(path.join(root, 'jobs')));
      assert.doesNotMatch(error.stdout, /已启动|已运行/);
      return true;
    });
    await assert.rejects(fetch(`http://127.0.0.1:${port}/api/diary/session`, { signal: AbortSignal.timeout(1000) }));
  } finally {
    await fs.chmod(path.join(root, 'jobs'), 0o700);
    await fs.rm(root, { recursive: true, force: true });
  }
});
