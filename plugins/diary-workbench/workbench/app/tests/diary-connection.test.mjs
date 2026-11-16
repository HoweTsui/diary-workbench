import test from 'node:test';
import assert from 'node:assert/strict';
import { createDiaryConnection, watchDiaryConnection } from '../src/diary-connection.mjs';
import { diaryRequest } from '../src/jobs.mjs';

test('an initial offline session recovers automatically, and a stopped page cannot update or poll', async () => {
  let attempts = 0, retry, cleared;
  const events = [];
  const session = { token: 'test-token', jobs: [] };
  const connection = createDiaryConnection(async () => {
    if (++attempts === 1) throw new TypeError('Failed to fetch');
    return session;
  });
  const watcher = watchDiaryConnection(connection, {
    onSession: value => events.push(value), onError: () => events.push('offline'), onSettled() {},
    setTimer: (fn, delay) => { retry = fn; assert.equal(delay, 4000); return 1; }, clearTimer: value => { cleared = value; },
  });
  await watcher.reconnect();
  assert.deepEqual(events, ['offline']);
  await retry();
  assert.deepEqual(events, ['offline', session]);
  watcher.stop();
  await retry();
  assert.equal(attempts, 2);
  assert.equal(cleared, 1);
});

test('a restart refreshes the rejected token once and sends the identical diary, including photo order', async () => {
  let serverToken = 'before', writes = 0;
  const sent = [], sessions = [];
  const body = { day: { events: [{ text: 'unchanged text', photos: [{ name: 'first.HEIC', original: 'data:image/heic;base64,YQ==' }, { name: 'second.HEIC', original: 'data:image/heic;base64,Yg==' }] }] } };
  const before = structuredClone(body);
  const connection = createDiaryConnection(async (url, token, value) => {
    if (url.endsWith('/session')) { sessions.push(serverToken); return { token: serverToken, jobs: [] }; }
    sent.push(structuredClone(value));
    if (token !== serverToken) throw Object.assign(Error('changed'), { status: 403, code: 'DIARY_SESSION_CHANGED' });
    writes++;
    return { id: 'one-job' };
  });
  await connection.connect(); serverToken = 'after';
  let refreshed;
  assert.deepEqual(await connection.write('/api/diary/jobs', body, value => { refreshed = value; }), { id: 'one-job' });
  assert.deepEqual(sessions, ['before', 'after']);
  assert.equal(refreshed.token, 'after');
  assert.equal(writes, 1);
  assert.deepEqual(sent, [before, before]);
  assert.deepEqual(body, before);
});

test('network uncertainty and other forbidden writes are never replayed', async () => {
  for (const failure of [new TypeError('connection lost'), Object.assign(Error('same-origin rejection'), { status: 403 })]) {
    let calls = 0;
    const connection = createDiaryConnection(async (url) => {
      if (url.endsWith('/session')) return { token: 'test', jobs: [] };
      calls++; throw failure;
    });
    await connection.connect();
    await assert.rejects(connection.write('/api/diary/jobs', { original: 'retained' }), error => error === failure);
    assert.equal(calls, 1);
  }
});

test('repeated connection failures stay retryable without overlapping refreshes', async () => {
  let calls = 0, resolve;
  const connection = createDiaryConnection(() => { calls++; return new Promise(done => { resolve = done; }); });
  const first = connection.connect(), second = connection.connect();
  assert.equal(first, second);
  assert.equal(calls, 1);
  resolve({ token: 'test', jobs: [] });
  await first;
  const third = connection.connect();
  assert.equal(calls, 2);
  resolve({ token: 'new', jobs: [] });
  await third;
});

test('HTTP error metadata distinguishes an expired local session from another forbidden request', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ code: 'DIARY_SESSION_CHANGED', error: 'changed' }), { status: 403 }));
  await assert.rejects(diaryRequest('/api/diary/jobs', 'old', {}), error => error.status === 403 && error.code === 'DIARY_SESSION_CHANGED');
});
