import test from 'node:test';
import assert from 'node:assert/strict';
import { ownPhoto, originalBlob, snapshotDraft, draftSaveMessage, unavailablePhotos } from '../src/photo-bytes.mjs';
const file = () => new File([Uint8Array.of(1, 2, 3, 4)], 'camera.HEIC', { type: '', lastModified: 42 });
const draft = photos => ({ version: 1, activeDate: '2026-01-01', dates: ['2026-01-01'], days: { '2026-01-01': [{ id: 'event', text: 'Keep this exact text', photos }] } });
test('upload owns original bytes and stable metadata before temporary file is unavailable', async () => {
  const source = file(), photo = await ownPhoto(source, 'photo');
  source.arrayBuffer = () => Promise.reject(new DOMException('temporary file disappeared', 'NotReadableError'));
  assert.equal(photo.file, undefined); assert.equal(photo.size, 4); assert.equal(photo.modified, 42);
  assert.equal(photo.type, 'image/heic');
  assert.deepEqual(new Uint8Array(await (await originalBlob(photo)).arrayBuffer()), Uint8Array.of(1, 2, 3, 4));
});
test('empty and unreadable uploads are rejected before entering a draft', async () => {
  await assert.rejects(ownPhoto(new File([], 'empty.png'), 'p'), /空图片/);
  const source = file(); source.arrayBuffer = () => Promise.reject(new DOMException('Failed to read', 'NotReadableError'));
  await assert.rejects(ownPhoto(source, 'p'), { name: 'NotReadableError' });
});
test('legacy unreadable file preserves text, ordering, IDs and a recoverable photo slot', async () => {
  const broken = file(); broken.arrayBuffer = () => Promise.reject(new DOMException('Failed to write blobs (IOError)', 'DataError'));
  const input = draft([{ id: 'good', file: file(), name: 'good.HEIC' }, { id: 'broken', file: broken, name: 'broken.HEIC' }]);
  const result = await snapshotDraft(input), row = result.draft.days[input.activeDate][0];
  assert.equal(row.text, 'Keep this exact text'); assert.deepEqual(row.photos.map(p => p.id), ['good', 'broken']);
  assert.equal(row.photos[0].bytes.byteLength, 4); assert.equal(row.photos[1].missingOriginal, true);
  assert.equal(row.photos[1].file, undefined); assert.deepEqual(result.failures, [{ id: 'broken', name: 'broken.HEIC', reason: 'DataError' }]);
  assert.equal(input.days[input.activeDate][0].photos[1].file, broken);
  await assert.rejects(originalBlob(row.photos[1]), /broken.HEIC.*原图不可读取/);
});
test('unavailable photos are scoped to selected dates, never block an unrelated day or prior workspace', async () => {
  const input = draft([]); input.days['2026-01-02'] = [{ photos: [{ id: 'missing', name: 'lost.png', missingOriginal: true }] }];
  input.previousDrafts = { old: draft([{ id: 'old-missing', name: 'old.png', missingOriginal: true }]) };
  const result = await snapshotDraft(input);
  assert.equal(unavailablePhotos(result, ['2026-01-01']).length, 0);
  assert.deepEqual(unavailablePhotos(result, ['2026-01-02']).map(p => p.id), ['missing']);
});
test('owned typed bytes take priority over a lost legacy backing file', async () => {
  const broken = file(); broken.arrayBuffer = () => Promise.reject(Error('lost'));
  const result = await snapshotDraft(draft([{ id: 'p', name: 'camera.HEIC', file: broken, bytes: Uint8Array.of(8, 9), size: 2, modified: 42 }]));
  assert.equal(result.failures.length, 0);
  const photo = result.draft.days['2026-01-01'][0].photos[0];
  assert.equal(photo.file, undefined); assert.deepEqual(new Uint8Array(await (await originalBlob(photo)).arrayBuffer()), Uint8Array.of(8, 9));
});
test('saving in-flight inputs retains one byte version and drops the transient processing marker', async () => {
  const source = file();
  const result = await snapshotDraft(draft([{ id: 'reading', name: source.name, file: source, photoProcessing: 'request-a', photoStorage: 'pending' }, { ...await ownPhoto(source, 'processing'), photoProcessing: 'request-b', photoStorage: 'pending' }]));
  for (const photo of result.draft.days['2026-01-01'][0].photos) {
    assert.equal(photo.photoProcessing, undefined);
    assert.equal(photo.file, undefined);
    assert.equal(photo.originalBytes, undefined);
    assert.deepEqual(new Uint8Array(photo.bytes), Uint8Array.of(1, 2, 3, 4));
    assert.equal(photo.photoStorage, 'pending');
  }
  const history = await snapshotDraft(draft([{ id: 'history', name: 'existing.png', source: '/existing.png', photoProcessing: 'restoring' }]));
  assert.deepEqual(history.draft.days['2026-01-01'][0].photos[0], { id: 'history', name: 'existing.png', source: '/existing.png' });
});
test('storage and image failures expose distinct recovery messages', () => {
  assert.match(draftSaveMessage({ name: 'QuotaExceededError' }), /存储空间不足/);
  assert.match(draftSaveMessage({ name: 'DataError', message: 'Failed to write blobs (IOError)' }), /图片读取或存储失败/);
  assert.match(draftSaveMessage({ name: 'UnknownError' }), /保留页面并重试/);
});
