import test from 'node:test';
import assert from 'node:assert/strict';
import { gmStore, settingsStore } from '../src/core/storage.js';
import {
  classifyColorSparkState,
  cleanExtractedNickname,
  detectSparkInConversationEl,
  extractConversationMetaFromFiberProps,
  extractNicknameFromConversationEl,
  extractSparkInfoFromObject,
  getLocalDateKey,
  getSparkTargetKeys,
  hasRecordedSparkSentToday,
  hasSelfMessageTodayInEntries,
  isSelfMessageCandidate,
  matchesSparkRuleList,
  parseSparkUserIds,
  readTodaySentSparkKeys,
  recordTodaySentSparkKey,
  resetSparkLastRun,
} from '../src/modules/chat-spark.js';

function createMockEl(tag, { attrs = {}, text = '', rect = null, children = [] } = {}) {
  const el = {
    tagName: tag.toUpperCase(),
    className: attrs.class || '',
    children: [],
    parentElement: null,
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 ? this.parentElement.children[idx + 1] || null : null;
    },
    get textContent() {
      if (this.children.length === 0) return text;
      return text + this.children.map((c) => c.textContent).join('');
    },
    getAttribute(name) {
      return name in attrs ? attrs[name] : null;
    },
    getBoundingClientRect() {
      return rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    },
    querySelectorAll(selector) {
      const wantTags = selector
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const out = [];
      const visit = (node) => {
        for (const child of node.children) {
          if (wantTags.includes('*') || wantTags.includes(child.tagName.toLowerCase())) {
            out.push(child);
          }
          visit(child);
        }
      };
      visit(this);
      return out;
    },
  };
  for (const child of children) {
    child.parentElement = el;
    el.children.push(child);
  }
  return el;
}

test('parseSparkUserIds supports newlines/commas and preserves spaces inside nicknames', () => {
  const parsed = parseSparkUserIds('奶油芝士派大星\n心医林霖 (号外版)， 123456; sec_uid_abc');
  assert.deepEqual(parsed, ['奶油芝士派大星', '心医林霖 (号外版)', '123456', 'sec_uid_abc']);
});

test('matchesSparkRuleList matches by uid, secUid, conversationId, or nickname', () => {
  const target = {
    conversationId: '0:1:100:200',
    uid: '888888',
    secUid: 'MS4wLjABAAAA_test',
    nickname: '奶油芝士派大星',
  };
  assert.equal(matchesSparkRuleList(target, ['888888']), true);
  assert.equal(matchesSparkRuleList(target, ['ms4wljabaaaa_test']), true);
  assert.equal(matchesSparkRuleList(target, ['派大星']), true);
  assert.equal(matchesSparkRuleList(target, ['猫猫我们肘']), false);
});

test('extractSparkInfoFromObject parses Fiber bizExt JSON and nested streak metadata', () => {
  const litConv = {
    conversationId: 'c1',
    otherUser: { uid: '101', nickname: '拒绝' },
    bizExt: {
      'a:consecutive_chat': JSON.stringify({ days: 40, isLit: true }),
    },
  };
  const litMeta = extractConversationMetaFromFiberProps({ conversation: litConv });
  assert.equal(litMeta.nickname, '拒绝');
  assert.equal(litMeta.spark.hasSpark, true);
  assert.equal(litMeta.spark.days, 40);
  assert.equal(litMeta.spark.state, 'lit');

  const unlitInfo = extractSparkInfoFromObject({
    coreInfo: { ext: { 'a:s_streak_info': '{"streak_days":115,"is_gray":true}' } },
  });
  assert.equal(unlitInfo.hasSpark, true);
  assert.equal(unlitInfo.days, 115);
  assert.equal(unlitInfo.state, 'unlit');

  const normalInfo = extractSparkInfoFromObject({
    conversationId: 'c2',
    otherUser: { uid: '202', nickname: '中二少年白嫖君' },
    lastMessage: { text: '你好' },
  });
  assert.equal(normalInfo.hasSpark, false);
});

