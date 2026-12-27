import test from 'node:test';
import assert from 'node:assert/strict';
import { gmStore, idbStore, settingsStore } from '../src/core/storage.js';
import { favSnapshotStore as store } from '../src/modules/fav-snapshot.js';
import { fetchCollectFolderVideos, harvestFavCardsFromDom } from '../src/modules/fav-api.js';
import { BatchDownloadQueue } from '../src/modules/batch-download.js';
import { downloadMediaItem } from '../src/modules/downloader.js';
import { awemeCache } from '../src/core/fiber.js';
import { videoFilterRuleStore } from '../src/modules/video-filter.js';

const media = {awemeId:'1234567', desc:'example', author:{nickname:'test'}};
test('作者主页不得遍历普通作品作为收藏', () => {
  globalThis.location = new URL('https://www.douyin.com/user/other');
  globalThis.document = { querySelectorAll(){ throw Error('scanned'); } };
  try { assert.equal(harvestFavCardsFromDom().items.length,0); }
  finally { delete globalThis.document; delete globalThis.location; }
});
for (const [name,payload] of Object.entries({
  stuck:{has_more:1,cursor:0,aweme_list:[{aweme_id:'1234568',desc:'next'}]},
  empty:{has_more:1,cursor:10,aweme_list:[]},
  missing:{has_more:0}, truncated:{aweme_list:[]}, malformed:{has_more:0,aweme_list:[{}]}
})) test('分页异常只允许增补 '+name, async t=>{
  idbStore._resetMemoryForTests();
  await store.upsertItems([media],{folderId:'f1'});
  t.mock.method(globalThis,'fetch',async()=>Response.json({status_code:0,...payload}));
  assert.equal((await fetchCollectFolderVideos('f1')).completed,false);
  assert.deepEqual((await store.getItem(media.awemeId)).folderIds,['f1']);
});
test('导出不携带凭证和消息，导入保留本机下载器',()=>{
  gmStore._resetMemoryForTests();
  settingsStore.patch({chatAutoSparkText:'private',downloaderConfig:{aria2:{token:'secretkey'},bc:{authPass:'secretpass'}}});
  gmStore.set('dyw:download_history',['private']);
  assert.doesNotMatch(JSON.stringify(gmStore.exportAll()),/secretkey|secretpass|private/);
  gmStore.importAll({'dyw:settings':{theme:'light',chatAutoSparkEnable:true}});
  assert.equal(settingsStore.get('chatAutoSparkEnable'),false);
  assert.equal(settingsStore.get('downloaderConfig').aria2.token,'secretkey');
});
test('导入 JS 规则后须单独启用',()=>{
  videoFilterRuleStore.importJSON([{id:'local',mode:'custom_fn',value:'true'}]);
  assert.equal(videoFilterRuleStore.getAll()[0].enable,false);
});
test('图集缺资源可重试，任务可继续，封面与内容分别计数',async()=>{
  const q=new BatchDownloadQueue();
  const album={...media,isPicture:true};
  assert.equal((await downloadMediaItem(album)).ok,false);
  q.addItems([album,{...media,awemeId:'2345678'}]);
  await q.start({concurrency:1});
  assert.equal(q.getSnapshot().counts.failed,2);
  assert.equal(q.getSnapshot('cover').counts.failed,0);
  assert.equal(q.getSnapshot().counts.doneInRun,2);
  q.downloadedIds.add('other');
  q.clearQueue();
  assert.equal(q.getSnapshot().counts.downloaded,0);
  assert.equal(q.getSnapshot().counts.failed,0);
});
test('收藏推送按作品 ID 复用完整媒体',()=>{
  awemeCache.set(media.awemeId,{...media,playApi:'https://example.invalid/a.mp4'});
  const q=new BatchDownloadQueue();
  q.addItems([media]);
  assert.ok(q.items.get(media.awemeId).playApi);
  awemeCache.clear();
});

