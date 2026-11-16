import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { diaryGateway } from '../server/gateway.mjs';
import { DiaryJobs } from '../server/jobs.mjs';
import { diaryRequest } from '../src/jobs.mjs';
import { imagePreview } from '../server/image-preview.mjs';
import * as connectionMessages from '../src/diary-connection.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'diary-storage-test-'));
  await fs.mkdir(path.join(root, 'jobs'));
  await fs.mkdir(path.join(root, 'tmp'));
  await fs.writeFile(path.join(root, 'diary-book-data.json'), JSON.stringify({ characters: [], relationships: [] }));
  t.after(async () => {
    await fs.chmod(root, 0o700);
    await fs.chmod(path.join(root, 'jobs'), 0o700);
    await fs.chmod(path.join(root, 'tmp'), 0o700);
    for (const name of await fs.readdir(path.join(root, 'jobs'))) {
      if (!/^[a-f0-9-]{36}$/.test(name)) continue;
      const file = path.join(root, 'jobs', name, 'job.json');
      const record = JSON.parse(await fs.readFile(file).catch(() => fs.readFile(file + '.tmp')).catch(() => '{}'));
      if (record.workspace && path.basename(record.workspace).startsWith('cartoon-diary-workbench-')) await fs.rm(record.workspace, { recursive: true, force: true });
    }
    await fs.rm(root, { recursive: true, force: true });
  });
  return root;
}

const day = { date: '2000-01-01', events: [{ id: 'fixture', text: 'isolated storage regression fixture', photos: [] }] };

async function gatewayServer(t, root) {
  let middleware;
  const plugin = diaryGateway({ root, demoRoot: root, readerRoot: root });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }));
  await plugin.configureServer({ watcher: { add() {} }, httpServer: server, middlewares: { use(fn) { middleware = fn; } } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}

test('preflight really creates, writes, renames and deletes in root, jobs and tmp, preserving existing files', async t => {
  const { preflightStorage } = await import('../server/storage-access.mjs');
  const root = await fixture(t);
  await fs.writeFile(path.join(root, 'jobs', 'sentinel'), 'preserve');
  const calls = [];
  for (const method of ['mkdir', 'writeFile', 'rename', 'unlink', 'rmdir']) {
    const original = fs[method].bind(fs);
    t.mock.method(fs, method, (...args) => { calls.push([method, ...args]); return original(...args); });
  }
  await preflightStorage(root, { temporaryRoot: path.join(root, 'tmp') });
  for (const parent of [root, path.join(root, 'jobs'), path.join(root, 'tmp')]) {
    assert.ok(calls.some(([method, file]) => method === 'mkdir' && path.dirname(file) === parent && path.basename(file).startsWith('.diary-write-probe-')));
    for (const method of ['writeFile', 'rename', 'unlink', 'rmdir']) assert.ok(calls.some(([name, file]) => name === method && file.startsWith(parent + path.sep)));
    assert.ok((await fs.readdir(parent)).every(name => !name.startsWith('.diary-write-probe-')));
  }
  assert.equal(await fs.readFile(path.join(root, 'jobs', 'sentinel'), 'utf8'), 'preserve');
});

test('an existing readable but unwritable jobs directory prevents server startup', async t => {
  const root = await fixture(t);
  await fs.chmod(path.join(root, 'jobs'), 0o500);
  const plugin = diaryGateway({ root, demoRoot: root, readerRoot: root });
  let registered = false;
  await assert.rejects(async () => plugin.configureServer({ watcher: { add() {} }, middlewares: { use() { registered = true; } } }), error => {
    assert.equal(error.code, 'DIARY_STORAGE_UNWRITABLE');
    assert.equal(error.storagePath, path.join(root, 'jobs'));
    assert.match(error.message, /未启动|无法启动/);
    assert.match(error.message, /权限/);
    return true;
  });
  assert.equal(registered, false);
});

test('unwritable root or tmp also blocks preflight, and failed atomic rename leaves no probe files', async t => {
  const { preflightStorage } = await import('../server/storage-access.mjs');
  const root = await fixture(t), temporaryRoot = path.join(root, 'tmp');
  for (const denied of [root, temporaryRoot]) {
    await fs.chmod(denied, 0o500);
    await assert.rejects(preflightStorage(root, { temporaryRoot }), error => error.code === 'DIARY_STORAGE_UNWRITABLE' && error.storagePath === denied);
    await fs.chmod(denied, 0o700);
  }
  const mock = t.mock.method(fs, 'rename', async from => { throw Object.assign(Error('denied'), { code: 'EPERM', path: from, syscall: 'rename' }); });
  await assert.rejects(preflightStorage(root, { temporaryRoot }), error => error.storageCode === 'EPERM');
  mock.mock.restore();
  assert.ok((await fs.readdir(root)).every(name => !name.startsWith('.diary-write-probe-')));
  await preflightStorage(root, { temporaryRoot });
});

test('permissions lost after session 200 return a structured storage error and allow an explicit retry', async t => {
  const root = await fixture(t), url = await gatewayServer(t, root);
  const session = await diaryRequest(url + '/api/diary/session');
  assert.equal(session.engine, 'codex-app-server');
  await fs.chmod(path.join(root, 'jobs'), 0o500);
  await assert.rejects(diaryRequest(url + '/api/diary/jobs', session.token, { day, inputKey: 'fixture', executor: 'chat' }), error => {
    assert.equal(error.status, 503);
    assert.equal(error.code, 'DIARY_STORAGE_UNWRITABLE');
    assert.equal(error.storageCode, 'EACCES');
    assert.ok(error.storagePath.startsWith(path.join(root, 'jobs')));
    assert.match(connectionMessages.operationMessage(error), /存储.*权限/);
    assert.doesNotMatch(connectionMessages.operationMessage(error), /连接中断/);
    assert.match(connectionMessages.sessionFailureMessage(error), /存储.*权限/);
    return true;
  });
  assert.deepEqual((await diaryRequest(url + '/api/diary/jobs')).jobs, []);
  await fs.chmod(path.join(root, 'jobs'), 0o700);
  const created = await diaryRequest(url + '/api/diary/jobs', session.token, { day, inputKey: 'fixture', executor: 'chat' });
  assert.equal(created.status, 'awaiting_chat');
  const record = JSON.parse(await fs.readFile(path.join(root, 'jobs', created.id, 'job.json')));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, 'jobs', created.id, 'input.json'))).events, day.events);
  await fs.rm(record.workspace, { recursive: true, force: true });
});

