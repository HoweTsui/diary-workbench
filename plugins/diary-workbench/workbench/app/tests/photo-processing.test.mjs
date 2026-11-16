import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePhoto } from '../src/photo-processing.mjs';

test('owned input is published before compression resolves, then replaced by the sole checked version', async t => {
  let finish, published;
  const gate = new Promise(resolve => { finish = resolve; });
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('session')) return Response.json({ token: 'test' });
    await gate;
    return new Response(Uint8Array.of(7, 8), { headers: { 'Content-Type': 'image/webp' } });
  });
  const photo = preparePhoto(new File(['owned'], 'input.png'), 'photo', 'input.png', input => { published = input; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(new TextDecoder().decode(published.bytes), 'owned');
  finish();
  const result = await photo;
  assert.deepEqual(new Uint8Array(result.bytes), Uint8Array.of(7, 8));
  assert.equal(result.originalBytes, undefined);
  assert.equal(result.file, undefined);
});

test('new upload stores only the verified response version and retains its source name', async t => {
  const source = new File([Uint8Array.of(1, 2, 3, 4)], 'camera.HEIC');
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('session')
    ? Response.json({ token: 'test' })
    : new Response(Uint8Array.of(7, 8), { headers: { 'Content-Type': 'image/webp', 'x-diary-image-extension': 'webp', 'x-diary-image-sha256': 'digest' } }));
  const photo = await preparePhoto(source, 'photo');
  assert.equal(photo.name, 'camera.webp'); assert.equal(photo.sourceName, 'camera.HEIC');
  assert.equal(photo.photoStorage, 'single-version-v1'); assert.equal(photo.size, 2);
  assert.deepEqual(new Uint8Array(photo.bytes), Uint8Array.of(7, 8));
  assert.equal(photo.file, undefined); assert.equal(photo.originalBytes, undefined);
});
test('offline, invalid and failed conversion preserve the owned input for retry', async t => {
  const source = new File([Uint8Array.of(1, 2, 3, 4)], 'camera.HEIC');
  t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
  const photo = await preparePhoto(source, 'photo');
  assert.equal(photo.photoStorage, 'pending'); assert.equal(photo.name, 'camera.HEIC');
  assert.deepEqual(new Uint8Array(photo.bytes), Uint8Array.of(1, 2, 3, 4));
});
