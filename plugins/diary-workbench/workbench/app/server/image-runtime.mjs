import { promises as fs, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const pending = new Map();
const probe = "import json,sys,PIL,pillow_heif; from PIL import features; pillow_heif.register_heif_opener(); assert features.check('webp'); print(json.dumps({'python':sys.executable,'version':list(sys.version_info[:2])}))";
async function available(python) {
  try { return JSON.parse((await execute(python, ['-c', probe], { timeout: 15000 })).stdout); }
  catch { return null; }
}

// One managed runtime per interpreter/architecture, outside the plugin and diaries.
// Binary wheels are selected by pip on Windows/macOS, ARM64/x86-64 alike.
export function imagePython(python = process.env.DIARY_PYTHON || 'python3') {
  if (!pending.has(python)) pending.set(python, prepare(python).catch(error => { pending.delete(python); throw error; }));
  return pending.get(python);
}
async function prepare(python) {
  const existing = await available(python);
  if (existing) return existing.python;
  let identity;
  const bundled = path.join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3');
  for (const candidate of [...new Set([python, ...(existsSync(bundled) ? [bundled] : []), 'python3', 'python', ...(process.platform === 'win32' ? ['py'] : [])])]) {
    try {
      identity = (await execute(candidate, ['-c', "import sys; assert sys.version_info >= (3,10); print(sys.executable+'|'+sys.version.split()[0])"], { timeout: 15000 })).stdout.trim();
      python = identity.split('|')[0]; break;
    } catch { /* Try another standard launcher; never open a shell. */ }
  }
  if (!identity) throw Error('找不到可用的 Python 3.10+，图片已保留；请恢复工作台运行环境。');
  const key = createHash('sha256').update(identity).digest('hex').slice(0, 12);
  const cache = process.env.DIARY_IMAGE_RUNTIME || path.join(process.env.LOCALAPPDATA || path.join(homedir(), '.cache'), 'diary-workbench', 'runtime');
  const root = path.join(cache, `images-1.8.1-${process.platform}-${process.arch}-${key}`);
  const managed = path.join(root, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  if (await available(managed)) return managed;
  await fs.mkdir(cache, { recursive: true });
  try {
    await execute(python, ['-m', 'venv', '--system-site-packages', root], { timeout: 60000 });
    await execute(managed, ['-m', 'pip', 'install', '--disable-pip-version-check', '--only-binary=:all:', 'Pillow==12.3.0', 'pillow-heif==1.8.1'], { timeout: 180000, maxBuffer: 2 * 1024 * 1024 });
    if (!(await available(managed))) throw Error('image runtime check failed');
    return managed;
  } catch (cause) {
    throw Error('图片组件准备未完成，输入图片已保留；联网后可重试。', { cause });
  }
}
