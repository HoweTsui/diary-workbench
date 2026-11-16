import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDay, DiaryJobs } from '../server/jobs.mjs';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const day = source => ({ date: '2030-01-02', events: [{ id: 'e1', text: '虚构测试：角色在读书。', photos: [] }], identitySources: [source] });
test('description-only identity needs no photograph and retains the authored description', () => {
  const input = day({ id: 'reader', name: '小圆', description: ' 短卷发，圆框眼镜 ' });
  const source = validateDay(input).identitySources[0];
  assert.equal(source.description, '短卷发，圆框眼镜');
  assert.equal('photo' in source, false);
  assert.equal(input.identitySources[0].description, ' 短卷发，圆框眼镜 ');
});
test('empty identity description cannot silently create an identity', () => {
  assert.throws(() => validateDay(day({ id: 'reader', description: '  ' })), /任选一种/);
});
test('optional photos still require original valid image bytes', () => {
  assert.throws(() => validateDay(day({ id: 'reader', description: '短发', photo: { original: 'bad' } })), /图片资料无效/);
});
test('current-chat handoff prepares known and new description identities without photograph paths', async t => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'diary-description-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'diary-book-data.json'), JSON.stringify({ characters: [{ id: 'reader', name: '小圆', role: '日记主角' }] }));
  const jobs = new DiaryJobs({ root, demoRoot: root });
  await jobs.load();
  const input = day({ id: 'reader', description: '短卷发，圆框眼镜' });
  input.identitySources.push({ id: 'friend', name: '小方', description: '虚构角色，短直发，宽松上衣' });
  const created = await jobs.create(input, 'description-test', false, 'chat');
  assert.equal(created.status, 'awaiting_chat');
  const job = jobs.get(created.id);
  t.after(() => fs.rm(job.workspace, { recursive: true, force: true }));
  const prepared = JSON.parse(await fs.readFile(path.join(job.workspace, 'input.json'), 'utf8'));
  assert.equal(prepared.protagonistId, 'reader');
  assert.deepEqual(prepared.characters.map(c => c.sourceType), ['description', 'description']);
  assert.equal(prepared.characters[1].sourceDescription, input.identitySources[1].description);
  assert.ok(prepared.characters.every(c => !c.source && !c.card));
});
