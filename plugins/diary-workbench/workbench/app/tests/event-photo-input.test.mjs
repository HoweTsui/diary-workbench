import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { originalBlob, snapshotDraft } from '../src/photo-bytes.mjs';
import { assertPhotosReady } from '../src/storage.mjs';
import { previewForPhoto } from '../src/photo-preview.mjs';
import { transferPhoto } from '../src/photo-input.mjs';

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function until(predicate) {
  const deadline = Date.now() + 1500;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, 'photo state did not update');
    await new Promise(resolve => setImmediate(resolve));
  }
}
async function eventHarness(t) {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true, include: [] } });
  t.after(() => server.close());
  const { EventRow } = await server.ssrLoadModule('/src/controls.jsx');
  let state = { id: 'fixture', text: 'keep this text', photos: [] }, tree, pending = 0;
  const errors = [], deltas = [];
  function render() {
    function Capture() {
      tree = EventRow({ event: state, index: 0, total: 1,
        onChange: change => { state = typeof change === 'function' ? change(state) : change; },
        onError: error => errors.push(error), onUploadPending: delta => { pending += delta; deltas.push(delta); },
      });
      return tree;
    }
    renderToStaticMarkup(createElement(Capture));
    find(tree, el => el.type === 'input' && el.props.type === 'file').props.ref.current = { value: 'selected' };
  }
  function input(mode, files) {
    let prevented = false;
    const event = { preventDefault() { prevented = true; } };
    if (mode === 'paste') find(tree, el => el.type === 'textarea').props.onPaste({ ...event, clipboardData: { files } });
    if (mode === 'upload') find(tree, el => el.type === 'input' && el.props.type === 'file').props.onChange({ target: { files } });
    if (mode === 'drop') find(tree, el => el.props?.className === 'photo-list').props.onDrop({ ...event, dataTransfer: { types: ['Files'], files } });
    if (mode !== 'upload') assert.equal(prevented, true);
  }
  render();
  return { input, render, errors, deltas, get state() { return state; }, set state(value) { state = value; }, get tree() { return tree; }, get pending() { return pending; } };
}

for (const mode of ['paste', 'upload', 'drop']) {
  test(`actual EventRow ${mode} shows every slot immediately and finishes fast images before slow ones`, async t => {
    const slowRead = deferred(), slowProcess = deferred(), fastProcess = deferred();
    const requests = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (url.endsWith('/session')) return Response.json({ token: 'fixture' });
      const name = decodeURIComponent(options.headers['x-image-name']); requests.push(name);
      await (name === 'slow.png' ? slowProcess.promise : fastProcess.promise);
      return new Response(Uint8Array.of(7, 8), { headers: { 'Content-Type': 'image/webp', 'x-diary-image-extension': 'webp' } });
    });
    const harness = await eventHarness(t);
    t.after(async () => { slowRead.resolve(); slowProcess.resolve(); fastProcess.resolve(); await until(() => harness.pending === 0); });
    const slow = new File(['slow'], 'slow.png', { type: 'image/png' }), fast = new File(['fast'], 'fast.png', { type: 'image/png' });
    const read = slow.arrayBuffer.bind(slow); slow.arrayBuffer = async () => { await slowRead.promise; return read(); };
    harness.input(mode, [slow, fast]);
    assert.deepEqual(harness.state.photos.map(p => p.name), ['slow.png', 'fast.png'], 'all placeholders must exist before any await');
    assert.equal(harness.pending, 2);
    const draft = () => ({ days: { fixture: [harness.state] } });
    assert.throws(() => assertPhotosReady(draft(), ['fixture']), { code: 'DIARY_PHOTOS_PROCESSING' });
    const ids = harness.state.photos.map(p => p.id);
    // A new text edit and user-selected order must survive both completions.
    harness.state = { ...harness.state, text: 'edited during processing', photos: [...harness.state.photos].reverse() };
    await until(() => requests.includes('fast.png'));
    assert.ok(harness.state.photos[0].bytes, 'owned bytes are available to preview before compression completes');
    assert.equal(harness.state.photos[1].file, slow);
    fastProcess.resolve();
    await until(() => harness.pending === 1);
    assert.equal(harness.state.photos[0].photoStorage, 'single-version-v1');
    assert.equal(harness.state.photos[1].photoStorage, 'pending');
    assert.throws(() => assertPhotosReady(draft(), ['fixture']), /还有 1 张图片/);
    slowRead.resolve(); await until(() => requests.includes('slow.png'));
    slowProcess.resolve(); await until(() => harness.pending === 0);
    assert.deepEqual(harness.deltas, [2, -1, -1]);
    assert.equal(harness.state.text, 'edited during processing');
    assert.deepEqual(harness.state.photos.map(p => p.id), ids.reverse());
    assert.deepEqual(harness.state.photos.map(p => p.name), ['fast.webp', 'slow.webp']);
    assert.ok(harness.state.photos.every(p => !p.file && !p.photoProcessing));
    assert.deepEqual(harness.errors, []);
    assert.doesNotThrow(() => assertPhotosReady(draft(), ['fixture']));
  });
}

