import { ownPhoto } from './photo-bytes.mjs';

export async function preparePhoto(file, id, name = file.name || '粘贴图片.png', onOwned) {
  const input = await ownPhoto(file, id, name);
  // Let the editor preview owned input without waiting for conversion/checks.
  onOwned?.(input);
  try {
    const session = await fetch('/api/diary/session', { cache: 'no-store' });
    if (!session.ok) throw Error('not connected');
    const { token } = await session.json();
    const response = await fetch('/api/diary/image-process', { method: 'POST', headers: {
      'Content-Type': 'application/octet-stream', 'x-diary-token': token, 'x-image-name': encodeURIComponent(name),
    }, body: new Blob([input.bytes], { type: input.type }) });
    if (!response.ok) throw Error('processing failed');
    const bytes = await response.arrayBuffer(), type = response.headers.get('Content-Type');
    if (!bytes.byteLength || !type?.startsWith('image/')) throw Error('invalid image response');
    const extension = response.headers.get('x-diary-image-extension') || 'webp';
    return { ...input, bytes, type, size: bytes.byteLength, sourceName: name,
      name: name.replace(/\.[^.]+$/, '') + '.' + extension,
      photoStorage: 'single-version-v1', sha256: response.headers.get('x-diary-image-sha256') };
  } catch {
    return { ...input, photoStorage: 'pending' };
  }
}
