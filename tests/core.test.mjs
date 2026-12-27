import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanShareText } from '../src/core/utils.js';
import { DYW_SETTINGS_KEY, gmStore, idbStore, settingsStore, watchSettingsChange } from '../src/core/storage.js';
import { installNetworkHook, registerRequestHook, registerResponseHook } from '../src/core/network-hook.js';
import { matchesShortcutEvent, parseShortcutString } from '../src/core/hotkey.js';
import { parseDouyinRoute } from '../src/core/router.js';
import { createPauseController, retryOperation } from '../src/core/http.js';
import { BatchDownloadQueue } from '../src/modules/batch-download.js';

test('cleanShareText strips query params from embedded Douyin URLs without truncating surrounding text', () => {
  const shareCopy = '3.89 复制打开抖音，看看这个视频？ https://v.douyin.com/abc123/?utm_source=copy&foo=1#bar 很好看！';
  const cleaned = cleanShareText(shareCopy);
  assert.equal(cleaned, '3.89 复制打开抖音，看看这个视频？ https://v.douyin.com/abc123/ 很好看！');
  assert.equal(cleanShareText('普通文案没有链接?保留'), '普通文案没有链接?保留');
});

test('settingsStore caches reads cleanly and invalidates on patch, reset, and gmStore.importAll', () => {
  gmStore._resetMemoryForTests();
  const events = [];
  const unsub = watchSettingsChange((curr, prev) => events.push({ curr, prev }));
  try {
    assert.equal(settingsStore.get('theme'), 'dark');
    settingsStore.set('theme', 'amoled');
    assert.equal(settingsStore.get('theme'), 'amoled');

    const imported = gmStore.importAll({ [DYW_SETTINGS_KEY]: { theme: 'light', videoFilterMinLikes: 500 } });
    assert.equal(imported, 1);
    assert.equal(settingsStore.get('theme'), 'light');
    assert.equal(settingsStore.get('videoFilterMinLikes'), 500);
    assert.equal(events.length, 2);

    settingsStore.reset();
    assert.equal(settingsStore.get('theme'), 'dark');
    assert.equal(events.length, 3);
  } finally {
    unsub();
  }
});

