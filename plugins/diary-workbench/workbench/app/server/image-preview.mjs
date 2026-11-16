import { promises as fs, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { imagePython } from './image-runtime.mjs';
import { storageFailure } from './storage-access.mjs';

const execute = promisify(execFile);
const heifWorker = fileURLToPath(new URL('./heif-preview-worker.mjs', import.meta.url));
export const maxImageBytes = 64 * 1024 * 1024;
const cache = new Map(), pending = new Map(), waiting = [];
let cacheBytes = 0, decoders = 0;
function slot() {
  return new Promise(resolve => {
    const enter = () => { decoders++; resolve(() => { decoders--; waiting.shift()?.(); }); };
    if (decoders < 2) enter(); else waiting.push(enter);
  });
}
function script(skill) {
  const candidates = [skill && path.join(path.dirname(skill), 'scripts/process_diary_image.py'),
    fileURLToPath(new URL('../../../cartoon-diary-journal/scripts/process_diary_image.py', import.meta.url)),
    fileURLToPath(new URL('../../../skills/cartoon-diary-journal/scripts/process_diary_image.py', import.meta.url))];
  const found = candidates.find(p => p && existsSync(p));
  if (!found) throw Error('图片处理组件不完整，请更新工作台后重试。');
  return found;
}
const heifBrands = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);
function isHeif(bytes, name) {
  if (/\.(heic|heif|heics|hif)$/i.test(name)) return true;
  if (bytes.toString('ascii', 4, 8) !== 'ftyp') return false;
  for (let i = 8; i + 4 <= Math.min(bytes.length, 64); i += 4) if (heifBrands.has(bytes.toString('ascii', i, i + 4))) return true;
  return false;
}
export async function processPhoto(bytes, name, { python = 'python3', skill, preview = false } = {}) {
  if (!bytes.length || bytes.length > maxImageBytes) throw Error('图片为空或超过64MB；输入图片已保留。');
  const hash = createHash('sha256').update(bytes).digest('hex'), key = `${preview}:${hash}`;
  if (cache.has(key)) { const result = cache.get(key); cache.delete(key); cache.set(key, result); return result; }
  if (!pending.has(key)) pending.set(key, convert(bytes, name, { python, skill, preview }).then(result => {
    if (result.bytes.length <= 32 * 1024 * 1024) {
      while (cacheBytes + result.bytes.length > 32 * 1024 * 1024 && cache.size) {
        const first = cache.keys().next().value; cacheBytes -= cache.get(first).bytes.length; cache.delete(first);
      }
      cache.set(key, result); cacheBytes += result.bytes.length;
    }
    return result;
  }).finally(() => pending.delete(key)));
  return pending.get(key);
}
async function convert(bytes, name, { python, skill, preview }) {
  const release = await slot();
  let root;
  try {
    python = await imagePython(python);
    root = await fs.mkdtemp(path.join(tmpdir(), 'diary-image-'));
    const input = path.join(root, 'input.image'), output = path.join(root, 'output');
    await fs.writeFile(input, bytes);
    const run = source => execute(python, [script(skill), source, '--output-dir', output, ...(preview ? ['--preview'] : [])], { timeout: 45000, maxBuffer: 1024 * 1024 });
    let result, fallback = false;
    try { result = await run(input); }
    catch (error) {
      if (storageFailure(error) || !isHeif(bytes, name)) throw error;
      const decoded = path.join(root, 'independent.png');
      await execute(process.execPath, [heifWorker, input, decoded], { timeout: 45000, maxBuffer: 1024 * 1024 });
      await fs.rm(output, { recursive: true, force: true });
      result = await run(decoded); fallback = true;
    }
    const metadata = JSON.parse(result.stdout), file = path.join(output, path.basename(metadata.file));
    const data = await fs.readFile(file);
    if (metadata.validation?.status !== 'passed' || createHash('sha256').update(data).digest('hex') !== metadata.sha256) throw Error('图片处理回读不一致。');
    if (fallback) Object.assign(metadata, { sourceBytes: bytes.length, sourceSha256: createHash('sha256').update(bytes).digest('hex'), independentDecode: true });
    return { bytes: data, metadata };
  } catch (error) {
    if (storageFailure(error)) throw error;
    throw Error('这张图片暂时无法安全处理；输入图片已保留，请重试。', { cause: error });
  } finally { if (root) await fs.rm(root, { recursive: true, force: true }); release(); }
}
export async function imagePreview(bytes, name, options = {}) {
  return (await processPhoto(bytes, name, { ...options, preview: true })).bytes;
}
