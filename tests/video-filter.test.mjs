import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAwemeAgainstRules,
  detectFeedScope,
  evaluateNumericCondition,
  filterAwemeList,
} from '../src/modules/video-filter.js';
import { DEFAULT_SETTINGS } from '../src/core/storage.js';

const sampleVideo = {
  aweme_id: '7300001',
  desc: '教你拍出电影感大片 #摄影 #教程',
  create_time: 1700000000,
  text_extra: [{ hashtag_name: '摄影' }, { hashtag_name: '教程' }],
  author: { uid: 'u1', sec_uid: 's1', nickname: '阿明摄影', follower_count: 50000 },
  statistics: { digg_count: 1200, comment_count: 88, collect_count: 340, share_count: 20 },
  video: { duration: 45000, width: 1080, height: 1920 },
};

const sampleAd = {
  ...sampleVideo,
  aweme_id: '7300002',
  desc: '限时特惠点击下方链接',
  is_ads: true,
  statistics: { digg_count: 50 },
};

test('detectFeedScope maps Douyin API endpoints accurately', () => {
  assert.equal(detectFeedScope('https://www.douyin.com/aweme/v1/web/tab/feed/?count=10'), 'xhr-tab');
  assert.equal(detectFeedScope('https://www.douyin.com/aweme/v1/web/general/search/single/'), 'xhr-search');
  assert.equal(detectFeedScope('https://www.douyin.com/aweme/v1/web/aweme/post/'), 'xhr-userHome');
  assert.equal(detectFeedScope('https://www.douyin.com/aweme/v1/web/comment/list/'), null);
});

test('evaluateNumericCondition supports comparison operators', () => {
  assert.equal(evaluateNumericCondition(500, '<1000'), true);
  assert.equal(evaluateNumericCondition(1000, '>=1000'), true);
  assert.equal(evaluateNumericCondition(999, '>=1000'), false);
  assert.equal(evaluateNumericCondition(42, '=42'), true);
});

test('checkAwemeAgainstRules applies quick toggles and custom rules with scopes', () => {
  const settings = { ...DEFAULT_SETTINGS, videoFilterEnable: true, videoFilterBlockAds: true };
  assert.equal(checkAwemeAgainstRules(sampleAd, { settings, rules: [], scope: 'xhr-tab' }).matched, true);
  assert.equal(checkAwemeAgainstRules(sampleVideo, { settings, rules: [], scope: 'xhr-tab' }).matched, false);

  const customRules = [
    {
      id: 'r1',
      name: '屏蔽摄影话题',
      enable: true,
      scopes: ['xhr-tab'],
      field: 'tags',
      value: '摄影',
      flags: 'i',
      mode: 'match',
    },
  ];
  assert.equal(checkAwemeAgainstRules(sampleVideo, { settings, rules: customRules, scope: 'xhr-tab' }).matched, true);
  assert.equal(checkAwemeAgainstRules(sampleVideo, { settings, rules: customRules, scope: 'xhr-search' }).matched, false);
});

test('filterAwemeList supports normal and inverse debug mode', () => {
  const settings = { ...DEFAULT_SETTINGS, videoFilterEnable: true, videoFilterBlockAds: true };
  const normal = filterAwemeList([sampleVideo, sampleAd], { settings, rules: [], scope: 'xhr-tab' });
  assert.equal(normal.kept.length, 1);
  assert.equal(normal.kept[0].aweme_id, '7300001');
  assert.equal(normal.removed.length, 1);

  const inverse = filterAwemeList([sampleVideo, sampleAd], {
    settings: { ...settings, videoFilterOnlyShowMatched: true },
    rules: [],
    scope: 'xhr-tab',
  });
  assert.equal(inverse.kept.length, 1);
  assert.equal(inverse.kept[0].aweme_id, '7300002');

  // When master toggle is disabled, even inverse mode must keep all items
  const disabledInverse = filterAwemeList([sampleVideo, sampleAd], {
    settings: { ...settings, videoFilterEnable: false, videoFilterOnlyShowMatched: true },
    rules: [],
    scope: 'xhr-tab',
  });
  assert.equal(disabledInverse.kept.length, 2);
  assert.equal(disabledInverse.removed.length, 0);
});
