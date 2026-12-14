import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installReaderVisibility, adaptReaderScript } from '../reader-performance.mjs';
import { readerRoot } from '../library-assets.mjs';

test('retains active surfaces, both covers and reverse-drag neighbors for long books', () => {
  let calls = 0;
  const book = { pages: Array.from({ length:126 }, () => ({ visible:true })), progress:0, flipPages() { calls++; return 42; } };
  installReaderVisibility(book);
  const wrapped = book.flipPages;
  installReaderVisibility(book);
  assert.equal(book.flipPages, wrapped);
  for (const progress of [0, .4, 1, 62.8, 62.2, 125, 126]) {
    book.progress = progress;
    assert.equal(book.flipPages(), 42);
    assert.ok(book.pages.filter(sheet => sheet.visible).length <= 7);
    assert.ok(book.pages[0].visible && book.pages.at(-1).visible);
    book.pages.forEach((sheet, index) => {
      if (Math.abs(index - Math.floor(progress)) <= 2) assert.ok(sheet.visible);
    });
  }
  assert.equal(calls, 7);
});

test('native reader manages its own texture window without legacy injection', () => {
  const scripts = readdirSync(`${readerRoot}/assets`).filter(name => name.endsWith('.js')).map(name => readFileSync(`${readerRoot}/assets/${name}`, 'utf8'));
  const changed = scripts.filter(source => adaptReaderScript(source) !== source);
  assert.equal(changed.length, 0);
  assert.ok(scripts.some(source=>source.includes('workbenchResident')));
  const legacy='const book=new Legacy({flipDuration:600});';
  const adapted=adaptReaderScript(legacy);
  assert.notEqual(adapted,legacy);
  assert.equal(adaptReaderScript(adapted),adapted);
  assert.equal(adaptReaderScript('console.log("unchanged")'), 'console.log("unchanged")');
});