for (const mode of ['paste', 'upload', 'drop']) {
  test(`actual EventRow ${mode} retains readable and unreadable input slots when other images fail`, async t => {
    const gate = deferred();
    t.mock.method(globalThis, 'fetch', async url => {
      if (url.endsWith('/session')) return Response.json({ token: 'fixture' });
      await gate.promise; return new Response('failed', { status: 500 });
    });
    const harness = await eventHarness(t);
    const lost = new File(['lost'], 'unreadable.png', { type: 'image/png' });
    lost.arrayBuffer = () => Promise.reject(new DOMException('gone', 'NotReadableError'));
    const readable = new File(['retained'], 'readable.png', { type: 'image/png' });
    t.after(async () => { gate.resolve(); await until(() => harness.pending === 0); });
    harness.input(mode, [lost, readable]);
    const ids = harness.state.photos.map(photo => photo.id);
    await until(() => harness.pending === 1 && harness.state.photos[1].bytes);
    assert.equal(harness.state.photos[0].file, lost);
    assert.ok(harness.state.photos[0].photoError);
    gate.resolve(); await until(() => harness.pending === 0);
    assert.deepEqual(harness.deltas, [2, -1, -1]);
    assert.deepEqual(harness.state.photos.map(photo => photo.id), ids);
    assert.equal(harness.state.text, 'keep this text');
    const retained = harness.state.photos[1];
    assert.equal(await (await originalBlob(retained)).text(), 'retained');
    assert.equal(retained.photoStorage, 'pending');
    assert.ok(harness.state.photos.every(photo => !photo.photoProcessing));
    assert.equal(harness.errors.length, 2);
    const snapshot = await snapshotDraft({ days: { fixture: [harness.state] } });
    assert.deepEqual(snapshot.draft.days.fixture[0].photos.map(photo => photo.id), ids);
    assert.equal(snapshot.draft.days.fixture[0].photos[0].missingOriginal, true);
  });
}

test('actual EventRow preserves owned input if restoring its file fails to read', async t => {
  const harness = await eventHarness(t);
  const bytes = new TextEncoder().encode('already owned');
  harness.state = { ...harness.state, photos: [{ id: 'old', name: 'old.png', bytes, photoStorage: 'pending' }] };
  harness.render();
  const photo = find(harness.tree, el => el.props?.photo?.id === 'old');
  const replacement = new File(['lost'], 'replacement.png', { type: 'image/png' });
  replacement.arrayBuffer = () => Promise.reject(Error('cannot read'));
  await photo.props.onRestore(replacement);
  assert.equal(harness.pending, 0);
  assert.equal(harness.state.photos.length, 1);
  assert.equal(harness.state.photos[0].bytes, bytes);
  assert.equal(harness.state.photos[0].id, 'old');
  assert.equal(harness.state.photos[0].photoProcessing, undefined);
  assert.equal(harness.errors.length, 1);
});

test('actual EventRow ignores a stale replacement result while balancing both pending requests', async t => {
  const old = deferred(), latest = deferred();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/session')) return Response.json({ token: 'fixture' });
    const name = options.headers['x-image-name'];
    await (name === 'old.png' ? old.promise : latest.promise);
    return new Response(name, { headers: { 'Content-Type': 'image/webp' } });
  });
  const harness = await eventHarness(t);
  harness.state = { ...harness.state, photos: [{ id: 'slot', name: 'original.png', bytes: Uint8Array.of(1) }] };
  harness.render();
  const restore = find(harness.tree, el => el.props?.photo?.id === 'slot').props.onRestore;
  t.after(async () => { old.resolve(); latest.resolve(); await until(() => harness.pending === 0); });
  const first = restore(new File(['old'], 'old.png', { type: 'image/png' }));
  const second = restore(new File(['latest'], 'latest.png', { type: 'image/png' }));
  assert.equal(harness.pending, 2);
  latest.resolve(); await second;
  assert.equal(harness.pending, 1);
  assert.equal(await (await originalBlob(harness.state.photos[0])).text(), 'latest.png');
  old.resolve(); await first;
  assert.equal(harness.pending, 0);
  assert.deepEqual(harness.deltas, [1, 1, -1, -1]);
  assert.equal(harness.state.photos[0].name, 'latest.webp');
  assert.equal(await (await originalBlob(harness.state.photos[0])).text(), 'latest.png');
});

