import test from 'node:test';
import assert from 'node:assert/strict';
import * as runtime from '../reader-performance.mjs';
import { readerRoot } from '../library-assets.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { transformWithEsbuild } from 'vite';

test('legacy reader stays lazy for hundreds of dates and shipped bundles parse', async () => {
  const scripts = readdirSync(readerRoot + '/assets').filter(name => name.endsWith('.js')).map(name => readFileSync(readerRoot + '/assets/' + name, 'utf8'));
  const source = 'const E=[];c.entries.forEach(t=>{if(t.isBlank)E.push(et(t.date),nt());else E.push(O(t.title,[],n),"data/"+t.posterSrc)});const w=[];';
  const adapted = runtime.adaptReaderScript(source);
  const loop = 'const n=0;' + adapted.slice(adapted.indexOf('const E=[];'), adapted.indexOf('const w=['));
  let paints = 0;
  const paint = () => { paints++; return 'generated-page'; };
  const entries = Array.from({ length: 277 }, (_, index) => ({ isBlank: index % 2 === 0, date: '2030-01-01', title: 'fictional', posterSrc: 'poster.png' }));
  const pages = new Function('c', 'O', 'et', 'nt', 'lazyReaderPage', loop + ';return E;')({ entries, periods: [] }, paint, paint, paint, runtime.lazyReaderPage);
  assert.equal(paints, 0);
  assert.equal(pages.length, 554);
  assert.equal(String(pages[0]), 'generated-page');
  assert.equal(String(pages[2]), 'generated-page');
  assert.equal(paints, 2);
  for (const source of scripts) await transformWithEsbuild(runtime.adaptReaderScript(source), 'reader.js', { loader: 'js', target: 'esnext' });
});

test('raster pages do no work until viewed and remain string-compatible for original-image dialogs', () => {
  assert.equal(typeof runtime.lazyReaderPage, 'function');
  let paints = 0;
  const pages = Array.from({ length: 277 }, (_, i) => runtime.lazyReaderPage(() => { paints++; return `data:image/png;page=${i}`; }));
  assert.equal(paints, 0);
  assert.equal(String(pages[130]), 'data:image/png;page=130');
  assert.equal(String(pages[130]), 'data:image/png;page=130');
  assert.equal(paints, 1);
});

test('long reader allocates and recycles detailed geometry only for visible sheets', () => {
  assert.equal(typeof runtime.deferredReaderSheet, 'function');
  let live = 0, peak = 0;
  class Group { constructor() { this.visible = true; } add() {} remove() {} }
  class Sheet {
    constructor() { live++; peak = Math.max(peak, live); this.page = { geometry: { computeVertexNormals() {} } }; }
    flip(...args) { this.pose = args; }
    setPageMaterial() {} reset() {} dispose() { live--; }
  }
  const Deferred = runtime.deferredReaderSheet(Group, Sheet);
  const pages = Array.from({ length: 278 }, () => new Deferred(16));
  assert.equal(live, 0);
  const book = { pages, progress: 0, flipPages() { for (const page of this.pages) page.flip(.25, 1, 1); } };
  runtime.installReaderVisibility(book);
  for (const progress of [0, 1, 65, 100, 277, 65]) { book.progress = progress; book.flipPages(); assert.ok(live <= 7); }
  assert.ok(peak <= 7);
  assert.equal(pages[65].page.geometry.computeVertexNormals instanceof Function, true);
});

test('long reader prepares only visible-neighbor textures, bounds concurrency and drops distant textures after jumping', async () => {
  assert.equal(typeof runtime.installReaderTextures, 'function');
  const placeholder = {}, materials = new Map(), disposed = [], calls = [];
  let active = 0, peak = 0;
  const book = { progress: 0, pages: [], flipPages() {} };
  const loader = runtime.installReaderTextures(book, {
    placeholder,
    async load(id, source) {
      active++; peak = Math.max(peak, active); calls.push(source);
      await new Promise(resolve => setImmediate(resolve)); active--;
      const material = { id, source }; materials.set(source, material); return material;
    },
    release(id, source, material) { disposed.push(source); materials.delete(source); },
    notify() {},
  });
  const edition = { id: 'long', pages: Array.from({ length: 556 }, (_, i) => `page-${i}`) };
  const initial = loader.open(edition);
  assert.equal(initial.length, 556); assert.ok(initial.every(m => m === placeholder));
  book.pages = Array.from({ length: 278 }, () => ({ setPageMaterial() {} }));
  book.flipPages();
  for (let i = 0; i < 30; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 8);
  assert.ok(peak <= 2);
  assert.ok(calls.includes('page-555'));
  assert.ok(!calls.includes('page-130'));
  book.progress = 65; book.flipPages();
  for (let i = 0; i < 30; i++) await new Promise(resolve => setImmediate(resolve));
  assert.ok(calls.includes('page-130'));
  assert.ok(disposed.includes('page-2'));
  assert.ok(materials.size <= 14);
});