import { guessExtFromResponse } from '../src/modules/downloader.js';
import { cancelCollectVideo, fetchCollectFolders, renameCollectFolder } from '../src/modules/fav-api.js';
test('MP4 视频保留扩展名，音轨使用 m4a',()=>{
  assert.equal(guessExtFromResponse('', 'video/mp4; codecs=avc1'), 'mp4');
  assert.equal(guessExtFromResponse('', 'video/mp4', 'mp3', 'audio'), 'm4a');
  assert.equal(guessExtFromResponse('', 'audio/mp4'), 'm4a');
});
test('按登录身份隔离收藏夹、同名作品、旧数据和清空操作', async()=>{
  idbStore._resetMemoryForTests();
  await idbStore.put('fav_snapshots',{key:'item:1234567',item:media});
  try {
    globalThis.__INITIAL_STATE__={loginUser:{uid:'111'}};
    await store.mergeFolders([{id:'f1',title:'A'}]);
    await store.upsertItems([media],{folderId:'f1',force:true});
    globalThis.__INITIAL_STATE__.loginUser.uid='222';
    assert.deepEqual((await store.loadMeta()).folders,[]);
    assert.equal(await store.getItem(media.awemeId),null);
    await store.upsertItems([media],{folderId:'f2',force:true});
    await store.clearAll();
    globalThis.__INITIAL_STATE__.loginUser.uid='111';
    assert.deepEqual((await store.getItem(media.awemeId)).folderIds,['f1']);
    assert.equal((await store.exportLegacy()).items.length,1);
  } finally {delete globalThis.__INITIAL_STATE__;}
});
test('主页作者不能充当登录身份，缺少明确成功状态不得改写本地', async t=>{
  globalThis.__INITIAL_STATE__={user:{info:{uid:'123'}}};
  let requests=0;
  t.mock.method(globalThis,'fetch',async url=>{
    requests++;
    return Response.json(url.includes('/collects/list/') ? {status_code:0,collects_list:[{collects_id_str:'f1',collects_name:'旧名'}]} : {});
  });
  try {
    await assert.rejects(cancelCollectVideo('1234567'),/账号/);
    assert.equal(requests,0);
    globalThis.__INITIAL_STATE__.loginUser={uid:'345'};
    await fetchCollectFolders();
    await assert.rejects(renameCollectFolder('f1','新名'),/确认/);
    assert.equal((await store.loadMeta()).folders[0].title,'旧名');
    globalThis.__INITIAL_STATE__.loginUser.uid='346';
    await assert.rejects(renameCollectFolder('f1','新名'),/同步/);
    assert.equal(requests,2);
  } finally {delete globalThis.__INITIAL_STATE__;}
});
test('分页期间切换账号时中止入库',async t=>{
  globalThis.__INITIAL_STATE__={loginUser:{uid:'401'}};
  t.mock.method(globalThis,'fetch',async()=>{
    globalThis.__INITIAL_STATE__.loginUser.uid='402';
    return Response.json({status_code:0,aweme_list:[{aweme_id:'1234567'}],has_more:0});
  });
  try {
    await assert.rejects(fetchCollectFolderVideos('__all__'),/账号/);
    assert.equal((await store.loadAllItems()).length,0);
  } finally {delete globalThis.__INITIAL_STATE__;}
});

import { favAiPendingStore } from '../src/modules/fav-classifier.js';
import { downloadHistoryStore } from '../src/modules/downloader.js';
test('分类失败重试队列跟随登录账号', () => {
  try {
    globalThis.__INITIAL_STATE__={loginUser:{uid:'501'}};
    favAiPendingStore.save({failures:[{awemeId:media.awemeId}]});
    globalThis.__INITIAL_STATE__.loginUser.uid='502';
    assert.equal(favAiPendingStore.get(), null);
    favAiPendingStore.clear();
    globalThis.__INITIAL_STATE__.loginUser.uid='501';
    assert.equal(favAiPendingStore.get().failures.length,1);
  } finally {delete globalThis.__INITIAL_STATE__;}
});
test('历史保留实际下载器，区分提交与下载完成', () => {
  assert.equal(downloadHistoryStore.add(media,{downloader:'aria2'}).downloader,'aria2');
});
