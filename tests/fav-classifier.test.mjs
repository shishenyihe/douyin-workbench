import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyGroupingPlan,
  buildAiCompactExportJSON,
  buildAutoRuleGroupingPlan,
  buildDouyinAiGroupingPrompt,
  buildGroupingRetryPlan,
  favAiPendingStore,
  parseAndValidateGroupingPlan,
  prepareGroupingExecution,
} from '../src/modules/fav-classifier.js';
import { gmStore } from '../src/core/storage.js';
import { dyFetchJson } from '../src/core/http.js';
import { createCollectFolder, moveVideosBetweenFolders, fetchCollectFolders, fetchCollectFolderVideos } from '../src/modules/fav-api.js';
import { UNGROUPED_FAV_FOLDER_ID } from '../src/modules/fav-snapshot.js';

const mockItems = [
  { awemeId: '101', desc: '风景摄影技巧', author: { nickname: '摄影师' }, tags: ['摄影'], isPicture: false },
  { awemeId: '102', desc: '夜景人像布光', author: { nickname: '摄影师' }, tags: ['摄影', '人像'], isPicture: false },
  { awemeId: '103', desc: '家常红烧肉做法', author: { nickname: '厨神' }, tags: ['美食'], isPicture: false },
  { awemeId: '104', desc: '旅行图文攻略', author: { nickname: '旅人' }, tags: ['旅行'], isPicture: true },
];

const existingFolders = [{ id: 'f_photo', title: '摄影精选' }];

test('buildDouyinAiGroupingPrompt includes existing folder names and item metadata', () => {
  const prompt = buildDouyinAiGroupingPrompt(mockItems, { existingFolders });
  assert.ok(prompt.includes('摄影精选'));
  assert.ok(prompt.includes('101 | 摄影师 | 风景摄影技巧 | #摄影'));
});

test('parseAndValidateGroupingPlan parses fenced v2 JSON, deduplicates IDs, and warns unknown IDs', () => {
  const raw = '```json\n{"version":2,"mode":"move","groups":[{"name":"摄影精选","awemeIds":["101","102","999"]},{"name":"美食","awemeIds":["102","103"]}]}\n```';
  const plan = parseAndValidateGroupingPlan(raw, mockItems);
  assert.equal(plan.groups.length, 2);
  assert.deepEqual(plan.groups[0].awemeIds, ['101', '102']);
  assert.deepEqual(plan.groups[1].awemeIds, ['103']);
  assert.equal(plan.totalItems, 3);
  assert.equal(plan.warnings.length, 2);
});

test('prepareGroupingExecution identifies folders to create vs reuse', () => {
  const plan = parseAndValidateGroupingPlan(
    { groups: [{ name: '摄影精选', awemeIds: ['101'] }, { name: '美食菜谱', awemeIds: ['103'] }] },
    mockItems,
  );
  const prep = prepareGroupingExecution(plan, existingFolders);
  assert.deepEqual(prep.foldersToCreate, ['美食菜谱']);
  assert.equal(prep.tasks[0].existingFolderId, 'f_photo');
  assert.equal(prep.tasks[1].willCreate, true);
});

test('applyGroupingPlan creates missing folders, moves items, and persists failures for retry', async () => {
  gmStore._resetMemoryForTests();
  const plan = parseAndValidateGroupingPlan(
    { groups: [{ name: '摄影精选', awemeIds: ['101'] }, { name: '美食菜谱', awemeIds: ['103'] }] },
    mockItems,
  );

  const moved = [];
  const res = await applyGroupingPlan({
    plan,
    existingFolders,
    delayMs: 1,
    ops: {
      createCollectFolder: async (name) => ({ id: `new_${name}`, title: name }),
      moveVideosBetweenFolders: async ({ awemeIds, toFolderId }) => {
        if (toFolderId === 'new_美食菜谱') throw new Error('限流');
        moved.push({ awemeIds, toFolderId });
      },
    },
  });

  assert.equal(res.succeeded, 1);
  assert.equal(res.failures.length, 1);
  assert.equal(res.createdFolders.length, 1);
  assert.deepEqual(moved[0], { awemeIds: ['101'], toFolderId: 'f_photo' });

  const pending = favAiPendingStore.get();
  assert.equal(pending.failures.length, 1);
  const retryPlan = buildGroupingRetryPlan(pending);
  assert.equal(retryPlan.groups[0].name, '美食菜谱');
  assert.deepEqual(retryPlan.groups[0].awemeIds, ['103']);
});

test('buildAutoRuleGroupingPlan clusters by hashtag (case-insensitive, filtering campaign tags) and media_type', () => {
  const withCampaign = [
    ...mockItems,
    { awemeId: '105', desc: 'MMD 演示', author: { nickname: '作者' }, tags: ['绝区零创作激励计划', 'mmd'], isPicture: false },
    { awemeId: '106', desc: 'MMD 角色', author: { nickname: '作者' }, tags: ['MMD'], isPicture: false },
  ];
  const byTag = buildAutoRuleGroupingPlan(withCampaign, { strategy: 'hashtag', minGroupSize: 2 });
  assert.equal(byTag.groups.find((g) => g.name === '摄影')?.awemeIds.length, 2);
  assert.equal(byTag.groups.find((g) => g.name === 'MMD')?.awemeIds.length, 2);
  assert.equal(byTag.groups.find((g) => g.name === '其他待整理')?.awemeIds.length, 2);

  const byType = buildAutoRuleGroupingPlan(mockItems, { strategy: 'media_type', minGroupSize: 1 });
  assert.equal(byType.groups.find((g) => g.name === '短视频')?.awemeIds.length, 3);
  assert.equal(byType.groups.find((g) => g.name === '图文笔记')?.awemeIds.length, 1);

  const compact = JSON.parse(buildAiCompactExportJSON(mockItems, { existingFolders }));
  assert.equal(compact.total, 4);
  assert.equal(compact.items[0].id, '101');
  assert.deepEqual(compact.existingFolders, ['摄影精选']);
});

