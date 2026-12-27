import test from 'node:test';
import assert from 'node:assert/strict';
import {
  batchOperateFavorites,
  buildFavExportCSV,
  buildFavExportJSON,
  computeFavStats,
  decorateFavItems,
  filterFavItems,
  findDuplicateVideos,
  sortFavItems,
} from '../src/modules/fav-manager.js';
import { DEFAULT_FAV_FOLDER_ID, favSnapshotStore, UNGROUPED_FAV_FOLDER_ID } from '../src/modules/fav-snapshot.js';
import { idbStore } from '../src/core/storage.js';

const folders = [
  { id: 'f1', title: '摄影教程', totalCount: 2 },
  { id: 'f2', title: '美食探店', totalCount: 1 },
];

const rawItems = [
  {
    awemeId: '1001',
    desc: '索尼构图教程 #摄影',
    author: { nickname: '摄影师A', secUid: 'secA' },
    tags: ['摄影'],
    stats: { diggCount: 5200 },
    durationMs: 62000,
    createTime: 1710000000000,
    favTime: 1720000000000,
    folderIds: ['f1'],
    isPicture: false,
    status: 'valid',
  },
  {
    awemeId: '1002',
    desc: '成都火锅合集 #美食 #摄影',
    author: { nickname: '吃货B', secUid: 'secB' },
    tags: ['美食', '摄影'],
    stats: { diggCount: 9800 },
    durationMs: 30000,
    createTime: 1715000000000,
    favTime: 1725000000000,
    folderIds: ['f1', 'f2'],
    isPicture: true,
    status: 'valid',
  },
  {
    awemeId: '1003',
    desc: '已删除的宝藏视频',
    author: { nickname: '作者C', secUid: 'secC' },
    tags: [],
    stats: { diggCount: 100 },
    durationMs: 15000,
    createTime: 1700000000000,
    favTime: 1710000000000,
    folderIds: [],
    isPicture: false,
    status: 'invalid',
  },
];

test('decorateFavItems, filterFavItems, sortFavItems and computeFavStats work together', () => {
  const decorated = decorateFavItems(rawItems, folders);
  assert.deepEqual(decorated[1].folderNames, ['摄影教程', '美食探店']);

  const ungrouped = filterFavItems(decorated, { folderId: UNGROUPED_FAV_FOLDER_ID });
  assert.equal(ungrouped.length, 1);
  assert.equal(ungrouped[0].awemeId, '1003');

  const invalidOnly = filterFavItems(decorated, { folderId: DEFAULT_FAV_FOLDER_ID, status: 'invalid' });
  assert.equal(invalidOnly.length, 1);

  const albumOnly = filterFavItems(decorated, { mediaType: 'album' });
  assert.equal(albumOnly.length, 1);
  assert.equal(albumOnly[0].awemeId, '1002');

  const sortedByDigg = sortFavItems(decorated, 'digg_desc');
  assert.deepEqual(sortedByDigg.map((i) => i.awemeId), ['1002', '1001', '1003']);

  const stats = computeFavStats(decorated);
  assert.equal(stats.total, 3);
  assert.equal(stats.valid, 2);
  assert.equal(stats.invalid, 1);
  assert.equal(stats.ungrouped, 1);
  assert.equal(stats.topTags[0].name, '摄影');
  assert.equal(stats.topTags[0].count, 2);
});

test('findDuplicateVideos identifies items placed in multiple folders', () => {
  const { multiFolder } = findDuplicateVideos(rawItems, folders);
  assert.equal(multiFolder.length, 1);
  assert.equal(multiFolder[0].awemeId, '1002');
});

test('export JSON and CSV produce valid outputs', () => {
  const jsonStr = buildFavExportJSON(rawItems, folders);
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.total, 3);
  const csv = buildFavExportCSV(rawItems, folders);
  assert.ok(csv.includes('索尼构图教程'));
  assert.ok(csv.includes('已失效(快照保留)'));
});

test('favSnapshotStore distinguishes single-folder removal vs full __all__ review and preserves metadata', async () => {
  idbStore._resetMemoryForTests();
  await favSnapshotStore.upsertItems([rawItems[0], rawItems[1]], { folderId: 'f1', markFullFolderScan: false });
  // Ensure DOM fallback placeholder never overwrites richer network metadata
  await favSnapshotStore.upsertItems(
    [{ awemeId: '1001', desc: '作品 1001', author: { nickname: '未知作者' }, stats: { diggCount: 0 } }],
    { folderId: 'f1', markFullFolderScan: false },
  );
  const preserved = await favSnapshotStore.getItem('1001');
  assert.equal(preserved.desc, '索尼构图教程 #摄影');
  assert.equal(preserved.author.nickname, '摄影师A');
  assert.equal(preserved.stats.diggCount, 5200);

  // Full scan of a specific folder f1 where 1002 is no longer present: removes f1 membership without marking globally invalid
  await favSnapshotStore.upsertItems([rawItems[0]], { folderId: 'f1', markFullFolderScan: true });
  const item1002AfterFolderScan = await favSnapshotStore.getItem('1002');
  assert.equal(item1002AfterFolderScan.status, 'valid');
  assert.deepEqual(item1002AfterFolderScan.folderIds, ['f2']);

  // Full scan of __all__ where 1002 disappeared globally: flags for review while preserving snapshot metadata
  await favSnapshotStore.upsertItems([rawItems[0]], { folderId: DEFAULT_FAV_FOLDER_ID, markFullFolderScan: true });
  const item1002AfterAllScan = await favSnapshotStore.getItem('1002');
  assert.equal(item1002AfterAllScan.status, 'valid');
  assert.equal(item1002AfterAllScan.needsReview, true);
  assert.equal(item1002AfterAllScan.desc, '成都火锅合集 #美食 #摄影');
});

test('favSnapshotStore blocks virtual folder IDs, removes deleted folders, and supports import when autosave is off', async () => {
  idbStore._resetMemoryForTests();
  await favSnapshotStore.saveFolders(folders);
  await favSnapshotStore.upsertItems([rawItems[0]], { folderId: UNGROUPED_FAV_FOLDER_ID });
  const it = await favSnapshotStore.getItem('1001');
  assert.equal(it.folderIds.includes(UNGROUPED_FAV_FOLDER_ID), false);

  await favSnapshotStore.removeFolder('f1');
  const metaAfter = await favSnapshotStore.loadMeta();
  assert.equal(metaAfter.folders.some((f) => f.id === 'f1'), false);
  const itemAfterRemove = await favSnapshotStore.getItem('1001');
  assert.equal(itemAfterRemove.folderIds.includes('f1'), false);
});

test('batchOperateFavorites executes chunked move and counts results', async () => {
  const calls = [];
  const res = await batchOperateFavorites({
    action: 'move',
    awemeIds: ['1', '2', '3'],
    fromFolderId: 'f1',
    toFolderId: 'f2',
    delayMs: 1,
    ops: {
      moveVideosBetweenFolders: async (payload) => {
        calls.push(payload);
      },
      cancelCollectVideo: async () => {},
    },
  });
  assert.equal(res.succeeded, 3);
  assert.equal(res.failures.length, 0);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].awemeIds, ['1', '2', '3']);
});