test('detectSparkInConversationEl detects lit & unlit spark badges without false positives', () => {
  // 1. Lit orange spark with hashed CSS class names (svg + sibling number inside header row)
  const litRow = createMockEl('div', {
    rect: { left: 900, top: 200, right: 1200, bottom: 268, width: 300, height: 68 },
    children: [
      createMockEl('img', {
        attrs: { class: 'avatar_abc' },
        rect: { left: 912, top: 212, right: 956, bottom: 256, width: 44, height: 44 },
      }),
      createMockEl('div', {
        attrs: { class: 'header_xyz' },
        rect: { left: 966, top: 210, right: 1188, bottom: 232, width: 222, height: 22 },
        children: [
          createMockEl('span', { text: '拒绝' }),
          createMockEl('span', {
            attrs: { class: 'badge_99a' },
            children: [
              createMockEl('svg', {
                rect: { left: 1005, top: 213, right: 1021, bottom: 229, width: 16, height: 16 },
                children: [createMockEl('path', { attrs: { fill: '#ff6a00' } })],
              }),
              createMockEl('span', { text: '40' }),
            ],
          }),
          createMockEl('span', { text: '26分钟前' }),
        ],
      }),
    ],
  });
  const litRes = detectSparkInConversationEl(litRow);
  assert.equal(litRes.hasSpark, true);
  assert.equal(litRes.days, 40);
  assert.equal(litRes.state, 'lit');

  // 2. Unlit gray spark (svg + number with gray fill)
  const unlitRow = createMockEl('div', {
    rect: { left: 900, top: 340, right: 1200, bottom: 408, width: 300, height: 68 },
    children: [
      createMockEl('img', {
        attrs: { class: 'avatar_abc' },
        rect: { left: 912, top: 352, right: 956, bottom: 396, width: 44, height: 44 },
      }),
      createMockEl('div', {
        children: [
          createMockEl('span', { text: '奶油芝士派大星' }),
          createMockEl('span', {
            children: [
              createMockEl('svg', {
                rect: { left: 1055, top: 354, right: 1071, bottom: 370, width: 16, height: 16 },
                children: [createMockEl('path', { attrs: { fill: '#8e9299' } })],
              }),
              createMockEl('span', { text: '115' }),
            ],
          }),
        ],
      }),
    ],
  });
  const unlitRes = detectSparkInConversationEl(unlitRow);
  assert.equal(unlitRes.hasSpark, true);
  assert.equal(unlitRes.days, 115);
  assert.equal(unlitRes.state, 'unlit');

  // 3. Normal non-spark friend (avatar + name + timestamp + mute icon in bottom row)
  const plainRow = createMockEl('div', {
    rect: { left: 900, top: 410, right: 1200, bottom: 478, width: 300, height: 68 },
    children: [
      createMockEl('img', {
        attrs: { class: 'avatar_abc' },
        rect: { left: 912, top: 422, right: 956, bottom: 466, width: 44, height: 44 },
      }),
      createMockEl('div', {
        children: [
          createMockEl('span', { text: '中二少年白嫖君' }),
          createMockEl('span', { text: '昨天 12:18' }),
        ],
      }),
      createMockEl('div', {
        children: [
          createMockEl('span', { text: '[比心]' }),
          createMockEl('svg', {
            attrs: { class: 'mute-icon' },
            rect: { left: 1165, top: 452, right: 1179, bottom: 466, width: 14, height: 14 },
          }),
        ],
      }),
    ],
  });
  const plainRes = detectSparkInConversationEl(plainRow);
  assert.equal(plainRes.hasSpark, false);
});

test('classifyColorSparkState distinguishes warm lit flame colors from neutral gray', () => {
  assert.equal(classifyColorSparkState('#ff6a00'), 'lit');
  assert.equal(classifyColorSparkState('rgb(254, 88, 34)'), 'lit');
  assert.equal(classifyColorSparkState('#8e9299'), 'unlit');
  assert.equal(classifyColorSparkState('rgb(140, 140, 145)'), 'unlit');
});

test('isSelfMessageCandidate accurately separates own messages from peer messages', () => {
  // Peer sent [比心] today -> must return false so we do NOT skip sending spark
  assert.equal(isSelfMessageCandidate({ fiberMsg: { isSelf: false, text: '[比心]' } }), false);
  assert.equal(isSelfMessageCandidate({ fiberMsg: { sender: 'peer_1' }, selfUid: 'me_99' }), false);
  assert.equal(isSelfMessageCandidate({ className: 'chat-msg-other', bubbleCenterX: 180, containerCenterX: 300 }), false);

  // Own message sent today -> must return true so we skip
  assert.equal(isSelfMessageCandidate({ fiberMsg: { isFromMe: true } }), true);
  assert.equal(isSelfMessageCandidate({ fiberMsg: { senderId: 'me_99' }, selfUid: 'me_99' }), true);
  assert.equal(isSelfMessageCandidate({ className: 'chat-msg-self' }), true);
  assert.equal(isSelfMessageCandidate({ bubbleCenterX: 410, containerCenterX: 300 }), true);
});

