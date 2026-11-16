import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';
import { DiaryJobs } from '../server/jobs.mjs';
import { imagePython } from '../server/image-runtime.mjs';
import { processPhoto } from '../server/image-preview.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skill = process.env.DIARY_SKILL_PATH || [
  path.resolve(app, '../../cartoon-diary-journal/SKILL.md'),
  path.resolve(app, '../../skills/cartoon-diary-journal/SKILL.md'),
].find(existsSync);
function colored() {
  const image = new PNG({ width: 128, height: 80 });
  for (let i = 0; i < image.data.length; i += 4) { image.data[i] = i % 255; image.data[i + 1] = 140; image.data[i + 2] = 220; image.data[i + 3] = 255; }
  return PNG.sync.write(image);
}
test('portable processing caches identical bytes, publishes checked output, rejects corrupt input', async () => {
  const bytes = colored();
  const [a, b] = await Promise.all([processPhoto(bytes, 'a.png', { skill }), processPhoto(bytes, 'renamed.png', { skill })]);
  assert.equal(a, b); assert.equal(a.metadata.validation.status, 'passed');
  assert.ok(a.bytes.length <= bytes.length);
  await assert.rejects(processPhoto(Buffer.from('not an image'), 'bad.heic', { skill }), /输入图片已保留/);
});
test('suspicious black HEIF is independently decoded and genuine black input is preserved', async t => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'heif-black-regression-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const python = await imagePython(), input = path.join(root, 'black.heic');
  await promisify(execFile)(python, ['-c', "import sys,pillow_heif;from PIL import Image;pillow_heif.register_heif_opener();Image.new('RGB',(80,40),'black').save(sys.argv[1],'HEIF',quality=90)", input]);
  const result = await processPhoto(await fs.readFile(input), 'black.heic', { python, skill });
  assert.equal(result.metadata.independentDecode, true);
  assert.equal(result.metadata.validation.status, 'passed');
});
test('new jobs prepare a single master manifest and release only their temporary workspace after confirmed archive', async t => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'single-photo-job-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const workspace = { target: async () => null, identities: async () => [], characterGraph: async () => ({ nodes: [], edges: [] }) };
  const jobs = new DiaryJobs({ root, skill, python: await imagePython(), workspace, archive: async () => ({ date: '2030-01-02', noteUrl: '/test-only' }) });
  const publicJob = await jobs.create({ date: '2030-01-02', photoStorage: 'single-version-v1', events: [{ id: 'e', text: 'isolated test', photos: [{ name: 'test.png', original: 'data:image/png;base64,' + colored().toString('base64') }] }] }, 'test-input', false, 'chat');
  const job = jobs.get(publicJob.id), temporary = job.workspace;
  t.after(() => fs.rm(temporary, { recursive: true, force: true }));
  const input = JSON.parse(await fs.readFile(path.join(temporary, 'input.json')));
  assert.equal(input.photoStorage, 'single-version-v1');
  const manifest = JSON.parse(await fs.readFile(path.join(temporary, input.photoArchive)));
  assert.equal(manifest.photos.length, 1);
  assert.equal(manifest.photos[0].originalPath, manifest.photos[0].compressedPath);
  const target = await fs.stat(path.join(temporary, 'photo-archive', manifest.photos[0].compressedPath));
  assert.ok(target.size > 0);
  job.status = 'ready'; job.characters = []; job.result = { sha256: 'test-only' };
  assert.equal((await jobs.confirm(job.id, 'test-input', [])).status, 'archived');
  await assert.rejects(fs.stat(temporary), { code: 'ENOENT' });
});