test('dyFetchJson prefers page XMLHttpRequest and throws on non-zero status_code', async () => {
  const calls = [];
  const prevXhr = globalThis.XMLHttpRequest;
  class MockXHR {
    open(method, url) {
      this._method = method;
      this._url = url;
    }
    setRequestHeader() {}
    send() {
      calls.push({ method: this._method, url: this._url });
      this.status = 200;
      this.responseText = this._url.includes('fail=1')
        ? JSON.stringify({ status_code: 2154, status_msg: '操作频繁' })
        : JSON.stringify({ status_code: 0, collects_id_str: '999' });
      queueMicrotask(() => this.onload?.());
    }
  }
  globalThis.XMLHttpRequest = MockXHR;
  try {
    const ok = await dyFetchJson('https://www.douyin.com/aweme/v1/web/collects/edit/?action=1', { method: 'POST', body: '' });
    assert.equal(ok.collects_id_str, '999');
    await assert.rejects(
      () => dyFetchJson('https://www.douyin.com/aweme/v1/web/collects/edit/?fail=1', { method: 'POST', body: '' }),
      /操作频繁/,
    );
    assert.equal(calls.length, 2);
  } finally {
    delete globalThis.__INITIAL_STATE__;
    globalThis.XMLHttpRequest = prevXhr;
  }
});

test('createCollectFolder and moveVideosBetweenFolders match Douyin collects/maintain and video/move APIs', async () => {
  const urls = [];
  const prevXhr = globalThis.XMLHttpRequest;
  class MockXHR {
    open(method, url) {
      this._url = url;
    }
    setRequestHeader() {}
    send() {
      urls.push(new URL(this._url));
      this.status = 200;
      this.responseText = JSON.stringify({ status_code: 0, collects_id_str: 'f_mmd', has_more: 0,
        collects_list: [{collects_id_str:'f_old'}],
        aweme_list: ['101','102','103','104'].map(aweme_id => ({aweme_id})),
      });
      queueMicrotask(() => this.onload?.());
    }
  }
  globalThis.XMLHttpRequest = MockXHR;
  try {
    globalThis.__INITIAL_STATE__ = { loginUser: { uid: '111' } };
    await fetchCollectFolders();
    await fetchCollectFolderVideos('f_old');
    urls.length = 0;
    const created = await createCollectFolder('MMD');
    assert.equal(created.id, 'f_mmd');
    assert.equal(urls[0].pathname, '/aweme/v1/web/collects/maintain/');
    assert.equal(urls[0].searchParams.get('action'), '1');
    assert.equal(urls[0].searchParams.get('collects_name'), 'MMD');
    assert.equal(urls[0].searchParams.get('secret'), '0');
    assert.equal(urls[0].searchParams.get('version_code'), '230000');

    await moveVideosBetweenFolders({ awemeIds: ['101', '102'], fromFolderId: null, toFolderId: 'f_mmd', mode: 'move' });
    await moveVideosBetweenFolders({ awemeIds: ['103'], fromFolderId: 'f_old', toFolderId: 'f_mmd', mode: 'move' });
    await moveVideosBetweenFolders({ awemeIds: ['104'], fromFolderId: UNGROUPED_FAV_FOLDER_ID, toFolderId: 'f_mmd', mode: 'move' });

    assert.equal(urls[1].pathname, '/aweme/v1/web/collects/video/move/');
    assert.equal(urls[1].searchParams.get('action'), '1');
    assert.equal(urls[1].searchParams.get('item_type'), '2');
    assert.equal(urls[1].searchParams.get('from_collects_id'), null);
    assert.equal(urls[1].searchParams.get('to_collects_id'), 'f_mmd');
    assert.deepEqual(urls[1].searchParams.getAll('item_ids'), ['101', '102']);

    assert.equal(urls[2].searchParams.get('action'), '3');
    assert.equal(urls[2].searchParams.get('from_collects_id'), 'f_old');
    assert.equal(urls[2].searchParams.get('to_collects_id'), 'f_mmd');
    assert.deepEqual(urls[2].searchParams.getAll('item_ids'), ['103']);

    // Virtual __ungrouped__ source must be treated as action=1 without from_collects_id
    assert.equal(urls[3].searchParams.get('action'), '1');
    assert.equal(urls[3].searchParams.get('from_collects_id'), null);
    assert.equal(urls[3].searchParams.get('to_collects_id'), 'f_mmd');
  } finally {
    delete globalThis.__INITIAL_STATE__;
    globalThis.XMLHttpRequest = prevXhr;
  }
});

test('parseAndValidateGroupingPlan merges duplicate group names after truncation', () => {
  const plan = parseAndValidateGroupingPlan(
    {
      groups: [
        { name: '摄影教程', awemeIds: ['101'] },
        { name: '摄影教程', awemeIds: ['102'] },
      ],
    },
    mockItems,
  );
  assert.equal(plan.groups.length, 1);
  assert.deepEqual(plan.groups[0].awemeIds, ['101', '102']);
  assert.equal(plan.totalItems, 2);
});