test('daily sent spark cache persists same-day keys, expires next day, and resets cleanly', () => {
  gmStore._resetMemoryForTests();
  const day1 = new Date(2026, 11, 16, 9, 0, 0).getTime();
  const day2 = new Date(2026, 11, 17, 9, 0, 0).getTime();

  const target = { conversationId: 'conv_115', uid: 'u_115', nickname: '奶油芝士派大星' };
  assert.equal(getLocalDateKey(day1), '2026-12-16');
  assert.equal(hasRecordedSparkSentToday(target, day1), false);

  recordTodaySentSparkKey(getSparkTargetKeys(target), day1);
  assert.equal(hasRecordedSparkSentToday(target, day1), true);
  assert.equal(hasRecordedSparkSentToday({ nickname: '奶油芝士派大星' }, day1), true);
  assert.equal(hasRecordedSparkSentToday(target, day2), false);
  assert.equal(readTodaySentSparkKeys(day2).size, 0);

  settingsStore.set('chatAutoSparkLastRun', day1);
  resetSparkLastRun();
  assert.equal(settingsStore.get('chatAutoSparkLastRun'), 0);
  assert.equal(hasRecordedSparkSentToday(target, day1), false);
});

test('cleanExtractedNickname strips trailing spark days and timestamps without truncating real names', () => {
  assert.equal(cleanExtractedNickname('拒绝 40 09:15', 40), '拒绝');
  assert.equal(cleanExtractedNickname('星河河河儿 42 16分钟前', 42), '星河河河儿');
  assert.equal(cleanExtractedNickname('奶油芝士派大星 116 昨天 13:16', 116), '奶油芝士派大星');
  assert.equal(cleanExtractedNickname('猫猫123', 40), '猫猫123');
});

test('detectSparkInConversationEl handles wrapped icon containers and day suffixes', () => {
  const wrappedRow = createMockEl('div', {
    rect: { left: 900, top: 200, right: 1200, bottom: 268, width: 300, height: 68 },
    children: [
      createMockEl('img', {
        attrs: { class: 'avatar_abc' },
        rect: { left: 912, top: 212, right: 956, bottom: 256, width: 44, height: 44 },
      }),
      createMockEl('div', {
        attrs: { class: 'title_row' },
        children: [
          createMockEl('span', { text: '拒绝' }),
          createMockEl('span', {
            children: [
              createMockEl('span', {
                children: [
                  createMockEl('svg', {
                    rect: { left: 1005, top: 213, right: 1021, bottom: 229, width: 16, height: 16 },
                    children: [createMockEl('path', { attrs: { fill: '#8e9299' } })],
                  }),
                ],
              }),
              createMockEl('span', { text: '40天' }),
            ],
          }),
          createMockEl('span', { text: '09:15' }),
        ],
      }),
    ],
  });

  const res = detectSparkInConversationEl(wrappedRow);
  assert.equal(res.hasSpark, true);
  assert.equal(res.days, 40);
  assert.equal(res.state, 'unlit');
  assert.equal(extractNicknameFromConversationEl(wrappedRow, 40), '拒绝');
});

test('hasSelfMessageTodayInEntries evaluates chronological date dividers and Fiber timestamps accurately', () => {
  const now = new Date(2026, 11, 17, 10, 30, 0).getTime();
  const yesterdayTs = new Date(2026, 11, 16, 18, 0, 0).getTime();
  const todayTs = new Date(2026, 11, 17, 9, 15, 0).getTime();

  // Yesterday self message + today peer message -> should NOT skip
  assert.equal(
    hasSelfMessageTodayInEntries(
      [
        { firstLine: '昨天 18:14', isSelf: null },
        { firstLine: '续火花', isSelf: true },
        { firstLine: '09:15', isSelf: null },
        { firstLine: '分享[视频]', isSelf: false },
      ],
      now,
    ),
    false,
  );

  // Today divider above today's self message -> SHOULD skip
  assert.equal(
    hasSelfMessageTodayInEntries(
      [
        { firstLine: '昨天 18:14', isSelf: null },
        { firstLine: '09:15', isSelf: null },
        { firstLine: '分享[视频]', isSelf: false },
        { firstLine: '早安', isSelf: true },
      ],
      now,
    ),
    true,
  );

  // Fiber timestamps override divider heuristics
  assert.equal(
    hasSelfMessageTodayInEntries(
      [
        { fiberTs: yesterdayTs, isSelf: true },
        { fiberTs: todayTs, isSelf: false },
      ],
      now,
    ),
    false,
  );
  assert.equal(
    hasSelfMessageTodayInEntries(
      [
        { fiberTs: yesterdayTs, isSelf: false },
        { fiberTs: todayTs, isSelf: true },
      ],
      now,
    ),
    true,
  );
});
