export const DYW_PREFIX = 'dyw:';
export const DYW_SETTINGS_KEY = 'dyw:settings';
export const DYW_UI_PREFS_KEY = 'dyw:ui_prefs';
export const DYW_FILTER_RULES_KEY = 'dyw:video_filter_rules';
export const DYW_DOWNLOAD_HISTORY_KEY = 'dyw:download_history';
export const DYW_LIVE_PINS_KEY = 'dyw:live_pins';
export const DYW_LIVE_INFO_KEY = 'dyw:live_info';
export const DYW_HOTKEYS_KEY = 'dyw:hotkeys';
export const DYW_FAV_AI_PENDING_KEY = 'dyw:fav_ai_pending';
export const DYW_SPARK_SENT_KEY = 'dyw:spark_sent_today';

const dywMemoryStore = new Map();
let dywSettingsCache = null;

function invalidateSettingsCache() {
  dywSettingsCache = null;
}

function hasGMStorageApi() {
  return typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
}

export const gmStore = {
  get(key, def = undefined) {
    if (hasGMStorageApi()) {
      const val = GM_getValue(key, def);
      return val === undefined || val === null ? def : val;
    }
    return dywMemoryStore.has(key) ? dywMemoryStore.get(key) : def;
  },
  set(key, val) {
    if (hasGMStorageApi()) {
      GM_setValue(key, val);
    } else {
      dywMemoryStore.set(key, val);
    }
  },
  del(key) {
    if (typeof GM_deleteValue === 'function') {
      GM_deleteValue(key);
    } else if (typeof GM_removeValue === 'function') {
      GM_removeValue(key);
    } else if (hasGMStorageApi()) {
      GM_setValue(key, undefined);
    } else {
      dywMemoryStore.delete(key);
    }
  },
  listKeys(prefix = '') {
    let keys = [];
    if (typeof GM_listValues === 'function') {
      keys = GM_listValues() || [];
    } else {
      keys = [...dywMemoryStore.keys()];
    }
    return prefix ? keys.filter((k) => typeof k === 'string' && k.startsWith(prefix)) : keys;
  },
  exportAll() {
    return portableConfig({
      [DYW_SETTINGS_KEY]: settingsStore.getAll(),
      [DYW_FILTER_RULES_KEY]: this.get(DYW_FILTER_RULES_KEY, []),
      [DYW_UI_PREFS_KEY]: uiPrefsStore.getAll(),
    });
  },
  importAll(data) {
    const entries = Object.entries(portableConfig(data));
    for (const [key, value] of entries) {
      if (key === DYW_SETTINGS_KEY) settingsStore.patch(value);
      else if (key === DYW_UI_PREFS_KEY) this.set(key, { ...uiPrefsStore.getAll(), ...value });
      else this.set(key, value);
    }
    return entries.length;
  },
  watch(key, callback) {
    if (typeof GM_addValueChangeListener !== 'function') return () => {};
    const id = GM_addValueChangeListener(key, (name, oldVal, newVal, remote) => {
      callback({ key: name, oldValue: oldVal, newValue: newVal, remote: Boolean(remote) });
    });
    return () => {
      if (typeof GM_removeValueChangeListener === 'function') {
        GM_removeValueChangeListener(id);
      }
    };
  },
  _resetMemoryForTests() {
    dywMemoryStore.clear();
    invalidateSettingsCache();
  },
};

