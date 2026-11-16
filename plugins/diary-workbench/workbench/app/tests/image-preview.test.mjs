import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { imagePreview } from '../server/image-preview.mjs';
import { clipboardImages } from '../src/photo-input.mjs';

const fixture = process.env.DIARY_HEIC_FIXTURE;
const options = { skip: !fixture && 'Set DIARY_HEIC_FIXTURE to a local HEIC image.' };

test('HEIC decoding keeps the event loop responsive for connection heartbeats', options, async () => {
  let previous = performance.now(), longest = 0;
  const timer = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - previous); previous = now; }, 20);
  try {
    await imagePreview(await readFile(fixture), 'heartbeat.heic');
    await new Promise(resolve => setTimeout(resolve, 40));
  } finally { clearInterval(timer); }
  assert.ok(longest < 750, `image decoding blocked session heartbeats for ${Math.round(longest)}ms`);
});

test('clipboard identifies HEIC files even when the clipboard omits the extension', options, async () => {
  const file = new File([await readFile(fixture)], 'clipboard-image', { type: 'image/heic' });
  const photos = clipboardImages({ files: [], items: [{ kind: 'file', getAsFile: () => file }] });
  assert.deepEqual(photos, [file]);
});

for (const name of ['clipboard.heic', 'clipboard-image']) {
  test(`HEIC preview is a valid bounded PNG for ${name}`, options, async () => {
    const preview = await imagePreview(await readFile(fixture), name);
    assert.deepEqual(preview.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    assert.ok(Math.max(preview.readUInt32BE(16), preview.readUInt32BE(20)) <= 2048);
    const decoded = PNG.sync.read(preview);
    let visiblePixels = 0;
    for (let index = 0; index < decoded.data.length; index += 4) {
      if (decoded.data[index] > 16 || decoded.data[index + 1] > 16 || decoded.data[index + 2] > 16) visiblePixels++;
    }
    assert.ok(visiblePixels > decoded.width * decoded.height * 0.01, 'preview must contain visible image pixels, not a black/transparent frame');
  });
}
