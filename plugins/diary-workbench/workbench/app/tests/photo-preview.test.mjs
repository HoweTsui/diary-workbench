import test from 'node:test';
import assert from 'node:assert/strict';
import { previewForPhoto } from '../src/photo-preview.mjs';
import { originalBlob } from '../src/photo-bytes.mjs';

function browserDecoder(t) {
  const previous = globalThis.Image;
  globalThis.Image = class { set src(value) { queueMicrotask(() => this.onload?.()); } };
  t.after(() => { if (previous === undefined) delete globalThis.Image; else globalThis.Image = previous; });
}

test('pending unsupported input waits for its checked version without requesting a second conversion', async t => {
  t.mock.method(globalThis, 'fetch', () => { throw Error('must not convert a temporary preview'); });
  const bytes = Uint8Array.of(1, 2, 3);
  assert.equal(await previewForPhoto({ name: 'input.HEIC', bytes, photoProcessing: 'request' }), null);
});

test('history displays its archived JPEG while retaining the exact HEIC for generation', async t => {
  browserDecoder(t);
  const urls = [], original = Uint8Array.from([1, 2, 3]), preview = Uint8Array.from([4, 5, 6]);
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url);
    return new Response(url.endsWith('.jpg') ? preview : original, { headers: { 'Content-Type': url.endsWith('.jpg') ? 'image/jpeg' : 'image/heic' } });
  });
  const photo = { name: 'original.HEIC', source: '/saved/preview.jpg', originalSource: '/saved/original.heic' };
  const displayed = await previewForPhoto(photo);
  assert.equal(displayed.type, 'image/jpeg');
  assert.deepEqual(new Uint8Array(await displayed.arrayBuffer()), preview);
  assert.deepEqual(urls, ['/saved/preview.jpg']);
  assert.deepEqual(new Uint8Array(await (await originalBlob(photo)).arrayBuffer()), original);
  assert.equal(photo.originalSource, '/saved/original.heic');
});

test('restored or newly owned image bytes override any stale historical preview', async t => {
  browserDecoder(t);
  t.mock.method(globalThis, 'fetch', () => { throw Error('must not fetch stale preview'); });
  const bytes = Uint8Array.from([8, 9]);
  const displayed = await previewForPhoto({ name: 'new.png', type: 'image/png', bytes, source: '/stale.jpg', originalSource: '/old.heic' });
  assert.deepEqual(new Uint8Array(await displayed.arrayBuffer()), bytes);
});

test('a missing compressed preview falls back to the preserved original', async t => {
  browserDecoder(t);
  const urls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url);
    return new Response(Uint8Array.from([7]), { status: url.endsWith('.jpg') ? 404 : 200, headers: { 'Content-Type': 'image/png' } });
  });
  const displayed = await previewForPhoto({ name: 'original.png', source: '/missing.jpg', originalSource: '/original.png' });
  assert.deepEqual(urls, ['/missing.jpg', '/original.png']);
  assert.deepEqual(new Uint8Array(await displayed.arrayBuffer()), Uint8Array.from([7]));
});