export const DEFAULT_SETTINGS = {
  // 外观主题
  theme: 'dark', // 'auto' | 'dark' | 'amoled' | 'light'
  pageAmoledTheme: false,
  customVideoBgEnable: false,
  customVideoBgColor: '#000000',
  customLiveBgEnable: false,
  customLiveBgColor: '#000000',

  // 画质与播放
  unlockHigherQuality: true,
  preferredQuality: 2160, // 2160 | 1440 | 1080 | 720 | 540 | 360 | 0(智能) | -1(不干预)
  immersionMode: 'off', // 'off' | 'bottom-right' | 'all' | 'hover'
  autoHideBottomMode: 'off', // 'off' | 'info' | 'controls' | 'both'
  autoHideBottomDelay: 3000,
  autoHideRightToolbar: false,
  autoHideRightDelay: 3000,
  autoWebFullscreen: false,
  doubleClickAction: 'default', // 'default' | 'web-fullscreen' | 'fullscreen'
  fixedPlaybackRateEnable: false,
  fixedPlaybackRate: 1,
  videoObjectFit: 'default', // 'default' | 'contain' | 'cover' | 'fill' | 'none' | 'scale-down'
  disableAutoPlay: false,
  autoContinuousPlay: 'off', // 'off' | 'sequence' | 'sequence-collection'
  removePauseDialog: true,
  allowSelectVideoDesc: true,
  cleanCopyShareLink: true,
  commentTimeJump: true,
  showExactCounts: false,
  collectScrollBar: true,
  disableReportPlayRecord: false,
  disableSatisfactionSurvey: true,
  closeLoginDialog: true,
  searchOpenInNewTab: false,
  collapseLeftNav: false,
  showUserUid: true,
  userMusicDownload: true,
  randomRecommendProfile: false,

  // 下载设置
  enablePlayerMenu: true,
  enableDownloadShortcut: true,
  downloadShortcut: 'm',
  enableProfileBatchOverlay: false,
  downloadVideoMode: 'max', // 'default' | 'max' | 'min' | '4K' | '2K' | '1080P' | '720P' | '540P' | '360P' | 'max_file' | 'min_file'
  videoDownloadCodec: 'default', // 'default' | 'h264' | 'h265' | 'h264_prefer' | 'h265_prefer'
  filenameTemplate: '{nickname}_{short_id}_{tags}_{desc}',
  musicFilenameTemplate: '{author}-{title}-{duration}',
  filenameMaxLength: 80,
  imageConvertCodec: 'default', // 'default' | 'png' | 'jpg' | 'webp'
  imageResizeCodec: 'default', // 'default' | '2k_max' | '1k_max' | '960_max' | '640_max' | '512_max'
  imageQuality: 85,
  usingDownloader: 'browser', // 'browser' | 'idm' | 'aria2' | 'bc' | 'abdm'
  downloaderConfig: {
    idm: { id: '1' },
    aria2: {
      domain: 'http://localhost',
      port: '6800',
      path: '/jsonrpc',
      token: '',
      dir: {
        video: './douyin/{user_dir}/videos',
        image: './douyin/{user_dir}/images',
        other: './douyin/{user_dir}/others',
      },
    },
    bc: {
      domain: 'http://localhost',
      port: '8080',
      path: '/panel/task_add_httpftp_result',
      authName: '',
      authPass: '',
      dir: {
        video: './douyin/{user_dir}/videos',
        image: './douyin/{user_dir}/images',
        other: './douyin/{user_dir}/others',
      },
    },
    abdm: {
      domain: 'http://localhost',
      port: '15151',
      dir: {
        video: './douyin/{user_dir}/videos',
        image: './douyin/{user_dir}/images',
        other: './douyin/{user_dir}/others',
      },
    },
  },

  // 视频过滤
  videoFilterEnable: true,
  videoFilterBlockAds: true,
  videoFilterBlockLive: false,
  videoFilterBlockShop: false,
  videoFilterBlockPicture: false,
  videoFilterMinLikes: 0,
  videoFilterOnlyShowMatched: false,

  // 布局净化（分组清晰，默认勾选强干扰项）
  cleanClientTips: true,
  cleanRechargeBtn: true,
  cleanLeftNav: false,
  cleanLeftNavLive: false,
  cleanLeftNavGame: true,
  cleanLeftNavAiSearch: false,
  cleanLeftNavSeries: false,
  cleanTopNavRightMenu: false,
  cleanTopNavWallpaper: false,
  cleanTopNavAiSearch: false,
  cleanSearchHotspot: false,
  cleanSearchAiAsk: false,
  cleanSearchSidebar: false,
  cleanVideoShopAnchor: true,
  cleanVideoDanmaku: false,
  cleanVideoTitleTags: false,
  cleanVideoAiIdentify: false,
  cleanVideoHoverTips: false,
  cleanRightExpandComment: false,
  cleanCommentAiTab: false,
  cleanCommentEveryoneSearch: false,
  cleanHotRightList: false,
  cleanFollowFlashingAvatar: false,

  // 直播间与关注直播助手
  livePreferredQuality: 'origin', // 'auto' | 'origin' | 'uhd' | 'hd' | 'sd' | 'ld'
  liveAutoWebFullscreen: false,
  liveDisableAutoPlay: false,
  livePreventWheelSwitch: false,
  liveAutoCloseChatroom: false,
  liveShowExactAudience: true,
  liveRemovePauseDialog: true,
  liveCleanGiftBar: false,
  liveCleanGiftEffects: false,
  liveCleanYellowCar: true,
  liveCleanLuckyBag: false,
  liveCleanDanmaku: false,
  liveCleanChatVipSeats: false,
  liveCleanChatLevelIcons: false,
  liveCleanChatBroadcast: true,
  liveMessageFilterEnable: true,
  liveMessageFilterGift: true,
  liveMessageFilterLuckyBag: true,
  liveMessageFilterEmoji: false,
  liveMessageFilterRoomMsg: false,
  liveMessageCustomRules: '',
  liveFollowPinEnable: true,
  liveFollowHideNonLive: true,
  liveHomeHideFollowed: true,
  liveHomeHighlightFollowBadge: true,

  // 聊天自动续火花（用户明确保留，默认关闭）
  chatAutoSparkEnable: false,
  chatAutoSparkMode: 'auto_spark', // 'auto_spark' | 'manual_list'
  chatAutoSparkText: '续火花',
  chatAutoSparkUserIds: '',
  chatAutoSparkExcludeIds: '',
  chatAutoSparkLastRun: 0,

  // 禁用原生快捷键开关映射
  disableNativeHotkeysEnable: false,
  disabledNativeHotkeys: {},

  // 收藏管理器参数
  favBatchDelayMs: 450,
  favScanPageSize: 20,
  favSnapshotAutoSave: true,
};

