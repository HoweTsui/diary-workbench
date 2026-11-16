import { imageMime } from './image-formats.mjs';
import { originalBlob } from './photo-bytes.mjs';

const previews = new WeakMap();
const photoPreviews = new WeakMap();
const browserTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/svg+xml', 'image/bmp', 'image/x-icon']);
function decodes(blob) {
  const url = URL.createObjectURL(blob), image = new Image();
  return new Promise(resolve => {
    image.onload = () => { URL.revokeObjectURL(url); resolve(true); };
    image.onerror = () => { URL.revokeObjectURL(url); resolve(false); };
    image.src = url;
  });
}
async function prepare(blob, name, browserOnly = false) {
  const type = blob.type.startsWith('image/') ? blob.type : imageMime({ name, type: blob.type });
  const typed = blob.type === type ? blob : blob.slice(0, blob.size, type);
  if (browserTypes.has(type) && await decodes(typed)) return typed;
  if (browserOnly) return null;
  const session = await fetch('/api/diary/session', { cache: 'no-store' });
  if (!session.ok) throw Error('本地图片预览服务未连接；原文件已保留。');
  const { token } = await session.json();
  const response = await fetch('/api/diary/image-preview', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'x-diary-token': token, 'x-image-name': encodeURIComponent(name || 'image') }, body: blob });
  if (!response.ok) { const error = await response.json(); throw Error(error.error || '图片无法预览；原文件已保留。'); }
  const result = await response.blob();
  if (!await decodes(result)) throw Error('图片预览无法显示；原文件已保留。');
  return result;
}
export function previewBlob(blob, name) {
  let pending = previews.get(blob);
  if (!pending) { pending = prepare(blob, name).catch(error => { previews.delete(blob); throw error; }); previews.set(blob, pending); }
  return pending;
}

export async function previewForPhoto(photo) {
  // Pending uploads already have a conversion in flight. Preview native formats
  // now, but do not queue a second server conversion just for a temporary image.
  if (photo.photoProcessing) return prepare(await originalBlob(photo), photo.name, true);
  const identity = photo.bytes || photo.file;
  if (identity && typeof identity === 'object') {
    let result = photoPreviews.get(identity);
    if (!result) { result = Promise.resolve().then(() => originalBlob(photo)).then(blob => previewBlob(blob, photo.name)).catch(error => { photoPreviews.delete(identity); throw error; }); photoPreviews.set(identity, result); }
    return result;
  }
  // History already stores a browser-compatible preview separately from the
  // original. Display that preview; generation still reads originalBlob().
  if (!photo.bytes && !photo.file && photo.source && photo.originalSource && photo.source !== photo.originalSource) {
    try {
      const response = await fetch(photo.source);
      if (response.ok) {
        const blob = await response.blob();
        if (browserTypes.has(blob.type)) return await previewBlob(blob, photo.name);
      }
    } catch { /* The retained original remains a usable fallback. */ }
  }
  return previewBlob(await originalBlob(photo), photo.name);
}