test('actual EventRow overlapping batches keep their selection order and never resurrect a removed image', async t => {
  const gates = new Map(['a', 'b', 'c'].map(name => [name, deferred()]));
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/session')) return Response.json({ token: 'fixture' });
    await gates.get(options.headers['x-image-name'].slice(0, 1)).promise;
    return new Response('verified', { headers: { 'Content-Type': 'image/webp' } });
  });
  const harness = await eventHarness(t);
  t.after(async () => { for (const gate of gates.values()) gate.resolve(); await until(() => harness.pending === 0); });
  const file = name => new File([name], `${name}.png`, { type: 'image/png' });
  harness.input('paste', [file('a'), file('b')]);
  harness.input('upload', [file('c')]);
  assert.deepEqual(harness.state.photos.map(photo => photo.name), ['a.png', 'b.png', 'c.png']);
  harness.render();
  find(harness.tree, el => el.props?.photo?.name === 'b.png').props.onRemove();
  // Even an older textarea handler must merge into the newest photo state.
  find(harness.tree, el => el.type === 'textarea').props.onChange({ target: { value: 'new text' } });
  assert.equal(harness.state.photos.length, 2);
  gates.get('c').resolve(); await until(() => harness.pending === 2);
  gates.get('b').resolve(); await until(() => harness.pending === 1);
  gates.get('a').resolve(); await until(() => harness.pending === 0);
  assert.deepEqual(harness.deltas, [2, 1, -1, -1, -1]);
  assert.deepEqual(harness.state.photos.map(photo => photo.name), ['a.webp', 'c.webp']);
  assert.equal(harness.state.text, 'new text');
});

test('actual EventRow offers a decodable preview while its compression request is still pending', async t => {
  const gate = deferred();
  const previous = globalThis.Image;
  globalThis.Image = class { set src(value) { queueMicrotask(() => this.onload()); } };
  t.after(() => { if (previous === undefined) delete globalThis.Image; else globalThis.Image = previous; });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url);
    if (url.endsWith('/session')) return Response.json({ token: 'fixture' });
    await gate.promise;
    return new Response('verified', { headers: { 'Content-Type': 'image/webp' } });
  });
  const harness = await eventHarness(t);
  t.after(async () => { gate.resolve(); await until(() => harness.pending === 0); });
  harness.input('paste', [new File(['preview now'], 'native.png', { type: 'image/png' })]);
  const preview = await previewForPhoto(harness.state.photos[0]);
  assert.equal(await preview.text(), 'preview now');
  assert.equal(harness.pending, 1);
  assert.ok(!requests.some(url => url.endsWith('/image-preview')));
});

test('actual EventRow completion follows a moved photo in its original date after navigating away', async t => {
  const gate = deferred();
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/session')) return Response.json({ token: 'fixture' });
    await gate.promise;
    return new Response('checked', { headers: { 'Content-Type': 'image/webp' } });
  });
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true, include: [] } });
  t.after(() => server.close());
  const { EventRow } = await server.ssrLoadModule('/src/controls.jsx');
  let activeDate = '2000-01-01', pending = 0, tree;
  const days = { [activeDate]: [{ id: 'source', text: 'source text', photos: [] }, { id: 'target', text: 'target text', photos: [] }], '2000-01-02': [{ id: 'other', text: 'other day', photos: [] }] };
  const other = days['2000-01-02'];
  function Capture() {
    const date = activeDate, event = days[date][0];
    tree = EventRow({ event, index: 0, total: 2,
      onChange: change => { days[date] = days[date].map(row => row.id === event.id ? change(row) : row); },
      onPhotoChange: (photoId, change) => { days[date] = days[date].map(row => ({ ...row, photos: row.photos.map(photo => photo.id === photoId ? change(photo) : photo) })); },
      onUploadPending: delta => { pending += delta; }, onError: assert.fail,
    });
    return tree;
  }
  renderToStaticMarkup(createElement(Capture));
  t.after(async () => { gate.resolve(); await until(() => pending === 0); });
  find(tree, el => el.type === 'textarea').props.onPaste({ clipboardData: { files: [new File(['input'], 'one.png', { type: 'image/png' })] }, preventDefault() {} });
  const photoId = days[activeDate][0].photos[0].id;
  days[activeDate] = transferPhoto(days[activeDate], 'source', photoId, 'target');
  activeDate = '2000-01-02';
  gate.resolve(); await until(() => pending === 0);
  assert.equal(days['2000-01-01'][0].photos.length, 0);
  assert.equal(days['2000-01-01'][0].text, 'source text');
  assert.equal(days['2000-01-01'][1].photos[0].id, photoId);
  assert.equal(days['2000-01-01'][1].photos[0].photoStorage, 'single-version-v1');
  assert.equal(days['2000-01-01'][1].text, 'target text');
  assert.equal(days['2000-01-02'], other);
});