const dywSettingsEvents = new EventTarget();
let dywWatchesRemoteSettings = false;

function mergeDeepSettings(base, patch) {
  const result = { ...base, ...patch };
  result.downloaderConfig = {
    idm: { ...base.downloaderConfig.idm, ...(patch?.downloaderConfig?.idm || {}) },
    aria2: {
      ...base.downloaderConfig.aria2,
      ...(patch?.downloaderConfig?.aria2 || {}),
      dir: { ...base.downloaderConfig.aria2.dir, ...(patch?.downloaderConfig?.aria2?.dir || {}) },
    },
    bc: {
      ...base.downloaderConfig.bc,
      ...(patch?.downloaderConfig?.bc || {}),
      dir: { ...base.downloaderConfig.bc.dir, ...(patch?.downloaderConfig?.bc?.dir || {}) },
    },
    abdm: {
      ...base.downloaderConfig.abdm,
      ...(patch?.downloaderConfig?.abdm || {}),
      dir: { ...base.downloaderConfig.abdm.dir, ...(patch?.downloaderConfig?.abdm?.dir || {}) },
    },
  };
  result.disabledNativeHotkeys = {
    ...(base.disabledNativeHotkeys || {}),
    ...(patch?.disabledNativeHotkeys || {}),
  };
  return result;
}

// Portable backups exclude downloader endpoints as well as secrets. Never pair an
// imported endpoint with credentials already configured on this computer.
export function portableConfig(data) {
  const out = {};
  for (const [key, defaults] of [[DYW_SETTINGS_KEY, DEFAULT_SETTINGS], [DYW_UI_PREFS_KEY, DEFAULT_UI_PREFS]]) {
    const src = data?.[key];
    if (!src || Array.isArray(src) || typeof src !== 'object') continue;
    const fields = {};
    for (const [name, original] of Object.entries(defaults)) {
      if (name.startsWith('chatAutoSpark') || name === 'downloaderConfig' || name === 'usingDownloader') continue;
      const v = src[name];
      if (v == null || typeof v !== typeof original || Array.isArray(v)) continue;
      if (name === 'disabledNativeHotkeys') {
        fields[name] = Object.fromEntries(Object.entries(v).filter(([, flag]) => typeof flag === 'boolean'));
      } else if (name === 'floatingDockPlacement') {
        fields[name] = { side: v.side, x: v.x, y: v.y };
      } else if (typeof original !== 'object') fields[name] = v;
    }
    if (Object.keys(fields).length) out[key] = fields;
  }
  const rules = data?.[DYW_FILTER_RULES_KEY];
  if (Array.isArray(rules)) {
    out[DYW_FILTER_RULES_KEY] = rules.map(rule => {
      if (!rule || !rule.id || !Array.isArray(rule.scopes)) throw new Error('过滤规则格式无效');
      return rule.mode === 'custom_fn' ? { ...rule, enable: false } : rule;
    });
  }
  return out;
}

