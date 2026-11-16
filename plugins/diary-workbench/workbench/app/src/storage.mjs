import { originalBlob, snapshotDraft } from './photo-bytes.mjs';
import { imageMime } from './image-formats.mjs';
let database;
function open() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('diary-workbench-default', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = undefined; reject(request.error); };
  });
  return database;
}
export async function loadDraft() {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = db.transaction('drafts', 'readonly').objectStore('drafts').get('current');
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
}
let saveQueue = Promise.resolve();
export function saveDraft(draft) {
  const operation = saveQueue.catch(() => {}).then(async () => {
    const snapshot = await snapshotDraft(draft);
    const db = await open();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('drafts', 'readwrite');
      transaction.oncomplete = resolve;
      transaction.onerror = event => reject(transaction.error || event.target?.error || Error('草稿事务已中止'));
      transaction.onabort = () => reject(transaction.error || Error('草稿事务已中止'));
      try { transaction.objectStore('drafts').put(snapshot.draft, 'current'); }
      catch (error) { try { transaction.abort(); } catch {} reject(error); }
    });
    return snapshot;
  });
  saveQueue = operation;
  return operation;
}
export function dataUrl(blob) {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });
}
export async function serializeDay(draft, date) {
  assertPhotosReady(draft, [date]);
  return { date, photoStorage: 'single-version-v1', events: await Promise.all((draft.days[date] || []).filter(event => event.text.trim() || event.photos.length).map(async event => ({
    id: event.id, text: event.text,
    photos: await Promise.all(event.photos.map(async photo => {
      const blob = await originalBlob(photo);
      const type = blob.type.startsWith('image/') ? blob.type : imageMime({ name: photo.name, type: blob.type });
      return { name: photo.name, type, original: await dataUrl(blob.type === type ? blob : blob.slice(0, blob.size, type)), demo: !!photo.demo, photoStorage: photo.photoStorage };
    })),
  }))) };
}
export function assertPhotosReady(draft, dates) {
  const pending = dates.reduce((count, date) => count + (draft.days[date] || []).reduce((total, event) => total + event.photos.filter(photo => photo.photoProcessing).length, 0), 0);
  if (pending) throw Object.assign(Error(`还有 ${pending} 张图片正在处理，请稍候。`), { code: 'DIARY_PHOTOS_PROCESSING' });
}
export async function exportDraft(draft) {
  const days = await Promise.all(draft.dates.map(date => serializeDay(draft, date)));
  const file = new Blob([JSON.stringify({ version: 1, kind: 'diary-input', status: 'not-generated', maxPosterRows: 5, preserveAllEventsAndOriginals: true, days }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file); const anchor = document.createElement('a');
  anchor.href = url; anchor.download = `日记资料-${draft.dates[0]}-${draft.dates.at(-1)}.json`; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
