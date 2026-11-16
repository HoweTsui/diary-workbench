import { imageMime } from './image-formats.mjs';

// Own the bytes before the file-picker/clipboard backing file can disappear.
export async function ownPhoto(file, id, name = file.name || '粘贴图片.png') {
  const bytes = await file.arrayBuffer();
  if (!bytes.byteLength) throw Error(`${name} 是空图片，请重新选择原文件。`);
  return { id, name, bytes, type: imageMime({ name, type: file.type }), size: bytes.byteLength, modified: file.lastModified };
}
export async function originalBlob(photo) {
  if (photo.bytes instanceof ArrayBuffer || ArrayBuffer.isView(photo.bytes)) return new Blob([photo.bytes], { type: photo.type || imageMime(photo) });
  if (photo.missingOriginal) throw Error(`${photo.name} 的原图不可读取，请重新选择该文件恢复。`);
  if (photo.file) return photo.file;
  const source = photo.originalSource || photo.source;
  if (!source) throw Error(`${photo.name} 缺少原图，请重新选择该文件恢复。`);
  const response = await fetch(source);
  if (!response.ok) throw Error(`${photo.name} 原图读取失败，请重试。`);
  return response.blob();
}
export async function snapshotDraft(draft) {
  const failures = [];
  async function snapshot(value) {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return Promise.all(value.map(snapshot));
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value;
    if ('bytes' in value && (value.bytes instanceof ArrayBuffer || ArrayBuffer.isView(value.bytes))) {
      const { file, missingOriginal, photoProcessing, ...photo } = value;
      return photo;
    }
    if ('file' in value || value.missingOriginal) {
      const { file, photoProcessing, ...photo } = value;
      if (file) {
        try { return { ...photo, ...await ownPhoto(file, photo.id, photo.name) }; }
        catch (error) { failures.push({ id: photo.id, name: photo.name, reason: error.name }); return { ...photo, size: file.size, modified: file.lastModified, missingOriginal: true }; }
      }
      failures.push({ id: photo.id, name: photo.name, reason: 'MissingOriginal' });
      return photo;
    }
    return Object.fromEntries(await Promise.all(Object.entries(value).filter(([key]) => key !== 'photoProcessing').map(async ([key, item]) => [key, await snapshot(item)])));
  }
  return { draft: await snapshot(draft), failures };
}
export function unavailablePhotos(snapshot, dates = Object.keys(snapshot.draft.days || {})) {
  const ids = new Set(dates.flatMap(date => (snapshot.draft.days[date] || []).flatMap(event => event.photos.map(photo => photo.id))));
  return snapshot.failures.filter(photo => ids.has(photo.id));
}
export function draftSaveMessage(error) {
  if (error?.name === 'QuotaExceededError') return '本机存储空间不足；请释放空间后重试。';
  if (/blob|IOError/i.test(error?.message || '') || error?.name === 'NotReadableError') return '图片读取或存储失败；请重新选择对应原图后重试。';
  return '本机草稿保存失败，请保留页面并重试。';
}