function ensureRemoteSettingsWatcher() {
  if (dywWatchesRemoteSettings || typeof GM_addValueChangeListener !== 'function') return;
  dywWatchesRemoteSettings = true;
  GM_addValueChangeListener(DYW_SETTINGS_KEY, (_k, oldVal, newVal, remote) => {
    if (!remote) return;
    const previous = mergeDeepSettings(DEFAULT_SETTINGS, oldVal || {});
    const current = mergeDeepSettings(DEFAULT_SETTINGS, newVal || {});
    dywSettingsCache = current;
    dywSettingsEvents.dispatchEvent(
      new CustomEvent('change', {
        detail: { previous, current },
      }),
    );
  });
}

export const settingsStore = {
  getAll() {
    ensureRemoteSettingsWatcher();
    if (!dywSettingsCache) {
      const saved = gmStore.get(DYW_SETTINGS_KEY, {});
      dywSettingsCache = mergeDeepSettings(DEFAULT_SETTINGS, saved && typeof saved === 'object' ? saved : {});
    }
    return { ...dywSettingsCache };
  },
  get(key) {
    return this.getAll()[key];
  },
  set(key, val) {
    return this.patch({ [key]: val });
  },
  patch(partial) {
    const previous = this.getAll();
    const current = mergeDeepSettings(previous, partial || {});
    dywSettingsCache = current;
    gmStore.set(DYW_SETTINGS_KEY, current);
    dywSettingsEvents.dispatchEvent(new CustomEvent('change', { detail: { previous, current } }));
    return { ...current };
  },
  reset() {
    const previous = this.getAll();
    const current = mergeDeepSettings(DEFAULT_SETTINGS, {});
    dywSettingsCache = current;
    gmStore.set(DYW_SETTINGS_KEY, current);
    dywSettingsEvents.dispatchEvent(new CustomEvent('change', { detail: { previous, current } }));
    return { ...current };
  },
};

export function watchSettingsChange(callback) {
  ensureRemoteSettingsWatcher();
  const listener = (ev) => callback(ev.detail.current, ev.detail.previous);
  dywSettingsEvents.addEventListener('change', listener);
  return () => dywSettingsEvents.removeEventListener('change', listener);
}

export const DEFAULT_UI_PREFS = {
  lastTab: 'favorites',
  favLayout: 'grid',
  favSort: 'fav_desc',
  floatingDockPlacement: { side: 'left', x: 0, y: 0.54 },
};

export const uiPrefsStore = {
  getAll() {
    const saved = gmStore.get(DYW_UI_PREFS_KEY, {});
    return { ...DEFAULT_UI_PREFS, ...(saved && typeof saved === 'object' ? saved : {}) };
  },
  get(key, fallback = undefined) {
    const all = this.getAll();
    return all[key] !== undefined ? all[key] : fallback;
  },
  set(key, val) {
    const all = this.getAll();
    all[key] = val;
    gmStore.set(DYW_UI_PREFS_KEY, all);
    return all;
  },
};

// Lightweight IndexedDB wrapper with in-memory fallback for Node tests
const IDB_NAME = 'douyin-workbench-db';
const IDB_VERSION = 1;
const IDB_STORES = ['fav_snapshots', 'profile_jobs'];

let dywIdbPromise = null;
const dywIdbMemoryFallback = new Map(IDB_STORES.map((s) => [s, new Map()]));

function hasIndexedDB() {
  return typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';
}

