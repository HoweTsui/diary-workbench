import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { dayInputKey } from '../src/model.mjs';
import * as model from '../src/model.mjs';
const ssrOptions = { configFile: false, server: { middlewareMode: true }, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true, include: [] } };

test('archive date switching follows each day status and keeps the other ready poster confirmable', async () => {
  const server = await createServer(ssrOptions);
  try {
    const { Archive } = await server.ssrLoadModule('/src/Archive.jsx');
    const { ReviewActions } = await server.ssrLoadModule('/src/ReviewActions.jsx');
    const dates = ['2000-01-19', '2000-01-20'];
    const draft = { dates, activeDate: dates[0], days: Object.fromEntries(dates.map(date => [date, [{ id: date, text: `fixture ${date}`, photos: [] }]])) };
    const jobs = dates.map(date => ({ id: date, date, inputKey: dayInputKey(draft, date), status: 'ready', posterUrl: '/fixture.png', characters: [] }));
    jobs[0] = { ...jobs[0], status: 'archived', archive: { mode: 'local-test', noteUrl: '/fixture-note', bookUrl: '/fixture-book' } };
    const execution = { jobs, session: { skillAvailable: true } };
    assert.equal(typeof model.dateWorkflowView, 'function', 'archive navigation must resolve the selected date, not retain the previous day step');
    assert.equal(model.dateWorkflowView('archive', draft, jobs), 'archive');
    assert.match(renderToStaticMarkup(createElement(Archive, { draft, execution })), /归档完成/);
    draft.activeDate = dates[1];
    assert.equal(model.dateWorkflowView('archive', draft, jobs), 'review');
    const footer = renderToStaticMarkup(createElement(ReviewActions, { draft, execution }));
    assert.match(footer, /确认并归档/);
    assert.match(footer, /1月20日/);
    assert.equal(jobs[1].status, 'ready', 'browsing a ready day must not approve it');
    draft.activeDate = dates[0];
    assert.equal(model.dateWorkflowView('archive', draft, jobs), 'archive');
  } finally { await server.close(); }
});

test('archive navigation cannot substitute an old saved version for a new preview or an empty date', () => {
  assert.equal(typeof model.dateWorkflowView, 'function');
  const draft = { activeDate: '2000-01-20', days: { '2000-01-20': [{ id: 'event', text: 'new draft', photos: [] }] } };
  const old = { date: draft.activeDate, inputKey: 'old-input', status: 'archived', archive: { noteUrl: '/old' } };
  const pending = { date: draft.activeDate, inputKey: dayInputKey(draft, draft.activeDate), status: 'ready' };
  assert.equal(model.dateWorkflowView('archive', draft, [old, pending]), 'review');
  assert.equal(model.dateWorkflowView('archive', draft, []), 'review');
  assert.equal(model.dateWorkflowView('review', draft, [old]), 'review');
  assert.equal(model.dateWorkflowView('input', draft, [old]), 'input');
  assert.equal(model.dateWorkflowView('profile', draft, [old]), 'profile');
  assert.equal(model.dateWorkflowView('archive', draft, [old]), 'archive', 'saved versions remain browsable after history imports change photo IDs');
  assert.equal(model.dateWorkflowView('archive', draft, [{ ...pending, status: 'archived', archive: null }]), 'review');
});

test('a two-day generation hands off both dates from the second day and keeps unfinished dates visible after one finishes', async () => {
  const server = await createServer(ssrOptions);
  try {
    const { ReviewActions } = await server.ssrLoadModule('/src/ReviewActions.jsx');
    const dates = ['2000-01-19', '2000-01-20'];
    const draft = { dates, activeDate: dates[1], days: Object.fromEntries(dates.map(date => [date, [{ id: date, text: `fixture ${date}`, photos: [] }]])) };
    const jobs = dates.slice().reverse().map(date => ({ id: date, date, inputKey: dayInputKey(draft, date), status: 'awaiting_chat', characters: [] }));
    const props = { draft, execution: { jobs, session: { skillAvailable: true } }, preview: { dayCount: 2, days: dates.map(date => ({ date })) } };
    const pending = renderToStaticMarkup(createElement(ReviewActions, props));
    assert.match(pending, /复制 2 天生成指令/);
    assert.match(pending, /1月19日/);
    assert.match(pending, /1月20日/);
    jobs[0].status = 'ready'; jobs[0].posterUrl = '/fixture.png';
    const partial = renderToStaticMarkup(createElement(ReviewActions, props));
    assert.match(partial, /确认并归档/);
    assert.match(partial, /复制剩余 1 天指令/);
    assert.match(partial, /1月19日/);
    jobs[0].status = 'archived';
    jobs[0].archive = { mode: 'local-test', noteUrl: '/fixture-note', bookUrl: '/fixture-book' };
    const { Archive } = await server.ssrLoadModule('/src/Archive.jsx');
    const archived = renderToStaticMarkup(createElement(Archive, { draft, execution: props.execution }));
    assert.match(archived, /归档完成/);
    assert.match(archived, /复制剩余 1 天指令/);
    assert.match(archived, /1月19日/);
  } finally { await server.close(); }
});