test('actual generation handler refuses a still-processing batch before saving or sending anything', async t => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true, include: [] } });
  t.after(() => server.close());
  t.mock.method(globalThis, 'fetch', assert.fail);
  const { useDiaryJobs } = await server.ssrLoadModule('/src/useDiaryJobs.jsx');
  let execution;
  const errors = [];
  function Capture() { execution = useDiaryJobs(error => errors.push(error)); return null; }
  renderToStaticMarkup(createElement(Capture));
  const result = await execution.generate({ days: { fixture: [{ photos: [{ photoProcessing: 'pending' }] }] } }, ['fixture']);
  assert.equal(result.jobs.length, 0);
  assert.match(result.error, /还有 1 张图片正在处理/);
  assert.deepEqual(errors, [result.error]);
});

function find(element, predicate) {
  if (!element || typeof element !== 'object') return;
  if (predicate(element)) return element;
  for (const child of [element.props?.children].flat(Infinity)) {
    const match = find(child, predicate); if (match) return match;
  }
}
for (const mode of ['paste', 'upload', 'drop']) {
  test(`actual EventRow ${mode} handler owns and processes every image, preserves text and clears pending state`, async t => {
    const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true, include: [] } });
    t.after(() => server.close());
    const { EventRow } = await server.ssrLoadModule('/src/controls.jsx');
    let state = { id: 'fixture', text: 'keep this text', photos: [] }, tree, pending = 0, finish;
    const deltas = [], errors = [], requests = [];
    const finished = new Promise(resolve => { finish = resolve; });
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      requests.push({ url, options });
      return url.endsWith('/session') ? Response.json({ token: 'fixture-token' }) : new Response(Uint8Array.of(7, 8), { headers: { 'Content-Type': 'image/webp', 'x-diary-image-extension': 'webp' } });
    });
    function Capture() {
      tree = EventRow({ event: state, index: 0, total: 1, onChange: change => { state = typeof change === 'function' ? change(state) : change; }, onError: error => errors.push(error), onUploadPending: delta => { pending += delta; deltas.push(delta); if (pending === 0) finish(); } });
      return tree;
    }
    renderToStaticMarkup(createElement(Capture));
    const upload = find(tree, el => el.type === 'input' && el.props.type === 'file');
    upload.props.ref.current = { value: 'fixture-selection' };
    const files = [new File([Uint8Array.of(1, 2, 3)], 'one.png', { type: 'image/png' }), new File([Uint8Array.of(4, 5, 6)], 'two.png', { type: 'image/png' })];
    let prevented = false;
    if (mode === 'paste') find(tree, el => el.type === 'textarea').props.onPaste({ clipboardData: { files, items: files.map(file => ({ kind: 'file', getAsFile: () => file })) }, preventDefault() { prevented = true; } });
    if (mode === 'upload') upload.props.onChange({ target: { files } });
    if (mode === 'drop') find(tree, el => el.props?.className === 'photo-list').props.onDrop({ dataTransfer: { types: ['Files'], files }, preventDefault() { prevented = true; } });
    let timer;
    try { await Promise.race([finished, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('photo input did not complete')), 1500); })]); }
    finally { clearTimeout(timer); }
    assert.equal(state.text, 'keep this text');
    assert.deepEqual(state.photos.map(p => p.name), ['one.webp', 'two.webp']);
    assert.ok(state.photos.every(p => p.photoStorage === 'single-version-v1'));
    assert.deepEqual(deltas, [2, -1, -1]); assert.equal(pending, 0); assert.deepEqual(errors, []);
    assert.equal(requests.filter(r => r.url.endsWith('/image-process')).length, 2);
    assert.equal(upload.props.ref.current.value, '');
    if (mode !== 'upload') assert.equal(prevented, true);
    // Text-only paste must remain a normal browser edit.
    let textPrevented = false;
    find(tree, el => el.type === 'textarea').props.onPaste({ clipboardData: { files: [], items: [] }, preventDefault() { textPrevented = true; } });
    assert.equal(textPrevented, false); assert.equal(state.photos.length, 2);
  });
}
