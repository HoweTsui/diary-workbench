import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { ownPhoto, originalBlob } from '../src/photo-bytes.mjs';
import { assertPhotosReady, serializeDay } from '../src/storage.mjs';
const draft = text => ({ version: 1, activeDate: '2026-01-01', dates: ['2026-01-01'], days: { '2026-01-01': [{ id: 'event', text, photos: [] }] } });
test('generation and export wait for all processing inputs in their dates', async () => {
  const input = draft('keep');
  input.days[input.activeDate][0].photos = [{ id: 'p', photoProcessing: 'request' }];
  input.days['2026-01-02'] = [{ id: 'other', text: 'other', photos: [] }];
  assert.throws(() => assertPhotosReady(input, input.dates), { code: 'DIARY_PHOTOS_PROCESSING' });
  await assert.rejects(serializeDay(input, input.activeDate), { code: 'DIARY_PHOTOS_PROCESSING' });
  assert.doesNotThrow(() => assertPhotosReady(input, ['2026-01-02']));
  input.days[input.activeDate][0].photos = [];
  assert.doesNotThrow(() => assertPhotosReady(input, input.dates));
});
async function storage() {
  const factory = new IDBFactory(); globalThis.indexedDB = factory;
  const api = await import(`../src/storage.mjs?test=${crypto.randomUUID()}`);
  await api.saveDraft(draft('baseline'));
  return { api };
}
test('database reload keeps every original byte, event and photo order without File or Blob storage', async () => {
  const { api } = await storage(), input = draft('exact text');
  input.days[input.activeDate][0].photos = await Promise.all(['a', 'b'].map(id => ownPhoto(new File([Uint8Array.of(0, 255, 34)], `${id}.png`, { lastModified: 123 }), id)));
  await api.saveDraft(input); const reloaded = await api.loadDraft(), photos = reloaded.days[input.activeDate][0].photos;
  assert.equal(reloaded.days[input.activeDate][0].text, 'exact text'); assert.deepEqual(photos.map(p => p.id), ['a', 'b']);
  for (const photo of photos) {
    assert.equal(photo.file, undefined); assert.equal(photo.bytes instanceof ArrayBuffer, true);
    assert.deepEqual(new Uint8Array(await (await originalBlob(photo)).arrayBuffer()), Uint8Array.of(0, 255, 34));
  }
});
test('broken legacy image no longer aborts saving the whole diary and remains recoverable after reload', async () => {
  const { api } = await storage(), input = draft('text survives');
  const file = new File(['data'], 'lost.jpg'); file.arrayBuffer = () => Promise.reject(new DOMException('Failed to write blobs (IOError)', 'DataError'));
  input.days[input.activeDate][0].photos = [{ id: 'keep-slot', name: file.name, file }];
  const result = await api.saveDraft(input), saved = await api.loadDraft();
  assert.equal(result.failures.length, 1); assert.equal(saved.days[input.activeDate][0].text, 'text survives');
  assert.equal(saved.days[input.activeDate][0].photos[0].id, 'keep-slot'); assert.equal(saved.days[input.activeDate][0].photos[0].missingOriginal, true);
});
test('overlapping asynchronous photo migration cannot write an older draft over the latest edit', async () => {
  const { api } = await storage(), old = draft('old'), latest = draft('latest');
  let release; const gate = new Promise(resolve => { release = resolve; });
  const file = new File(['bytes'], 'slow.png'), read = file.arrayBuffer.bind(file);
  file.arrayBuffer = async () => { await gate; return read(); };
  old.days[old.activeDate][0].photos = [{ id: 'p', name: file.name, file }];
  const first = api.saveDraft(old), second = api.saveDraft(latest); release();
  await Promise.all([first, second]); assert.equal((await api.loadDraft()).days[old.activeDate][0].text, 'latest');
});
test('aborted transaction preserves last committed draft and does not poison the next retry', async () => {
  // Obtain the connection actually used by storage rather than a second connection.
  const freshFactory = new IDBFactory(); globalThis.indexedDB = freshFactory; let connection;
  freshFactory.open = (...args) => { const request = IDBFactory.prototype.open.apply(freshFactory, args); request.addEventListener('success', () => { connection = request.result; }); return request; };
  const fresh = await import(`../src/storage.mjs?test=${crypto.randomUUID()}`);
  await fresh.saveDraft(draft('committed'));
  const transaction = connection.transaction.bind(connection); let fail = true;
  connection.transaction = (...args) => { const tx = transaction(...args); if (args[1] === 'readwrite' && fail) { fail = false; queueMicrotask(() => tx.abort()); } return tx; };
  await assert.rejects(fresh.saveDraft(draft('must not commit')), { name: 'AbortError' });
  assert.equal((await fresh.loadDraft()).days['2026-01-01'][0].text, 'committed');
  await fresh.saveDraft(draft('retry succeeded')); assert.equal((await fresh.loadDraft()).days['2026-01-01'][0].text, 'retry succeeded');
});
test('synchronous database put error is surfaced and retry succeeds', async () => {
  const factory = new IDBFactory(); globalThis.indexedDB = factory; let db;
  factory.open = (...args) => { const request = IDBFactory.prototype.open.apply(factory, args); request.addEventListener('success', () => { db = request.result; }); return request; };
  const api = await import(`../src/storage.mjs?test=${crypto.randomUUID()}`); await api.saveDraft(draft('baseline'));
  const transaction = db.transaction.bind(db); let fail = true;
  db.transaction = (...args) => { const tx = transaction(...args); if (args[1] === 'readwrite' && fail) {
    fail = false; const store = tx.objectStore.bind(tx); tx.objectStore = (...keys) => { const value = store(...keys); value.put = () => { throw new DOMException('space exhausted', 'QuotaExceededError'); }; return value; };
  } return tx; };
  await assert.rejects(api.saveDraft(draft('fail')), { name: 'QuotaExceededError' });
  await api.saveDraft(draft('recovered')); assert.equal((await api.loadDraft()).days['2026-01-01'][0].text, 'recovered');
});