test('ready footer advances to archive; stale inputs still require generation; archived results survive imported photo IDs', async () => {
  const server = await createServer(ssrOptions);
  try {
    const { ReviewActions } = await server.ssrLoadModule('/src/ReviewActions.jsx');
    const { Archive } = await server.ssrLoadModule('/src/Archive.jsx');
    const draft = { activeDate: '2026-10-02', days: { '2026-10-02': [{ id: 'event', text: 'test', photos: [] }] } };
    const job = { id: 'test', date: draft.activeDate, inputKey: dayInputKey(draft, draft.activeDate), status: 'ready', posterUrl: '/poster.png', characters: [] };
    const execution = { jobs: [job], session: { skillAvailable: true } };
    const props = { draft, execution, preview: { dayCount: 1, days: [{ date: draft.activeDate }] }, onArchived() {} };
    assert.match(renderToStaticMarkup(createElement(ReviewActions, props)), /确认并归档/);
    job.characters = [{ id: 'cat', name: 'Cat', requiresApproval: true }];
    assert.match(renderToStaticMarkup(createElement(ReviewActions, props)), /disabled=""/);
    draft.days[draft.activeDate][0].text = 'edited';
    assert.doesNotMatch(renderToStaticMarkup(createElement(ReviewActions, props)), /确认并归档/);
    assert.match(renderToStaticMarkup(createElement(ReviewActions, props)), /生成 1 天海报预览/);
    assert.doesNotMatch(renderToStaticMarkup(createElement(Archive, { draft, execution })), /归档完成/);
    job.status = 'archived'; job.archive = { mode: 'local-test', noteUrl: '/note', bookUrl: '/book' };
    assert.match(renderToStaticMarkup(createElement(Archive, { draft, execution })), /归档完成/);
  } finally { await server.close(); }
});

test('failed current preview retains visible feedback and a retry action; edited inputs discard stale failure', async () => {
  const server = await createServer(ssrOptions);
  try {
    const { ReviewActions } = await server.ssrLoadModule('/src/ReviewActions.jsx');
    const draft = { activeDate: '2026-10-03', days: { '2026-10-03': [{ id: 'event', text: 'test', photos: [] }] } };
    const job = { id: 'failed', date: draft.activeDate, inputKey: dayInputKey(draft, draft.activeDate), status: 'failed', failureKind: 'quality', characters: [] };
    const props = { draft, execution: { jobs: [job], session: { skillAvailable: true } }, preview: { dayCount: 1, days: [{ date: draft.activeDate }] } };
    let markup = renderToStaticMarkup(createElement(ReviewActions, props));
    assert.match(markup, /预览未通过检查，草稿已保留/);
    assert.match(markup, />继续生成</);
    assert.doesNotMatch(markup, /确认并归档|生成 1 天海报预览/);
    job.status = 'running'; job.phase = 'correcting';
    markup = renderToStaticMarkup(createElement(ReviewActions, props));
    assert.match(markup, /正在修正插画/); assert.match(markup, /生成预览/); assert.match(markup, /aria-disabled="true"/);
    assert.match(markup, /第 2 步，共 4 步/);
    assert.match(markup, /role="tooltip" class="generation-tooltip"/);
    assert.doesNotMatch(markup, /class="generation-status"| disabled=""/);
    job.status = 'failed'; draft.days[draft.activeDate][0].text = 'edited';
    markup = renderToStaticMarkup(createElement(ReviewActions, props));
    assert.doesNotMatch(markup, /预览未通过检查/); assert.match(markup, /生成 1 天海报预览/);
  } finally { await server.close(); }
});

test('a disconnected review keeps the diary visible and replaces the disabled generation action with reconnect', async () => {
  const server = await createServer(ssrOptions);
  try {
    const { ReviewActions } = await server.ssrLoadModule('/src/ReviewActions.jsx');
    const { Review } = await server.ssrLoadModule('/src/Review.jsx');
    const draft = { activeDate: '2026-10-05', days: { '2026-10-05': [{ id: 'event', text: 'Original diary text', photos: [] }] } };
    const execution = { jobs: [], session: null, loading: false, connectionError: '工作台连接中断；文字和图片已保留。' };
    const props = { draft, execution, preview: { dayCount: 1, days: [{ date: draft.activeDate }] } };
    const footer = renderToStaticMarkup(createElement(ReviewActions, props));
    assert.match(footer, />重新连接</);
    assert.doesNotMatch(footer, /disabled=""|生成 1 天海报预览/);
    const review = renderToStaticMarkup(createElement(Review, props));
    assert.match(review, /文字和图片已保留/);
    assert.match(review, /Original diary text/);
    assert.doesNotMatch(review, /暂时无法完成操作/);
    execution.session = { skillAvailable: true };
    const recovered = renderToStaticMarkup(createElement(ReviewActions, props));
    assert.match(recovered, /生成 1 天海报预览/);
    assert.doesNotMatch(recovered, /disabled=""|重新连接/);
  } finally { await server.close(); }
});