test('temporary workspace EPERM is a storage failure, not a successful or failed-quality job', async t => {
  const root = await fixture(t), jobs = new DiaryJobs({ root, demoRoot: root });
  await jobs.load();
  t.mock.method(fs, 'mkdtemp', async prefix => { throw Object.assign(Error('denied'), { code: 'EPERM', path: prefix, syscall: 'mkdtemp' }); });
  await assert.rejects(jobs.create(day, 'fixture', false, 'chat'), error => error.code === 'EPERM');
  assert.deepEqual(jobs.list(), []);
});

test('failed atomic job rename cannot leave a phantom active job that blocks retry', async t => {
  const root = await fixture(t), jobs = new DiaryJobs({ root, demoRoot: root });
  await jobs.load();
  const mock = t.mock.method(fs, 'rename', async (from, to) => { throw Object.assign(Error('denied'), { code: 'EPERM', path: from, syscall: 'rename' }); });
  await assert.rejects(jobs.create(day, 'fixture', false, 'chat'), error => error.code === 'EPERM');
  assert.deepEqual(jobs.list(), []);
  mock.mock.restore();
  const created = await jobs.create(day, 'fixture', false, 'chat');
  assert.equal(created.status, 'awaiting_chat');
  assert.equal(jobs.list().length, 1);
  for (const name of await fs.readdir(path.join(root, 'jobs'))) {
    const file = path.join(root, 'jobs', name, 'job.json');
    const record = JSON.parse(await fs.readFile(file).catch(() => fs.readFile(file + '.tmp')));
    if (record.workspace) await fs.rm(record.workspace, { recursive: true, force: true });
  }
});

test('storage denied while confirming archive leaves the same ready preview retryable', async t => {
  const root = await fixture(t);
  let denyArchive = true, archived = 0;
  const jobs = new DiaryJobs({ root, demoRoot: root, archive: async () => {
    if (denyArchive) throw Object.assign(Error('denied'), { code: 'EACCES', path: root });
    archived++; return { mode: 'local-test' };
  } });
  await jobs.load();
  const created = await jobs.create(day, 'fixture', false, 'chat'), job = jobs.get(created.id);
  job.status = 'ready'; job.result = { sha256: 'fixture-hash' }; job.characters = [];
  await jobs.persist(job);
  const rename = t.mock.method(fs, 'rename', async from => { throw Object.assign(Error('denied'), { code: 'EPERM', path: from }); });
  await assert.rejects(jobs.confirm(job.id, 'fixture', []), error => error.code === 'EPERM');
  assert.equal(job.status, 'ready'); assert.equal(archived, 0);
  rename.mock.restore();
  await assert.rejects(jobs.confirm(job.id, 'fixture', []), error => error.code === 'EACCES');
  assert.equal(job.status, 'ready'); assert.match(job.message, /存储.*权限/);
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'jobs', job.id, 'job.json'))).status, 'ready');
  denyArchive = false;
  assert.equal((await jobs.confirm(job.id, 'fixture', [])).status, 'archived');
  assert.equal(archived, 1);
});

test('image preview temporary writes preserve EPERM rather than claiming an image decoding failure', async t => {
  t.mock.method(fs, 'writeFile', async file => { throw Object.assign(Error('denied'), { code: 'EPERM', path: file }); });
  await assert.rejects(imagePreview(Buffer.from('fixture'), 'fixture.png'), error => error.code === 'EPERM');
});
