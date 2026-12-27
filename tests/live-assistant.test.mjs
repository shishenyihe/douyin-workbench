import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLiveRoomKey,
  liveInfoStore,
  shouldFilterLiveMessage,
  sortLiveFollowEntries,
} from '../src/modules/live-assistant.js';
import { DEFAULT_SETTINGS, gmStore } from '../src/core/storage.js';

test('extractLiveRoomKey parses live URLs and raw room IDs', () => {
  assert.equal(extractLiveRoomKey('https://live.douyin.com/123456789?enter_from=follow'), '123456789');
  assert.equal(extractLiveRoomKey('888999000'), '888999000');
  assert.equal(extractLiveRoomKey('https://live.douyin.com/follow'), '');
});

test('sortLiveFollowEntries orders Tier1 > Tier2 > LuckyBag > RedPacket > Normal', () => {
  const entries = [
    { key: 'normal1', index: 0, hasLuckyBag: false, hasRedPacket: false },
    { key: 'red1', index: 1, hasLuckyBag: false, hasRedPacket: true },
    { key: 'bag1', index: 2, hasLuckyBag: true, hasRedPacket: false },
    { key: 'p2_plain', index: 3, hasLuckyBag: false, hasRedPacket: false },
    { key: 'p2_bag', index: 4, hasLuckyBag: true, hasRedPacket: false },
    { key: 'p1_plain', index: 5, hasLuckyBag: false, hasRedPacket: false },
    { key: 'p1_bag', index: 6, hasLuckyBag: true, hasRedPacket: false },
  ];
  const pins = {
    tier1: ['p1_plain', 'p1_bag'],
    tier2: ['p2_plain', 'p2_bag'],
  };
  const sorted = sortLiveFollowEntries(entries, pins).map((e) => e.key);
  assert.deepEqual(sorted, ['p1_bag', 'p1_plain', 'p2_bag', 'p2_plain', 'bag1', 'red1', 'normal1']);
});

test('liveInfoStore tracks former realname and imports/exports URL|nickname lines', () => {
  gmStore._resetMemoryForTests();
  liveInfoStore.upsert('room100', { realname: '旧名字', lastlive: 1000 });
  liveInfoStore.upsert('room100', { realname: '新名字', nickname: '我的备注' });
  const rec = liveInfoStore.get('room100');
  assert.equal(rec.realname, '新名字');
  assert.equal(rec.realname2, '旧名字');
  assert.equal(rec.nickname, '我的备注');

  const exported = liveInfoStore.exportRemarksText();
  assert.equal(exported, 'https://live.douyin.com/room100|我的备注');

  const count = liveInfoStore.importRemarksText('https://live.douyin.com/room200|测试主播\ninvalid line');
  assert.equal(count, 1);
  assert.equal(liveInfoStore.get('room200')?.nickname, '测试主播');
});

test('shouldFilterLiveMessage filters gifts, lucky bags, and custom regexes', () => {
  const s = {
    ...DEFAULT_SETTINGS,
    liveMessageFilterEnable: true,
    liveMessageFilterGift: true,
    liveMessageFilterLuckyBag: true,
    liveMessageCustomRules: '刷屏词\n^666+$',
  };
  assert.equal(shouldFilterLiveMessage({ method: 'WebcastGiftMessage', content: '送出了玫瑰' }, s), true);
  assert.equal(shouldFilterLiveMessage({ content: '我参与了福袋口令' }, s), true);
  assert.equal(shouldFilterLiveMessage({ content: '66666' }, s), true);
  assert.equal(shouldFilterLiveMessage({ content: '主播今天唱得真好听' }, s), false);
});