test('network-hook supports overrideResponsePromise with unhooked origFetch and avoids recursion', async () => {
  let origFetchCalls = 0;
  const fakeWin = {
    fetch: async (url, init) => {
      origFetchCalls++;
      const payload = init?.credentials === 'omit'
        ? JSON.stringify({ status_code: 0, aweme_list: [{ aweme_id: 'anon1' }] })
        : JSON.stringify({ status_code: 0, aweme_list: [{ aweme_id: 'auth1' }] });
      return new Response(payload, { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  };
  installNetworkHook(fakeWin);

  const unsub = registerRequestHook((ctx) => {
    if (ctx.url.includes('/aweme/v1/web/tab/feed') && typeof ctx.origFetch === 'function') {
      return {
        overrideResponsePromise: ctx.origFetch(ctx.url, { method: 'GET', credentials: 'omit' }).then((r) => r.text()),
      };
    }
    return null;
  });

  try {
    const res = await fakeWin.fetch('https://www.douyin.com/aweme/v1/web/tab/feed/?count=5');
    const data = await res.json();
    assert.equal(data.aweme_list[0].aweme_id, 'anon1');
    assert.equal(origFetchCalls, 1);
  } finally {
    unsub();
  }
});

test('network-hook mutates XHR response before pre-bound onreadystatechange and fires abort events once', async () => {
  class MockEventTargetXHR extends EventTarget {
    constructor() {
      super();
      this.readyState = 0;
      this.status = 0;
      this.responseType = '';
      this._responseText = '';
      this._onreadystatechange = null;
      this._onload = null;
    }
    get responseText() {
      return this._responseText;
    }
    get response() {
      return this._responseText;
    }
    set onreadystatechange(fn) {
      if (this._onreadystatechange) this.removeEventListener('readystatechange', this._onreadystatechange);
      this._onreadystatechange = fn;
      if (fn) this.addEventListener('readystatechange', fn);
    }
    get onreadystatechange() {
      return this._onreadystatechange;
    }
    set onload(fn) {
      if (this._onload) this.removeEventListener('load', this._onload);
      this._onload = fn;
      if (fn) this.addEventListener('load', fn);
    }
    get onload() {
      return this._onload;
    }
    open(method, url) {
      this._method = method;
      this._url = url;
    }
    send() {
      this.status = 200;
      this.readyState = 4;
      this._responseText = JSON.stringify({ ok: true, value: 'original' });
      this.dispatchEvent(new Event('readystatechange'));
      this.dispatchEvent(new Event('load'));
    }
  }

  const fakeWin = { XMLHttpRequest: MockEventTargetXHR };
  installNetworkHook(fakeWin);

  const unsubResp = registerResponseHook((ctx) => {
    if (ctx.url.includes('/mutate-test')) {
      return JSON.stringify({ ok: true, value: 'mutated' });
    }
    return null;
  });
  const unsubReq = registerRequestHook((ctx) => {
    if (ctx.url.includes('/abort-test')) {
      return { abort: true, fakeText: '{"blocked":true}' };
    }
    return null;
  });

  try {
    // 1. Pre-bound onreadystatechange must see mutated text
    const xhr1 = new fakeWin.XMLHttpRequest();
    xhr1.open('GET', 'https://www.douyin.com/mutate-test');
    let seenInOnReadyState = '';
    xhr1.onreadystatechange = () => {
      if (xhr1.readyState === 4) seenInOnReadyState = xhr1.responseText;
    };
    xhr1.send();
    assert.equal(JSON.parse(seenInOnReadyState).value, 'mutated');

    // 2. Aborted XHR must fire onload exactly once (no double dispatch)
    const xhr2 = new fakeWin.XMLHttpRequest();
    xhr2.open('POST', 'https://www.douyin.com/abort-test');
    let loadCalls = 0;
    xhr2.onload = () => {
      loadCalls++;
    };
    xhr2.send();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(loadCalls, 1);
    assert.equal(xhr2.responseText, '{"blocked":true}');
  } finally {
    unsubResp();
    unsubReq();
  }
});

test('parseDouyinRoute classifies user search pages as search while preserving isUser and secUid', () => {
  const route = parseDouyinRoute('https://www.douyin.com/user/MS4wLjABAAAA1234/search/test');
  assert.equal(route.pageType, 'search');
  assert.equal(route.isSearch, true);
  assert.equal(route.isUser, true);
  assert.equal(route.secUid, 'MS4wLjABAAAA1234');
});

test('parseShortcutString handles + key and matchesShortcutEvent matches key/code', () => {
  const plus = parseShortcutString('ctrl++');
  assert.deepEqual(plus, { key: '+', ctrl: true, alt: false, shift: false, meta: false });
  assert.equal(matchesShortcutEvent({ key: '+', code: 'Equal', ctrlKey: true, altKey: false, shiftKey: false, metaKey: false }, plus), true);

  const altM = parseShortcutString('alt+m');
  // macOS Option+M sends key='µ', code='KeyM'
  assert.equal(matchesShortcutEvent({ key: 'µ', code: 'KeyM', ctrlKey: false, altKey: true, shiftKey: false, metaKey: false }, altM), true);
});

test('retryOperation honors maxRetries/baseDelay aliases and createPauseController aborts signal', async () => {
  let attempts = 0;
  const val = await retryOperation(
    () => {
      attempts++;
      if (attempts < 2) throw new Error('temp');
      return 'ok';
    },
    { maxRetries: 2, baseDelay: 1 },
  );
  assert.equal(val, 'ok');
  assert.equal(attempts, 2);

  const ctrl = createPauseController();
  const sig = ctrl.getSignal();
  assert.equal(sig.aborted, false);
  ctrl.abort();
  assert.equal(sig.aborted, true);
});

test('BatchDownloadQueue loads and resets persisted state cleanly', async () => {
  idbStore._resetMemoryForTests();
  const q1 = new BatchDownloadQueue();
  q1.profileKey = 'user:test1:post';
  q1.downloadedIds.add('a1');
  q1.coverDownloadedIds.add('a2');
  await q1.savePersistedState();

  const q2 = new BatchDownloadQueue();
  await q2.loadPersistedState('user:test1:post');
  assert.equal(q2.downloadedIds.has('a1'), true);
  assert.equal(q2.coverDownloadedIds.has('a2'), true);

  await q2.resetProgress();
  const q3 = new BatchDownloadQueue();
  await q3.loadPersistedState('user:test1:post');
  assert.equal(q3.downloadedIds.size, 0);
  assert.equal(q3.coverDownloadedIds.size, 0);
});
