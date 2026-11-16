import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const storageMessage = '工作台存储目录无法写入，请检查启动权限后重试；文字和图片已保留。';

export function storageFailure(error) {
  for (let cause = error; cause; cause = cause.cause) {
    if (cause.code === 'DIARY_STORAGE_UNWRITABLE') return {
      code: cause.code, error: storageMessage, storageCode: cause.storageCode,
      storagePath: cause.storagePath, storageOperation: cause.storageOperation,
    };
    if (['EPERM', 'EACCES', 'EROFS', 'ENOSPC', 'EDQUOT'].includes(cause.code)) return {
      code: 'DIARY_STORAGE_UNWRITABLE', error: storageMessage,
      storageCode: cause.code, storagePath: cause.path || cause.dest || null,
      storageOperation: cause.syscall || null,
    };
  }
  return null;
}

// Permission bits/access() alone do not prove that the launch environment can
// persist jobs. Probe the same create/write/atomic-rename/delete operations.
export async function preflightStorage(root, { temporaryRoot = tmpdir() } = {}) {
  for (const parent of [path.resolve(root), path.resolve(root, 'jobs'), path.resolve(temporaryRoot)]) {
    const probe = path.join(parent, '.diary-write-probe-' + randomUUID());
    const original = path.join(probe, 'write.tmp'), renamed = path.join(probe, 'renamed.tmp');
    let created = false, failure;
    try {
      await fs.mkdir(parent, { recursive: true });
      await fs.mkdir(probe); created = true;
      await fs.writeFile(original, 'diary storage preflight', { flag: 'wx' });
      await fs.rename(original, renamed);
      await fs.unlink(renamed);
      await fs.rmdir(probe); created = false;
    } catch (error) { failure = error; }
    if (created) {
      // Only remove the exact probe created by this call; never existing data.
      for (const file of [original, renamed]) {
        try { await fs.unlink(file); } catch (error) { if (error.code !== 'ENOENT') failure ||= error; }
      }
      try { await fs.rmdir(probe); } catch (error) { failure ||= error; }
    }
    if (failure) {
      const detail = storageFailure(failure);
      throw Object.assign(Error(`工作台未启动：存储写入预检失败（${failure.code || 'IO_ERROR'}）：${parent}。请检查启动进程的目录权限；恢复正规权限后重新启动。`, { cause: failure }), {
        code: detail?.code || 'DIARY_STORAGE_PREFLIGHT_FAILED', storageCode: failure.code,
        storagePath: parent, storageOperation: failure.syscall,
      });
    }
  }
}
