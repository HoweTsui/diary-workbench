import test from 'node:test';
import assert from 'node:assert/strict';
import { clipboardImages, reorderPhotos } from '../src/photo-input.mjs';
test('paste accepts one or many images without duplicating files also exposed as items', () => {
  const one = { type: 'image/png' }, two = { type: 'image/jpeg' };
  assert.deepEqual(clipboardImages({ files: [one, two, { type: 'text/plain' }], items: [{ kind: 'file', type: one.type, getAsFile: () => one }] }), [one, two]);
  assert.deepEqual(clipboardImages({ items: [{ kind: 'file', type: one.type, getAsFile: () => one }] }), [one]);
  assert.deepEqual(clipboardImages({ items: [{ kind: 'string', type: 'text/plain' }] }), []);
});
test('photo ordering preserves original objects and safely ignores a different event', () => {
  const photos = ['a', 'b', 'c'].map(id => ({ id, file: { original: true } }));
  assert.deepEqual(reorderPhotos(photos, 'a', 'c').map(p => p.id), ['b', 'c', 'a']);
  assert.equal(reorderPhotos(photos, 'a', 'b')[1], photos[0]);
  assert.equal(reorderPhotos(photos, 'unknown', 'b'), photos);
  assert.deepEqual(photos.map(p => p.id), ['a', 'b', 'c']);
});