function openWorkbenchDB() {
  if (!hasIndexedDB()) return Promise.resolve(null);
  if (!dywIdbPromise) {
    dywIdbPromise = new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const storeName of IDB_STORES) {
            if (!db.objectStoreNames.contains(storeName)) {
              db.createObjectStore(storeName, { keyPath: 'key' });
            }
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            try {
              db.close();
            } catch {
              // ignore
            }
            dywIdbPromise = null;
          };
          db.onclose = () => {
            dywIdbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          dywIdbPromise = null;
          reject(req.error);
        };
        req.onblocked = () => {
          dywIdbPromise = null;
          reject(new Error('IndexedDB blocked'));
        };
      } catch (err) {
        dywIdbPromise = null;
        reject(err);
      }
    });
  }
  return dywIdbPromise;
}

export const idbStore = {
  async get(storeName, key) {
    if (!hasIndexedDB()) {
      return dywIdbMemoryFallback.get(storeName)?.get(key) ?? null;
    }
    try {
      const db = await openWorkbenchDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return dywIdbMemoryFallback.get(storeName)?.get(key) ?? null;
    }
  },
  async getAll(storeName) {
    if (!hasIndexedDB()) {
      return [...(dywIdbMemoryFallback.get(storeName)?.values() || [])];
    }
    try {
      const db = await openWorkbenchDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [...(dywIdbMemoryFallback.get(storeName)?.values() || [])];
    }
  },
  async put(storeName, record) {
    if (!record || !record.key) throw new Error('IDB record requires key');
    if (!hasIndexedDB()) {
      if (!dywIdbMemoryFallback.has(storeName)) dywIdbMemoryFallback.set(storeName, new Map());
      dywIdbMemoryFallback.get(storeName).set(record.key, structuredClone(record));
      return record;
    }
    try {
      const db = await openWorkbenchDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch {
      if (!dywIdbMemoryFallback.has(storeName)) dywIdbMemoryFallback.set(storeName, new Map());
      dywIdbMemoryFallback.get(storeName).set(record.key, structuredClone(record));
    }
    return record;
  },
  async putMany(storeName, records) {
    if (!Array.isArray(records) || !records.length) return 0;
    if (!hasIndexedDB()) {
      if (!dywIdbMemoryFallback.has(storeName)) dywIdbMemoryFallback.set(storeName, new Map());
      const map = dywIdbMemoryFallback.get(storeName);
      for (const rec of records) {
        if (rec?.key) map.set(rec.key, structuredClone(rec));
      }
      return records.length;
    }
    try {
      const db = await openWorkbenchDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const rec of records) {
          if (rec?.key) store.put(rec);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch {
      if (!dywIdbMemoryFallback.has(storeName)) dywIdbMemoryFallback.set(storeName, new Map());
      const map = dywIdbMemoryFallback.get(storeName);
      for (const rec of records) {
        if (rec?.key) map.set(rec.key, structuredClone(rec));
      }
    }
    return records.length;
  },
  async del(storeName, key) {
    if (!hasIndexedDB()) {
      dywIdbMemoryFallback.get(storeName)?.delete(key);
      return;
    }
    try {
      const db = await openWorkbenchDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      dywIdbMemoryFallback.get(storeName)?.delete(key);
    }
  },
  async delMany(storeName, keys) {
    const list = Array.isArray(keys) ? keys.filter(Boolean) : [];
    if (!list.length) return 0;
    if (!hasIndexedDB()) {
      const map = dywIdbMemoryFallback.get(storeName);
      for (const k of list) map?.delete(k);
      return list.length;
    }
    try {
      const db = await openWorkbenchDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const k of list) store.delete(k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch {
      const map = dywIdbMemoryFallback.get(storeName);
      for (const k of list) map?.delete(k);
    }
    return list.length;
  },
  async clear(storeName) {
    if (!hasIndexedDB()) {
      dywIdbMemoryFallback.get(storeName)?.clear();
      return;
    }
    try {
      const db = await openWorkbenchDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      dywIdbMemoryFallback.get(storeName)?.clear();
    }
  },
  _resetMemoryForTests() {
    for (const map of dywIdbMemoryFallback.values()) map.clear();
  },
};
