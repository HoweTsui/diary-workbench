import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { DiaryWorkspace } from '../server/workspace.mjs';
import { workspaceDraft } from '../src/model.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'local-diary-record-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const notes = path.join(root, 'library/notes');
  await fs.mkdir(path.join(notes, 'attachments/day'), { recursive: true });
  await fs.writeFile(path.join(notes, 'attachments/day/poster.png'), 'fixture-media');
  await fs.writeFile(path.join(notes, '2030-01-02.md'), '<!-- diary:2030-01-02:start -->\n## 日记内容\n\n虚构记录原文\n\n## 日记海报\n\n![完整日记海报](attachments/day/poster.png)\n<!-- diary:2030-01-02:end -->');
  return { root, notes, workspace: new DiaryWorkspace({ root }) };
}
test('standalone library reads older dated notes without requiring an Obsidian connection', async t => {
  const { workspace } = await fixture(t);
  const record = await workspace.record('2030-01-02');
  assert.equal(record.exists, true); assert.equal(record.body, '虚构记录原文');
  assert.equal(record.events[0].text, record.body);
  assert.match(record.posterUrl, /library\/notes\/attachments\/day\/poster.png$/);
  assert.equal((await workspace.record('2030-01-03')).exists, false);
});
test('new standalone records restore exact event associations and original media separately', async t => {
  const { notes, workspace } = await fixture(t);
  await fs.writeFile(path.join(notes, 'attachments/day/photo.jpg'), 'preview');
  await fs.writeFile(path.join(notes, 'attachments/day/original.heic'), 'original');
  const events = [{ id: 'e1', text: '第一件事', photos: [] }, { id: 'e2', text: '第二件事', photos: [{ id: 'p1', name: '原图.heic', relative: 'attachments/day/photo.jpg', originalRelative: 'attachments/day/original.heic' }] }];
  await fs.writeFile(path.join(notes, '2030-01-02.record.json'), JSON.stringify({ date: '2030-01-02', body: '第一件事\n\n第二件事', events }));
  const record = await workspace.record('2030-01-02');
  assert.deepEqual(record.events.map(e => [e.id, e.text, e.photos.length]), [['e1', '第一件事', 0], ['e2', '第二件事', 1]]);
  assert.notEqual(record.photos[0].source, record.photos[0].originalSource);
});
test('standalone record rejects an attachment escaping its library', async t => {
  const { root, notes, workspace } = await fixture(t);
  await fs.writeFile(path.join(root, 'outside.png'), 'private');
  await fs.symlink(path.join(root, 'outside.png'), path.join(notes, 'escape.png'));
  await fs.writeFile(path.join(notes, '2030-01-02.record.json'), JSON.stringify({ date: '2030-01-02', body: '', events: [{ id: 'e', text: '', photos: [{ relative: 'escape.png', originalRelative: 'escape.png' }] }] }));
  await assert.rejects(workspace.record('2030-01-02'), /文件不在/);
});
test('adding local workspace metadata preserves pre-upgrade standalone drafts', () => {
  const saved = { version: 1, days: { '2030-01-02': [{ id: 'e', text: '未归档草稿', photos: [] }] } };
  assert.deepEqual(workspaceDraft(saved, 'local-test', '2030-01-03').days, saved.days);
  assert.equal(saved.workspaceId, undefined);
});
