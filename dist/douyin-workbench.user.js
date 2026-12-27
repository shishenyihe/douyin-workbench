// ==UserScript==
// @name         抖音工作台 Douyin Workbench
// @namespace    https://github.com/douyin-workbench
// @version      1.1.0
// @description  PC 桌面端抖音全能增强工作台：收藏管理器(防失效快照/AI分组/规则分类/去重)、媒体与批量下载、2K/4K/HDR解锁、视频过滤引擎、界面净化、直播与关注置顶助手、聊天自动续火花
// @author       Douyin Workbench
// @license      GPL-3.0-or-later
// @match        https://*.douyin.com/*
// @exclude      https://creator.douyin.com/*
// @exclude      https://lf-zt.douyin.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        GM_xmlhttpRequest
// @grant        GM_download
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @connect      *
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  // ===== src/core/utils.js =====
const DYW_VERSION = '1.1.0';
const DYW_NAME = '抖音工作台';
function getUnsafeWindow() {
  if (typeof unsafeWindow !== 'undefined' && unsafeWindow) return unsafeWindow;
  if (typeof window !== 'undefined') return window;
  return globalThis;
}
function isTopWindow() {
  try {
    const win = getUnsafeWindow();
    return win.top === win.self;
  } catch {
    return true;
  }
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function randomSleep(minMs = 250, maxMs = 600) {
  const min = Math.max(0, Number(minMs) || 0);
  const max = Math.max(min, Number(maxMs) || min);
  const delay = min + Math.floor(Math.random() * (max - min + 1));
  return sleep(delay);
}
function debounce(fn, wait = 200) {
  let timer = null;
  return function debounced(...args) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(this, args);
    }, wait);
  };
}
function throttle(fn, limit = 300) {
  let inThrottle = false;
  let queuedArgs = null;
  return function throttled(...args) {
    if (!inThrottle) {
      fn.apply(this, args);
      inThrottle = true;
      setTimeout(() => {
        inThrottle = false;
        if (queuedArgs) {
          const next = queuedArgs;
          queuedArgs = null;
          throttled.apply(this, next);
        }
      }, limit);
    } else {
      queuedArgs = args;
    }
  };
}
function chunkArray(list, size = 20) {
  const n = Math.max(1, Number(size) || 20);
  const out = [];
  for (let i = 0; i < list.length; i += n) {
    out.push(list.slice(i, i + n));
  }
  return out;
}
function safeJsonParse(raw, fallback = null) {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function escapeRegExp(str) {
  return String(str ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function escapeCSV(value) {
  const text = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/[",\n]/.test(text)) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}
function formatDate(input, format = 'YYYY-MM-DD HH:mm:ss') {
  if (!input && input !== 0) return '';
  let ts = input;
  if (typeof ts === 'number') {
    if (ts > 0 && ts < 1e11) ts = ts * 1000;
  }
  const d = ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  const map = {
    YYYY: String(d.getFullYear()),
    MM: pad(d.getMonth() + 1),
    DD: pad(d.getDate()),
    HH: pad(d.getHours()),
    mm: pad(d.getMinutes()),
    ss: pad(d.getSeconds()),
  };
  return String(format).replace(/YYYY|MM|DD|HH|mm|ss/g, (k) => map[k]);
}
function formatDuration(rawDuration) {
  const num = Number(rawDuration);
  if (!Number.isFinite(num) || num <= 0) return '00:00';
  const totalSec = Math.max(1, Math.round(num >= 1000 ? num / 1000 : num));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (v) => String(v).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '-';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(num) / Math.log(1024)));
  const val = num / Math.pow(1024, idx);
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}
function formatCount(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return String(Math.floor(n));
}
function toShortId(bigintStr) {
  try {
    return BigInt(String(bigintStr)).toString(36);
  } catch {
    return String(bigintStr || '');
  }
}
function generateUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const ILLEGAL_FILENAME_RE = /[\\/:*?"<>|\x00-\x1f\x7f]/g;
const RESERVED_FILENAME_RE = /^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(\..*)?$/i;
function truncateUtf16(value, maxLength = 80) {
  const str = String(value ?? '');
  if (str.length <= maxLength) return str;
  let out = '';
  for (const ch of str) {
    if (out.length + ch.length > maxLength) break;
    out += ch;
  }
  return out;
}
function normalizeBasename(name, { maxLength = 80, replacementChar = '_', fallback = 'douyin_file' } = {}) {
  let clean = String(name ?? '')
    .replace(ILLEGAL_FILENAME_RE, replacementChar)
    .replace(/\./g, replacementChar)
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  clean = clean.replace(new RegExp(`${escapeRegExp(replacementChar)}{2,}`, 'g'), replacementChar);
  if (!clean || clean === '.' || clean === '..') clean = fallback;
  if (RESERVED_FILENAME_RE.test(clean)) clean = `${replacementChar}${clean}`;
  clean = truncateUtf16(clean, Math.max(8, Number(maxLength) || 80));
  return clean || fallback;
}
function normalizeFilename(name, { maxLength = 120, replacementChar = '_', fallback = 'douyin_file' } = {}) {
  const raw = String(name ?? '').trim();
  const lastDot = raw.lastIndexOf('.');
  const hasExt = lastDot > 0 && lastDot < raw.length - 1 && /^[a-zA-Z0-9]{1,8}$/.test(raw.slice(lastDot + 1));
  const ext = hasExt ? raw.slice(lastDot + 1).toLowerCase() : '';
  const baseRaw = hasExt ? raw.slice(0, lastDot) : raw;
  const base = normalizeBasename(baseRaw, {
    maxLength: Math.max(8, maxLength - (ext ? ext.length + 1 : 0)),
    replacementChar,
    fallback,
  });
  return ext ? `${base}.${ext}` : base;
}
function normalizePathSegment(name, { maxLength = 80, replacementChar = '_' } = {}) {
  let clean = String(name ?? '')
    .replace(ILLEGAL_FILENAME_RE, replacementChar)
    .trim()
    .replace(/^\.+|[.\s]+$/g, '');
  if (!clean || clean === '.' || clean === '..') clean = 'unknown';
  if (RESERVED_FILENAME_RE.test(clean)) clean = `${replacementChar}${clean}`;
  return truncateUtf16(clean, maxLength) || 'unknown';
}
function renderTemplateString(template, context = {}, fallback = '') {
  const tpl = String(template || '').trim();
  if (!tpl) return fallback;
  return tpl.replace(/\$\{([a-zA-Z0-9_.-]+)\}|\{([a-zA-Z0-9_.-]+)\}/g, (_m, k1, k2) => {
    const key = k1 || k2;
    const val = context[key];
    return val === undefined || val === null ? '' : String(val);
  });
}
function fixHttpUrl(url) {
  const str = String(url ?? '').trim();
  if (!str) return '';
  if (str.startsWith('data:') || str.startsWith('blob:')) return str;
  if (/^https?:\/\//i.test(str)) return str;
  if (str.startsWith('//')) {
    const proto = typeof location !== 'undefined' && location.protocol ? location.protocol : 'https:';
    return proto + str;
  }
  const origin = typeof location !== 'undefined' && location.origin ? location.origin : 'https://www.douyin.com';
  return origin + (str.startsWith('/') ? str : '/' + str);
}
function cleanShareUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return raw.split('?')[0];
  }
}
function cleanShareText(text) {
  const raw = String(text ?? '');
  if (!raw || !/douyin\.com/i.test(raw)) return raw;
  return raw.replace(/https?:\/\/[^\s"'<>]*douyin\.com[^\s"'<>]*/gi, (matched) => {
    const trailMatch = matched.match(/[.,;:!?)\]}>，。；：！？】》」』]+$/);
    const trail = trailMatch ? trailMatch[0] : '';
    const core = trail ? matched.slice(0, -trail.length) : matched;
    return `${cleanShareUrl(core)}${trail}`;
  });
}
async function copyToClipboard(text) {
  const content = String(text ?? '');
  try {
    if (typeof GM_setClipboard === 'function') {
      GM_setClipboard(content, 'text');
      return true;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(content);
      return true;
    }
  } catch {
    // fallback below
  }
  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = content;
    ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
function downloadTextFile(content, filename = 'export.txt', mime = 'text/plain;charset=utf-8') {
  if (typeof document === 'undefined') return false;
  const blob = new Blob([String(content ?? '')], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = normalizeFilename(filename);
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}
function createSimpleEmitter() {
  const map = new Map();
  return {
    on(event, handler) {
      if (!map.has(event)) map.set(event, new Set());
      map.get(event).add(handler);
      return () => this.off(event, handler);
    },
    off(event, handler) {
      const set = map.get(event);
      if (!set) return;
      set.delete(handler);
      if (!set.size) map.delete(event);
    },
    emit(event, ...args) {
      const set = map.get(event);
      if (!set) return;
      for (const fn of [...set]) {
        try {
          fn(...args);
        } catch (err) {
          console.error('[dyw] emitter error:', err);
        }
      }
    },
    clear(event) {
      if (event) map.delete(event);
      else map.clear();
    },
  };
}
function isEditableTarget(target) {
  const el = target || (typeof document !== 'undefined' ? document.activeElement : null);
  if (!el) return false;
  const tag = String(el.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (el.isContentEditable) return true;
  if (typeof el.closest === 'function') {
    if (el.closest('[contenteditable="true"], .DraftEditor-editorContainer, .im-richtext-container, .comment-input-container, .danmakuInputContainer')) {
      return true;
    }
  }
  return false;
}
function addStyleTag(idOrCss, maybeCss = undefined) {
  if (typeof document === 'undefined') return null;
  let id = '';
  let css = '';
  if (maybeCss !== undefined) {
    id = String(idOrCss || '');
    css = String(maybeCss || '');
  } else {
    css = String(idOrCss || '');
  }
  if (id) {
    const existing = document.getElementById(id);
    if (existing) {
      existing.textContent = css;
      return existing;
    }
  }
  const style = document.createElement('style');
  if (id) style.id = id;
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);
  return style;
}
function computeRangeSelection(orderedKeys, anchorKey, targetKey, targetChecked = true, currentSet = new Set()) {
  const next = new Set(currentSet || []);
  const startIdx = orderedKeys.indexOf(anchorKey);
  const endIdx = orderedKeys.indexOf(targetKey);
  if (startIdx === -1 || endIdx === -1) {
    if (targetChecked) next.add(targetKey);
    else next.delete(targetKey);
    return next;
  }
  const [from, to] = startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
  for (let i = from; i <= to; i++) {
    if (targetChecked) next.add(orderedKeys[i]);
    else next.delete(orderedKeys[i]);
  }
  return next;
}

  // ===== src/core/storage.js =====
const DYW_PREFIX = 'dyw:';
const DYW_SETTINGS_KEY = 'dyw:settings';
const DYW_UI_PREFS_KEY = 'dyw:ui_prefs';
const DYW_FILTER_RULES_KEY = 'dyw:video_filter_rules';
const DYW_DOWNLOAD_HISTORY_KEY = 'dyw:download_history';
const DYW_LIVE_PINS_KEY = 'dyw:live_pins';
const DYW_LIVE_INFO_KEY = 'dyw:live_info';
const DYW_HOTKEYS_KEY = 'dyw:hotkeys';
const DYW_FAV_AI_PENDING_KEY = 'dyw:fav_ai_pending';
const DYW_SPARK_SENT_KEY = 'dyw:spark_sent_today';

const dywMemoryStore = new Map();
let dywSettingsCache = null;

function invalidateSettingsCache() {
  dywSettingsCache = null;
}

function hasGMStorageApi() {
  return typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
}
const gmStore = {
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
const DEFAULT_SETTINGS = {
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
function portableConfig(data) {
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
const settingsStore = {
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
function watchSettingsChange(callback) {
  ensureRemoteSettingsWatcher();
  const listener = (ev) => callback(ev.detail.current, ev.detail.previous);
  dywSettingsEvents.addEventListener('change', listener);
  return () => dywSettingsEvents.removeEventListener('change', listener);
}
const DEFAULT_UI_PREFS = {
  lastTab: 'favorites',
  favLayout: 'grid',
  favSort: 'fav_desc',
  floatingDockPlacement: { side: 'left', x: 0, y: 0.54 },
};
const uiPrefsStore = {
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
const idbStore = {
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

  // ===== src/core/http.js =====
let dywCustomRequestImpl = null;
function setRequestImplementation(fn) {
  dywCustomRequestImpl = fn;
}
function createPauseController() {
  const makeAbort = () => (typeof AbortController === 'function' ? new AbortController() : null);
  return {
    paused: false,
    cancelled: false,
    waiters: [],
    _abortController: makeAbort(),
    getSignal() {
      return this._abortController?.signal || null;
    },
    pause() {
      this.paused = true;
    },
    isPaused() {
      return this.paused;
    },
    resume() {
      if (!this.paused) return;
      this.paused = false;
      const pending = this.waiters.splice(0, this.waiters.length);
      pending.forEach((resolve) => resolve());
    },
    cancel() {
      this.cancelled = true;
      try {
        this._abortController?.abort?.(new Error('TASK_CANCELLED'));
      } catch {
        // ignore
      }
      this.resume();
    },
    abort() {
      this.cancel();
    },
    reset() {
      this.paused = false;
      this.cancelled = false;
      this._abortController = makeAbort();
      const pending = this.waiters.splice(0, this.waiters.length);
      pending.forEach((resolve) => resolve());
    },
    async waitIfPaused() {
      if (this.cancelled) throw new Error('TASK_CANCELLED');
      if (!this.paused) return;
      await new Promise((resolve) => this.waiters.push(resolve));
      if (this.cancelled) throw new Error('TASK_CANCELLED');
    },
  };
}
async function runWithConcurrency(items, limit, iterator, controller = null) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const results = new Array(items.length);
  const concurrency = Math.max(1, Math.min(Number(limit) || 1, items.length));
  let index = 0;
  let abortedError = null;

  async function worker() {
    while (true) {
      if (abortedError) return;
      if (controller) {
        try {
          await controller.waitIfPaused();
        } catch (err) {
          abortedError = err;
          return;
        }
      }
      const current = index++;
      if (current >= items.length) return;
      try {
        results[current] = await iterator(items[current], current);
      } catch (err) {
        if (err && err.message === 'TASK_CANCELLED') {
          abortedError = err;
          return;
        }
        throw err;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  if (abortedError) throw abortedError;
  return results;
}
function isRateLimitError(err) {
  if (!err) return false;
  if (err.rateLimited || err.status === 412 || err.status === 429) return true;
  const msg = String(err.message || '');
  return /HTTP\s*(412|429)\b|风控|限流|频繁|verify|captcha/i.test(msg);
}
async function retryOperation(
  fn,
  { retries = undefined, maxRetries = undefined, minDelay = undefined, maxDelay = undefined, baseDelay = undefined, shouldRetry = null } = {},
) {
  const effectiveRetries = retries ?? maxRetries ?? 2;
  const effectiveMin = minDelay ?? baseDelay ?? 300;
  const effectiveMax = maxDelay ?? (baseDelay ? Math.round(baseDelay * 1.8) : 900);
  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (err && err.message === 'TASK_CANCELLED') throw err;
      if (!shouldRetry && isRateLimitError(err)) throw err;
      attempt++;
      if (attempt > effectiveRetries || (shouldRetry && !shouldRetry(err, attempt))) {
        throw err;
      }
      await randomSleep(effectiveMin, effectiveMax);
    }
  }
}
function gmRequest({ signal, ...options }) {
  const xhrFn = dywCustomRequestImpl || (
    typeof GM_xmlhttpRequest === 'function'
      ? GM_xmlhttpRequest
      : typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function'
        ? (details) => GM.xmlHttpRequest(details)
        : null
  );

  if (xhrFn) {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted?.();
      let req;
      const finish = (cb, value) => {
        signal?.removeEventListener?.('abort', abort);
        cb(value);
      };
      const abort = () => {
        finish(reject, signal?.reason || new Error('ABORTED'));
        req?.abort?.();
      };
      signal?.addEventListener?.('abort', abort, { once: true });
      try {
        req = xhrFn({
          timeout: 20000,
          withCredentials: !options.anonymous,
          ...options,
          onload: (res) => finish(resolve, res),
          onerror: (err) => finish(reject, err instanceof Error ? err : new Error(err?.error || '网络请求失败')),
          ontimeout: () => finish(reject, new Error('请求超时')),
          onabort: () => finish(reject, new Error('请求已取消')),
        });
      } catch (err) {
        finish(reject, err);
      }
    });
  }

  return (async () => {
    const resp = await fetch(options.url, {
      method: options.method || 'GET',
      headers: options.headers || {},
      body: options.data || undefined,
      credentials: options.anonymous ? 'omit' : 'include',
      signal,
    });
    const responseHeaders = resp.headers && typeof resp.headers.entries === 'function'
      ? [...resp.headers.entries()].map(([k, v]) => `${k}: ${v}`).join('\r\n')
      : '';
    if (options.responseType === 'blob') {
      return { status: resp.status, response: await resp.blob(), responseHeaders };
    }
    if (options.responseType === 'arraybuffer') {
      return { status: resp.status, response: await resp.arrayBuffer(), responseHeaders };
    }
    const text = await resp.text();
    let parsed = text;
    if (options.responseType === 'json') {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    return { status: resp.status, response: parsed, responseText: text, responseHeaders };
  })();
}

function pageXhrRequest(url, { method = 'GET', body = null, headers = {}, signal = null } = {}) {
  const win = getUnsafeWindow();
  const XHR = win && typeof win.XMLHttpRequest === 'function' ? win.XMLHttpRequest : null;
  if (!XHR) return null;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || new Error('ABORTED'));
      return;
    }
    const xhr = new XHR();
    const cleanup = () => {
      signal?.removeEventListener?.('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      try {
        xhr.abort();
      } catch {
        // ignore
      }
      reject(signal?.reason || new Error('ABORTED'));
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });

    xhr.open(method, url, true);
    xhr.withCredentials = true;
    xhr.timeout = 20000;
    for (const [k, v] of Object.entries(headers || {})) {
      if (v !== undefined && v !== null) {
        try {
          xhr.setRequestHeader(k, String(v));
        } catch {
          // ignore forbidden headers
        }
      }
    }
    xhr.onload = () => {
      cleanup();
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        text: typeof xhr.responseText === 'string' ? xhr.responseText : '',
      });
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error('页面 XHR 网络请求失败'));
    };
    xhr.ontimeout = () => {
      cleanup();
      reject(new Error('页面 XHR 请求超时'));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new Error('请求已取消'));
    };
    try {
      xhr.send(method === 'GET' || method === 'HEAD' ? null : (body ?? null));
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}
async function dyFetchJson(url, { method = 'GET', body = null, headers = {}, signal = null } = {}) {
  const reqHeaders = {
    Accept: 'application/json, text/plain, */*',
    ...headers,
  };
  let reqBody = null;
  if (body != null && method !== 'GET' && method !== 'HEAD') {
    if (typeof body === 'string' || body instanceof URLSearchParams || body instanceof FormData) {
      reqBody = body;
    } else {
      reqBody = JSON.stringify(body);
      if (!reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json;charset=UTF-8';
      }
    }
  }

  let ok = false;
  let status = 0;
  let text = '';

  // Prefer page-world XMLHttpRequest so Douyin's bdms/a_bogus signing interceptor signs the request automatically.
  const xhrPromise = pageXhrRequest(url, { method, body: reqBody, headers: reqHeaders, signal });
  if (xhrPromise) {
    const res = await xhrPromise;
    ok = res.ok;
    status = res.status;
    text = res.text;
  } else {
    const win = getUnsafeWindow();
    const fetchFn = win && typeof win.fetch === 'function' ? win.fetch.bind(win) : fetch;
    const opts = {
      method,
      credentials: 'include',
      headers: reqHeaders,
      signal: signal || undefined,
    };
    if (reqBody != null) opts.body = reqBody;
    const resp = await fetchFn(url, opts);
    ok = resp.ok;
    status = resp.status;
    text = await resp.text();
  }

  if (!ok) {
    const err = new Error(`HTTP ${status}`);
    err.status = status;
    err.body = text;
    throw err;
  }
  if (!text || !text.trim()) {
    const err = new Error('接口返回空响应（可能触发风控签名校验）');
    err.emptyBody = true;
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('接口返回非 JSON 内容');
  }
  if (
    parsed &&
    typeof parsed === 'object' &&
    typeof parsed.status_code === 'number' &&
    parsed.status_code !== 0
  ) {
    const msg = parsed.status_msg || parsed.message || `接口返回错误 (status_code=${parsed.status_code})`;
    const err = new Error(`${msg} (code=${parsed.status_code})`);
    err.statusCode = parsed.status_code;
    err.response = parsed;
    if (/频繁|限流|风控|verify|captcha/i.test(msg)) {
      err.rateLimited = true;
    }
    throw err;
  }
  return parsed;
}

  // ===== src/core/network-hook.js =====
const dywRequestHooks = [];
const dywResponseHooks = [];
const dywBeaconHooks = [];
let dywNetworkHookInstalled = false;
function registerRequestHook(handler) {
  dywRequestHooks.push(handler);
  return () => {
    const idx = dywRequestHooks.indexOf(handler);
    if (idx !== -1) dywRequestHooks.splice(idx, 1);
  };
}
function registerResponseHook(handler) {
  dywResponseHooks.push(handler);
  return () => {
    const idx = dywResponseHooks.indexOf(handler);
    if (idx !== -1) dywResponseHooks.splice(idx, 1);
  };
}
function registerBeaconHook(handler) {
  dywBeaconHooks.push(handler);
  return () => {
    const idx = dywBeaconHooks.indexOf(handler);
    if (idx !== -1) dywBeaconHooks.splice(idx, 1);
  };
}

function runRequestHooks(ctx) {
  for (const fn of [...dywRequestHooks]) {
    try {
      const res = fn(ctx);
      if (res && (res.abort || res.overrideResponsePromise)) {
        return res;
      }
    } catch (err) {
      console.error('[dyw] request hook error:', err);
    }
  }
  return null;
}

async function runResponseHooks(ctx) {
  let text = ctx.responseText;
  let mutated = false;
  for (const fn of [...dywResponseHooks]) {
    try {
      const res = await fn({ ...ctx, responseText: text });
      if (typeof res === 'string' && res !== text) {
        text = res;
        mutated = true;
      }
    } catch (err) {
      console.error('[dyw] response hook error:', err);
    }
  }
  return { text, mutated };
}
function installNetworkHook(targetWin = null) {
  const isDefaultTarget = !targetWin;
  if (isDefaultTarget && dywNetworkHookInstalled) return;
  const win = targetWin || getUnsafeWindow();
  if (!win) return;
  if (isDefaultTarget) dywNetworkHookInstalled = true;

  // 1. Hook Fetch
  if (typeof win.fetch === 'function') {
    const origFetch = win.fetch.bind(win);
    win.fetch = async function dywFetch(input, init) {
      const rawUrl = typeof input === 'string' ? input : input?.url || '';
      const method = (init?.method || (typeof input === 'object' ? input?.method : '') || 'GET').toUpperCase();
      const url = fixHttpUrl(rawUrl);

      const reqCtx = { url, rawUrl, method, transport: 'fetch', init, origFetch };
      const intercept = runRequestHooks(reqCtx);
      if (intercept?.abort) {
        return new Response(intercept.fakeText ?? '{"status_code":0}', {
          status: 200,
          headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        });
      }

      if (intercept?.overrideResponsePromise) {
        try {
          const overrideText = await intercept.overrideResponsePromise;
          if (typeof overrideText === 'string' && overrideText) {
            return new Response(overrideText, {
              status: 200,
              headers: { 'Content-Type': 'application/json;charset=UTF-8' },
            });
          }
        } catch {
          // fallback to original fetch
        }
      }

      const response = await origFetch(input, init);
      if (!dywResponseHooks.length) return response;

      const contentType = response.headers?.get?.('content-type') || '';
      const shouldInspect = /json/i.test(contentType) || /\/aweme\/|\/service\/2\/abtest_config|\/webcast\//i.test(url);
      if (!shouldInspect) return response;

      try {
        const cloned = response.clone();
        const rawText = await cloned.text();
        if (!rawText) return response;
        const { text, mutated } = await runResponseHooks({
          url,
          method,
          status: response.status,
          transport: 'fetch',
          requestBody: init?.body ?? null,
          responseText: rawText,
        });
        if (!mutated) return response;
        const headers = new Headers(response.headers);
        headers.delete('content-length');
        return new Response(text, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      } catch {
        return response;
      }
    };
  }

  // 2. Hook XMLHttpRequest
  if (typeof win.XMLHttpRequest === 'function') {
    const XHR = win.XMLHttpRequest;
    const origOpen = XHR.prototype.open;
    const origSend = XHR.prototype.send;
    const origResponseTextDesc = Object.getOwnPropertyDescriptor(XHR.prototype, 'responseText');
    const origResponseDesc = Object.getOwnPropertyDescriptor(XHR.prototype, 'response');

    const attachXhrStateInterceptor = (xhr) => {
      if (xhr.__dywStateBound || typeof xhr.addEventListener !== 'function') return;
      xhr.__dywStateBound = true;
      xhr.addEventListener('readystatechange', function onDywXhrState() {
        const meta = xhr.__dywMeta;
        if (!meta || meta.aborted || meta.processed || xhr.readyState !== 4) return;
        meta.processed = true;
        if (!dywResponseHooks.length) return;
        if (xhr.responseType && xhr.responseType !== 'text' && xhr.responseType !== 'json') return;

        try {
          const rawText = xhr.responseType === 'json'
            ? JSON.stringify(origResponseDesc?.get ? origResponseDesc.get.call(xhr) : xhr.response ?? null)
            : String(origResponseTextDesc?.get ? origResponseTextDesc.get.call(xhr) : xhr.responseText ?? '');
          if (!rawText) return;

          let currentText = rawText;
          let mutated = false;
          for (const fn of [...dywResponseHooks]) {
            try {
              const res = fn({
                url: meta.url,
                method: meta.method,
                status: xhr.status,
                transport: 'xhr',
                requestBody: meta.requestBody ?? null,
                responseText: currentText,
              });
              if (typeof res === 'string' && res !== currentText) {
                currentText = res;
                mutated = true;
              }
            } catch (err) {
              console.error('[dyw] xhr response hook error:', err);
            }
          }
          if (mutated) {
            meta.modifiedText = currentText;
            meta.modifiedJsonParsed = false;
            meta.modifiedJson = null;
            Object.defineProperty(xhr, 'responseText', {
              configurable: true,
              get: () => meta.modifiedText,
            });
            Object.defineProperty(xhr, 'response', {
              configurable: true,
              get: () => {
                if (xhr.responseType === 'json') {
                  if (!meta.modifiedJsonParsed) {
                    meta.modifiedJsonParsed = true;
                    try {
                      meta.modifiedJson = JSON.parse(meta.modifiedText);
                    } catch {
                      meta.modifiedJson = null;
                    }
                  }
                  return meta.modifiedJson;
                }
                return meta.modifiedText;
              },
            });
          }
        } catch {
          // ignore unreadable response types
        }
      });
    };

    XHR.prototype.open = function dywXhrOpen(method, url, ...rest) {
      // Clear any per-instance overrides from previous open() on reused XHR instances
      try {
        delete this.readyState;
        delete this.status;
        delete this.responseText;
        delete this.response;
      } catch {
        // ignore
      }
      this.__dywMeta = {
        method: String(method || 'GET').toUpperCase(),
        rawUrl: String(url || ''),
        url: fixHttpUrl(url),
        aborted: false,
        processed: false,
        requestBody: null,
        fakeText: null,
        modifiedText: null,
        modifiedJsonParsed: false,
        modifiedJson: null,
      };
      // Register readystatechange listener in open() so it runs BEFORE caller's onreadystatechange/onload
      attachXhrStateInterceptor(this);
      return origOpen.call(this, method, url, ...rest);
    };

    XHR.prototype.send = function dywXhrSend(body) {
      const meta = this.__dywMeta;
      if (meta) {
        meta.requestBody = body ?? null;
        const intercept = runRequestHooks({
          url: meta.url,
          rawUrl: meta.rawUrl,
          method: meta.method,
          transport: 'xhr',
          body,
        });
        if (intercept?.abort) {
          meta.aborted = true;
          meta.fakeText = intercept.fakeText ?? '{"status_code":0}';
          Object.defineProperty(this, 'readyState', { configurable: true, get: () => 4 });
          Object.defineProperty(this, 'status', { configurable: true, get: () => 200 });
          Object.defineProperty(this, 'responseText', { configurable: true, get: () => meta.fakeText });
          Object.defineProperty(this, 'response', {
            configurable: true,
            get: () => {
              if (this.responseType === 'json') {
                try {
                  return JSON.parse(meta.fakeText);
                } catch {
                  return null;
                }
              }
              return meta.fakeText;
            },
          });
          setTimeout(() => {
            try {
              if (typeof this.dispatchEvent === 'function' && typeof Event === 'function') {
                this.dispatchEvent(new Event('readystatechange'));
                this.dispatchEvent(new Event('load'));
                this.dispatchEvent(new Event('loadend'));
              } else {
                this.onreadystatechange?.();
                this.onload?.();
                this.onloadend?.();
              }
            } catch {
              // ignore
            }
          }, 0);
          return;
        }
      }
      return origSend.call(this, body);
    };
  }

  // 3. Hook navigator.sendBeacon
  if (win.navigator && typeof win.navigator.sendBeacon === 'function') {
    const origBeacon = win.navigator.sendBeacon.bind(win.navigator);
    win.navigator.sendBeacon = function dywSendBeacon(url, data) {
      const fixed = fixHttpUrl(url);
      for (const fn of [...dywBeaconHooks]) {
        try {
          if (fn(fixed, data) === true) return true;
        } catch {
          // ignore
        }
      }
      return origBeacon(url, data);
    };
  }
}

  // ===== src/core/router.js =====
function parseDouyinRoute(href = typeof location !== 'undefined' ? location.href : 'https://www.douyin.com/') {
  let u;
  try {
    u = new URL(href);
  } catch {
    u = new URL('https://www.douyin.com/');
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname;
  const searchParams = u.searchParams;

  const isMainHost = host === 'www.douyin.com' || host === 'douyin.com';
  const isLiveHost = host === 'live.douyin.com';
  const isFollowLive = isMainHost && path.startsWith('/follow/live/');
  const isRootLive = isMainHost && path.startsWith('/root/live/');
  const isLiveHome = isLiveHost && path.replace(/\/+$/, '') === '';
  const isLiveRoom = (isLiveHost && !isLiveHome && !path.startsWith('/ucenter')) || isFollowLive || isRootLive;
  const isLive = isLiveHost || isFollowLive || isRootLive;

  const isUser = isMainHost && path.startsWith('/user/');
  const isSelfUser = isUser && (path === '/user/self' || path.startsWith('/user/self/'));
  const isSearch = isMainHost && (path.startsWith('/search/') || path.startsWith('/root/search/') || (isUser && path.includes('/search/')));
  const isVideo = isMainHost && path.startsWith('/video/');
  const isNote = isMainHost && path.startsWith('/note/');
  const isFollow = isMainHost && (path === '/follow' || path.startsWith('/follow/')) && !isFollowLive;
  const isFriend = isMainHost && path.startsWith('/friend');
  const isDiscover = isMainHost && (path.startsWith('/discover') || path.startsWith('/jingxuan'));
  const isHot = isMainHost && path.startsWith('/hot');
  const isChat = isMainHost && path.startsWith('/chat');
  const isRecommend = isMainHost && (path === '/' || path === '/home' || searchParams.has('recommend'));

  let pageType = 'other';
  if (isLiveHome) pageType = 'live_home';
  else if (isLiveRoom) pageType = 'live_room';
  else if (isSearch) pageType = 'search';
  else if (isUser) pageType = 'user';
  else if (isVideo) pageType = 'video';
  else if (isNote) pageType = 'note';
  else if (isFollow) pageType = 'follow';
  else if (isChat) pageType = 'chat';
  else if (isHot) pageType = 'hot';
  else if (isDiscover) pageType = 'discover';
  else if (isFriend) pageType = 'friend';
  else if (isRecommend) pageType = 'recommend';

  const userSegs = isUser ? path.split('/').filter(Boolean) : [];
  const secUid = userSegs[1] && userSegs[1] !== 'self' ? userSegs[1] : '';

  return {
    href: u.href,
    host,
    pathname: path,
    search: u.search,
    showTab: searchParams.get('showTab') || '',
    pageType,
    page: pageType.replace(/_/g, '-'),
    secUid,
    isMainHost,
    isLiveHost,
    isLive,
    isLiveHome,
    isLiveRoom,
    isUser,
    isSelfUser,
    isSearch,
    isVideo,
    isNote,
    isFollow,
    isFriend,
    isDiscover,
    isHot,
    isChat,
    isRecommend,
  };
}

const dywRouteEmitter = createSimpleEmitter();
let dywRouterStarted = false;
let dywLastHref = '';
function startRouterWatcher() {
  if (dywRouterStarted || typeof location === 'undefined') return;
  dywRouterStarted = true;
  dywLastHref = location.href;

  const notify = () => {
    const nextHref = location.href;
    if (nextHref === dywLastHref) return;
    const prev = parseDouyinRoute(dywLastHref);
    const next = parseDouyinRoute(nextHref);
    dywLastHref = nextHref;
    dywRouteEmitter.emit('change', next, prev);
  };

  const win = getUnsafeWindow();
  for (const method of ['pushState', 'replaceState']) {
    const orig = win.history?.[method];
    if (typeof orig === 'function') {
      win.history[method] = function dywHistoryWrapped(...args) {
        const res = orig.apply(this, args);
        setTimeout(notify, 0);
        return res;
      };
    }
  }
  win.addEventListener('popstate', () => setTimeout(notify, 0));
  win.addEventListener('hashchange', () => setTimeout(notify, 0));
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) notify();
    });
  }
  setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    notify();
  }, 800);
}
function onRouteChange(handler) {
  return dywRouteEmitter.on('change', handler);
}

  // ===== src/core/fiber.js =====
const NEW_PLAYER_MEDIA_PLUGINS = ['WatchLaterPlugin', 'DanmakuPlugin', 'PlayClaritySettingPlugin', 'Pip'];

const ACTIVE_VIDEO_SELECTORS = [
  '#sliderVideo[data-e2e="feed-active-video"] video',
  '[data-e2e="feed-active-video"] video',
  '#sliderVideo video',
  '.slider-video video',
  '.douyin-player-video-container video',
  '.xg-video-container video',
];
function getReactInstance(el) {
  if (!el || typeof el !== 'object') return { reactFiber: null, reactProps: null, reactContainer: null };
  let reactFiber = null;
  let reactProps = null;
  let reactContainer = null;
  for (const key of Object.keys(el)) {
    if (!reactFiber && (key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$'))) {
      reactFiber = el[key];
    } else if (!reactProps && key.startsWith('__reactProps$')) {
      reactProps = el[key];
    } else if (!reactContainer && key.startsWith('__reactContainer$')) {
      reactContainer = el[key];
    }
  }
  return { reactFiber, reactProps, reactContainer };
}
function findReactFiber(node, maxUp = 6) {
  let cur = node;
  let depth = 0;
  while (cur && depth <= maxUp) {
    const { reactFiber } = getReactInstance(cur);
    if (reactFiber) return reactFiber;
    cur = cur.parentElement;
    depth++;
  }
  return null;
}
function walkFiberUp(fiber, predicate, maxDepth = 25) {
  let cur = fiber;
  let depth = 0;
  while (cur && depth < maxDepth) {
    const hit = predicate(cur, depth);
    if (hit !== undefined && hit !== null && hit !== false) return hit;
    cur = cur.return;
    depth++;
  }
  return null;
}
function hasMediaShape(media) {
  if (!media || typeof media !== 'object') return false;
  const id = media.awemeId ?? media.aweme_id;
  const hasId = (typeof id === 'string' && /^\d{6,}$/.test(id)) || (typeof id === 'number' && id > 100000);
  return (
    hasId &&
    (Boolean(media.video) ||
      Array.isArray(media.images) ||
      typeof media.desc === 'string' ||
      Boolean(media.authorInfo || media.author))
  );
}
function getDouyinPlayer() {
  try {
    const win = getUnsafeWindow();
    return win.player || (typeof window !== 'undefined' ? window.player : null) || null;
  } catch {
    return null;
  }
}
function isNewDouyinPlayer(player) {
  return Boolean(player?._config?._config?.pluginsConfig);
}
function readPlayerMedia(player = getDouyinPlayer()) {
  if (!player) return null;
  try {
    const pluginsConfig = player?._config?._config?.pluginsConfig;
    if (pluginsConfig && typeof pluginsConfig === 'object') {
      for (const key of NEW_PLAYER_MEDIA_PLUGINS) {
        const awemeInfo = pluginsConfig[key]?.awemeInfo;
        if (hasMediaShape(awemeInfo)) return awemeInfo;
      }
    }
    if (hasMediaShape(player?.config?.awemeInfo)) return player.config.awemeInfo;
    if (hasMediaShape(player?.controls?.playerConfig?.awemeInfo)) return player.controls.playerConfig.awemeInfo;
  } catch {
    return null;
  }
  return null;
}
function readAwemeInfoFromElement(el) {
  const fiber = findReactFiber(el);
  if (!fiber) return null;
  return walkFiberUp(fiber, (node) => {
    const props = node?.memoizedProps;
    if (!props || typeof props !== 'object') return null;
    const directCandidates = [
      props.awemeInfo,
      props.itemInfo?.awemeInfo,
      props.itemInfo,
      props.aweme,
      props.item,
      props.data,
      props.videoInfo,
      props.cardInfo,
      props.originData,
    ];
    for (const cand of directCandidates) {
      if (hasMediaShape(cand)) return cand;
    }
    for (const val of Object.values(props)) {
      if (val && typeof val === 'object' && hasMediaShape(val)) return val;
    }
    return null;
  }, 22);
}
function readMusicInfoFromElement(el) {
  const fiber = findReactFiber(el);
  if (!fiber) return null;
  return walkFiberUp(fiber, (node) => {
    const props = node?.memoizedProps;
    if (!props || typeof props !== 'object') return null;
    const candidate = props.musicInfo || props.itemInfo;
    if (candidate && typeof candidate === 'object' && (candidate.playUrl || candidate.mid || candidate.title)) {
      return candidate;
    }
    return null;
  }, 18);
}
function readActiveVideoElement(player = getDouyinPlayer()) {
  const isConnectedVideo = (el) => Boolean(el && (el.tagName === 'VIDEO' || el.localName === 'video') && el.isConnected !== false);
  try {
    for (const cand of [player?.video, player?.controls?.video, player?._video, player?._core?._media]) {
      if (isConnectedVideo(cand)) return cand;
    }
  } catch {
    // fallback to DOM
  }
  if (typeof document === 'undefined') return null;
  for (const sel of ACTIVE_VIDEO_SELECTORS) {
    const v = document.querySelector(sel);
    if (v && (v.src || v.currentSrc || v.srcObject || v.querySelector('source[src]'))) return v;
  }
  return getInViewVideos()[0]?.el || document.querySelector('video');
}
function getInViewVideos() {
  if (typeof document === 'undefined') return [];
  const videos = [...document.querySelectorAll('video')].filter(
    (v) => Boolean(v.src || v.currentSrc || v.srcObject || v.querySelector('source[src]')),
  );
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = vw / 2;
  const cy = vh / 2;
  return videos
    .map((el) => {
      const r = el.getBoundingClientRect();
      const area = r.width * r.height;
      if (area <= 0) return null;
      const vl = Math.max(0, r.left);
      const vt = Math.max(0, r.top);
      const vr = Math.min(vw, r.right);
      const vb = Math.min(vh, r.bottom);
      const visArea = Math.max(0, vr - vl) * Math.max(0, vb - vt);
      if (visArea <= 0) return null;
      const nx = vl + (vr - vl) / 2;
      const ny = vt + (vb - vt) / 2;
      return {
        el,
        percentage: (visArea / area) * 100,
        toCenter: Math.hypot(nx - cx, ny - cy),
        nodeCenterX: nx,
        nodeCenterY: ny,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.toCenter - b.toCenter);
}

// Unified awemeInfo normalization across network JSON (snake_case) and DOM React Fiber (camelCase)
function normalizeAwemeData(raw, source = 'auto') {
  if (!raw || typeof raw !== 'object') return null;
  const isNetwork = source === 'network' || (source === 'auto' && ('aweme_id' in raw || 'create_time' in raw));
  const author = isNetwork ? raw.author || {} : raw.authorInfo || raw.author || {};
  const stats = isNetwork ? raw.statistics || {} : raw.stats || raw.statistics || {};
  const video = raw.video || {};
  const music = raw.music || {};

  const awemeId = String(raw.aweme_id ?? raw.awemeId ?? '');
  if (!awemeId) return null;

  let createTime = Number(raw.create_time ?? raw.createTime ?? 0);
  if (createTime > 0 && createTime < 1e11) createTime = createTime * 1000;

  const desc = String(raw.desc ?? '');
  const textExtraRaw = raw.text_extra || raw.textExtra || [];
  const tags = Array.isArray(textExtraRaw)
    ? textExtraRaw
        .map((t) => String(t?.hashtag_name || t?.hashtagName || '').trim())
        .filter(Boolean)
    : [];

  let originDesc = desc;
  for (const tag of tags) {
    originDesc = originDesc.replace(new RegExp(`#${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'g'), '');
  }
  originDesc = originDesc.trim();

  const videoTagRaw = raw.video_tag || raw.videoTag || [];
  const videoTags = Array.isArray(videoTagRaw)
    ? videoTagRaw.map((t) => String(t?.tag_name || t?.tagName || '').trim()).filter(Boolean)
    : [];

  const imagesRaw = Array.isArray(raw.images) ? raw.images : [];
  const isPicture = raw.aweme_type === 68 || raw.awemeType === 68 || imagesRaw.length > 0;

  const bitRateRaw = video.bit_rate || video.bitRateList || [];
  const bitRates = Array.isArray(bitRateRaw)
    ? bitRateRaw
        .filter((b) => b && b.format !== 'dash')
        .map((b) => {
          const urls = [];
          if (b.playApi) urls.push(b.playApi);
          if (Array.isArray(b.play_addr?.url_list)) urls.push(...b.play_addr.url_list);
          if (Array.isArray(b.playAddr)) urls.push(...b.playAddr.map((x) => x?.src || x).filter(Boolean));
          const uniq = [...new Set(urls.filter((u) => typeof u === 'string' && u.length > 0))];
          return {
            gearName: String(b.gear_name || b.gearName || ''),
            width: Number(b.play_addr?.width || b.width || video.width || 0),
            height: Number(b.play_addr?.height || b.height || video.height || 0),
            fps: Number(b.FPS || b.fps || 0),
            bitRate: Number(b.bit_rate || b.bitRate || 0),
            dataSize: Number(b.play_addr?.data_size || b.dataSize || 0),
            isH265: Boolean(b.is_h265) || Boolean(b.isH265) || /h265|hevc/i.test(String(b.gear_name || b.gearName || b.format || '')),
            format: String(b.format || 'mp4'),
            urls: uniq,
          };
        })
        .filter((b) => b.urls.length > 0)
    : [];

  const images = imagesRaw.map((img) => {
    const urls = [...new Set([...(img.url_list || img.urlList || []), ...(img.download_url_list || img.downloadUrlList || [])].filter(Boolean))];
    const liveVideoUrls = [];
    if (img.video) {
      if (img.video.playApi) liveVideoUrls.push(img.video.playApi);
      if (Array.isArray(img.video.play_addr?.url_list)) liveVideoUrls.push(...img.video.play_addr.url_list);
      if (Array.isArray(img.video.playAddr)) liveVideoUrls.push(...img.video.playAddr.map((x) => x?.src || x).filter(Boolean));
    }
    return {
      width: Number(img.width || 0),
      height: Number(img.height || 0),
      urls,
      isLivePhoto: Boolean(img.video && liveVideoUrls.length),
      videoUrls: [...new Set(liveVideoUrls.filter(Boolean))],
      coverUrl: img.video?.originCoverUrlList?.[0] || img.video?.cover?.url_list?.[0] || urls[0] || '',
    };
  });

  const coverCandidates = [
    video.dynamicCover && String(video.dynamicCover).includes('_large') ? video.dynamicCover : '',
    video.rawCover || '',
    ...(video.origin_cover?.url_list || video.originCoverUrlList || []),
    ...(video.cover?.url_list || video.coverUrlList || []),
    video.originCover || '',
    video.cover && typeof video.cover === 'string' ? video.cover : '',
    images[0]?.coverUrl || '',
  ].filter((u) => typeof u === 'string' && u.length > 0);

  const cleanCover = coverCandidates.find((u) => !/cropcenter|sh=|360p|720p/i.test(u)) || coverCandidates[0] || '';

  const musicPlay = music.play_url || music.playUrl || {};
  const musicUrls = [...new Set([musicPlay.uri, ...(musicPlay.url_list || musicPlay.urlList || [])].filter((u) => typeof u === 'string' && /^https?:|^\/\//.test(u)))];

  // Ads / Live / Product detection
  let isAds = Boolean(raw.is_ads || raw.isAds || raw.raw_ad_data || raw.rawAdData);
  if (!isAds && raw.web_raw_data) {
    try {
      const wrd = typeof raw.web_raw_data === 'string' ? JSON.parse(raw.web_raw_data) : raw.web_raw_data;
      const brandAd = typeof wrd?.brand_ad === 'string' ? JSON.parse(wrd.brand_ad) : wrd?.brand_ad;
      if (brandAd?.is_ad || wrd?.insert_info?.is_ad) isAds = true;
    } catch {
      // ignore
    }
  }
  if (!isAds && raw.webRawData) {
    if (raw.webRawData?.brandAd?.is_ad || raw.webRawData?.insertInfo?.is_ad) isAds = true;
  }

  const isLive = Boolean(raw.cell_room || raw.cellRoom);
  const prodInfo = raw.entertainment_product_info || raw.entertainmentProductInfo || null;
  const isProduct = Boolean(
    raw.anchor_info?.type === 3 ||
    raw.anchors?.some?.((a) => a?.type === 3) ||
    prodInfo?.buy_schema ||
    prodInfo?.buy_panel_schema ||
    raw.is_product,
  );

  const durationRaw = Number(video.duration ?? raw.duration ?? 0);
  const durationMs = durationRaw > 0 && durationRaw < 1000 ? durationRaw * 1000 : durationRaw;

  return {
    awemeId,
    groupId: String(raw.group_id ?? raw.groupId ?? ''),
    desc,
    originDesc,
    tags,
    videoTags,
    createTime,
    durationMs,
    width: Number(video.width || bitRates[0]?.width || 0),
    height: Number(video.height || bitRates[0]?.height || 0),
    coverUrl: cleanCover,
    isPicture,
    isAds,
    isLive,
    isProduct,
    isFollow: Boolean(author.follow_status ?? author.followStatus),
    isPrivate: Boolean(raw.is_private ?? raw.isPrivate ?? raw.status?.private_status === 1),
    author: {
      uid: String(author.uid ?? raw.authorUserId ?? ''),
      secUid: String(author.sec_uid ?? author.secUid ?? ''),
      nickname: String(author.nickname ?? '未知作者'),
      avatarUrl: author.avatar_thumb?.url_list?.[0] || author.avatarThumb?.urlList?.[0] || '',
      followerCount: Number(author.follower_count ?? author.followerCount ?? 0),
      totalFavorited: Number(author.total_favorited ?? author.totalFavorited ?? 0),
      verify: String(author.custom_verify || author.customVerify || author.enterprise_verify_reason || author.enterpriseVerifyReason || ''),
    },
    stats: {
      diggCount: Number(stats.digg_count ?? stats.diggCount ?? 0),
      commentCount: Number(stats.comment_count ?? stats.commentCount ?? 0),
      collectCount: Number(stats.collect_count ?? stats.collectCount ?? 0),
      shareCount: Number(stats.share_count ?? stats.shareCount ?? 0),
    },
    shareUrl: String(raw.share_info?.share_url || raw.shareInfo?.shareUrl || `https://www.douyin.com/${isPicture ? 'note' : 'video'}/${awemeId}`),
    mixName: String(raw.mix_info?.mix_name || raw.mixInfo?.mixName || ''),
    bitRates,
    playApi: video.playApi || video.play_addr?.url_list?.[0] || bitRates[0]?.urls?.[0] || '',
    playApiH265: video.playApiH265 || video.play_addr_h265?.url_list?.[0] || '',
    images,
    music: music.title || musicUrls.length
      ? {
          id: String(music.id_str || music.id || music.mid || ''),
          title: String(music.title || music.musicName || ''),
          author: String(music.author || ''),
          album: String(music.album || ''),
          duration: Number(music.duration || 0),
          coverUrl: music.cover_thumb?.url_list?.[0] || music.coverThumb?.urlList?.[0] || '',
          urls: musicUrls,
        }
      : null,
    raw,
  };
}

// Shared in-memory aweme cache populated by network hook & DOM scans
const awemeCache = new Map();
const AWEME_CACHE_MAX = 800;
function cacheAwemeItem(raw, source = 'auto') {
  const norm = normalizeAwemeData(raw, source);
  if (!norm) return null;
  if (awemeCache.size >= AWEME_CACHE_MAX && !awemeCache.has(norm.awemeId)) {
    const oldestKey = awemeCache.keys().next().value;
    if (oldestKey) awemeCache.delete(oldestKey);
  }
  const existing = awemeCache.get(norm.awemeId);
  if (existing && source === 'dom' && existing._source === 'network') {
    return existing;
  }
  norm._source = source;
  awemeCache.set(norm.awemeId, norm);
  return norm;
}

  // ===== src/core/hotkey.js =====
const NATIVE_HOTKEY_DEFINITIONS = [
  { id: 'like', label: '点赞 / 取消赞', codes: ['KeyZ'], hint: 'Z' },
  { id: 'comment', label: '打开评论区', codes: ['KeyX'], hint: 'X' },
  { id: 'danmaku', label: '开关弹幕', codes: ['KeyB'], hint: 'B' },
  { id: 'collect', label: '收藏 / 取消收藏', codes: ['KeyC'], hint: 'C' },
  { id: 'share', label: '复制分享口令', codes: ['KeyV'], hint: 'V' },
  { id: 'clearScreen', label: '清屏模式', codes: ['KeyJ'], hint: 'J' },
  { id: 'autoPlay', label: '自动连播', codes: ['KeyK'], hint: 'K' },
  { id: 'videoInfo', label: '视频信息', codes: ['KeyI'], hint: 'I' },
  { id: 'notInterested', label: '不感兴趣', codes: ['KeyR'], hint: 'R' },
  { id: 'authorHome', label: '进入作者主页', codes: ['KeyF'], hint: 'F' },
  { id: 'follow', label: '关注 / 取消关注', codes: ['KeyG'], hint: 'G' },
  { id: 'pageUpDown', label: '上下翻页', codes: ['ArrowUp', 'ArrowDown'], hint: '↑ / ↓' },
  { id: 'seek', label: '快进 / 快退', codes: ['ArrowLeft', 'ArrowRight'], hint: '← / →' },
  { id: 'pause', label: '播放 / 暂停', codes: ['Space'], hint: 'Space' },
  { id: 'webFullscreen', label: '网页全屏', codes: ['KeyY'], hint: 'Y' },
  { id: 'fullscreen', label: '全屏', codes: ['KeyH'], hint: 'H' },
  { id: 'watchLater', label: '稍后再看', codes: ['KeyL'], hint: 'L' },
  { id: 'relevant', label: '相关推荐', codes: ['KeyN'], hint: 'N' },
  { id: 'listen', label: '听抖音', codes: ['KeyT'], hint: 'T' },
  { id: 'miniPlayer', label: '小窗播放', codes: ['KeyU'], hint: 'U' },
  { id: 'wasdNav', label: 'W / S 上下翻页 & A / D 进退', codes: ['KeyW', 'KeyS', 'KeyA', 'KeyD'], hint: 'W/A/S/D' },
  { id: 'liveQuickGift', label: '直播间快捷键送礼', codes: ['KeyE'], hint: 'E（直播）', liveOnly: true },
];
function parseShortcutString(shortcut) {
  const raw = String(shortcut || '').trim();
  if (!raw) return null;
  if (raw === '+') return { key: '+', ctrl: false, alt: false, shift: false, meta: false };
  const trailingPlus = raw.endsWith('++');
  const normalized = trailingPlus ? `${raw.slice(0, -1)}plus` : raw;
  const parts = normalized
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (!parts.length) return null;
  const parsed = { key: '', ctrl: false, alt: false, shift: false, meta: false };
  for (const part of parts) {
    if (part === 'ctrl' || part === 'control') parsed.ctrl = true;
    else if (part === 'alt' || part === 'option') parsed.alt = true;
    else if (part === 'shift') parsed.shift = true;
    else if (part === 'meta' || part === 'cmd' || part === 'command' || part === 'win') parsed.meta = true;
    else if (parsed.key) return null;
    else parsed.key = part === 'plus' ? '+' : part;
  }
  return parsed.key ? parsed : null;
}
function dispatchSyntheticKeyEvent(target, init = {}) {
  if (!target || typeof KeyboardEvent !== 'function') return false;
  const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  ev.__dywSynthetic = true;
  return target.dispatchEvent(ev);
}
function matchesShortcutEvent(ev, parsed) {
  if (!parsed) return false;
  const evKey = String(ev.key || '').toLowerCase();
  const evCode = String(ev.code || '').toLowerCase();
  const keyMatched = evKey === parsed.key || evCode === `key${parsed.key}` || evCode === parsed.key;
  return (
    keyMatched &&
    Boolean(ev.ctrlKey) === parsed.ctrl &&
    Boolean(ev.altKey) === parsed.alt &&
    Boolean(ev.shiftKey) === parsed.shift &&
    Boolean(ev.metaKey) === parsed.meta
  );
}

const dywHotkeys = new Map();
let dywHotkeyListening = false;
function registerHotkey(id, shortcut, handler, { allowInEditable = false, when = null } = {}) {
  if (!shortcut) {
    dywHotkeys.delete(id);
    return () => {};
  }
  const parsed = typeof shortcut === 'function' ? shortcut : typeof shortcut === 'string' ? parseShortcutString(shortcut) : shortcut;
  if (!parsed) {
    dywHotkeys.delete(id);
    return () => {};
  }
  dywHotkeys.set(id, { parsed, handler, allowInEditable, when });
  ensureHotkeyListener();
  return () => dywHotkeys.delete(id);
}
function unregisterHotkey(id) {
  dywHotkeys.delete(id);
}
function ensureHotkeyListener() {
  if (dywHotkeyListening || typeof document === 'undefined') return;
  dywHotkeyListening = true;

  document.addEventListener(
    'keydown',
    (ev) => {
      if (ev.__dywSynthetic || ev.isComposing || ev.defaultPrevented) return;
      if (document.querySelector('#dyw-root .dyw-modal-backdrop')) return;
      const inPanel = document.querySelector('#dyw-root .dyw-backdrop:not([hidden])');
      const editable = isEditableTarget(ev.target);

      // 1. Custom registered hotkeys
      for (const [id, entry] of dywHotkeys) {
        if (inPanel && id !== 'open-workbench') continue;
        if (!entry.allowInEditable && editable) continue;
        if (entry.when && !entry.when()) continue;
        const resolved = typeof entry.parsed === 'function' ? parseShortcutString(entry.parsed()) : entry.parsed;
        if (resolved && matchesShortcutEvent(ev, resolved)) {
          ev.preventDefault();
          ev.stopPropagation();
          try {
            entry.handler(ev);
          } catch (err) {
            console.error('[dyw] hotkey handler error:', err);
          }
          return;
        }
      }

      // 2. Native hotkey blocker
      if (editable || inPanel) return;
      const cfg = settingsStore.getAll();
      if (!cfg.disableNativeHotkeysEnable) return;
      const disabledMap = cfg.disabledNativeHotkeys || {};
      const route = parseDouyinRoute();

      for (const def of NATIVE_HOTKEY_DEFINITIONS) {
        if (!disabledMap[def.id]) continue;
        if (def.liveOnly && !route.isLive) continue;
        if (def.codes.includes(ev.code) && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          return;
        }
      }
    },
    true,
  );
}

  // ===== src/modules/downloader-launchers.js =====
function normalizeRequestHeaders(headers = {}, omitDefaults = false) {
  const out = {};
  if (typeof headers === 'string') {
    for (const line of headers.split(/[\r\n]+/)) {
      if (!line.trim() || !line.includes(':')) continue;
      const [k, ...rest] = line.split(':');
      out[k.trim().toLowerCase()] = rest.join(':').trim();
    }
  } else if (headers && typeof headers === 'object') {
    for (const [k, v] of Object.entries(headers)) {
      const normalizedKey = k
        .toLowerCase()
        .split('-')
        .map((seg) => (seg ? seg[0].toUpperCase() + seg.slice(1) : ''))
        .join('-');
      out[normalizedKey] = typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
  }
  if (omitDefaults) return out;
  const origin = typeof location !== 'undefined' ? location.origin : 'https://www.douyin.com';
  return {
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    Expires: '0',
    Cookie: typeof document !== 'undefined' ? document.cookie : '',
    'User-Agent': typeof navigator !== 'undefined' ? navigator.userAgent : '',
    Origin: origin,
    Referer: `${origin}/`,
    ...out,
  };
}

function escapeShellDoubleQuoted(value) {
  return String(value ?? '').replace(/[\\"$`]/g, '\\$&');
}

function encodeBasicAuthCredentials(username = '', password = '') {
  const raw = `${username}:${password}`;
  try {
    if (typeof TextEncoder === 'function' && typeof btoa === 'function') {
      const bytes = new TextEncoder().encode(raw);
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(raw, 'utf8').toString('base64');
    }
    if (typeof btoa === 'function') return btoa(raw);
  } catch {
    // ignore
  }
  return '';
}
function commandSafeFilename(filename) {
  return normalizeFilename(filename).replace(/[!&|`'"$%]/g, '_');
}
function buildCurlCommand(url, filename, headers = {}) {
  const safe = commandSafeFilename(filename);
  const headerArgs = Object.entries(headers)
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .map(([k, v]) => `-H "${escapeShellDoubleQuoted(k)}: ${escapeShellDoubleQuoted(v)}"`)
    .join(' ');
  return `curl -L -C - "${escapeShellDoubleQuoted(url)}" -o "${safe}" ${headerArgs}`.trim();
}
function buildAria2Command(url, filename, headers = {}) {
  const safe = commandSafeFilename(filename);
  const headerArgs = Object.entries(headers)
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .map(([k, v]) => `--header "${escapeShellDoubleQuoted(k)}: ${escapeShellDoubleQuoted(v)}"`)
    .join(' ');
  return `aria2c "${escapeShellDoubleQuoted(url)}" --out "${safe}" ${headerArgs}`.trim();
}
function resolveDownloadDir(dirTemplate, media, filename, mediaType = 'video') {
  const uid = media?.author?.uid || media?.authorUserId || media?.author?.secUid || 'unknown';
  const nickname = media?.author?.nickname || media?.authorInfo?.nickname || 'unknown';
  const userDir = normalizePathSegment(`${uid}_${nickname}`);
  const filenameBase = normalizeBasename(String(filename || 'file').replace(/\.[^.]+$/, ''));
  const defaultDir = mediaType === 'video'
    ? `./douyin/${userDir}/videos`
    : mediaType === 'image'
      ? `./douyin/${userDir}/images`
      : `./douyin/${userDir}/others`;
  const ctx = {
    user_dir: userDir,
    uid,
    nickname,
    aweme_id: media?.awemeId || '',
    desc: media?.originDesc || media?.desc || '',
    filename,
    filename_base: filenameBase,
  };
  const resolved = renderTemplateString(dirTemplate, ctx, defaultDir);
  return resolved.trim() || defaultDir;
}

let dywIdmSeq = 1;
async function launchExternalDownloader({
  type,
  url,
  filename,
  media = null,
  mediaType = 'video',
  config = {},
  headers = {},
  signal = null,
}) {
  const safeName = normalizeFilename(filename || 'douyin_media');
  const normHeaders = normalizeRequestHeaders(headers);
  const resolvedDir = resolveDownloadDir(config?.dir?.[mediaType], media, safeName, mediaType);

  if (type === 'idm') {
    const clientId = config.id || '1';
    const seq = ++dywIdmSeq;
    const ext = safeName.split('.').pop()?.toUpperCase() || '';
    const headersText = Object.entries(normHeaders)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n') + '\n';
    const fmtField = (k, val) => {
      const str = String(val ?? '');
      const byteLen = typeof Blob !== 'undefined' ? new Blob([str]).size : Buffer.byteLength(str, 'utf8');
      return `${k}=${byteLen}:${str}`;
    };
    const origin = typeof location !== 'undefined' ? location.origin : 'https://www.douyin.com';
    const fields = [
      fmtField(4, ext),
      fmtField(6, url),
      fmtField(7, origin),
      fmtField(11, headersText),
      fmtField(100, safeName),
      fmtField(122, 4),
    ];
    const body = `MSG#${seq}#13#1#10241:${seq + 1000}:0:${Date.now()}:0:1:2:0:0,{${fields.join(',')}};`;
    const res = await gmRequest({
      method: 'POST',
      url: `http://127.0.0.1:1001/client/${clientId}?seq=${seq}`,
      headers: { 'Content-Type': 'text/plain' },
      data: body,
      anonymous: true,
      signal,
    });
    return String(res.responseText || res.response || '') === `${seq}:3;`;
  }

  if (type === 'aria2') {
    const domain = String(config.domain || 'http://localhost').replace(/\/+$/, '');
    const port = config.port || '6800';
    const path = config.path || '/jsonrpc';
    const rpcUrl = `${domain}:${port}${path.startsWith('/') ? path : '/' + path}`;
    const headerList = Object.entries(normHeaders).map(([k, v]) => `${k}: ${v}`);
    const params = [];
    if (config.token) params.push(`token:${config.token}`);
    params.push([url], {
      dir: resolvedDir || undefined,
      out: safeName,
      header: headerList,
    });
    const res = await gmRequest({
      method: 'POST',
      url: rpcUrl,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({ id: String(Date.now()), jsonrpc: '2.0', method: 'aria2.addUri', params }),
      responseType: 'json',
      anonymous: true,
      signal,
    });
    const data = typeof res.response === 'object' ? res.response : (() => { try { return JSON.parse(res.responseText); } catch { return null; } })();
    return Boolean(data?.result);
  }

  if (type === 'bc') {
    const domain = String(config.domain || 'http://localhost').replace(/\/+$/, '');
    const port = config.port || '8080';
    const path = config.path || '/panel/task_add_httpftp_result';
    const rpcUrl = `${domain}:${port}${path.startsWith('/') ? path : '/' + path}`;
    const form = new URLSearchParams();
    form.append('url', url);
    if (resolvedDir) form.append('save_path', resolvedDir);
    form.append('file_name', safeName);
    form.append('connection', '200');
    for (const [k, v] of Object.entries(normHeaders)) form.append(k, v);
    const auth = encodeBasicAuthCredentials(config.authName || '', config.authPass || '');
    const res = await gmRequest({
      method: 'POST',
      url: rpcUrl,
      headers: {
        ...(auth ? { Authorization: `Basic ${auth}` } : {}),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      data: form.toString(),
      anonymous: true,
      signal,
    });
    const statusOk = res.status >= 200 && res.status < 300;
    return statusOk && !String(res.responseText || '').includes('Add task failed');
  }

  if (type === 'abdm') {
    const domain = String(config.domain || 'http://localhost').replace(/\/+$/, '');
    const port = config.port || '15151';
    const rpcUrl = `${domain}:${port}/start-headless-download`;
    const payload = {
      downloadSource: {
        link: url,
        headers: normHeaders,
        downloadPage: normHeaders.Referer || (typeof location !== 'undefined' ? location.href : 'https://www.douyin.com/'),
      },
      name: safeName,
      ...(resolvedDir ? { folder: resolvedDir } : {}),
    };
    const res = await gmRequest({
      method: 'POST',
      url: rpcUrl,
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      data: JSON.stringify(payload),
      anonymous: true,
      signal,
    });
    return String(res.responseText || res.response || '').trim() === 'OK';
  }

  throw new Error(`未知外部下载器类型: ${type}`);
}

  // ===== src/modules/downloader.js =====
const DOWNLOAD_HISTORY_MAX = 120;

const IMAGE_RESIZE_MAP = {
  '2k_max': 2048,
  '1k_max': 1024,
  '960_max': 960,
  '640_max': 640,
  '512_max': 512,
};

const AUDIO_CONTENT_TYPE_EXT = {
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/aac': 'aac',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
};
const downloadHistoryStore = {
  getAll() {
    const list = gmStore.get(DYW_DOWNLOAD_HISTORY_KEY, []);
    return Array.isArray(list) ? list : [];
  },
  add(media, extra = {}) {
    if (!media) return null;
    const list = this.getAll();
    const record = {
      id: media.awemeId || `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      awemeId: media.awemeId || '',
      desc: media.desc || '(无文案)',
      author: media.author?.nickname || '',
      shareUrl: media.shareUrl || '',
      type: extra.type || (media.isPicture ? 'album' : 'video'),
      downloader: extra.downloader || '',
      downloadTime: Date.now(),
    };
    list.unshift(record);
    if (list.length > DOWNLOAD_HISTORY_MAX) list.length = DOWNLOAD_HISTORY_MAX;
    gmStore.set(DYW_DOWNLOAD_HISTORY_KEY, list);
    return record;
  },
  clear() {
    gmStore.set(DYW_DOWNLOAD_HISTORY_KEY, []);
  },
};
function buildMediaFilename(media, options = {}) {
  const cfg = settingsStore.getAll();
  const template = options.template || cfg.filenameTemplate || '{nickname}_{short_id}_{tags}_{desc}';
  const maxLength = Number(options.maxLength || cfg.filenameMaxLength || 80);
  const now = new Date();
  const createDate = media?.createTime ? new Date(media.createTime) : now;
  const tags = Array.isArray(media?.tags) ? media.tags.map((t) => `#${t}`).join('_') : '';
  const ctx = {
    nickname: media?.author?.nickname || 'unknown',
    uid: media?.author?.uid || '',
    id: media?.awemeId || '',
    aweme_id: media?.awemeId || '',
    awemeId: media?.awemeId || '',
    short_id: toShortId(media?.awemeId || ''),
    tags,
    desc: media?.originDesc || media?.desc || '',
    raw_desc: media?.desc || '',
    music_name: media?.music?.title || '',
    now_YYYYMMDD: formatDate(now, 'YYYYMMDD'),
    now_YYYYMMDD_HHmmss: formatDate(now, 'YYYYMMDD_HHmmss'),
    create_time: formatDate(createDate, 'YYYYMMDD_HHmmss'),
    create_date_YYYYMMDD: formatDate(createDate, 'YYYYMMDD'),
    create_date_YYYYMMDD_HHmmss: formatDate(createDate, 'YYYYMMDD_HHmmss'),
    downloadTime: formatDate(now, 'YYYY-MM-DD_HH-mm-ss'),
  };
  const rendered = renderTemplateString(template, ctx, `${ctx.nickname}_${ctx.short_id}`);
  return normalizeBasename(rendered, { maxLength, fallback: `douyin_${ctx.short_id || Date.now()}` });
}
function buildMusicFilename(music, ext = 'mp3') {
  const cfg = settingsStore.getAll();
  const template = cfg.musicFilenameTemplate || '{author}-{title}-{duration}';
  const ctx = {
    author: music?.author || '未知音乐人',
    title: music?.title || '未知音乐',
    album: music?.album || '',
    duration: formatDuration(music?.duration || 0).replace(/:/g, 'm') + 's',
    downloadTime: formatDate(new Date(), 'YYYY-MM-DD_HH-mm-ss'),
  };
  const base = normalizeBasename(renderTemplateString(template, ctx, `${ctx.author}-${ctx.title}`), {
    maxLength: Number(cfg.filenameMaxLength || 80),
    fallback: `douyin_music_${Date.now()}`,
  });
  return `${base}.${ext}`;
}
function selectVideoUrls(media, { mode = null, codec = null } = {}) {
  if (!media) return [];
  const cfg = settingsStore.getAll();
  const targetMode = mode || cfg.downloadVideoMode || 'max';
  const codecPref = codec || cfg.videoDownloadCodec || 'default';
  const bitRates = Array.isArray(media.bitRates) ? [...media.bitRates] : [];

  let candidates = bitRates.filter((b) => b && b.format !== 'dash' && Array.isArray(b.urls) && b.urls.length);

  if (candidates.length && codecPref !== 'default') {
    const wantH265 = codecPref.includes('h265');
    const isPrefer = codecPref.endsWith('_prefer');
    const matched = candidates.filter((b) => Boolean(b.isH265) === wantH265);
    if (matched.length) candidates = matched;
    else if (!isPrefer) candidates = [];
  }

  if (candidates.length > 1 && targetMode !== 'default') {
    const area = (b) => (Number(b.width) || 0) * (Number(b.height) || 0);
    const size = (b) => Number(b.dataSize) || 0;
    if (targetMode === 'max') candidates.sort((a, b) => area(b) - area(a) || size(b) - size(a));
    else if (targetMode === 'min') candidates.sort((a, b) => area(a) - area(b) || size(a) - size(b));
    else if (targetMode === 'max_file') candidates.sort((a, b) => size(b) - size(a));
    else if (targetMode === 'min_file') candidates.sort((a, b) => size(a) - size(b));
    else {
      const kwMap = {
        '4K': ['4k', '4096', '2160'],
        '2K': ['2k', '2048', '1440'],
        '1080P': ['1080'],
        '720P': ['720'],
        '540P': ['540'],
        '360P': ['360'],
      };
      const kws = kwMap[targetMode] || [];
      if (kws.length) {
        const matched = candidates.filter((b) => {
          const gear = `${b.gearName} ${b.width}x${b.height}`.toLowerCase();
          return kws.some((kw) => gear.includes(kw));
        });
        if (matched.length) candidates = matched;
      }
    }
  }

  const urls = [];
  for (const b of candidates) urls.push(...b.urls);
  if (codecPref === 'default' || codecPref.includes('h264')) {
    if (media.playApi) urls.push(media.playApi);
  }
  if (codecPref === 'default' || codecPref.includes('h265')) {
    if (media.playApiH265) urls.push(media.playApiH265);
  }
  if (!urls.length) {
    for (const b of bitRates) urls.push(...(b.urls || []));
    if (media.playApi) urls.push(media.playApi);
    if (media.playApiH265) urls.push(media.playApiH265);
  }
  return [...new Set(urls.map(fixHttpUrl).filter(Boolean))];
}
async function processImageBlob(blob, cfg = settingsStore.getAll()) {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    return { blob, ext: null };
  }
  const convertCodec = cfg.imageConvertCodec || 'default';
  const resizeCodec = cfg.imageResizeCodec || 'default';
  const maxEdge = IMAGE_RESIZE_MAP[resizeCodec] || Infinity;
  if (convertCodec === 'default' && !Number.isFinite(maxEdge)) {
    return { blob, ext: null };
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return { blob, ext: null };
  }
  const needFormat = convertCodec !== 'default';
  const needResize = bitmap.width > maxEdge || bitmap.height > maxEdge;
  if (!needFormat && !needResize) {
    bitmap.close?.();
    return { blob, ext: null };
  }

  const scale = Number.isFinite(maxEdge) ? Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height)) : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  let mime = blob.type || 'image/jpeg';
  if (convertCodec === 'png') mime = 'image/png';
  else if (convertCodec === 'jpg') mime = 'image/jpeg';
  else if (convertCodec === 'webp') mime = 'image/webp';

  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const quality = Math.min(1, Math.max(0.1, (Number(cfg.imageQuality) || 85) / 100));
  const outBlob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { blob: outBlob || blob, ext };
}
function triggerBlobDownload(blob, filename) {
  if (typeof document === 'undefined') return false;
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.style.display = 'none';
  a.href = url;
  a.download = normalizeFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}
function guessExtFromResponse(url, contentType = '', fallbackExt = 'mp4', mediaType = 'video') {
  const mime = String(contentType).split(';')[0].trim().toLowerCase();
  if (AUDIO_CONTENT_TYPE_EXT[mime]) return AUDIO_CONTENT_TYPE_EXT[mime];
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'video/mp4') return mediaType === 'audio' ? 'm4a' : 'mp4';
  try {
    const m = new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i);
    if (m && m[1].toLowerCase() !== 'image') return m[1].toLowerCase();
  } catch {
    // ignore
  }
  return fallbackExt;
}

const DYW_KNOWN_MEDIA_EXT_RE = /\.(mp4|mov|webm|m4v|jpg|jpeg|png|webp|gif|avif|mp3|m4a|aac|ogg|wav|flac)$/i;

function applyMediaExt(filenameBase, ext) {
  const base = String(filenameBase || 'douyin_file');
  if (base.toLowerCase().endsWith(`.${ext.toLowerCase()}`)) return base;
  return `${base.replace(DYW_KNOWN_MEDIA_EXT_RE, '')}.${ext}`;
}
async function downloadResourceUrls(
  urls,
  filenameBase,
  { media = null, mediaType = 'video', fallbackExt = 'mp4', signal = null } = {},
) {
  const candidates = [...new Set((Array.isArray(urls) ? urls : [urls]).map(fixHttpUrl).filter(Boolean))];
  if (!candidates.length) return { ok: false, message: '未找到可用下载地址' };

  const cfg = settingsStore.getAll();
  const downloader = cfg.usingDownloader || 'browser';

  if (downloader !== 'browser') {
    const defaultExt = mediaType === 'image' ? 'jpg' : mediaType === 'audio' ? 'mp3' : fallbackExt;
    for (const url of candidates) {
      if (signal?.aborted) throw new Error('TASK_CANCELLED');
      const inferredExt = guessExtFromResponse(url, '', defaultExt);
      const filename = applyMediaExt(filenameBase, inferredExt);
      try {
        const ok = await launchExternalDownloader({
          type: downloader,
          url,
          filename,
          media,
          mediaType,
          config: cfg.downloaderConfig?.[downloader] || {},
          signal,
        });
        if (ok) return { ok: true, filename, downloader };
      } catch (err) {
        if (signal?.aborted || err?.message === 'TASK_CANCELLED') throw new Error('TASK_CANCELLED');
        console.warn('[dyw] external downloader attempt failed:', err);
      }
    }
    return { ok: false, message: `外部下载器(${downloader})调用失败，请检查端口与服务状态` };
  }

  let lastError = '下载失败';
  for (const url of candidates) {
    if (signal?.aborted) throw new Error('TASK_CANCELLED');
    try {
      const resp = await fetch(url, signal ? { signal } : undefined);
      if (!resp.ok) {
        lastError = `HTTP ${resp.status}`;
        continue;
      }
      const ct = resp.headers.get('content-type') || '';
      let blob = await resp.blob();
      let ext = guessExtFromResponse(url, ct, mediaType === 'image' ? 'jpg' : fallbackExt, mediaType);

      if (mediaType === 'image' || ct.startsWith('image/') || blob.type.startsWith('image/')) {
        const processed = await processImageBlob(blob, cfg);
        blob = processed.blob;
        if (processed.ext) ext = processed.ext;
      }
      const finalName = applyMediaExt(filenameBase, ext);
      triggerBlobDownload(blob, finalName);
      return { ok: true, filename: finalName, downloader: 'browser' };
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError' || err?.message === 'TASK_CANCELLED') {
        throw new Error('TASK_CANCELLED');
      }
      lastError = err?.message || '网络请求异常';
      // Fallback to GM_download if CORS blocks fetch
      if (typeof GM_download === 'function') {
        const ext = guessExtFromResponse(url, '', mediaType === 'image' ? 'jpg' : mediaType === 'audio' ? 'mp3' : fallbackExt);
        const finalName = normalizeFilename(applyMediaExt(filenameBase, ext));
        const gmOk = await new Promise((resolve) => {
          try {
            GM_download({
              url,
              name: finalName,
              headers: { Referer: typeof location !== 'undefined' ? location.href : 'https://www.douyin.com/' },
              onload: () => resolve(true),
              onerror: () => resolve(false),
              ontimeout: () => resolve(false),
            });
          } catch {
            resolve(false);
          }
        });
        if (gmOk) return { ok: true, filename: finalName, downloader: 'gm_download' };
      }
    }
  }
  return { ok: false, message: lastError };
}
async function downloadMediaItem(rawMedia, { addHistory = true, onProgress = null, signal = null } = {}) {
  const media = rawMedia?.awemeId && rawMedia?.author ? rawMedia : normalizeAwemeData(rawMedia);
  if (!media) return { ok: false, reason: 'missing_media', message: '未找到当前媒体信息' };
  const baseName = buildMediaFilename(media);

  if (media.isPicture && !media.images?.length) {
    return { ok: false, reason: 'no_valid_media', message: '图集缺少资源，请在本页打开作品或重新同步收藏后重试' };
  }
  if (media.isPicture) {
    let okCount = 0;
    const engines = new Set();
    let lastMsg = '';
    for (let i = 0; i < media.images.length; i++) {
      if (signal?.aborted) throw new Error('TASK_CANCELLED');
      const img = media.images[i];
      onProgress?.(`下载图集 (${i + 1}/${media.images.length})`);
      const itemBase = `${baseName}_${i + 1}`;
      const res = img.isLivePhoto && img.videoUrls?.length
        ? await downloadResourceUrls(img.videoUrls, itemBase, { media, mediaType: 'video', fallbackExt: 'mp4', signal })
        : await downloadResourceUrls(img.urls, itemBase, { media, mediaType: 'image', fallbackExt: 'jpg', signal });
      if (res.ok) { okCount++; engines.add(res.downloader); }
      else lastMsg = res.message || lastMsg;
    }
    if (okCount === media.images.length) {
      if (addHistory) downloadHistoryStore.add(media, { type: 'album', downloader: [...engines].join(' / ') });
      return { ok: true, count: okCount };
    }
    return { ok: false, reason: 'no_valid_media', count: okCount, message: `图集成功 ${okCount}/${media.images.length}，${lastMsg || '部分资源不可用'}` };
  }

  const videoUrls = selectVideoUrls(media);
  if (!videoUrls.length) return { ok: false, reason: 'no_valid_media', message: '缺少视频地址，请在本页打开作品或重新同步收藏后重试' };
  onProgress?.('正在下载视频...');
  const res = await downloadResourceUrls(videoUrls, baseName, { media, mediaType: 'video', fallbackExt: 'mp4', signal });
  if (res.ok) {
    if (addHistory) downloadHistoryStore.add(media, { type: 'video', downloader: res.downloader });
    return { ok: true, filename: res.filename };
  }
  return { ok: false, reason: 'download_failed', message: (res.message || '视频下载失败') + '，若链接过期请重新同步收藏' };
}
async function downloadMediaCover(rawMedia, { signal = null } = {}) {
  const media = rawMedia?.awemeId && rawMedia?.author ? rawMedia : normalizeAwemeData(rawMedia);
  if (!media || !media.coverUrl) return { ok: false, reason: 'no_cover', message: '未找到封面地址' };
  const baseName = `cover_${buildMediaFilename(media)}`;
  const res = await downloadResourceUrls([media.coverUrl], baseName, { media, mediaType: 'image', fallbackExt: 'jpg', signal });
  return res.ok ? { ok: true, filename: res.filename } : { ok: false, reason: 'cover_download_failed', message: res.message };
}
function msToAssTime(ms) {
  const totalSec = Math.max(0, Number(ms) || 0) / 1000;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}
function convertDanmakuToAss(list, { title = 'Douyin Danmaku', playResX = 1920, playResY = 1080 } = {}) {
  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    `Title: ${title}`,
    'Collisions: Normal',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Default,Arial,24,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,10,0',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ].join('\n');

  const events = (Array.isArray(list) ? list : []).map((d) => {
    const startMs = Number(d.time ?? d.start ?? d.offsetTime ?? 0);
    const text = String(d.content ?? d.text ?? '').replace(/[\r\n]+/g, ' ');
    return `Dialogue: 0,${msToAssTime(startMs)},${msToAssTime(startMs + 3000)},Default,,0,0,0,,${text}`;
  });
  return `${header}\n${events.join('\n')}\n`;
}
function exportCurrentDanmakuAss(player = getDouyinPlayer(), media = null) {
  const list = player?.danmaku?.main?.data || [];
  if (!list.length) return { ok: false, message: '当前视频暂无已加载弹幕' };
  const norm = media || getCurrentActiveMedia();
  const ass = convertDanmakuToAss(list, {
    title: norm?.desc?.slice(0, 40) || 'Douyin Danmaku',
    playResX: norm?.width || 1920,
    playResY: norm?.height || 1080,
  });
  const base = norm ? buildMediaFilename(norm) : `danmaku_${Date.now()}`;
  triggerBlobDownload(new Blob([ass], { type: 'text/plain;charset=utf-8' }), `${base}.ass`);
  return { ok: true, count: list.length };
}
async function captureVideoFrame({ copy = false } = {}) {
  const video = readActiveVideoElement();
  if (!video || !video.videoWidth || !video.videoHeight) {
    return { ok: false, message: '未找到正在播放的视频帧' };
  }
  let blob = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    blob = await new Promise((resolve, reject) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/png');
      } catch (err) {
        reject(err);
      }
    });
  } catch (err) {
    const isTainted = /security|tainted/i.test(String(err?.name || err?.message || ''));
    return {
      ok: false,
      message: isTainted ? '当前视频流受跨域限制，无法直接截取视频帧' : `视频帧截取失败: ${err?.message || err}`,
    };
  }
  if (!blob) return { ok: false, message: '视频帧截取失败' };
  if (copy) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return { ok: true, message: '已复制当前视频帧到剪贴板' };
    } catch {
      triggerBlobDownload(blob, `frame_${Date.now()}.png`);
      return { ok: true, message: '剪贴板写入受限，已改为下载 PNG' };
    }
  }
  triggerBlobDownload(blob, `frame_${Date.now()}.png`);
  return { ok: true, message: '已下载当前视频帧' };
}
function getCurrentActiveMedia(fallbackEl = null) {
  let raw = readPlayerMedia(getDouyinPlayer());
  if (!raw && fallbackEl) {
    raw = readAwemeInfoFromElement(fallbackEl);
  }
  if (!raw && typeof document !== 'undefined') {
    const activeContainer =
      document.querySelector('#sliderVideo[data-e2e="feed-active-video"]') ||
      document.querySelector('[data-e2e="feed-active-video"]');
    if (activeContainer) raw = readAwemeInfoFromElement(activeContainer);
  }
  if (!raw) return null;
  const id = String(raw.awemeId ?? raw.aweme_id ?? '');
  if (id && awemeCache.has(id)) return awemeCache.get(id);
  return normalizeAwemeData(raw, 'dom');
}
function initExtraMediaDownloaders({ onNotify } = {}) {
  if (typeof document === 'undefined') return () => {};
  let lastHoveredEmoticonSrc = '';
  const onPointerOver = (ev) => {
    const img = ev.target?.closest?.('[data-e2e="comment-item"] img, [data-e2e="comment-list"] img, [class*="comment"] img');
    if (img?.src && !img.closest('[class*="avatar"]')) {
      lastHoveredEmoticonSrc = img.currentSrc || img.src;
    }
  };
  document.addEventListener('pointerover', onPointerOver, { passive: true, capture: true });

  const observer = new MutationObserver((mutations) => {
    const cfg = settingsStore.getAll();
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        // 1. 评论区表情包 Tooltip 注入下载按钮
        if (cfg.userMusicDownload && node.classList?.contains('semi-portal')) {
          const tc = node.querySelector('.semi-tooltip-wrapper .semi-tooltip-content');
          if (tc && tc.textContent?.includes('添加到表情') && !tc.querySelector('.dyw-emoticon-dl')) {
            const portalImg = node.querySelector('img');
            const imgSrc = portalImg?.currentSrc || portalImg?.src || lastHoveredEmoticonSrc;
            if (imgSrc) {
              const btn = document.createElement('div');
              btn.className = 'dyw-emoticon-dl';
              btn.textContent = '下载表情包';
              btn.style.cssText = 'cursor:pointer;padding-top:4px;color:#fe2c55;font-weight:600;';
              btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                downloadResourceUrls([imgSrc], `douyin_emoticon_${Date.now()}`, { mediaType: 'image', fallbackExt: 'png' });
                onNotify?.('开始下载表情包', 'info');
              });
              tc.appendChild(btn);
            }
          }
        }

        // 2. 全屏查看图片模态框注入下载按钮
        if (node.parentElement === document.body && node.classList?.length === 0) {
          setTimeout(() => {
            if (!node.isConnected) return;
            const closeIcon = node.querySelector('#svg_icon_ic_close');
            const img = node.querySelector('img');
            const container = img?.closest('div[style*="transform: scale(1)"] > div') || img?.parentElement;
            if (!closeIcon || !img?.src || !container || container.querySelector('.dyw-modal-img-dl')) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'dyw-modal-img-dl';
            btn.textContent = '下载图片';
            btn.style.cssText = 'position:absolute;bottom:32px;right:32px;z-index:99999;padding:6px 14px;border:0;border-radius:999px;background:rgba(254,44,85,0.9);color:#fff;font-size:13px;cursor:pointer;';
            btn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              downloadResourceUrls([img.src], `douyin_image_${Date.now()}`, { mediaType: 'image', fallbackExt: 'jpg' });
              onNotify?.('开始下载图片', 'info');
            });
            container.appendChild(btn);
          }, 60);
        }

        // 3. 用户主页「收藏-音乐」卡片下载按钮
        if (cfg.userMusicDownload && location.pathname.startsWith('/user/')) {
          const cards = node.matches?.('.collect-music-player')
            ? [node]
            : [...(node.querySelectorAll?.('.collect-music-player') || [])];
          for (const card of cards) {
            injectUserMusicButton(card, onNotify);
          }
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Initial scan for music cards
  if (settingsStore.get('userMusicDownload') && location.pathname.startsWith('/user/')) {
    document.querySelectorAll('.collect-music-player').forEach((card) => injectUserMusicButton(card, onNotify));
  }
  return () => {
    observer.disconnect();
    document.removeEventListener('pointerover', onPointerOver, { capture: true });
  };
}

function injectUserMusicButton(card, onNotify) {
  if (!card || card.querySelector('.dyw-user-music-dl')) return;
  if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dyw-user-music-dl';
  btn.title = '下载收藏音乐';
  btn.textContent = '↓';
  btn.style.cssText = 'position:absolute;top:10px;right:44px;width:24px;height:24px;border:1px solid rgba(255,255,255,0.2);border-radius:6px;background:rgba(24,25,28,0.85);color:#fff;cursor:pointer;z-index:5;font-size:13px;line-height:1;';
  btn.addEventListener('click', async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const info = readMusicInfoFromElement(card);
    if (!info) {
      onNotify?.('未读取到音乐信息', 'error');
      return;
    }
    const playUrl = info.playUrl || info.play_url || {};
    const urls = [...new Set([...(playUrl.urlList || []), ...(playUrl.url_list || []), playUrl.uri].filter((u) => typeof u === 'string' && /^https?:|^\/\//.test(u)))];
    if (!urls.length) {
      onNotify?.('该音乐暂无可用下载地址', 'error');
      return;
    }
    const musicObj = {
      author: info.author || info.ownerNickname || '未知作者',
      title: info.title || info.musicName || '未知音乐',
      album: info.album || '',
      duration: Number(info.duration || 0),
    };
    btn.disabled = true;
    onNotify?.(`正在下载音频：${musicObj.title}`, 'info');
    const res = await downloadResourceUrls(urls, buildMusicFilename(musicObj, 'mp3'), { mediaType: 'audio', fallbackExt: 'mp3' });
    btn.disabled = false;
    onNotify?.(res.ok ? `已下载：${res.filename}` : `音频下载失败：${res.message}`, res.ok ? 'success' : 'error');
  });
  card.appendChild(btn);
}

  // ===== src/modules/batch-download.js =====
const PROFILE_CARD_SELECTOR = '.waterfall-videoCardContainer[href], a[href*="/video/"][target="_blank"], a[href*="/note/"][target="_blank"]';
const PROFILE_STATE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
function getProfileKey() {
  if (typeof location === 'undefined') return 'global';
  const segs = location.pathname.split('/').filter(Boolean);
  if (segs[0] === 'user' && segs[1]) {
    const tab = new URLSearchParams(location.search).get('showTab') || 'post';
    return `user:${segs[1]}:${tab}`;
  }
  return 'workbench:queue';
}
function scanProfileFeedCards() {
  if (typeof document === 'undefined') return [];
  const items = [];
  const seen = new Set();
  for (const card of document.querySelectorAll(PROFILE_CARD_SELECTOR)) {
    if (card.closest('#dyw-root')) continue;
    const raw = readAwemeInfoFromElement(card);
    if (!raw) continue;
    const norm = cacheAwemeItem(raw, 'dom') || normalizeAwemeData(raw, 'dom');
    if (!norm || seen.has(norm.awemeId)) continue;
    seen.add(norm.awemeId);
    items.push(norm);
  }
  return items;
}

function resolveQueuedMedia(item) {
  const cached = awemeCache.get(item.awemeId);
  const playable = m => m?.isPicture ? m.images?.length : m?.playApi || m?.playApiH265 || m?.bitRates?.length;
  if (playable(cached)) return cached;
  if (playable(item)) return item;
  const current = typeof document === 'undefined' ? null : getCurrentActiveMedia();
  return current?.awemeId === item.awemeId && playable(current) ? current : item;
}
class BatchDownloadQueue {
  constructor() {
    this.events = createSimpleEmitter();
    this.items = new Map(); // awemeId -> normalizedMedia
    this.selectedIds = new Set();
    this.downloadedIds = new Set();
    this.coverDownloadedIds = new Set();
    this.coverFailedItems = {};
    this.failedItems = {}; // awemeId -> { reason, message, count, updatedAt }
    this.itemStatuses = {}; // awemeId -> 'pending' | 'running' | 'success' | 'failed'
    this.logs = [];
    this.running = false;
    this.paused = false;
    this.downloadType = 'content'; // 'content' | 'cover'
    this.concurrency = 2;
    this.controller = null;
    this.profileKey = 'workbench:queue';
    this._runEpoch = 0;
  }

  on(event, fn) {
    return this.events.on(event, fn);
  }

  async loadPersistedState(key = getProfileKey()) {
    if (this.running) return;
    const request = ++this._runEpoch;
    const rec = await idbStore.get('profile_jobs', key);
    if (request !== this._runEpoch || this.running) return;
    if (key !== this.profileKey) this.itemStatuses = {};
    this.profileKey = key;
    if (rec && Date.now() - (rec.updatedAt || 0) < PROFILE_STATE_TTL_MS) {
      this.downloadedIds = new Set(rec.downloadedIds || []);
      this.coverDownloadedIds = new Set(rec.coverDownloadedIds || []);
      this.coverFailedItems = { ...rec.coverFailedItems };
      this.failedItems = rec.failedItems && typeof rec.failedItems === 'object' ? { ...rec.failedItems } : {};
    } else {
      this.downloadedIds = new Set();
      this.coverDownloadedIds = new Set();
      this.failedItems = {};
      this.coverFailedItems = {};
    }
    this.events.emit('change', this.getSnapshot());
  }

  async savePersistedState() {
    await idbStore.put('profile_jobs', {
      key: this.profileKey,
      downloadedIds: [...this.downloadedIds],
      coverDownloadedIds: [...this.coverDownloadedIds],
      coverFailedItems: this.coverFailedItems,
      failedItems: this.failedItems,
      updatedAt: Date.now(),
    });
  }

  addItems(mediaList, { select = true } = {}) {
    let added = 0;
    for (const raw of mediaList || []) {
      const norm = raw?.awemeId && raw?.author ? raw : normalizeAwemeData(raw);
      if (!norm) continue;
      if (!this.items.has(norm.awemeId)) added++;
      this.items.set(norm.awemeId, resolveQueuedMedia(norm));
      if (select) this.selectedIds.add(norm.awemeId);
    }
    this.events.emit('change', this.getSnapshot());
    return added;
  }

  scanCurrentPage() {
    const scanned = scanProfileFeedCards();
    return this.addItems(scanned, { select: false });
  }

  setSelected(awemeId, checked) {
    if (checked) this.selectedIds.add(awemeId);
    else this.selectedIds.delete(awemeId);
    this.events.emit('change', this.getSnapshot());
  }

  selectMany(ids, checked) {
    for (const id of ids) {
      if (checked) this.selectedIds.add(id);
      else this.selectedIds.delete(id);
    }
    this.events.emit('change', this.getSnapshot());
  }

  clearQueue() {
    if (this.running) return;
    this.items.clear();
    this.selectedIds.clear();
    this.itemStatuses = {};
    this.logs = [];
    this.events.emit('change', this.getSnapshot());
  }

  async resetProgress() {
    this._runEpoch++;
    if (this.running) this.stop();
    this.downloadedIds.clear();
    this.coverDownloadedIds.clear();
    this.failedItems = {};
    this.coverFailedItems = {};
    this.itemStatuses = {};
    this.logs = [];
    await idbStore.del('profile_jobs', this.profileKey);
    this.events.emit('change', this.getSnapshot());
  }

  pushLog(status, message, media = null) {
    this.logs.push({
      time: Date.now(),
      status,
      message,
      awemeId: media?.awemeId || '',
      desc: media?.desc || '',
    });
    if (this.logs.length > 200) this.logs.splice(0, this.logs.length - 200);
    this.events.emit('log', this.logs);
  }

  pause() {
    if (!this.running || !this.controller) return;
    this.controller.pause();
    this.paused = true;
    this.pushLog('info', '已暂停任务');
    this.events.emit('change', this.getSnapshot());
  }

  resume() {
    if (!this.running || !this.controller) return;
    this.controller.resume();
    this.paused = false;
    this.pushLog('info', '已恢复任务');
    this.events.emit('change', this.getSnapshot());
  }

  stop() {
    if (this.controller) this.controller.cancel();
    this.paused = false;
    this.pushLog('info', '已请求停止任务');
    this.events.emit('change', this.getSnapshot());
  }

  async start({ downloadType = 'content', concurrency = 2, onlyFailed = false } = {}) {
    if (this.running) throw new Error('已有批量下载任务正在运行');
    this.downloadType = downloadType;
    this.concurrency = Math.min(5, Math.max(1, Number(concurrency) || 1));

    const doneSet = downloadType === 'cover' ? this.coverDownloadedIds : this.downloadedIds;
    const failures = downloadType === 'cover' ? this.coverFailedItems : this.failedItems;
    const candidateIds = onlyFailed
      ? Object.keys(failures).filter((id) => this.items.has(id))
      : [...this.selectedIds].filter((id) => this.items.has(id) && (!doneSet.has(id) || Boolean(failures[id])));

    if (!candidateIds.length) {
      throw new Error(onlyFailed ? '没有可重试的失败项' : '没有待下载的选中项');
    }

    const epoch = ++this._runEpoch;
    this.running = true;
    this.paused = false;
    this.controller = createPauseController();
    const signal = this.controller.getSignal();
    this.itemStatuses = {};
    for (const id of candidateIds) this.itemStatuses[id] = 'pending';
    this.pushLog('info', `开始批量下载（${downloadType === 'cover' ? '封面' : '内容'}，共 ${candidateIds.length} 项，并发 ${this.concurrency}）`);
    this.events.emit('change', this.getSnapshot());

    try {
      await runWithConcurrency(
        candidateIds,
        this.concurrency,
        async (awemeId) => {
          if (epoch !== this._runEpoch) return;
          const media = this.items.get(awemeId) || awemeCache.get(awemeId);
          if (!media) {
            this.itemStatuses[awemeId] = 'failed';
            failures[awemeId] = {
              reason: 'cache_miss',
              message: '缓存中未找到作品数据',
              count: (failures[awemeId]?.count || 0) + 1,
              updatedAt: Date.now(),
            };
            this.pushLog('failed', `缺少缓存数据 (${awemeId})`);
            this.events.emit('change', this.getSnapshot());
            return;
          }

          this.itemStatuses[awemeId] = 'running';
          this.pushLog('running', `开始下载：${String(media.desc || '').slice(0, 32) || awemeId}`, media);
          this.events.emit('change', this.getSnapshot());

          let res;
          try {
            const resolved = resolveQueuedMedia(media);
            res = downloadType === 'cover'
              ? await downloadMediaCover(resolved, { signal })
              : await downloadMediaItem(resolved, { addHistory: true, signal });
          } catch (err) {
            res = { ok: false, message: err.message || '下载异常' };
          }
          if (signal.aborted) {
            if (epoch === this._runEpoch) this.itemStatuses[awemeId] = 'pending';
            throw new Error('TASK_CANCELLED');
          }
          if (epoch !== this._runEpoch) return;

          if (res.ok) {
            this.itemStatuses[awemeId] = 'success';
            doneSet.add(awemeId);
            delete failures[awemeId];
            this.pushLog('success', `已提交下载：${String(media.desc || '').slice(0, 32) || awemeId}`, media);
          } else {
            this.itemStatuses[awemeId] = 'failed';
            failures[awemeId] = {
              reason: res.reason || 'download_failed',
              message: res.message || '下载失败',
              count: (failures[awemeId]?.count || 0) + 1,
              updatedAt: Date.now(),
              desc: media.desc || '',
            };
            this.pushLog('failed', `下载失败：${res.message || '未知原因'}`, media);
          }

          await this.savePersistedState();
          this.events.emit('change', this.getSnapshot());
          await randomSleep(300, 600);
        },
        this.controller,
      );
      if (epoch === this._runEpoch) {
        this.pushLog('info', '批量下载任务已完成');
      }
    } catch (err) {
      if (epoch === this._runEpoch) {
        if (err?.message === 'TASK_CANCELLED') {
          this.pushLog('info', '批量下载已停止');
        } else {
          this.pushLog('failed', `任务异常：${err?.message || err}`);
        }
      }
    } finally {
      this.running = false;
      this.paused = false;
      this.controller = null;
      this.events.emit('change', this.getSnapshot());
    }
  }

  getSnapshot(type = this.downloadType) {
    const itemStatuses = type === this.downloadType ? { ...this.itemStatuses } : {};
    const statuses = Object.values(itemStatuses);
    const failures = type === 'cover' ? this.coverFailedItems : this.failedItems;
    const failedItems = Object.fromEntries(Object.entries(failures).filter(([id]) => this.items.has(id)));
    const done = type === 'cover' ? this.coverDownloadedIds : this.downloadedIds;
    const inQueue = ids => [...this.items.keys()].filter(id => ids.has(id)).length;
    return {
      profileKey: this.profileKey,
      running: this.running,
      paused: this.paused,
      downloadType: this.downloadType,
      concurrency: this.concurrency,
      items: [...this.items.values()],
      selectedIds: new Set(this.selectedIds),
      downloadedIds: new Set(this.downloadedIds),
      coverDownloadedIds: new Set(this.coverDownloadedIds),
      failedItems,
      itemStatuses,
      logs: this.logs.slice(),
      counts: {
        total: this.items.size,
        selected: this.selectedIds.size,
        pending: [...this.selectedIds].filter(id => this.items.has(id) && (!done.has(id) || failedItems[id])).length,
        downloaded: inQueue(this.downloadedIds),
        coverDownloaded: inQueue(this.coverDownloadedIds),
        failed: Object.keys(failedItems).length,
        successInRun: statuses.filter((s) => s === 'success').length,
        failedInRun: statuses.filter((s) => s === 'failed').length,
        doneInRun: statuses.filter((s) => s === 'success' || s === 'failed').length,
        totalInRun: statuses.length,
      },
    };
  }
}
const batchDownloadQueue = new BatchDownloadQueue();

  // ===== src/modules/quality-unlock.js =====
let dywQualityUnlockInstalled = false;
let dywAutoQualityTimer = null;
let dywLastAutoQualityClipKey = '';
let dywManualQualityClipKey = '';
let dywManualQualityBound = false;

const DYW_QUALITY_RANK = [
  { value: 2160, patterns: [/4k/i, /2160/i, /超清\s*4k/i] },
  { value: 1440, patterns: [/2k/i, /1440/i] },
  { value: 1080, patterns: [/1080/i, /蓝光/i, /高清\s*1080/i] },
  { value: 720, patterns: [/720/i, /超清/i] },
  { value: 540, patterns: [/540/i, /高清/i] },
  { value: 360, patterns: [/360/i, /标清/i, /流畅/i] },
  { value: 0, patterns: [/智能/i, /自动/i] },
];
function parseClarityLabelValue(text) {
  const s = String(text || '').trim();
  if (!s) return -1;
  for (const item of DYW_QUALITY_RANK) {
    if (item.patterns.some((re) => re.test(s))) return item.value;
  }
  return -1;
}

function patchAbTestStorage(win) {
  try {
    if (!win?.localStorage) return;
    for (let i = 0; i < win.localStorage.length; i++) {
      const key = win.localStorage.key(i);
      if (!key || !key.startsWith('__tea_sdk_ab_version_')) continue;
      const parsed = safeJsonParse(win.localStorage.getItem(key), null);
      if (!parsed || typeof parsed !== 'object') continue;
      let changed = false;
      const data = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      const patchField = (obj, k, v) => {
        if (obj && typeof obj === 'object') {
          if (obj[k]?.val !== undefined) {
            if (obj[k].val !== v) {
              obj[k].val = v;
              changed = true;
            }
          } else if (obj[k] !== v) {
            obj[k] = { val: v };
            changed = true;
          }
        }
      };
      patchField(data, 'has_2k', 1);
      patchField(data, 'has_hdr', 1);
      patchField(data, 'exposure_defination', 1);
      if (changed) {
        win.localStorage.setItem(key, JSON.stringify(parsed));
      }
    }
  } catch {
    // ignore storage quota / access errors
  }
}
function installQualityUnlock() {
  if (dywQualityUnlockInstalled) return;
  if (!settingsStore.get('unlockHigherQuality')) return;

  const win = getUnsafeWindow();
  if (!win) return;
  dywQualityUnlockInstalled = true;

  // 1. Hardware concurrency & deviceMemory hints
  try {
    if (win.navigator) {
      if ((win.navigator.hardwareConcurrency || 0) < 8) {
        Object.defineProperty(win.navigator, 'hardwareConcurrency', {
          configurable: true,
          get: () => 8,
        });
      }
      if ((win.navigator.deviceMemory || 0) < 8) {
        Object.defineProperty(win.navigator, 'deviceMemory', {
          configurable: true,
          get: () => 8,
        });
      }
    }
  } catch {
    // ignore
  }

  // 2. Safe MediaCapabilities.decodingInfo -> only boost smooth/powerEfficient when browser genuinely supports codec
  try {
    const proto = win.MediaCapabilities?.prototype;
    if (proto && typeof proto.decodingInfo === 'function') {
      const origDecodingInfo = proto.decodingInfo;
      proto.decodingInfo = async function dywDecodingInfo(config) {
        const res = await origDecodingInfo.call(this, config);
        if (
          res?.supported === true &&
          config?.video?.contentType &&
          /hev1|hvc1|av01|vp09|avc1/i.test(config.video.contentType)
        ) {
          return {
            ...res,
            supported: true,
            smooth: true,
            powerEfficient: true,
          };
        }
        return res;
      };
    }
  } catch {
    // ignore
  }

  // 3. WebGL GPU renderer hint (avoid low-tier GPU downgrade in Douyin player)
  try {
    const patchWebGL = (Ctx) => {
      if (!Ctx?.prototype?.getParameter) return;
      const origGetParam = Ctx.prototype.getParameter;
      Ctx.prototype.getParameter = function dywGetParameter(param) {
        if (param === 0x9246) {
          const real = origGetParam.call(this, param);
          if (!real || /swiftshader|llvmpipe|basic render|intel.*hd/i.test(String(real))) {
            return 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11 vs_5_0 ps_5_0, D3D11)';
          }
          return real;
        }
        return origGetParam.call(this, param);
      };
    };
    patchWebGL(win.WebGLRenderingContext);
    patchWebGL(win.WebGL2RenderingContext);
  } catch {
    // ignore
  }

  // 4. Patch localStorage AB test cache & network AB test responses
  patchAbTestStorage(win);

  registerResponseHook((ctx) => {
    if (!ctx.url.includes('/service/2/abtest_config/')) return null;
    const data = safeJsonParse(ctx.responseText, null);
    if (!data || typeof data !== 'object') return null;
    const target = data.data && typeof data.data === 'object' ? data.data : data;
    target.has_2k = { ...(target.has_2k || {}), val: 1 };
    target.has_hdr = { ...(target.has_hdr || {}), val: 1 };
    target.exposure_defination = { ...(target.exposure_defination || {}), val: 1 };
    return JSON.stringify(data);
  });
}

function getCurrentActiveClipKey() {
  const active =
    document.querySelector('#sliderVideo[data-e2e="feed-active-video"], [data-e2e="feed-active-video"]') ||
    document.querySelector('.basePlayerContainer, .douyin-player');
  const fromPlayer = readPlayerMedia(getDouyinPlayer());
  const fromEl = active ? readAwemeInfoFromElement(active) : null;
  const awemeId = String(
    fromEl?.awemeId ?? fromEl?.aweme_id ?? fromPlayer?.awemeId ?? fromPlayer?.aweme_id ?? '',
  );
  if (awemeId) return `aweme:${awemeId}`;
  const video = active?.querySelector?.('video') || document.querySelector('video');
  return `${location.pathname}|${video?.currentSrc || video?.src || ''}`;
}

function selectPreferredClarity() {
  if (typeof document !== 'undefined' && document.hidden) return;
  if (parseDouyinRoute().isLive) return;
  const preferred = Number(settingsStore.get('preferredQuality'));
  if (preferred === -1 || Number.isNaN(preferred)) return;

  const clipKey = getCurrentActiveClipKey();
  if (!clipKey || clipKey === `${location.pathname}|`) return;
  if (dywManualQualityClipKey === clipKey || dywLastAutoQualityClipKey === clipKey) return;

  const activeContainer =
    document.querySelector('#sliderVideo[data-e2e="feed-active-video"]') ||
    document.querySelector('[data-e2e="feed-active-video"]') ||
    document;

  const claritySetting = activeContainer.querySelector(
    'xg-icon.xgplayer-playclarity-setting, dy-icon.douyin-player-playclarity-setting, [data-e2e="video-player-clarity"]',
  );
  if (!claritySetting) return;

  const options = [...claritySetting.querySelectorAll('.item, .virtual .item, li, [role="menuitem"]')].filter((el) => {
    const txt = (el.textContent || '').trim();
    return txt && parseClarityLabelValue(txt) >= 0;
  });
  if (!options.length) return;

  const parsed = options.map((el) => ({
    el,
    text: (el.textContent || '').trim(),
    value: parseClarityLabelValue(el.textContent || ''),
    selected: el.classList.contains('selected') || el.getAttribute('aria-selected') === 'true',
  }));

  let target = null;
  if (preferred === 0) {
    target = parsed.find((p) => p.value === 0) || parsed[0];
  } else {
    const eligible = parsed.filter((p) => p.value > 0 && p.value <= preferred).sort((a, b) => b.value - a.value);
    target = eligible[0] || parsed.filter((p) => p.value > 0).sort((a, b) => b.value - a.value)[0];
  }

  if (!target) return;
  dywLastAutoQualityClipKey = clipKey;
  if (target.selected) return;

  try {
    target.el.click();
  } catch {
    // ignore
  }
}
function initAutoQuality() {
  if (typeof document === 'undefined') return;
  if (!dywManualQualityBound) {
    dywManualQualityBound = true;
    document.addEventListener(
      'click',
      (ev) => {
        if (!ev.isTrusted) return;
        const hit = ev.target?.closest?.(
          'xg-icon.xgplayer-playclarity-setting, dy-icon.douyin-player-playclarity-setting, [data-e2e="video-player-clarity"]',
        );
        if (hit) {
          dywManualQualityClipKey = getCurrentActiveClipKey();
        }
      },
      true,
    );
  }

  const restart = () => {
    if (dywAutoQualityTimer) {
      clearInterval(dywAutoQualityTimer);
      dywAutoQualityTimer = null;
    }
    const pref = Number(settingsStore.get('preferredQuality'));
    if (pref === -1) return;
    dywLastAutoQualityClipKey = '';
    dywAutoQualityTimer = setInterval(selectPreferredClarity, 1200);
    setTimeout(selectPreferredClarity, 500);
  };

  restart();
  watchSettingsChange((curr, prev) => {
    if (curr.preferredQuality !== prev.preferredQuality) {
      dywManualQualityClipKey = '';
      restart();
    }
  });
}

  // ===== src/modules/playback.js =====
const playbackEvents = createSimpleEmitter();

let dywPlaybackInited = false;
let dywPlaybackNetHooksInstalled = false;
let dywVideoMirrored = false;
let dywBottomHideTimer = null;
let dywRightHideTimer = null;
let dywPlaybackLoopTimer = null;
let dywHandledEndedVideo = new WeakSet();
let dywLastAutoFullscreenPath = '';

const DYW_REPORT_URL_PATTERNS = [
  /\/aweme\/v1\/web\/history\/write/i,
  /\/aweme\/v1\/web\/aweme\/stats/i,
  /\/play\/progress/i,
  /\/page\/turn\/offline/i,
  /mcs\.zijieapi\.com/i,
  /mon\.zijieapi\.com/i,
];

const DYW_PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 8, 16];
function isVideoMirrored() {
  return dywVideoMirrored;
}
function toggleVideoMirror(forceValue = null) {
  dywVideoMirrored = typeof forceValue === 'boolean' ? forceValue : !dywVideoMirrored;
  applyPlaybackDynamicCss();
  return dywVideoMirrored;
}

function applyPlaybackDynamicCss() {
  if (typeof document === 'undefined') return;
  const s = settingsStore.getAll();
  const lines = [];

  if (s.videoObjectFit && s.videoObjectFit !== 'default') {
    lines.push(`video { object-fit: ${s.videoObjectFit} !important; }`);
  }
  if (dywVideoMirrored) {
    lines.push(`video { transform: rotateY(180deg) !important; }`);
  }
  if (s.customVideoBgEnable && s.customVideoBgColor) {
    lines.push(`
      #sliderVideo, .basePlayerContainer, .douyin-player, .xgplayer,
      .slider-video, [data-e2e="feed-active-video"] {
        background-color: ${s.customVideoBgColor} !important;
      }
      .xgplayer-poster, .douyin-player-poster, .blur-background, [class*="videoBlur"] {
        opacity: 0 !important;
      }
    `);
  }
  if (s.allowSelectVideoDesc) {
    lines.push(`
      [data-e2e="video-desc"], [data-e2e="detail-video-info-wrap"],
      .video-info-detail, .title, [class*="videoDesc"] {
        user-select: text !important;
        -webkit-user-select: text !important;
      }
    `);
  }
  if (s.collectScrollBar) {
    lines.push(`
      [data-e2e="video-collect-popup"] ::-webkit-scrollbar,
      [class*="collect"] ::-webkit-scrollbar {
        width: 6px !important;
        height: 6px !important;
      }
      [data-e2e="video-collect-popup"] ::-webkit-scrollbar-thumb,
      [class*="collect"] ::-webkit-scrollbar-thumb {
        background: rgba(255, 255, 255, 0.28) !important;
        border-radius: 999px !important;
      }
    `);
  }

  // Immersion modes
  if (s.immersionMode === 'bottom-right' || s.immersionMode === 'all') {
    lines.push(`
      .video-info-wrap, [data-e2e="video-desc"], .positionBox,
      xg-right-grid, [data-e2e="feed-video-right-bar"] {
        opacity: 0 !important;
        pointer-events: none !important;
        transition: opacity 0.2s ease !important;
      }
    `);
  }
  if (s.immersionMode === 'all') {
    lines.push(`
      #douyin-navigation, #douyin-header, header[data-e2e="douyin-header"] {
        display: none !important;
      }
    `);
  }
  if (s.immersionMode === 'hover') {
    lines.push(`
      .video-info-wrap, [data-e2e="video-desc"], xg-right-grid,
      xg-controls, .xgplayer-controls, .douyin-player-controls {
        opacity: 0.02 !important;
        transition: opacity 0.2s ease !important;
      }
      .video-info-wrap:hover, [data-e2e="video-desc"]:hover, xg-right-grid:hover,
      xg-controls:hover, .xgplayer-controls:hover, .douyin-player-controls:hover {
        opacity: 1 !important;
      }
    `);
  }

  // Auto-hide via root attribute
  lines.push(`
    html[data-dyw-hide-bottom="info"] .video-info-wrap,
    html[data-dyw-hide-bottom="both"] .video-info-wrap {
      opacity: 0 !important;
      transition: opacity 0.25s ease !important;
    }
    html[data-dyw-hide-bottom="controls"] xg-controls,
    html[data-dyw-hide-bottom="controls"] .douyin-player-controls,
    html[data-dyw-hide-bottom="both"] xg-controls,
    html[data-dyw-hide-bottom="both"] .douyin-player-controls {
      opacity: 0 !important;
      transition: opacity 0.25s ease !important;
    }
    html[data-dyw-hide-right="1"] .positionBox,
    html[data-dyw-hide-right="1"] [data-e2e="feed-video-right-bar"] {
      opacity: 0 !important;
      transition: opacity 0.25s ease !important;
    }
    .dyw-ts-link {
      color: #25f4ee !important;
      cursor: pointer !important;
      text-decoration: underline dotted !important;
      font-variant-numeric: tabular-nums !important;
    }
    .dyw-uid-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-left: 8px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.86);
      background: rgba(254, 44, 85, 0.22);
      border: 1px solid rgba(254, 44, 85, 0.45);
      cursor: pointer;
    }
    .dyw-uid-pill:hover {
      background: rgba(254, 44, 85, 0.38);
    }
  `);

  addStyleTag('dyw-playback-style', lines.join('\n'));
}
function installPlaybackNetworkHooks() {
  if (dywPlaybackNetHooksInstalled) return;
  dywPlaybackNetHooksInstalled = true;

  registerRequestHook((ctx) => {
    const s = settingsStore.getAll();
    if (s.disableReportPlayRecord && DYW_REPORT_URL_PATTERNS.some((re) => re.test(ctx.url))) {
      return { abort: true, fakeText: '{"status_code":0}' };
    }
    if (s.randomRecommendProfile && /\/aweme\/v1\/web\/tab\/feed/i.test(ctx.url)) {
      // Use unhooked origFetch with credentials: 'omit' to avoid recursion, falling back seamlessly on empty/blocked payloads
      if (ctx.transport === 'fetch' && typeof ctx.origFetch === 'function') {
        return {
          overrideResponsePromise: ctx
            .origFetch(ctx.url, {
              method: 'GET',
              credentials: 'omit',
              mode: 'cors',
            })
            .then(async (r) => {
              if (!r.ok) return '';
              const txt = await r.text();
              const parsed = safeJsonParse(txt, null);
              if (parsed && parsed.status_code === 0 && Array.isArray(parsed.aweme_list) && parsed.aweme_list.length > 0) {
                return txt;
              }
              return '';
            })
            .catch(() => ''),
        };
      }
    }
    return null;
  });

  registerBeaconHook((url) => {
    if (!settingsStore.get('disableReportPlayRecord')) return false;
    return DYW_REPORT_URL_PATTERNS.some((re) => re.test(url));
  });
}

function disableSatisfactionSurvey() {
  if (!settingsStore.get('disableSatisfactionSurvey')) return;
  try {
    localStorage.setItem('questionV1', JSON.stringify({ show: false, timestamp: Date.now() + 86400000 * 365 }));
  } catch {
    // ignore
  }
}

function triggerWebFullscreen() {
  const btn = document.querySelector(
    'xg-icon.xgplayer-page-full-screen, dy-icon.douyin-player-page-full-screen, [data-e2e="video-player-page-fullscreen"]',
  );
  if (btn) {
    btn.click();
    return true;
  }
  dispatchSyntheticKeyEvent(document, { key: 'y', code: 'KeyY', keyCode: 89 });
  return true;
}

function triggerNativeFullscreen() {
  const btn = document.querySelector(
    'xg-icon.xgplayer-fullscreen, dy-icon.douyin-player-fullscreen, [data-e2e="video-player-fullscreen"]',
  );
  if (btn) {
    btn.click();
    return true;
  }
  const video = readActiveVideoElement();
  if (video?.requestFullscreen) {
    video.requestFullscreen().catch(() => {});
    return true;
  }
  return false;
}

function applyPlaybackRate(video, rate) {
  if (!video || !Number.isFinite(rate) || rate <= 0) return;
  if (Math.abs(video.playbackRate - rate) > 0.01) {
    try {
      video.playbackRate = rate;
    } catch {
      // ignore
    }
  }
}
function stepPlaybackRate(delta) {
  const video = readActiveVideoElement();
  const current = video?.playbackRate || Number(settingsStore.get('fixedPlaybackRate')) || 1;
  let idx = DYW_PLAYBACK_RATES.findIndex((r) => r >= current - 0.01);
  if (idx === -1) idx = DYW_PLAYBACK_RATES.indexOf(1);
  const nextIdx = Math.max(0, Math.min(DYW_PLAYBACK_RATES.length - 1, idx + delta));
  const nextRate = DYW_PLAYBACK_RATES[nextIdx];
  settingsStore.patch({ fixedPlaybackRateEnable: true, fixedPlaybackRate: nextRate });
  if (video) applyPlaybackRate(video, nextRate);
  return nextRate;
}

function checkAutoContinuousPlay(video) {
  const mode = settingsStore.get('autoContinuousPlay');
  if (mode === 'off' || !video) return;
  if (dywHandledEndedVideo.has(video)) return;
  dywHandledEndedVideo.add(video);

  video.addEventListener('ended', () => {
    const curMode = settingsStore.get('autoContinuousPlay');
    if (curMode === 'off') return;
    if (curMode === 'sequence-collection') {
      const nextEpBtn = document.querySelector('[data-e2e="mix-next-episode"], .mix-next-btn');
      if (nextEpBtn && !nextEpBtn.disabled) {
        nextEpBtn.click();
        return;
      }
    }
    const nextBtn = document.querySelector('.xgplayer-playswitch-next, [data-e2e="video-switch-next-arrow"]');
    if (nextBtn) {
      nextBtn.click();
    } else {
      dispatchSyntheticKeyEvent(window, { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 });
    }
  });
}

function dismissDialogsAndMasks() {
  const s = settingsStore.getAll();
  if (s.removePauseDialog) {
    const dialogs = document.querySelectorAll('[role="dialog"], .semi-modal, [class*="modal"]');
    for (const dlg of dialogs) {
      if (dlg.closest('#dyw-root')) continue;
      const text = (dlg.textContent || '').trim();
      if (!text || text.length > 300) continue;
      if (/长时间无操作|已暂停播放|继续观看/.test(text)) {
        const resumeBtn = [...dlg.querySelectorAll('button, [role="button"]')].find((b) => /继续|确认|知道了/.test(b.textContent || ''));
        if (resumeBtn) resumeBtn.click();
        else dlg.remove();
      }
    }
  }
  if (s.closeLoginDialog) {
    const closeBtns = document.querySelectorAll(
      '#login-pannel .dy-account-close, [id*="login-full-panel"] [class*="close"], .login-mask-enter-done [class*="close"]',
    );
    for (const btn of closeBtns) {
      if (btn.closest('#dyw-root')) continue;
      if (btn.offsetParent !== null) btn.click();
    }
  }
}

function enhanceCommentTimestamps() {
  if (!settingsStore.get('commentTimeJump')) return;
  const commentNodes = document.querySelectorAll(
    '[data-e2e="comment-item"] span, [data-e2e="comment-list"] p, .comment-item-text',
  );
  const timeRe = /\b(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)\b/g;

  for (const el of commentNodes) {
    if (el.closest('#dyw-root')) continue;
    if (el.dataset.dywTsParsed === '1' || el.children.length > 0) continue;
    const text = el.textContent || '';
    if (!timeRe.test(text)) continue;
    timeRe.lastIndex = 0;
    el.dataset.dywTsParsed = '1';

    const frag = document.createDocumentFragment();
    let lastIndex = 0;
    let match;
    while ((match = timeRe.exec(text)) !== null) {
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const hours = match[1] ? Number(match[1]) : 0;
      const mins = Number(match[2]);
      const secs = Number(match[3]);
      const totalSec = hours * 3600 + mins * 60 + secs;
      const span = document.createElement('span');
      span.className = 'dyw-ts-link';
      span.textContent = match[0];
      span.title = `点击跳转到 ${match[0]}`;
      span.dataset.dywSeekSec = String(totalSec);
      frag.appendChild(span);
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      frag.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    el.textContent = '';
    el.appendChild(frag);
  }
}

function applyExactCounts() {
  if (!settingsStore.get('showExactCounts')) return;
  const activeRoot =
    document.querySelector('#sliderVideo[data-e2e="feed-active-video"]') ||
    document.querySelector('[data-e2e="feed-active-video"]');
  if (!activeRoot) return;
  const raw = readAwemeInfoFromElement(activeRoot);
  if (!raw) return;
  const norm = normalizeAwemeData(raw, 'dom');
  if (!norm) return;

  const map = [
    ['[data-e2e="video-player-digg"] span, [data-e2e="video-player-digg"] div:last-child', norm.stats.diggCount],
    ['[data-e2e="feed-comment-icon"] span, [data-e2e="feed-comment-icon"] div:last-child', norm.stats.commentCount],
    ['[data-e2e="video-player-collect"] span, [data-e2e="video-player-collect"] div:last-child', norm.stats.collectCount],
    ['[data-e2e="video-player-share"] span, [data-e2e="video-player-share"] div:last-child', norm.stats.shareCount],
  ];
  for (const [sel, num] of map) {
    if (!num) continue;
    const node = activeRoot.querySelector(sel);
    if (node && /[万wW]/.test(node.textContent || '')) {
      node.textContent = num.toLocaleString('zh-CN');
    }
  }
}

function injectProfileUidPill() {
  const route = parseDouyinRoute();
  const existingPill = document.querySelector('.dyw-uid-pill');
  if (!settingsStore.get('showUserUid') || route.page !== 'user' || !route.secUid) {
    existingPill?.remove();
    return;
  }

  const headerEl = document.querySelector('[data-e2e="user-info"] h1, [data-e2e="user-detail"] h1');
  if (!headerEl) return;

  const secUid = route.secUid;
  const shortSec = secUid.length > 18 ? `${secUid.slice(0, 10)}...${secUid.slice(-6)}` : secUid;
  if (existingPill) {
    if (existingPill.dataset.secUid === secUid) return;
    existingPill.dataset.secUid = secUid;
    existingPill.dataset.shortSec = shortSec;
    existingPill.textContent = `sec_uid: ${shortSec}`;
    existingPill.title = `点击复制完整 sec_uid: ${secUid}`;
    return;
  }

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'dyw-uid-pill';
  pill.dataset.secUid = secUid;
  pill.dataset.shortSec = shortSec;
  pill.textContent = `sec_uid: ${shortSec}`;
  pill.title = `点击复制完整 sec_uid: ${secUid}`;
  pill.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const curSecUid = pill.dataset.secUid || '';
    const curShort = pill.dataset.shortSec || curSecUid;
    copyToClipboard(curSecUid).then((ok) => {
      pill.textContent = ok ? '已复制 sec_uid' : '复制失败';
      setTimeout(() => {
        if (pill.dataset.secUid === curSecUid) {
          pill.textContent = `sec_uid: ${curShort}`;
        }
      }, 1600);
    });
  });
  headerEl.parentElement?.appendChild(pill);
}

function collapseLeftNavIfNeeded() {
  if (!settingsStore.get('collapseLeftNav')) return;
  const btn = document.querySelector('#douyin-navigation [class*="collapse"], [data-e2e="douyin-nav-collapse"]');
  if (btn && btn.getAttribute('aria-expanded') !== 'false' && !btn.dataset.dywCollapsed) {
    btn.dataset.dywCollapsed = '1';
    btn.click();
  }
}

function setupAutoHideWatchers() {
  const onMove = debounce(() => {
    const s = settingsStore.getAll();
    document.documentElement.removeAttribute('data-dyw-hide-bottom');
    document.documentElement.removeAttribute('data-dyw-hide-right');

    if (dywBottomHideTimer) clearTimeout(dywBottomHideTimer);
    if (dywRightHideTimer) clearTimeout(dywRightHideTimer);

    if (s.autoHideBottomMode && s.autoHideBottomMode !== 'off') {
      dywBottomHideTimer = setTimeout(() => {
        document.documentElement.setAttribute('data-dyw-hide-bottom', s.autoHideBottomMode);
      }, Math.max(500, Number(s.autoHideBottomDelay) || 3000));
    }
    if (s.autoHideRightToolbar) {
      dywRightHideTimer = setTimeout(() => {
        document.documentElement.setAttribute('data-dyw-hide-right', '1');
      }, Math.max(500, Number(s.autoHideRightDelay) || 3000));
    }
  }, 120);

  document.addEventListener('mousemove', onMove, { passive: true });
}

function setupCleanCopyAndClicks() {
  // Clean copy share link
  document.addEventListener('copy', (ev) => {
    if (!settingsStore.get('cleanCopyShareLink')) return;
    try {
      const sel = window.getSelection?.()?.toString() || '';
      if (!sel || !/douyin\.com/i.test(sel)) return;
      const cleaned = cleanShareText(sel);
      if (cleaned !== sel && ev.clipboardData) {
        ev.clipboardData.setData('text/plain', cleaned);
        ev.preventDefault();
      }
    } catch {
      // ignore
    }
  });

  // Comment timestamp seek click + search new tab
  document.addEventListener(
    'click',
    (ev) => {
      const ts = ev.target?.closest?.('.dyw-ts-link');
      if (ts) {
        const sec = Number(ts.dataset.dywSeekSec);
        const video = readActiveVideoElement();
        if (video && Number.isFinite(sec)) {
          video.currentTime = Math.max(0, Math.min(video.duration || sec, sec));
          video.play?.().catch?.(() => {});
        }
        return;
      }

      if (settingsStore.get('searchOpenInNewTab')) {
        const cardLink = ev.target?.closest?.('[data-e2e="search-result"] a[href*="/video/"], [data-e2e="search-result"] a[href*="/note/"]');
        if (cardLink && cardLink.href) {
          ev.preventDefault();
          ev.stopPropagation();
          window.open(cardLink.href, '_blank', 'noopener');
        }
      }
    },
    true,
  );

  // Double click action on video
  document.addEventListener(
    'dblclick',
    (ev) => {
      const action = settingsStore.get('doubleClickAction');
      if (action === 'default' || isEditableTarget(ev.target)) return;
      if (!ev.target?.closest?.('video, .xgplayer, .douyin-player, #sliderVideo')) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (action === 'web-fullscreen') triggerWebFullscreen();
      else if (action === 'fullscreen') triggerNativeFullscreen();
    },
    true,
  );
}

function playbackTick() {
  if (typeof document !== 'undefined' && document.hidden) return;
  const s = settingsStore.getAll();
  const route = parseDouyinRoute();
  if (route.isLive) return;

  const video = readActiveVideoElement();
  if (video) {
    if (s.fixedPlaybackRateEnable) {
      applyPlaybackRate(video, Number(s.fixedPlaybackRate) || 1);
    }
    const videoKey = String(video.currentSrc || video.src || location.pathname);
    if (s.disableAutoPlay && route.page === 'recommend' && !video.paused && video.currentTime < 0.8 && video.dataset.dywAutoPaused !== videoKey) {
      video.dataset.dywAutoPaused = videoKey;
      video.pause();
    }
    if (s.autoContinuousPlay !== 'off') {
      checkAutoContinuousPlay(video);
    }
  }

  if (s.autoWebFullscreen && dywLastAutoFullscreenPath !== location.pathname && ['recommend', 'video', 'follow'].includes(route.page)) {
    dywLastAutoFullscreenPath = location.pathname;
    sleep(600).then(() => {
      const isAlready = Boolean(document.querySelector('.xgplayer-is-cssfullscreen, .douyin-player-page-fullscreen'));
      if (!isAlready) triggerWebFullscreen();
    });
  }

  dismissDialogsAndMasks();
  enhanceCommentTimestamps();
  applyExactCounts();
  injectProfileUidPill();
  collapseLeftNavIfNeeded();
}
function initPlaybackEnhancements() {
  if (dywPlaybackInited || typeof document === 'undefined') return;
  dywPlaybackInited = true;

  installPlaybackNetworkHooks();
  disableSatisfactionSurvey();
  applyPlaybackDynamicCss();
  setupAutoHideWatchers();
  setupCleanCopyAndClicks();
  ensureHotkeyListener();

  // Mirror shortcut (/) and speed shortcuts (Shift+< / Shift+>)
  registerHotkey('video-mirror', '/', () => {
    const on = toggleVideoMirror();
    playbackEvents.emit('toast', { message: on ? '已开启画面水平镜像' : '已关闭画面水平镜像', type: 'info' });
  });
  registerHotkey('speed-down', 'shift+<', () => {
    const rate = stepPlaybackRate(-1);
    playbackEvents.emit('toast', { message: `播放倍速已锁定为 ${rate}x`, type: 'info' });
  });
  registerHotkey('speed-up', 'shift+>', () => {
    const rate = stepPlaybackRate(1);
    playbackEvents.emit('toast', { message: `播放倍速已锁定为 ${rate}x`, type: 'info' });
  });

  dywPlaybackLoopTimer = setInterval(playbackTick, 1200);
  setTimeout(playbackTick, 600);

  onRouteChange(() => {
    dywLastAutoFullscreenPath = '';
    setTimeout(playbackTick, 500);
  });

  watchSettingsChange(() => {
    applyPlaybackDynamicCss();
    disableSatisfactionSurvey();
  });
}

  // ===== src/modules/layout-clean.js =====
let dywLayoutCleanInited = false;
let dywLayoutObserver = null;
let dywApplyingLayoutDom = false;

const DYW_HIDDEN_SLOT_ATTR = 'data-dyw-hidden-slot';
const DYW_HIDDEN_GROUP_ATTR = 'data-dyw-hidden-group';
const DYW_HIDDEN_DIVIDER_ATTR = 'data-dyw-hidden-divider';

const DYW_BASE_COLLAPSE_CSS = `
  [${DYW_HIDDEN_SLOT_ATTR}="1"],
  [${DYW_HIDDEN_GROUP_ATTR}="1"],
  [${DYW_HIDDEN_DIVIDER_ATTR}="1"] {
    display: none !important;
    height: 0 !important;
    min-height: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
    overflow: hidden !important;
  }
`;

const DYW_LAYOUT_CSS_RULES = {
  cleanClientTips: `
    [data-e2e="douyin-header-download-client"],
    [class*="downloadClient"],
    [class*="desktopAppTip"],
    [id*="client-download"],
    #douyin-header :is(div, li):has(> [data-e2e="douyin-header-download-client"]) {
      display: none !important;
    }
  `,
  cleanRechargeBtn: `
    [data-e2e="douyin-header-recharge"],
    a[href*="pay.douyin.com"],
    [class*="rechargeBtn"],
    #douyin-header :is(div, li):has(> [data-e2e="douyin-header-recharge"]),
    #douyin-header :is(div, li):has(> a[href*="pay.douyin.com"]) {
      display: none !important;
    }
  `,
  cleanLeftNav: `
    #douyin-navigation, [data-e2e="douyin-navigation"] {
      display: none !important;
      width: 0 !important;
      min-width: 0 !important;
      flex-basis: 0 !important;
    }
    :root {
      --navigation-width: 0px !important;
      --nav-width: 0px !important;
    }
    #douyin-right-container {
      margin-left: 0 !important;
      padding-left: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      flex: 1 1 100% !important;
    }
    #douyin-header, header[data-e2e="douyin-header"] {
      left: 0 !important;
      width: 100% !important;
    }
  `,
  cleanLeftNavLive: `
    #douyin-navigation a[href*="live.douyin.com"],
    [data-e2e="nav-live"],
    #douyin-navigation :is(div, li):has(> a[href*="live.douyin.com"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-live"]) {
      display: none !important;
    }
  `,
  cleanLeftNavGame: `
    #douyin-navigation a[href*="game"],
    [data-e2e="nav-game"],
    [data-e2e="nav-mini-game"],
    #douyin-navigation :is(div, li):has(> a[href*="game"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-game"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-mini-game"]) {
      display: none !important;
    }
  `,
  cleanLeftNavAiSearch: `
    #douyin-navigation a[href*="/aisearch"],
    #douyin-navigation a[href*="doubao"],
    [data-e2e="nav-ai-search"],
    #douyin-navigation :is(div, li):has(> a[href*="/aisearch"]),
    #douyin-navigation :is(div, li):has(> a[href*="doubao"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-ai-search"]) {
      display: none !important;
    }
  `,
  cleanLeftNavSeries: `
    #douyin-navigation a[href*="/series"],
    #douyin-navigation a[href*="/vs"],
    #douyin-navigation a[href*="/theater"],
    [data-e2e="nav-series"],
    [data-e2e="nav-vs"],
    #douyin-navigation :is(div, li):has(> a[href*="/series"]),
    #douyin-navigation :is(div, li):has(> a[href*="/vs"]),
    #douyin-navigation :is(div, li):has(> a[href*="/theater"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-series"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-vs"]) {
      display: none !important;
    }
  `,
  cleanTopNavRightMenu: `
    #douyin-header [data-e2e="douyin-header-right-menu"] > *:not([data-e2e="header-avatar"]) { display: none !important; }
  `,
  cleanTopNavWallpaper: `
    [data-e2e="header-wallpaper"],
    a[href*="wallpaper"],
    #douyin-header :is(div, li):has(> [data-e2e="header-wallpaper"]),
    #douyin-header :is(div, li):has(> a[href*="wallpaper"]) {
      display: none !important;
    }
  `,
  cleanTopNavAiSearch: `
    #douyin-header [data-e2e="ai-search-btn"],
    #douyin-header a[href*="aisearch"],
    #douyin-header :is(div, li):has(> [data-e2e="ai-search-btn"]),
    #douyin-header :is(div, li):has(> a[href*="aisearch"]) {
      display: none !important;
    }
  `,
  cleanSearchHotspot: `
    [data-e2e="search-hot-list"], [class*="hotSearchPanel"] { display: none !important; }
  `,
  cleanSearchAiAsk: `
    [data-e2e="search-ai-card"], [class*="aiSearchCard"] { display: none !important; }
  `,
  cleanSearchSidebar: `
    [data-e2e="search-right-sidebar"], [class*="searchRightSide"] { display: none !important; }
    :has(> [data-e2e="search-right-sidebar"]) > :not([data-e2e="search-right-sidebar"]),
    :has(> [class*="searchRightSide"]) > :not([class*="searchRightSide"]) {
      max-width: 100% !important;
      flex: 1 1 auto !important;
    }
  `,
  cleanVideoShopAnchor: `
    [data-e2e="video-shop-anchor"], [data-e2e="feed-anchor"],
    .video-anchor-shop, [class*="anchorContainer"] { display: none !important; }
  `,
  cleanVideoDanmaku: `
    xg-danmu, .xgplayer-danmu, .danmakuContainer { display: none !important; }
  `,
  cleanVideoTitleTags: `
    [data-e2e="video-desc"] a[href*="/hashtag/"],
    .video-info-detail a[href*="/hashtag/"] { display: none !important; }
  `,
  cleanVideoAiIdentify: `
    [data-e2e="video-ai-identify"], [class*="aiIdentify"] { display: none !important; }
  `,
  cleanVideoHoverTips: `
    xg-icon .xg-tips, .xgplayer-tip, [class*="hoverTip"] { display: none !important; }
  `,
  cleanRightExpandComment: `
    [data-e2e="feed-comment-expand-btn"] { display: none !important; }
  `,
  cleanCommentAiTab: `
    [data-e2e="comment-ai-tab"], [class*="commentAiSummary"] { display: none !important; }
  `,
  cleanCommentEveryoneSearch: `
    [data-e2e="comment-everyone-search"], [class*="everyoneSearch"] { display: none !important; }
  `,
  cleanHotRightList: `
    [data-e2e="hot-right-list"], [class*="hotBoardSidebar"] { display: none !important; }
    :has(> [data-e2e="hot-right-list"]) > :not([data-e2e="hot-right-list"]),
    :has(> [class*="hotBoardSidebar"]) > :not([class*="hotBoardSidebar"]) {
      max-width: 100% !important;
      flex: 1 1 auto !important;
    }
  `,
  cleanFollowFlashingAvatar: `
    [class*="liveAvatarRing"], [class*="breathingRing"] {
      animation: none !important;
      border-color: transparent !important;
    }
  `,
};

const DYW_PAGE_AMOLED_CSS = `
  html, body,
  #douyin-right-container,
  #douyin-navigation,
  #douyin-header,
  #slidelist,
  #sliderVideo,
  .basePlayerContainer,
  .douyin-player,
  [data-e2e="user-post-list"],
  [data-e2e="comment-list"] {
    background-color: #000000 !important;
  }
  :root {
    --color-bg-b0: #000000 !important;
    --color-bg-b1: #050505 !important;
    --color-bg-b2: #0a0a0a !important;
    --color-bg-b1-white: #000000 !important;
  }
`;

const LEFT_NAV_ITEM_RULES = [
  {
    key: 'cleanLeftNavLive',
    selectors: ['a[href*="live.douyin.com"]', '[data-e2e="nav-live"]'],
    exactTexts: new Set(['直播']),
  },
  {
    key: 'cleanLeftNavGame',
    selectors: ['a[href*="game"]', '[data-e2e="nav-game"]', '[data-e2e="nav-mini-game"]'],
    exactTexts: new Set(['小游戏', '游戏']),
  },
  {
    key: 'cleanLeftNavAiSearch',
    selectors: ['a[href*="/aisearch"]', 'a[href*="doubao"]', '[data-e2e="nav-ai-search"]'],
    exactTexts: new Set(['AI搜索', 'AI抖音']),
  },
  {
    key: 'cleanLeftNavSeries',
    selectors: ['a[href*="/series"]', 'a[href*="/vs"]', 'a[href*="/theater"]', '[data-e2e="nav-series"]', '[data-e2e="nav-vs"]'],
    exactTexts: new Set(['短剧', '放映厅']),
  },
];

const HEADER_SLOT_RULES = [
  {
    key: 'cleanClientTips',
    selectors: ['[data-e2e="douyin-header-download-client"]', '[class*="downloadClient"]', '[class*="desktopAppTip"]', '[id*="client-download"]'],
  },
  {
    key: 'cleanRechargeBtn',
    selectors: ['[data-e2e="douyin-header-recharge"]', 'a[href*="pay.douyin.com"]', '[class*="rechargeBtn"]'],
  },
  {
    key: 'cleanTopNavWallpaper',
    selectors: ['[data-e2e="header-wallpaper"]', 'a[href*="wallpaper"]'],
  },
  {
    key: 'cleanTopNavAiSearch',
    selectors: ['[data-e2e="ai-search-btn"]', 'a[href*="aisearch"]'],
  },
];

const OVERLAY_SLOT_RULES = [
  {
    key: 'cleanCommentEveryoneSearch',
    selectors: ['[data-e2e="comment-everyone-search"]', '[class*="everyoneSearch"]'],
  },
  {
    key: 'cleanCommentAiTab',
    selectors: ['[data-e2e="comment-ai-tab"]', '[class*="commentAiSummary"]'],
  },
  {
    key: 'cleanVideoShopAnchor',
    selectors: ['[data-e2e="video-shop-anchor"]', '[data-e2e="feed-anchor"]', '.video-anchor-shop', '[class*="anchorContainer"]'],
  },
  {
    key: 'cleanVideoAiIdentify',
    selectors: ['[data-e2e="video-ai-identify"]', '[class*="aiIdentify"]'],
  },
];

const INTERACTIVE_SELECTOR = 'a, button, input, [role="button"], [role="menuitem"], [data-e2e^="nav-"]';
const MEDIA_OR_INTERACTIVE_SELECTOR = 'a, button, input, svg, img, canvas, video, [role="button"], [role="menuitem"]';

function normalizeCompactText(text) {
  return String(text || '').replace(/\s+/g, '').trim();
}

function isInsideOwnUi(el) {
  return Boolean(el && typeof el.closest === 'function' && el.closest('#dyw-root'));
}

function isProtectedContainer(el, boundaryRoot) {
  if (!el || el === boundaryRoot) return true;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'BODY' || tag === 'HTML' || tag === 'NAV' || tag === 'HEADER' || tag === 'MAIN') return true;
  if (el.id === 'douyin-navigation' || el.id === 'douyin-header' || el.id === 'douyin-right-container' || el.id === 'dyw-root') {
    return true;
  }
  const e2e = el.getAttribute?.('data-e2e') || '';
  if (e2e === 'douyin-navigation' || e2e === 'douyin-header' || e2e === 'douyin-header-right-menu') {
    return true;
  }
  return false;
}

function isMarkedHidden(el) {
  if (!el || typeof el.getAttribute !== 'function') return false;
  return (
    el.getAttribute(DYW_HIDDEN_SLOT_ATTR) === '1' ||
    el.getAttribute(DYW_HIDDEN_GROUP_ATTR) === '1' ||
    el.getAttribute(DYW_HIDDEN_DIVIDER_ATTR) === '1'
  );
}

function containsNode(parent, child) {
  if (!parent || !child) return false;
  if (parent === child) return true;
  if (typeof parent.contains === 'function') return parent.contains(child);
  let cur = child.parentElement;
  while (cur) {
    if (cur === parent) return true;
    cur = cur.parentElement;
  }
  return false;
}

function hasOtherInteractiveInParent(parent, slot) {
  if (!parent || typeof parent.querySelectorAll !== 'function') return false;
  const nodes = parent.querySelectorAll(INTERACTIVE_SELECTOR);
  for (const node of nodes) {
    if (!containsNode(slot, node)) return true;
  }
  return false;
}

/**
 * Walk up from a matched inner element to its outer single-item wrapper slot
 * without climbing into a multi-item group or protected container.
 */
function findCollapsibleSlot(targetEl, boundaryRoot, maxDepth = 5) {
  if (!targetEl || isInsideOwnUi(targetEl)) return null;
  let slot = targetEl;
  let depth = 0;

  while (depth < maxDepth) {
    const parent = slot.parentElement;
    if (!parent || isProtectedContainer(parent, boundaryRoot)) break;

    const slotText = normalizeCompactText(slot.textContent);
    const parentText = normalizeCompactText(parent.textContent);
    if (parentText && parentText !== slotText) break;
    if (hasOtherInteractiveInParent(parent, slot)) break;

    // Do not merge with a sibling divider inside a flat list container
    const siblings = Array.from(parent.children || []).filter((child) => child !== slot);
    if (siblings.some((sib) => isDividerElement(sib))) break;

    slot = parent;
    depth++;
  }

  return slot;
}
function isDividerElement(el) {
  if (!el || isInsideOwnUi(el)) return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'HR') return true;
  if (el.getAttribute?.('role') === 'separator') return true;

  if (normalizeCompactText(el.textContent)) return false;
  if (typeof el.querySelector === 'function' && el.querySelector(MEDIA_OR_INTERACTIVE_SELECTOR)) {
    return false;
  }

  const cls = String(el.className || '');
  if (/(divider|separator|split|line|border)/i.test(cls)) return true;

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    try {
      const style = window.getComputedStyle(el);
      const height = parseFloat(style.height) || 0;
      const borderTop = parseFloat(style.borderTopWidth) || 0;
      const borderBottom = parseFloat(style.borderBottomWidth) || 0;
      const hasBg = style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent';
      if (height <= 24 && (borderTop > 0 || borderBottom > 0 || (height > 0 && height <= 4 && hasBg))) {
        return true;
      }
    } catch {
      // ignore computed style failures in detached/mock nodes
    }
  }

  return false;
}

function isEffectivelyEmptyGroup(el) {
  if (!el || isMarkedHidden(el) || isDividerElement(el)) return false;
  const children = Array.from(el.children || []);
  if (!children.length) return false;

  let hadHiddenChild = false;
  for (const child of children) {
    if (isMarkedHidden(child)) {
      hadHiddenChild = true;
      continue;
    }
    if (isDividerElement(child)) continue;
    // Still has at least one visible non-divider child
    return false;
  }
  return hadHiddenChild;
}

function collapseEmptyGroupsAndDividers(navRoot) {
  if (!navRoot || typeof navRoot.querySelectorAll !== 'function') return;

  // 1. Bottom-up pass: collapse any group container whose item children are all hidden
  const candidates = Array.from(navRoot.querySelectorAll('div, ul, section'));
  for (let i = candidates.length - 1; i >= 0; i--) {
    const el = candidates[i];
    if (isProtectedContainer(el, navRoot) || isInsideOwnUi(el)) continue;
    if (isEffectivelyEmptyGroup(el)) {
      el.setAttribute(DYW_HIDDEN_GROUP_ATTR, '1');
    }
  }

  // 2. Collapse leading, trailing, and consecutive duplicate dividers in every container inside navRoot
  const containers = [navRoot, ...candidates];
  for (const container of containers) {
    if (isMarkedHidden(container) || isInsideOwnUi(container)) continue;
    const children = Array.from(container.children || []);
    if (children.length < 2) continue;

    const visibleChildren = children.filter((child) => !isMarkedHidden(child));
    const hasDivider = visibleChildren.some((child) => isDividerElement(child));
    if (!hasDivider) continue;

    let seenContent = false;
    let lastVisibleDivider = null;

    for (const child of visibleChildren) {
      if (isDividerElement(child)) {
        if (!seenContent || lastVisibleDivider) {
          // Leading divider or consecutive duplicate divider
          child.setAttribute(DYW_HIDDEN_DIVIDER_ATTR, '1');
        } else {
          lastVisibleDivider = child;
        }
      } else {
        seenContent = true;
        lastVisibleDivider = null;
      }
    }

    // Trailing divider after all visible content
    if (lastVisibleDivider) {
      lastVisibleDivider.setAttribute(DYW_HIDDEN_DIVIDER_ATTR, '1');
    }
  }
}

function collectLeftNavTargets(navRoot, rule) {
  const matched = new Set();

  for (const sel of rule.selectors) {
    for (const el of navRoot.querySelectorAll(sel)) {
      if (!isInsideOwnUi(el)) matched.add(el);
    }
  }

  if (rule.exactTexts && rule.exactTexts.size > 0) {
    const candidates = navRoot.querySelectorAll('a, [role="menuitem"], [role="button"], [data-e2e]');
    for (const el of candidates) {
      if (isInsideOwnUi(el)) continue;
      const text = normalizeCompactText(el.textContent);
      if (text && rule.exactTexts.has(text)) {
        matched.add(el);
      }
    }
  }

  return Array.from(matched);
}

function clearLayoutCleanDomMarkers(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return;
  const selector = `[${DYW_HIDDEN_SLOT_ATTR}], [${DYW_HIDDEN_GROUP_ATTR}], [${DYW_HIDDEN_DIVIDER_ATTR}]`;
  for (const el of doc.querySelectorAll(selector)) {
    el.removeAttribute(DYW_HIDDEN_SLOT_ATTR);
    el.removeAttribute(DYW_HIDDEN_GROUP_ATTR);
    el.removeAttribute(DYW_HIDDEN_DIVIDER_ATTR);
  }
}
function syncLayoutCleanDom(doc = typeof document !== 'undefined' ? document : null, settings = settingsStore.getAll()) {
  if (!doc || typeof doc.querySelector !== 'function') return { hiddenSlots: 0, hiddenGroups: 0, hiddenDividers: 0 };

  dywApplyingLayoutDom = true;
  try {
    clearLayoutCleanDomMarkers(doc);

    // 1. Left navigation slot & group/divider collapse
    const navRoot = doc.querySelector('#douyin-navigation, [data-e2e="douyin-navigation"]');
    if (navRoot && !settings.cleanLeftNav) {
      const activeNavRules = LEFT_NAV_ITEM_RULES.filter((r) => Boolean(settings[r.key]));
      if (activeNavRules.length > 0) {
        for (const rule of activeNavRules) {
          for (const target of collectLeftNavTargets(navRoot, rule)) {
            const slot = findCollapsibleSlot(target, navRoot, 5);
            if (slot) slot.setAttribute(DYW_HIDDEN_SLOT_ATTR, '1');
          }
        }
        collapseEmptyGroupsAndDividers(navRoot);
      }
    }

    // 2. Top header button slot collapse
    const headerRoot = doc.querySelector('#douyin-header, header[data-e2e="douyin-header"]');
    if (headerRoot) {
      for (const rule of HEADER_SLOT_RULES) {
        if (!settings[rule.key]) continue;
        for (const sel of rule.selectors) {
          for (const target of headerRoot.querySelectorAll(sel)) {
            const slot = findCollapsibleSlot(target, headerRoot, 3);
            if (slot) slot.setAttribute(DYW_HIDDEN_SLOT_ATTR, '1');
          }
        }
      }
    }

    // 3. Video & comment overlay single-item wrapper collapse
    for (const rule of OVERLAY_SLOT_RULES) {
      if (!settings[rule.key]) continue;
      for (const sel of rule.selectors) {
        for (const target of doc.querySelectorAll(sel)) {
          if (isInsideOwnUi(target)) continue;
          const slot = findCollapsibleSlot(target, doc.body || doc.documentElement, 2);
          if (slot) slot.setAttribute(DYW_HIDDEN_SLOT_ATTR, '1');
        }
      }
    }

    return {
      hiddenSlots: doc.querySelectorAll(`[${DYW_HIDDEN_SLOT_ATTR}="1"]`).length,
      hiddenGroups: doc.querySelectorAll(`[${DYW_HIDDEN_GROUP_ATTR}="1"]`).length,
      hiddenDividers: doc.querySelectorAll(`[${DYW_HIDDEN_DIVIDER_ATTR}="1"]`).length,
    };
  } finally {
    dywApplyingLayoutDom = false;
  }
}
function buildLayoutCleanCss(settings) {
  const chunks = [DYW_BASE_COLLAPSE_CSS];
  for (const [key, css] of Object.entries(DYW_LAYOUT_CSS_RULES)) {
    if (settings[key]) chunks.push(css);
  }
  if (settings.pageAmoledTheme) {
    chunks.push(DYW_PAGE_AMOLED_CSS);
  }
  return chunks.join('\n');
}
function applyLayoutCleanCss() {
  if (typeof document === 'undefined') return;
  const settings = settingsStore.getAll();
  const css = buildLayoutCleanCss(settings);
  addStyleTag('dyw-layout-clean-style', css);
  syncLayoutCleanDom(document, settings);
}

function startLayoutCleanObserver() {
  if (dywLayoutObserver || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;

  const scheduleSync = debounce(() => {
    if (dywApplyingLayoutDom || document.hidden) return;
    syncLayoutCleanDom(document, settingsStore.getAll());
  }, 120);

  dywLayoutObserver = new MutationObserver((mutations) => {
    if (dywApplyingLayoutDom) return;
    for (const m of mutations) {
      if (m.type !== 'childList') continue;
      if (isInsideOwnUi(m.target)) continue;
      if (m.addedNodes?.length || m.removedNodes?.length) {
        scheduleSync();
        return;
      }
    }
  });

  const target = document.body || document.documentElement;
  if (target) {
    dywLayoutObserver.observe(target, { childList: true, subtree: true });
  }
}
function initLayoutClean() {
  if (dywLayoutCleanInited || typeof document === 'undefined') return;
  dywLayoutCleanInited = true;
  applyLayoutCleanCss();
  startLayoutCleanObserver();
  watchSettingsChange(() => applyLayoutCleanCss());
  onRouteChange(() => {
    setTimeout(() => syncLayoutCleanDom(document, settingsStore.getAll()), 150);
  });
}

  // ===== src/modules/video-filter.js =====
const videoFilterEvents = createSimpleEmitter();
const FILTER_SCOPES = [
  { id: 'all', label: '全部接口' },
  { id: 'xhr-tab', label: '推荐流 (tab/feed)' },
  { id: 'xhr-module', label: '频道流 (module/feed)' },
  { id: 'xhr-follow', label: '关注流 (follow/feed)' },
  { id: 'xhr-familiar', label: '朋友流 (familiar/feed)' },
  { id: 'xhr-search', label: '搜索结果 (search)' },
  { id: 'xhr-userHome', label: '用户主页 (aweme/post)' },
  { id: 'xhr-mix', label: '合集视频 (mix/aweme)' },
  { id: 'xhr-related', label: '相关推荐 (aweme/related)' },
];
const FILTER_RULE_FIELDS = [
  { key: 'desc', label: '视频文案 (desc)', type: 'string' },
  { key: 'tags', label: '话题标签 (tags)', type: 'array' },
  { key: 'videoTags', label: '分类标签 (videoTags)', type: 'array' },
  { key: 'author.nickname', label: '作者昵称', type: 'string' },
  { key: 'author.uid', label: '作者 UID', type: 'string' },
  { key: 'author.secUid', label: '作者 sec_uid', type: 'string' },
  { key: 'author.verify', label: '作者认证信息', type: 'string' },
  { key: 'author.followerCount', label: '作者粉丝数', type: 'number' },
  { key: 'stats.diggCount', label: '点赞数', type: 'number' },
  { key: 'stats.commentCount', label: '评论数', type: 'number' },
  { key: 'stats.collectCount', label: '收藏数', type: 'number' },
  { key: 'stats.shareCount', label: '分享数', type: 'number' },
  { key: 'durationSec', label: '视频时长 (秒)', type: 'number' },
  { key: 'isAds', label: '是否广告', type: 'boolean' },
  { key: 'isLive', label: '是否直播卡片', type: 'boolean' },
  { key: 'isProduct', label: '是否购物/商品', type: 'boolean' },
  { key: 'isPicture', label: '是否图文笔记', type: 'boolean' },
  { key: 'isFollow', label: '是否已关注作者', type: 'boolean' },
  { key: 'mixName', label: '合集名称', type: 'string' },
];

const DYW_FEED_SCOPE_PATTERNS = [
  { scope: 'xhr-tab', re: /\/aweme\/v1\/web\/tab\/feed/i },
  { scope: 'xhr-module', re: /\/aweme\/v1\/web\/module\/feed/i },
  { scope: 'xhr-follow', re: /\/aweme\/v1\/web\/follow\/feed/i },
  { scope: 'xhr-familiar', re: /\/aweme\/v1\/web\/familiar\/feed/i },
  { scope: 'xhr-search', re: /\/aweme\/v1\/web\/(?:general\/search|search\/item)/i },
  { scope: 'xhr-userHome', re: /\/aweme\/v1\/web\/aweme\/post/i },
  { scope: 'xhr-mix', re: /\/aweme\/v1\/web\/mix\/aweme/i },
  { scope: 'xhr-related', re: /\/aweme\/v1\/web\/aweme\/related/i },
];

let dywVideoFilterInstalled = false;
let dywFilteredSessionCount = 0;
const dywFilterRegexCache = new Map();
const dywFilterFnCache = new Map();

function getCompiledFilterRegex(expr, flags = 'i') {
  const cacheKey = `${flags}\u0000${expr}`;
  if (dywFilterRegexCache.has(cacheKey)) return dywFilterRegexCache.get(cacheKey);
  if (dywFilterRegexCache.size >= 200) {
    const first = dywFilterRegexCache.keys().next().value;
    if (first !== undefined) dywFilterRegexCache.delete(first);
  }
  let compiled = null;
  try {
    compiled = new RegExp(expr, flags);
  } catch {
    compiled = null;
  }
  dywFilterRegexCache.set(cacheKey, compiled);
  return compiled;
}

function getCompiledFilterFn(code) {
  const key = String(code || '');
  if (dywFilterFnCache.has(key)) return dywFilterFnCache.get(key);
  if (dywFilterFnCache.size >= 100) {
    const first = dywFilterFnCache.keys().next().value;
    if (first !== undefined) dywFilterFnCache.delete(first);
  }
  let fn = null;
  try {
    fn = new Function('video', 'raw', `return Boolean((function(video, raw){ ${key} })(video, raw));`);
  } catch {
    fn = null;
  }
  dywFilterFnCache.set(key, fn);
  return fn;
}
const videoFilterRuleStore = {
  getAll() {
    const raw = gmStore.get(DYW_FILTER_RULES_KEY, []);
    return Array.isArray(raw) ? raw : [];
  },
  saveAll(rules) {
    const list = Array.isArray(rules) ? rules : [];
    gmStore.set(DYW_FILTER_RULES_KEY, list);
    return list;
  },
  upsert(rule) {
    const list = this.getAll();
    const item = {
      id: rule.id || generateUUID(),
      name: String(rule.name || '未命名规则').trim(),
      enable: rule.enable !== false,
      scopes: Array.isArray(rule.scopes) && rule.scopes.length ? rule.scopes : ['all'],
      field: String(rule.field || 'desc'),
      value: String(rule.value ?? ''),
      flags: String(rule.flags || 'i'),
      mode: rule.mode || 'match', // 'match' | 'custom_fn'
      extraConditions: Array.isArray(rule.extraConditions) ? rule.extraConditions : [],
      updatedAt: Date.now(),
    };
    const idx = list.findIndex((r) => r.id === item.id);
    if (idx >= 0) list[idx] = item;
    else list.unshift(item);
    return this.saveAll(list);
  },
  remove(id) {
    return this.saveAll(this.getAll().filter((r) => r.id !== id));
  },
  toggle(id, enable) {
    const list = this.getAll().map((r) => (r.id === id ? { ...r, enable: Boolean(enable) } : r));
    return this.saveAll(list);
  },
  exportJSON() {
    return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), rules: this.getAll() }, null, 2);
  },
  importJSON(jsonText, { replace = false } = {}) {
    const parsed = typeof jsonText === 'string' ? safeJsonParse(jsonText, null) : jsonText;
    const incoming = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rules) ? parsed.rules : null;
    if (!incoming) throw new Error('无效的规则 JSON 格式');
    const normalized = incoming.map((r) => ({
      id: r.id || generateUUID(),
      name: String(r.name || '导入规则'),
      enable: r.mode !== 'custom_fn' && r.enable !== false,
      scopes: Array.isArray(r.scopes) && r.scopes.length ? r.scopes : ['all'],
      field: String(r.field || 'desc'),
      value: String(r.value ?? ''),
      flags: String(r.flags || 'i'),
      mode: r.mode || 'match',
      extraConditions: Array.isArray(r.extraConditions) ? r.extraConditions : [],
      updatedAt: Date.now(),
    }));
    if (replace) {
      this.saveAll(normalized);
      return normalized.length;
    }
    const existing = this.getAll();
    const map = new Map(existing.map((r) => [r.id, r]));
    for (const r of normalized) map.set(r.id, r);
    this.saveAll([...map.values()]);
    return normalized.length;
  },
};
function getFilteredSessionCount() {
  return dywFilteredSessionCount;
}
function detectFeedScope(url) {
  const s = String(url || '');
  for (const item of DYW_FEED_SCOPE_PATTERNS) {
    if (item.re.test(s)) return item.scope;
  }
  return null;
}

function readFieldByPath(norm, field) {
  if (field === 'durationSec') {
    return Math.round((Number(norm.durationMs) || 0) / 1000);
  }
  const parts = String(field || '').split('.');
  let cur = norm;
  for (const part of parts) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}
function evaluateNumericCondition(actual, expr) {
  const num = Number(actual);
  if (!Number.isFinite(num)) return false;
  const s = String(expr || '').trim();
  const m = s.match(/^(>=|<=|>|<|=|==|!=)\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) {
    const exact = Number(s);
    return Number.isFinite(exact) ? num === exact : false;
  }
  const op = m[1];
  const target = Number(m[2]);
  if (op === '>') return num > target;
  if (op === '>=') return num >= target;
  if (op === '<') return num < target;
  if (op === '<=') return num <= target;
  if (op === '=' || op === '==') return num === target;
  if (op === '!=') return num !== target;
  return false;
}

function matchSingleCondition(norm, cond) {
  const actual = readFieldByPath(norm, cond.field);
  const expr = String(cond.value ?? '').trim();
  const flags = String(cond.flags || 'i');

  if (typeof actual === 'boolean') {
    if (expr === 'true' || expr === '1') return actual === true;
    if (expr === 'false' || expr === '0') return actual === false;
    return false;
  }

  if (typeof actual === 'number') {
    return evaluateNumericCondition(actual, expr);
  }

  if (Array.isArray(actual)) {
    if (!expr) return false;
    const re = getCompiledFilterRegex(expr, flags);
    if (re) return actual.some((item) => re.test(String(item || '')));
    const lowerExpr = expr.toLowerCase();
    return actual.some((item) => String(item || '').toLowerCase().includes(lowerExpr));
  }

  const text = String(actual ?? '');
  if (!expr) return false;
  const re = getCompiledFilterRegex(expr, flags);
  if (re) return re.test(text);
  return text.toLowerCase().includes(expr.toLowerCase());
}
function evaluateFilterRule(norm, rule, scope = 'all') {
  if (!rule || rule.enable === false) return false;
  const scopes = Array.isArray(rule.scopes) && rule.scopes.length ? rule.scopes : ['all'];
  if (!scopes.includes('all') && scope && !scopes.includes(scope)) return false;

  if (rule.mode === 'custom_fn') {
    const fn = getCompiledFilterFn(rule.value);
    if (!fn) return false;
    try {
      return Boolean(fn(norm, norm.raw));
    } catch {
      return false;
    }
  }

  if (!matchSingleCondition(norm, rule)) return false;
  if (Array.isArray(rule.extraConditions) && rule.extraConditions.length) {
    for (const extra of rule.extraConditions) {
      if (!matchSingleCondition(norm, extra)) return false;
    }
  }
  return true;
}
function checkAwemeAgainstRules(rawOrNorm, { settings = settingsStore.getAll(), rules = videoFilterRuleStore.getAll(), scope = 'all' } = {}) {
  const norm = rawOrNorm?.awemeId && rawOrNorm?.stats ? rawOrNorm : normalizeAwemeData(rawOrNorm, 'network');
  if (!norm) return { matched: false, reason: '' };

  if (!settings.videoFilterEnable) return { matched: false, reason: '' };

  // Quick built-in presets
  if (settings.videoFilterBlockAds && norm.isAds) {
    return { matched: true, reason: '快捷屏蔽: 广告' };
  }
  if (settings.videoFilterBlockLive && norm.isLive) {
    return { matched: true, reason: '快捷屏蔽: 直播卡片' };
  }
  if (settings.videoFilterBlockShop && norm.isProduct) {
    return { matched: true, reason: '快捷屏蔽: 购物/商品' };
  }
  if (settings.videoFilterBlockPicture && norm.isPicture) {
    return { matched: true, reason: '快捷屏蔽: 图文作品' };
  }
  const minLikes = Number(settings.videoFilterMinLikes) || 0;
  if (minLikes > 0 && !norm.isLive && norm.stats.diggCount < minLikes) {
    return { matched: true, reason: `快捷屏蔽: 点赞低于 ${minLikes}` };
  }

  // Custom rules
  for (const rule of rules) {
    if (evaluateFilterRule(norm, rule, scope)) {
      return { matched: true, reason: `规则: ${rule.name}` };
    }
  }

  return { matched: false, reason: '' };
}
function filterAwemeList(list, { settings = settingsStore.getAll(), rules = videoFilterRuleStore.getAll(), scope = 'all' } = {}) {
  if (!Array.isArray(list)) return { kept: [], removed: [] };
  const kept = [];
  const removed = [];
  const filterEnabled = Boolean(settings.videoFilterEnable);
  const onlyShowMatched = Boolean(settings.videoFilterOnlyShowMatched);

  for (const item of list) {
    const awemeRaw = item?.aweme_info || item;
    if (!awemeRaw || (!awemeRaw.aweme_id && !awemeRaw.awemeId)) {
      kept.push(item);
      continue;
    }
    const norm = cacheAwemeItem(awemeRaw, 'network') || normalizeAwemeData(awemeRaw, 'network');
    if (!filterEnabled) {
      kept.push(item);
      continue;
    }
    const result = checkAwemeAgainstRules(norm, { settings, rules, scope });
    const shouldDrop = onlyShowMatched ? !result.matched : result.matched;
    if (shouldDrop) {
      removed.push({ item, norm, reason: result.reason });
    } else {
      kept.push(item);
    }
  }
  return { kept, removed };
}
function installVideoFilterHook() {
  if (dywVideoFilterInstalled) return;
  dywVideoFilterInstalled = true;

  registerResponseHook((ctx) => {
    const scope = detectFeedScope(ctx.url);
    if (!scope) return null;

    const json = safeJsonParse(ctx.responseText, null);
    if (!json || typeof json !== 'object') return null;

    const settings = settingsStore.getAll();
    const rules = videoFilterRuleStore.getAll();

    let mutated = false;
    const processArrayProp = (container, key) => {
      if (!Array.isArray(container?.[key]) || !container[key].length) return;
      const { kept, removed } = filterAwemeList(container[key], { settings, rules, scope });
      if (removed.length > 0 && settings.videoFilterEnable) {
        container[key] = kept;
        dywFilteredSessionCount += removed.length;
        videoFilterEvents.emit('filtered', { count: dywFilteredSessionCount, delta: removed.length, scope });
        mutated = true;
      }
    };

    if (Array.isArray(json.aweme_list)) {
      processArrayProp(json, 'aweme_list');
    } else if (Array.isArray(json.data)) {
      // Search general/search uses json.data[].aweme_info
      processArrayProp(json, 'data');
    } else if (Array.isArray(json.card_list)) {
      processArrayProp(json, 'card_list');
    }

    return mutated ? JSON.stringify(json) : null;
  });
}

  // ===== src/modules/chat-spark.js =====
let dywSparkRunning = false;
let dywSparkInited = false;
let dywLastSparkLogs = [];

const SPARK_KEYWORD_RE = /spark|flame|fire|streak|huohua|consecutive|continuous_?chat|pet_?level|keep_?alive|火花|连续聊天/i;
const SPARK_UNLIT_HINT_RE = /gray|grey|unlit|inactive|extinguish|dead|dim|disable|off|lose|lost|dark/i;
const SPARK_LIT_HINT_RE = /orange|red|lit|light|active|burn|fire|hot|warm|gold|purple|pink/i;
const TIME_TEXT_RE = /^(刚刚|\d+\s*(秒|分钟|小时)前|昨天|前天|星期[一二三四五六日天]|周[一二三四五六日天]|\d{1,2}:\d{2}|\d{1,2}[-/月]\d{1,2}|20\d{2}[-/年]\d{1,2})/;
const TRAILING_TIME_RE = /\s+(刚刚|\d+\s*(秒|分钟|小时)前|昨天(\s+\d{1,2}:\d{2})?|前天(\s+\d{1,2}:\d{2})?|星期[一二三四五六日天](\s+\d{1,2}:\d{2})?|周[一二三四五六日天](\s+\d{1,2}:\d{2})?|\d{1,2}:\d{2}|\d{1,2}[-/月]\d{1,2}日?|20\d{2}[-/年]\d{1,2}[-/月]?\d{0,2}日?)$/;
const TODAY_DIVIDER_RE = /^(今天|今日|刚刚|\d+\s*(秒|分钟|小时)前|\d{1,2}:\d{2})(\s+\d{1,2}:\d{2})?$/;
const PAST_DIVIDER_RE = /^(昨天|前天|星期[一二三四五六日天]|周[一二三四五六日天]|\d{1,2}[-/月]\d{1,2}|20\d{2}[-/年]\d{1,2})/;
const PURE_STREAK_DAYS_RE = /^\d{1,5}$/;
const STREAK_DAYS_TEXT_RE = /^(\d{1,5})\s*天?$/;
const MESSAGE_HEADER_RE = /^(消息|私信)(\s*[（(]\s*\d+\+?\s*[)）]|\s+\d+\+?)?$/;
function getLastSparkRunLogs() {
  return [...dywLastSparkLogs];
}

function appendSparkLog(msg, onLog) {
  const clean = String(msg || '').trim();
  if (!clean) return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  dywLastSparkLogs.push(`[${hh}:${mm}:${ss}] ${clean}`);
  if (dywLastSparkLogs.length > 80) dywLastSparkLogs = dywLastSparkLogs.slice(-80);
  onLog?.(clean);
}
function parseSparkUserIds(raw) {
  return String(raw || '')
    .split(/[\n,;，；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
function getLocalDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function isSameLocalDay(tsA, tsB = Date.now()) {
  if (!tsA) return false;
  const a = new Date(tsA);
  const b = new Date(tsB);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function getSparkTargetKeys(target) {
  const keys = [];
  if (!target || typeof target !== 'object') return keys;
  const convId = String(target.conversationId || '').trim();
  const uid = String(target.uid || '').trim();
  const secUid = String(target.secUid || '').trim();
  const nickname = String(target.nickname || '').trim().toLowerCase();
  if (convId) keys.push(`conv:${convId}`);
  if (uid) keys.push(`uid:${uid}`);
  if (secUid) keys.push(`sec:${secUid}`);
  if (nickname) keys.push(`name:${nickname}`);
  return keys;
}
function getSparkTargetStableKey(target) {
  return getSparkTargetKeys(target)[0] || '';
}
function readTodaySentSparkKeys(now = Date.now()) {
  const today = getLocalDateKey(now);
  const saved = gmStore.get(DYW_SPARK_SENT_KEY, null);
  if (!saved || typeof saved !== 'object' || saved.date !== today || !Array.isArray(saved.keys)) {
    return new Set();
  }
  return new Set(saved.keys.map(String).filter(Boolean));
}
function recordTodaySentSparkKey(keyOrKeys, now = Date.now()) {
  const today = getLocalDateKey(now);
  const set = readTodaySentSparkKeys(now);
  const list = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
  for (const k of list) {
    const clean = String(k || '').trim();
    if (clean) set.add(clean);
  }
  gmStore.set(DYW_SPARK_SENT_KEY, { date: today, keys: [...set] });
  return set;
}
function hasRecordedSparkSentToday(target, now = Date.now()) {
  const sent = readTodaySentSparkKeys(now);
  if (!sent.size) return false;
  const keys = getSparkTargetKeys(target);
  return keys.some((k) => sent.has(k));
}
function clearTodaySentSparkKeys() {
  gmStore.del(DYW_SPARK_SENT_KEY);
}
function matchesSparkRuleList(target, patterns) {
  if (!target || !Array.isArray(patterns) || !patterns.length) return false;
  const ids = [target.uid, target.secUid, target.conversationId]
    .filter(Boolean)
    .map((v) => String(v).trim().toLowerCase());
  const nickname = String(target.nickname || '').trim().toLowerCase();
  const rawText = String(target.rawText || '').trim().toLowerCase();

  for (const rawPattern of patterns) {
    const p = String(rawPattern || '').trim().toLowerCase();
    if (!p) continue;
    if (ids.includes(p)) return true;
    if (nickname && (nickname === p || nickname.includes(p))) return true;
    if (!nickname && rawText && rawText.includes(p)) return true;
  }
  return false;
}

function tryParseJsonString(val) {
  if (typeof val !== 'string') return null;
  const s = val.trim();
  if (!(s.startsWith('{') && s.endsWith('}')) && !(s.startsWith('[') && s.endsWith(']'))) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function parsePositiveStreakDays(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    const n = Math.floor(val);
    return n >= 1 && n <= 99999 ? n : 0;
  }
  if (typeof val === 'string' && PURE_STREAK_DAYS_RE.test(val.trim())) {
    const n = Number(val.trim());
    return n >= 1 && n <= 99999 ? n : 0;
  }
  return 0;
}

function inferSparkStateFromObject(obj) {
  if (!obj || typeof obj !== 'object') return 'unknown';
  if (obj.isGray === true || obj.isGrey === true || obj.is_gray === true || obj.extinguished === true || obj.isExtinguished === true) {
    return 'unlit';
  }
  if (obj.isLit === true || obj.isLight === true || obj.is_lit === true || obj.is_light === true || obj.isActive === true) {
    return 'lit';
  }
  if (obj.isLit === false || obj.isLight === false || obj.is_lit === false || obj.isActive === false) {
    return 'unlit';
  }
  const statusVal = obj.state ?? obj.status ?? obj.sparkState ?? obj.spark_state ?? obj.streakState ?? obj.streak_state;
  if (typeof statusVal === 'string') {
    if (SPARK_UNLIT_HINT_RE.test(statusVal)) return 'unlit';
    if (SPARK_LIT_HINT_RE.test(statusVal)) return 'lit';
  }
  return 'unknown';
}
function extractSparkInfoFromObject(rootObj, maxDepth = 3) {
  if (!rootObj || typeof rootObj !== 'object') {
    return { hasSpark: false, days: 0, state: 'unknown' };
  }
  const visited = new WeakSet();
  let hasSpark = false;
  let days = 0;
  let state = 'unknown';

  const walk = (node, depth, insideSparkKey) => {
    if (!node || typeof node !== 'object' || depth > maxDepth) return;
    if (typeof Element !== 'undefined' && node instanceof Element) return;
    if (visited.has(node)) return;
    visited.add(node);

    if (insideSparkKey) {
      const st = inferSparkStateFromObject(node);
      if (st !== 'unknown' && state === 'unknown') state = st;
    }

    const entries = Array.isArray(node) ? node.slice(0, 12).map((v, i) => [String(i), v]) : Object.entries(node).slice(0, 60);
    for (const [k, rawVal] of entries) {
      if (k.startsWith('_') || k === 'children' || k === 'return' || k === 'stateNode') continue;
      const keyIsSpark = SPARK_KEYWORD_RE.test(k);
      const isExtBag = k === 'ext' || k === 'bizExt' || k === 'biz_ext' || k === 'coreInfo' || k === 'settingInfo' || k === 'streakInfo' || k === 'sparkInfo';
      const val = typeof rawVal === 'string' && (keyIsSpark || isExtBag || insideSparkKey) ? tryParseJsonString(rawVal) ?? rawVal : rawVal;

      if (keyIsSpark || insideSparkKey) {
        if (typeof val === 'number' || typeof val === 'string') {
          const maybeDays = parsePositiveStreakDays(val);
          if (maybeDays > 0 && (/day|count|num|streak|spark|flame|huohua|consecutive/i.test(k) || keyIsSpark)) {
            hasSpark = true;
            if (maybeDays > days) days = maybeDays;
          }
          if (typeof val === 'string' && state === 'unknown') {
            if (SPARK_UNLIT_HINT_RE.test(val)) state = 'unlit';
            else if (SPARK_LIT_HINT_RE.test(val)) state = 'lit';
          }
        } else if (val === true && /has_?spark|has_?streak|has_?flame|show_?spark|show_?flame/i.test(k)) {
          hasSpark = true;
        } else if (val && typeof val === 'object') {
          const nestedState = inferSparkStateFromObject(val);
          if (nestedState !== 'unknown' && state === 'unknown') state = nestedState;
          const nestedDays = parsePositiveStreakDays(
            val.days ?? val.day ?? val.streakDays ?? val.streak_days ?? val.sparkDays ?? val.spark_days ?? val.consecutiveDays ?? val.consecutive_days ?? val.count ?? val.num,
          );
          if (nestedDays > 0) {
            hasSpark = true;
            if (nestedDays > days) days = nestedDays;
          }
          walk(val, depth + 1, true);
        }
      } else if (isExtBag && val && typeof val === 'object') {
        walk(val, depth + 1, false);
      }
    }
  };

  walk(rootObj, 0, false);
  return { hasSpark, days, state };
}
function extractConversationMetaFromFiberProps(props) {
  if (!props || typeof props !== 'object') return null;
  const conv =
    props.conversation ||
    props.conv ||
    props.conversationInfo ||
    props.session ||
    props.chatItem ||
    props.item ||
    props.data ||
    props.user ||
    null;

  const source = conv && typeof conv === 'object' ? conv : props;
  const other = source.otherUser || source.targetUser || source.user || source.participant || source.peerUser || {};
  const core = source.coreInfo || source.core_info || {};

  const conversationId = String(
    source.conversationId ??
      source.conversation_id ??
      source.conversationShortId ??
      source.conversation_short_id ??
      source.shortId ??
      source.cid ??
      props.conversationId ??
      '',
  ).trim();
  const uid = String(
    source.uid ??
      source.userId ??
      source.user_id ??
      source.toUid ??
      source.to_uid ??
      other.uid ??
      other.userId ??
      other.user_id ??
      props.uid ??
      '',
  ).trim();
  const secUid = String(
    source.secUid ??
      source.sec_uid ??
      other.secUid ??
      other.sec_uid ??
      props.secUid ??
      props.sec_uid ??
      '',
  ).trim();
  const nickname = String(
    source.remarkName ??
      source.remark_name ??
      source.alias ??
      other.remarkName ??
      other.remark_name ??
      other.nickname ??
      source.nickname ??
      core.name ??
      source.name ??
      source.title ??
      props.nickname ??
      '',
  ).trim();

  const spark = extractSparkInfoFromObject(source, 3);
  if (!conversationId && !uid && !secUid && !nickname && !spark.hasSpark) return null;

  return {
    conversationId,
    uid,
    secUid,
    nickname,
    spark,
  };
}

function parseColorRgb(colorStr) {
  if (!colorStr || typeof colorStr !== 'string') return null;
  const str = colorStr.trim().toLowerCase();
  const rgbMatch = str.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  const hexMatch = str.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  return null;
}
function classifyColorSparkState(colorStr) {
  const rgb = parseColorRgb(colorStr);
  if (!rgb) return 'unknown';
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  if (chroma <= 18) return 'unlit';
  if (r >= 160 && r - b >= 35) return 'lit';
  if (chroma >= 45) return 'lit';
  return 'unknown';
}

function getElementAttrSummary(el) {
  if (!el || typeof el.getAttribute !== 'function') return '';
  const cls = typeof el.className === 'string' ? el.className : el.getAttribute('class') || '';
  return [
    cls,
    el.getAttribute('data-e2e') || '',
    el.getAttribute('alt') || '',
    el.getAttribute('aria-label') || '',
    el.getAttribute('title') || '',
    el.getAttribute('src') || '',
  ]
    .filter(Boolean)
    .join(' ');
}

function inferDomNodeSparkState(iconEl, badgeEl) {
  const summary = `${getElementAttrSummary(iconEl)} ${getElementAttrSummary(badgeEl)}`;
  if (SPARK_UNLIT_HINT_RE.test(summary)) return 'unlit';
  if (SPARK_LIT_HINT_RE.test(summary)) return 'lit';

  if (iconEl && typeof iconEl.querySelectorAll === 'function') {
    const paintNodes = [iconEl, ...iconEl.querySelectorAll('path, circle, polygon, rect, stop')];
    for (const node of paintNodes) {
      for (const attr of ['fill', 'stroke', 'stop-color']) {
        const val = node.getAttribute?.(attr);
        if (!val || val === 'none' || val.startsWith('url(')) continue;
        const st = classifyColorSparkState(val);
        if (st !== 'unknown') return st;
      }
    }
  }

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    try {
      const target = badgeEl || iconEl;
      if (target) {
        const cs = window.getComputedStyle(target);
        if (cs.filter && /grayscale/i.test(cs.filter)) return 'unlit';
        const st = classifyColorSparkState(cs.color);
        if (st !== 'unknown') return st;
      }
    } catch {
      // ignore
    }
  }
  return 'unknown';
}

function isElementVisible(el) {
  if (!el) return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    try {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    } catch {
      // ignore
    }
  }
  if (typeof el.getBoundingClientRect === 'function') {
    const r = el.getBoundingClientRect();
    // In Node/mock DOM tests rect may be undefined or all 0; only reject explicitly collapsed non-zero layout? No, check clientHeight/offsetParent when in real browser.
    if (typeof document !== 'undefined' && document.documentElement?.clientWidth > 0 && r && r.width === 0 && r.height === 0) {
      return false;
    }
  }
  return true;
}

function isInsideWorkbenchRoot(el) {
  return Boolean(el?.closest?.('#dyw-root'));
}

function parseStreakDaysText(text) {
  const m = String(text || '').trim().match(STREAK_DAYS_TEXT_RE);
  if (!m) return 0;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 && n <= 99999 ? n : 0;
}
function cleanExtractedNickname(raw, sparkDays = 0) {
  let text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  text = text.replace(/🔥\s*\d{1,5}\s*天?/g, '').trim();
  // Strip trailing timestamps (may appear after spark days, e.g. "拒绝 40 09:15")
  for (let i = 0; i < 2; i++) {
    const next = text.replace(TRAILING_TIME_RE, '').trim();
    if (next === text) break;
    text = next;
  }
  if (sparkDays > 0) {
    text = text.replace(new RegExp(`\\s+${sparkDays}\\s*天?$`), '').trim();
  }
  text = text.replace(/\s+\d{1,5}\s*天$/, '').trim();
  return text;
}
function detectSparkInConversationEl(el) {
  if (!el || typeof el.querySelectorAll !== 'function') {
    return { hasSpark: false, days: 0, state: 'unknown', source: 'none' };
  }

  const rowRect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
  const hasRealLayout = Boolean(rowRect && rowRect.width > 80 && rowRect.height > 20);

  // 1. Explicit class / data-e2e / alt / src hints
  const descendants = [...el.querySelectorAll('*')];
  for (const node of descendants) {
    const summary = getElementAttrSummary(node);
    if (!summary || !SPARK_KEYWORD_RE.test(summary)) continue;
    if (!isElementVisible(node)) continue;
    const container = node.parentElement && (node.parentElement.textContent || '').trim().length <= 12 ? node.parentElement : node;
    const text = (container.textContent || '').trim();
    const numMatch = text.match(/(\d{1,5})/);
    const days = numMatch ? Number(numMatch[1]) : 0;
    const state = inferDomNodeSparkState(node, container);
    return { hasSpark: true, days, state, source: 'dom-attr' };
  }

  // 2. Emoji flame badge (🔥40)
  for (const node of descendants) {
    if (node.children?.length > 2) continue;
    const t = (node.textContent || '').trim();
    if (!t || t.length > 12) continue;
    const m = t.match(/🔥\s*(\d{1,5})?/);
    if (m) {
      return { hasSpark: true, days: m[1] ? Number(m[1]) : 0, state: 'lit', source: 'dom-emoji' };
    }
  }

  // 3. Structural badge: small flame icon (<svg> / <img>) paired with streak days (e.g. "40" or "40天") in the header/name row
  const icons = [...el.querySelectorAll('svg, img')];
  for (const icon of icons) {
    if (!isElementVisible(icon)) continue;
    const summary = getElementAttrSummary(icon);
    if (/avatar|head|mute|bell|silent|disturb|verify|official|vip|live/i.test(summary)) continue;

    if (hasRealLayout && typeof icon.getBoundingClientRect === 'function') {
      const ir = icon.getBoundingClientRect();
      // Exclude avatars (>= 30px) and tiny 1px spacers
      if (ir.width < 8 || ir.width > 28 || ir.height < 8 || ir.height > 28) continue;
      // Must be in the upper name row (not the lower message preview / mute icon row)
      if (ir.top - rowRect.top > rowRect.height * 0.65) continue;
      // Must be to the right of the avatar area
      if (ir.left - rowRect.left < 40) continue;
    }

    // Check parent badge container whose total text is just the streak days (e.g. <span><svg/>40</span>)
    const parent = icon.parentElement;
    if (parent && parent !== el) {
      const pDays = parseStreakDaysText(parent.textContent);
      if (pDays >= 1) {
        return { hasSpark: true, days: pDays, state: inferDomNodeSparkState(icon, parent), source: 'dom-badge' };
      }
      // Check immediate next sibling (e.g. <svg/><span>40</span>)
      const nextSib = icon.nextElementSibling;
      if (nextSib) {
        const sDays = parseStreakDaysText(nextSib.textContent);
        if (sDays >= 1) {
          return { hasSpark: true, days: sDays, state: inferDomNodeSparkState(icon, nextSib), source: 'dom-sibling' };
        }
      }
      // Check wrapped icon container: <span><span><svg/></span><span>40</span></span>
      const parentText = (parent.textContent || '').trim();
      if (!parentText) {
        const parentNext = parent.nextElementSibling;
        if (parentNext) {
          const pnDays = parseStreakDaysText(parentNext.textContent);
          if (pnDays >= 1) {
            return { hasSpark: true, days: pnDays, state: inferDomNodeSparkState(icon, parentNext), source: 'dom-wrapped-sibling' };
          }
        }
        const grandParent = parent.parentElement;
        if (grandParent && grandParent !== el) {
          const gpDays = parseStreakDaysText(grandParent.textContent);
          if (gpDays >= 1) {
            return { hasSpark: true, days: gpDays, state: inferDomNodeSparkState(icon, grandParent), source: 'dom-wrapped-badge' };
          }
        }
      }
    }
  }

  return { hasSpark: false, days: 0, state: 'unknown', source: 'none' };
}
function extractNicknameFromConversationEl(el, sparkDays = 0) {
  if (!el) return '';
  const rowRect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
  const hasRealLayout = Boolean(rowRect && rowRect.width > 80 && rowRect.height > 20);

  // Prefer explicit name/title element; if it wraps multiple children (name + spark + time), pick its first leaf name node
  const explicit = el.querySelector?.('[data-e2e*="name"], [class*="nickname"], [class*="nickName"], [class*="userName"], [class*="title"]');
  if (explicit) {
    if (explicit.children?.length > 0 && typeof explicit.querySelectorAll === 'function') {
      const innerLeaves = [...explicit.querySelectorAll('span, div, p')].filter((n) => n.children.length === 0);
      for (const leaf of innerLeaves) {
        const lt = (leaf.textContent || '').trim();
        if (!lt || TIME_TEXT_RE.test(lt) || STREAK_DAYS_TEXT_RE.test(lt)) continue;
        const cleaned = cleanExtractedNickname(lt, sparkDays);
        if (cleaned) return cleaned;
      }
    }
    const text = cleanExtractedNickname(explicit.textContent, sparkDays);
    if (text && !TIME_TEXT_RE.test(text) && !STREAK_DAYS_TEXT_RE.test(text)) {
      return text;
    }
  }

  // Fallback: walk leaf text elements in upper row
  if (typeof el.querySelectorAll === 'function') {
    const candidates = [...el.querySelectorAll('span, div, p')].filter((n) => n.children.length === 0);
    for (const n of candidates) {
      const text = (n.textContent || '').trim();
      if (!text || text.length > 40) continue;
      if (TIME_TEXT_RE.test(text) || STREAK_DAYS_TEXT_RE.test(text)) continue;
      if (/^\[.+\]$/.test(text)) continue;
      if (hasRealLayout && typeof n.getBoundingClientRect === 'function') {
        const nr = n.getBoundingClientRect();
        if (nr && nr.width > 0 && nr.height > 0) {
          if (nr.top - rowRect.top > rowRect.height * 0.58) continue;
          if (nr.left - rowRect.left < 36) continue;
        }
      }
      const cleaned = cleanExtractedNickname(text, sparkDays);
      if (cleaned) return cleaned;
    }
  }

  const lines = String(el.textContent || '')
    .split(/\n+/)
    .map((s) => cleanExtractedNickname(s, sparkDays))
    .filter((s) => s && !TIME_TEXT_RE.test(s) && !STREAK_DAYS_TEXT_RE.test(s));
  return lines[0] || '';
}

function inspectConversationElement(el) {
  let fiberMeta = null;
  const fiber = findReactFiber(el);
  if (fiber) {
    fiberMeta = walkFiberUp(
      fiber,
      (node) => {
        const meta = extractConversationMetaFromFiberProps(node?.memoizedProps);
        if (!meta) return null;
        if (meta.conversationId || meta.uid || meta.secUid || meta.spark?.hasSpark) return meta;
        return null;
      },
      20,
    );
  }

  const domSpark = detectSparkInConversationEl(el);
  const fiberSpark = fiberMeta?.spark || { hasSpark: false, days: 0, state: 'unknown' };

  const hasSpark = Boolean(fiberSpark.hasSpark || domSpark.hasSpark);
  const days = fiberSpark.days || domSpark.days || 0;
  const sparkState =
    domSpark.state !== 'unknown'
      ? domSpark.state
      : fiberSpark.state !== 'unknown'
        ? fiberSpark.state
        : 'unknown';

  const nickname = cleanExtractedNickname(fiberMeta?.nickname || extractNicknameFromConversationEl(el, days), days);
  const uid = fiberMeta?.uid || '';
  const secUid = fiberMeta?.secUid || '';
  const conversationId = fiberMeta?.conversationId || '';
  const rawText = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120);

  return {
    el,
    conversationId,
    uid,
    secUid,
    nickname,
    rawText,
    hasSpark,
    sparkDays: days,
    sparkState,
    sparkSource: fiberSpark.hasSpark ? 'fiber' : domSpark.source,
  };
}

function triggerHoverSequence(el) {
  if (!el || typeof el.dispatchEvent !== 'function') return;
  try {
    const r = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    const cx = r ? Math.round(r.left + r.width / 2) : 0;
    const cy = r ? Math.round(r.top + r.height / 2) : 0;
    const init = { bubbles: true, cancelable: true, clientX: cx, clientY: cy };
    if (typeof PointerEvent === 'function') {
      el.dispatchEvent(new PointerEvent('pointerenter', { ...init, bubbles: false }));
      el.dispatchEvent(new PointerEvent('pointerover', init));
    }
    el.dispatchEvent(new MouseEvent('mouseenter', { ...init, bubbles: false }));
    el.dispatchEvent(new MouseEvent('mouseover', init));
  } catch {
    // ignore
  }
}

function triggerClickSequence(el) {
  if (!el) return;
  try {
    el.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  } catch {
    // ignore
  }
  try {
    const r = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    const cx = r ? Math.round(r.left + r.width / 2) : 0;
    const cy = r ? Math.round(r.top + r.height / 2) : 0;
    const baseInit = {
      bubbles: true,
      cancelable: true,
      clientX: cx,
      clientY: cy,
      button: 0,
      buttons: 1,
    };
    if (typeof PointerEvent === 'function') {
      el.dispatchEvent(new PointerEvent('pointerover', baseInit));
      el.dispatchEvent(new PointerEvent('pointerdown', { ...baseInit, pointerType: 'mouse', isPrimary: true }));
    }
    el.dispatchEvent(new MouseEvent('mouseover', baseInit));
    el.dispatchEvent(new MouseEvent('mousedown', baseInit));
    if (typeof PointerEvent === 'function') {
      el.dispatchEvent(new PointerEvent('pointerup', { ...baseInit, buttons: 0, pointerType: 'mouse', isPrimary: true }));
    }
    el.dispatchEvent(new MouseEvent('mouseup', { ...baseInit, buttons: 0 }));
  } catch {
    // ignore
  }
  try {
    el.click?.();
  } catch {
    // ignore
  }
}

function findMessagePanelRoot() {
  if (typeof document === 'undefined') return null;
  const knownSelectors = [
    '[data-e2e="im-panel"]',
    '[data-e2e="message-panel"]',
    '[data-e2e="conversation-list"]',
    '[class*="conversationList"]',
    '[class*="conversation-list"]',
    '[class*="imPanel"]',
    '[class*="messagePanel"]',
  ];
  for (const sel of knownSelectors) {
    const nodes = [...document.querySelectorAll(sel)].filter((n) => !isInsideWorkbenchRoot(n) && isElementVisible(n));
    if (nodes.length) return nodes[0];
  }

  const isChatPage = parseDouyinRoute().page === 'chat';

  // Structural fallback: find "消息" / "消息 (1)" / "私信" header and climb to panel container
  const headers = [...document.querySelectorAll('div, span, h1, h2, h3, p')].filter((n) => {
    if (isInsideWorkbenchRoot(n) || n.children.length > 2) return false;
    const t = (n.textContent || '').replace(/\s+/g, ' ').trim();
    if (!MESSAGE_HEADER_RE.test(t)) return false;
    if (!isElementVisible(n)) return false;
    const r = n.getBoundingClientRect();
    if (r.top < 36 || r.top > 180) return false;
    return isChatPage ? r.left >= 0 : r.left >= window.innerWidth * 0.45;
  });

  for (const hdr of headers) {
    let cur = hdr.parentElement;
    for (let i = 0; i < 7 && cur && cur !== document.body; i++) {
      const r = cur.getBoundingClientRect();
      if (r.width >= 260 && r.width <= 760 && r.height >= 320) {
        return cur;
      }
      cur = cur.parentElement;
    }
  }
  return null;
}

function findConversationElements() {
  if (typeof document === 'undefined') return [];
  const directSelectors = [
    '[data-e2e="conversation-item"]',
    '[class*="conversationItem"]',
    '[class*="conversation-item"]',
    '[class*="chat-item"]',
    '[class*="sessionItem"]',
  ];
  const found = [];
  const seen = new Set();

  for (const sel of directSelectors) {
    for (const el of document.querySelectorAll(sel)) {
      if (seen.has(el) || isInsideWorkbenchRoot(el) || !isElementVisible(el)) continue;
      seen.add(el);
      found.push(el);
    }
  }
  if (found.length) return found;

  // Fallback inside message drawer / chat panel: find repeating avatar+timestamp rows
  const panelRoot = findMessagePanelRoot() || (parseDouyinRoute().page === 'chat' ? document.body : null);
  if (!panelRoot) return [];

  const listItems = [...panelRoot.querySelectorAll('li[role="listitem"], [role="listitem"]')].filter(
    (el) => !isInsideWorkbenchRoot(el) && isElementVisible(el) && el.querySelector('img'),
  );
  if (listItems.length) return listItems;

  // Generic avatar-row heuristic inside right-side message drawer
  const imgs = [...panelRoot.querySelectorAll('img')].filter((img) => {
    if (!isElementVisible(img)) return false;
    const r = img.getBoundingClientRect();
    return r.width >= 30 && r.width <= 68 && r.height >= 30 && r.height <= 68;
  });

  const rows = [];
  const rowSet = new Set();
  for (const img of imgs) {
    let cur = img.parentElement;
    for (let i = 0; i < 6 && cur && cur !== panelRoot; i++) {
      const r = cur.getBoundingClientRect();
      if (r.width >= 200 && r.height >= 48 && r.height <= 116) {
        const text = (cur.textContent || '').trim();
        if (text.length >= 2 && !rowSet.has(cur)) {
          rowSet.add(cur);
          rows.push(cur);
        }
        break;
      }
      cur = cur.parentElement;
    }
  }
  return rows;
}

function findConversationScrollContainer(sampleItem) {
  let cur = sampleItem?.parentElement;
  while (cur && cur !== document.body) {
    if (cur.scrollHeight > cur.clientHeight + 24) {
      const cs = typeof window !== 'undefined' ? window.getComputedStyle?.(cur) : null;
      if (!cs || /(auto|scroll|overlay)/.test(cs.overflowY || cs.overflow || '')) {
        return cur;
      }
    }
    cur = cur.parentElement;
  }
  return null;
}

function findTopNavMessageButton() {
  if (typeof document === 'undefined') return null;
  const directSelectors = [
    '[data-e2e="im-entry"]',
    '[data-e2e="message-entry"]',
    '[data-e2e="header-im-entry"]',
    '[data-e2e="douyin-header-im"]',
    'header [aria-label="消息"]',
    'header [title="消息"]',
    'header [aria-label="私信"]',
    'header [title="私信"]',
  ];
  for (const sel of directSelectors) {
    const el = document.querySelector(sel);
    if (el && !isInsideWorkbenchRoot(el) && isElementVisible(el)) return el;
  }

  // Structural search in top-right navigation bar
  const leaves = [...document.querySelectorAll('span, div, p, a, button')].filter((el) => {
    if (isInsideWorkbenchRoot(el) || el.children.length > 2) return false;
    const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!MESSAGE_HEADER_RE.test(t)) return false;
    if (!isElementVisible(el)) return false;
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.top <= 96 && r.left >= window.innerWidth * 0.45 && r.width <= 96;
  });

  for (const leaf of leaves) {
    const clickable = leaf.closest('button, a, [role="button"], [tabindex], [data-e2e]') || leaf.parentElement || leaf;
    const r = clickable.getBoundingClientRect();
    if (r.top <= 96 && r.width <= 128 && r.height <= 80) {
      return clickable;
    }
  }
  return null;
}

async function ensureMessageDrawerOpen(onLog) {
  if (findConversationElements().length > 0) {
    return { ready: true, autoOpened: false };
  }
  const btn = findTopNavMessageButton();
  if (!btn) {
    return { ready: false, autoOpened: false };
  }
  appendSparkLog('正在自动展开右上角「消息/私信」列表...', onLog);
  triggerHoverSequence(btn);
  await sleep(180);
  triggerClickSequence(btn);
  const deadline = Date.now() + 4500;
  while (Date.now() < deadline) {
    await sleep(250);
    if (findConversationElements().length > 0) {
      await sleep(300);
      return { ready: true, autoOpened: true };
    }
  }
  return { ready: false, autoOpened: true };
}

async function scanConversations({ maxScrollSteps = 6 } = {}) {
  const discovered = new Map();
  const collectVisible = () => {
    let added = 0;
    for (const el of findConversationElements()) {
      const info = inspectConversationElement(el);
      const key = getSparkTargetStableKey(info);
      if (!key) continue;
      if (!discovered.has(key)) {
        discovered.set(key, info);
        added++;
      } else {
        // Refresh live DOM ref and merge stronger spark info
        const prev = discovered.get(key);
        discovered.set(key, {
          ...prev,
          el: info.el,
          hasSpark: prev.hasSpark || info.hasSpark,
          sparkDays: Math.max(prev.sparkDays || 0, info.sparkDays || 0),
          sparkState: prev.sparkState !== 'unknown' ? prev.sparkState : info.sparkState,
          uid: prev.uid || info.uid,
          secUid: prev.secUid || info.secUid,
          conversationId: prev.conversationId || info.conversationId,
          nickname: prev.nickname || info.nickname,
        });
      }
    }
    return added;
  };

  collectVisible();
  const firstEl = findConversationElements()[0];
  const scroller = findConversationScrollContainer(firstEl);

  if (scroller && maxScrollSteps > 0) {
    const initialTop = scroller.scrollTop;
    let emptySteps = 0;
    for (let step = 0; step < maxScrollSteps; step++) {
      const beforeTop = scroller.scrollTop;
      const stepPx = Math.max(240, Math.floor(scroller.clientHeight * 0.78));
      scroller.scrollTop = Math.min(scroller.scrollHeight, beforeTop + stepPx);
      await sleep(350);
      const added = collectVisible();
      if (scroller.scrollTop === beforeTop) break;
      if (added === 0) {
        emptySteps++;
        if (emptySteps >= 2) break;
      } else {
        emptySteps = 0;
      }
    }
    scroller.scrollTop = initialTop;
    await sleep(250);
    collectVisible();
  }

  return [...discovered.values()];
}

async function locateLiveConversationElement(target) {
  const targetKeys = new Set(getSparkTargetKeys(target));
  const matchLive = () => {
    for (const el of findConversationElements()) {
      const info = inspectConversationElement(el);
      const keys = getSparkTargetKeys(info);
      if (keys.some((k) => targetKeys.has(k))) return el;
    }
    return null;
  };

  if (target.el && target.el.isConnected && isElementVisible(target.el)) {
    return target.el;
  }
  const immediate = matchLive();
  if (immediate) return immediate;

  const firstEl = findConversationElements()[0];
  const scroller = findConversationScrollContainer(firstEl);
  if (!scroller) return null;

  scroller.scrollTop = 0;
  await sleep(220);
  const topHit = matchLive();
  if (topHit) return topHit;

  for (let step = 0; step < 8; step++) {
    const before = scroller.scrollTop;
    scroller.scrollTop = Math.min(scroller.scrollHeight, before + Math.max(240, Math.floor(scroller.clientHeight * 0.75)));
    await sleep(260);
    const hit = matchLive();
    if (hit) return hit;
    if (scroller.scrollTop === before) break;
  }
  return null;
}
function isSelfMessageCandidate({
  fiberMsg = null,
  selfUid = '',
  className = '',
  bubbleCenterX = null,
  containerCenterX = null,
} = {}) {
  if (fiberMsg && typeof fiberMsg === 'object') {
    for (const boolKey of ['isSelf', 'isFromMe', 'isMine', 'isSendByMe', 'isMe', 'isOwner', 'fromSelf', 'is_self', 'is_from_me']) {
      if (typeof fiberMsg[boolKey] === 'boolean') return fiberMsg[boolKey];
    }
    const dir = fiberMsg.direction ?? fiberMsg.msgDirection;
    if (dir === 'out' || dir === 'send' || dir === 'outgoing') return true;
    if (dir === 'in' || dir === 'recv' || dir === 'incoming') return false;

    const sender = String(
      fiberMsg.sender ??
        fiberMsg.senderId ??
        fiberMsg.sender_id ??
        fiberMsg.fromUid ??
        fiberMsg.from_uid ??
        fiberMsg.userId ??
        fiberMsg.user_id ??
        '',
    ).trim();
    if (sender && selfUid) {
      return sender === String(selfUid).trim();
    }
  }

  if (className) {
    if (/(?:^|[-_\s])(self|mine|is-?me|from-?me|right|outgoing|send-?by-?me|owner)(?:$|[-_\sA-Z])/i.test(className)) {
      return true;
    }
    if (/(?:^|[-_\s])(other|peer|left|incoming|friend|receiver)(?:$|[-_\sA-Z])/i.test(className)) {
      return false;
    }
  }

  if (Number.isFinite(bubbleCenterX) && Number.isFinite(containerCenterX)) {
    if (bubbleCenterX > containerCenterX + 18) return true;
    if (bubbleCenterX < containerCenterX - 18) return false;
  }

  return null;
}

function isCommentOrSearchInput(el) {
  if (!el) return true;
  if (isInsideWorkbenchRoot(el)) return true;
  const attrs = [
    el.getAttribute?.('placeholder') || '',
    el.getAttribute?.('aria-label') || '',
    el.getAttribute?.('data-e2e') || '',
    typeof el.className === 'string' ? el.className : '',
  ].join(' ');
  if (/搜索|search|评论|comment|弹幕|danmaku|善语结善缘/i.test(attrs)) return true;
  if (
    el.closest?.(
      '[data-e2e*="search"], [data-e2e*="comment"], [class*="searchInput"], [class*="comment-input"], [class*="commentInput"], #sliderVideo, .xgplayer, [class*="danmaku"]',
    )
  ) {
    return true;
  }
  return false;
}

function findActiveChatEditor() {
  if (typeof document === 'undefined') return null;
  const selectors = [
    '[data-e2e="chat-input"] [contenteditable="true"]',
    '[data-slate-editor="true"]',
    '[class*="chatInput"] [contenteditable="true"]',
    '[class*="chat-input"] [contenteditable="true"]',
    '[class*="imInput"] [contenteditable="true"]',
    '[class*="editor"] [contenteditable="true"]',
    '.DraftEditor-root [contenteditable="true"]',
    '[contenteditable="true"][role="textbox"]',
    '[contenteditable="true"]',
    'textarea[placeholder*="发送"]',
    'textarea[placeholder*="私信"]',
    'textarea[placeholder*="消息"]',
    'textarea',
  ];

  const candidates = [];
  const seen = new Set();
  for (const sel of selectors) {
    for (const el of document.querySelectorAll(sel)) {
      if (seen.has(el) || isCommentOrSearchInput(el) || !isElementVisible(el)) continue;
      if (typeof el.getBoundingClientRect === 'function') {
        const r = el.getBoundingClientRect();
        if (document.documentElement?.clientWidth > 0 && (r.width < 60 || r.height < 14)) continue;
      }
      seen.add(el);
      candidates.push(el);
    }
  }
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];

  // Prefer editor inside IM/chat container or positioned further right (side drawer chat)
  const scored = candidates.map((el) => {
    let score = 0;
    const r = el.getBoundingClientRect();
    if (el.closest('[data-e2e*="chat"], [data-e2e*="im"], [class*="chat"], [class*="im-"], [class*="message"]')) score += 50;
    if (el.getAttribute?.('data-slate-editor') === 'true' || el.closest('.DraftEditor-root')) score += 25;
    if (/发送|消息|私信/.test(el.getAttribute?.('placeholder') || el.getAttribute?.('aria-label') || '')) score += 30;
    if (r.left > window.innerWidth * 0.4) score += 20;
    if (r.top > window.innerHeight * 0.45) score += 15;
    return { el, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].el;
}

function findActiveChatContainer(editor) {
  if (!editor) return null;
  let cur = editor.parentElement;
  for (let i = 0; i < 12 && cur && cur !== document.body; i++) {
    const r = cur.getBoundingClientRect();
    if (r.width >= 260 && r.height >= 280) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

function getActiveChatHeaderSignature(editor) {
  const chatRoot = findActiveChatContainer(editor);
  if (!chatRoot) return '';
  return (chatRoot.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function findReactClickHandlerNode(el) {
  if (!el) return null;
  // Walk up up to 4 DOM levels looking for a React props object with onClick / onMouseDown
  let cur = el;
  for (let i = 0; i < 5 && cur && cur !== document.body; i++) {
    const { reactProps, reactFiber } = getReactInstance(cur);
    if (typeof reactProps?.onClick === 'function' || typeof reactProps?.onMouseDown === 'function') {
      return { el: cur, onClick: reactProps.onClick || null };
    }
    if (typeof reactFiber?.memoizedProps?.onClick === 'function' || typeof reactFiber?.memoizedProps?.onMouseDown === 'function') {
      return { el: cur, onClick: reactFiber.memoizedProps.onClick || null };
    }
    cur = cur.parentElement;
  }
  return null;
}

function findClickableTargetsForConversation(convEl) {
  const targets = [];
  const seen = new Set();
  const push = (node) => {
    if (!node || seen.has(node) || !isElementVisible(node)) return;
    seen.add(node);
    targets.push(node);
  };

  // 1. Inner nickname / avatar / clickable child (bubbles up through all row handlers)
  if (typeof convEl?.querySelector === 'function') {
    const innerName = convEl.querySelector('[data-e2e*="name"], [class*="nickname"], [class*="nickName"], [class*="userName"], [class*="title"]');
    if (innerName) push(innerName);
    const innerImg = convEl.querySelector('img');
    if (innerImg) push(innerImg.parentElement || innerImg);
  }

  // 2. Nearest ancestor/self with explicit React onClick handler
  const reactHit = findReactClickHandlerNode(convEl);
  if (reactHit?.el) push(reactHit.el);

  // 3. Conversation row itself and immediate parent wrapper
  push(convEl);
  if (convEl?.parentElement && convEl.parentElement !== document.body) {
    const pr = convEl.parentElement.getBoundingClientRect?.();
    if (pr && pr.height >= 44 && pr.height <= 140) {
      push(convEl.parentElement);
    }
  }

  return targets;
}

async function openConversationAndWaitEditor(convEl, target, { timeoutMs = 3500 } = {}) {
  const prevEditor = findActiveChatEditor();
  const prevSig = prevEditor ? getActiveChatHeaderSignature(prevEditor) : '';
  const wantName = String(target?.nickname || '').trim();
  const clickTargets = findClickableTargetsForConversation(convEl);

  const isChatReady = () => {
    const ed = findActiveChatEditor();
    if (!ed) return null;
    if (!prevEditor) return ed;
    const sig = getActiveChatHeaderSignature(ed);
    if (wantName && sig.includes(wantName)) return ed;
    if (sig && sig !== prevSig) return ed;
    return null;
  };

  const perAttemptMs = Math.max(1200, Math.floor(timeoutMs / Math.max(1, Math.min(clickTargets.length, 2))));

  for (let i = 0; i < Math.min(clickTargets.length, 3); i++) {
    const clickTarget = clickTargets[i];
    triggerClickSequence(clickTarget);

    // If first click didn't work and there's a direct React onClick handler, invoke it on retry
    if (i === 1) {
      const reactHit = findReactClickHandlerNode(convEl);
      if (typeof reactHit?.onClick === 'function') {
        try {
          reactHit.onClick({
            type: 'click',
            target: clickTarget,
            currentTarget: reactHit.el,
            preventDefault() {},
            stopPropagation() {},
          });
        } catch {
          // ignore
        }
      }
    }

    const deadline = Date.now() + (i === 0 ? perAttemptMs : 1400);
    while (Date.now() < deadline) {
      await sleep(200);
      const ed = isChatReady();
      if (ed) {
        await sleep(250);
        return { ok: true, editor: ed };
      }
    }
  }

  // Final check: if an editor is present (e.g. clicking the already-open conversation), accept it
  const fallbackEditor = findActiveChatEditor();
  if (fallbackEditor) {
    return { ok: true, editor: fallbackEditor };
  }
  return { ok: false, editor: null };
}

async function ensureBackToConversationList() {
  if (findConversationElements().length > 0) return true;
  const editor = findActiveChatEditor();
  const chatRoot = findActiveChatContainer(editor);
  if (!chatRoot) return false;

  const backBtn = [
    ...chatRoot.querySelectorAll('[aria-label*="返回"], [title*="返回"], [data-e2e*="back"], [class*="backBtn"], [class*="back-btn"], [class*="backIcon"]'),
  ].find((el) => !isInsideWorkbenchRoot(el) && isElementVisible(el));

  if (backBtn) {
    triggerClickSequence(backBtn);
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      await sleep(200);
      if (findConversationElements().length > 0) return true;
    }
  }
  return findConversationElements().length > 0;
}

function extractMessageTimestampFromFiber(node) {
  const props = node?.memoizedProps;
  if (!props) return null;
  const m = props.message || props.msg || props.data || props.item || props;
  const t = m?.createdAt ?? m?.createTime ?? m?.create_time ?? m?.serverTime ?? m?.server_time ?? m?.timestamp ?? m?.sendTime;
  if (!t) return null;
  const num = Number(t);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num < 1e11 ? num * 1000 : num;
}

function extractSelfUidHint() {
  try {
    const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const st = win?.__INITIAL_STATE__ || win?._SSR_HYDRATED_DATA;
    const uid = st?.user?.info?.uid || st?.user?.uid || st?.loginUser?.uid;
    if (uid) return String(uid);
  } catch {
    // ignore
  }
  return '';
}

/**
 * Pure forward-order evaluator for checking whether we already sent a message today.
 * Each entry may be a standalone date divider or a message item (with optional fiberTs/firstLine/isSelf).
 */
function hasSelfMessageTodayInEntries(entries, now = Date.now()) {
  if (!Array.isArray(entries) || !entries.length) return false;
  let dateContext = 'unknown'; // 'today' | 'past' | 'unknown'

  for (const entry of entries) {
    if (!entry) continue;
    if (entry.fiberTs) {
      const sameDay = isSameLocalDay(entry.fiberTs, now);
      dateContext = sameDay ? 'today' : 'past';
      if (sameDay && entry.isSelf === true) return true;
      continue;
    }

    const line = String(entry.firstLine || '').trim();
    if (line) {
      if (PAST_DIVIDER_RE.test(line)) {
        dateContext = 'past';
      } else if (TODAY_DIVIDER_RE.test(line)) {
        dateContext = 'today';
      }
    }

    if (dateContext === 'today' && entry.isSelf === true) {
      return true;
    }
  }
  return false;
}

function getActiveChatMessageNodes(chatRoot) {
  const root = chatRoot || document;
  const msgSelectors = [
    '[data-e2e="message-item"]',
    '[class*="messageItem"]',
    '[class*="message-item"]',
    '[class*="chatMessage"]',
    '[class*="chat-message"]',
    '[class*="msgItem"]',
    '[class*="msg-item"]',
  ];

  for (const sel of msgSelectors) {
    const list = [...root.querySelectorAll(sel)].filter((n) => !isInsideWorkbenchRoot(n) && isElementVisible(n));
    if (list.length) return list;
  }
  return [];
}

function hasSelfSentMessageTodayInActiveChat(editorOverride = null) {
  const editor = editorOverride || findActiveChatEditor();
  const chatRoot = findActiveChatContainer(editor) || document;
  const msgNodes = getActiveChatMessageNodes(chatRoot);
  if (!msgNodes.length) return false;

  const selfUid = extractSelfUidHint();
  const containerRect =
    chatRoot !== document && typeof chatRoot.getBoundingClientRect === 'function' ? chatRoot.getBoundingClientRect() : null;
  const containerCenterX = containerRect && containerRect.width > 120 ? containerRect.left + containerRect.width / 2 : null;

  // Include sibling date dividers if messages share a parent list container
  const recent = msgNodes.slice(-24);
  const firstParent = recent[0]?.parentElement;
  let orderedNodes = recent;
  if (firstParent && recent.every((n) => n.parentElement === firstParent)) {
    const allChildren = [...firstParent.children].filter((n) => !isInsideWorkbenchRoot(n) && isElementVisible(n));
    const startIdx = Math.max(0, allChildren.indexOf(recent[0]) - 2);
    orderedNodes = allChildren.slice(startIdx);
  }

  const entries = orderedNodes.map((el) => {
    const fiber = findReactFiber(el);
    let fiberTs = null;
    let fiberMsg = null;

    if (fiber) {
      walkFiberUp(
        fiber,
        (node) => {
          const props = node?.memoizedProps;
          if (!props) return null;
          if (!fiberTs) fiberTs = extractMessageTimestampFromFiber(node);
          const candidate = props.message || props.msg || props.data || props.item;
          if (!fiberMsg && candidate && typeof candidate === 'object') {
            fiberMsg = candidate;
          }
          if (fiberTs && fiberMsg) return true;
          return null;
        },
        12,
      );
    }

    const textLines = (el.textContent || '')
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const firstLine = textLines[0] || '';

    let bubbleCenterX = null;
    if (containerCenterX !== null && typeof el.getBoundingClientRect === 'function') {
      const bubble =
        el.querySelector('[class*="bubble"], [class*="content"], [class*="text"], [class*="card"]') || el;
      const br = bubble.getBoundingClientRect();
      if (br.width > 0 && br.width < (containerRect?.width || 9999) * 0.78) {
        bubbleCenterX = br.left + br.width / 2;
      }
    }

    const clsChain = [
      typeof el.className === 'string' ? el.className : '',
      typeof el.firstElementChild?.className === 'string' ? el.firstElementChild.className : '',
    ].join(' ');

    const isSelf = isSelfMessageCandidate({
      fiberMsg,
      selfUid,
      className: clsChain,
      bubbleCenterX,
      containerCenterX,
    });

    return { fiberTs, firstLine, isSelf };
  });

  return hasSelfMessageTodayInEntries(entries);
}

function readEditorPlainText(editor) {
  if (!editor) return '';
  if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
    return String(editor.value || '').trim();
  }
  return String(editor.textContent || '').replace(/\u200b/g, '').trim();
}

function findSendButtonInChat(chatRoot, editor) {
  const root = chatRoot || document;
  const direct = [
    ...root.querySelectorAll(
      '[data-e2e="chat-send-btn"], button[class*="send"], [class*="sendBtn"], [class*="send-btn"], [aria-label="发送"], [title="发送"]',
    ),
  ].find((btn) => !isInsideWorkbenchRoot(btn) && !btn.closest?.('#sliderVideo, .xgplayer, [class*="danmaku"]') && isElementVisible(btn) && !btn.disabled);
  if (direct) return direct;

  // Fallback: small clickable node labeled "发送" inside the same chat container
  if (chatRoot && chatRoot !== document) {
    const edRect = editor?.getBoundingClientRect?.();
    const textBtns = [...chatRoot.querySelectorAll('button, div, span')].filter((el) => {
      if (isInsideWorkbenchRoot(el) || el.children.length > 2) return false;
      if ((el.textContent || '').trim() !== '发送') return false;
      if (!isElementVisible(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width > 96 || r.height > 48) return false;
      if (edRect && Math.abs(r.top - edRect.top) > 120) return false;
      return true;
    });
    if (textBtns.length) return textBtns[0];
  }
  return null;
}

async function sendTextInActiveChat(text, editorOverride = null) {
  const editor = editorOverride || findActiveChatEditor();
  if (!editor) return { ok: false, reason: '未找到聊天输入框' };

  const chatRoot = findActiveChatContainer(editor) || document;
  const beforeMsgCount = getActiveChatMessageNodes(chatRoot).length;

  editor.focus();
  if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
    const proto = Object.getPrototypeOf(editor);
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    desc?.set?.call(editor, text);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    // Select all existing text in contenteditable before inserting
    try {
      const sel = window.getSelection?.();
      if (sel && typeof document.createRange === 'function') {
        const range = document.createRange();
        range.selectNodeContents(editor);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch {
      // ignore
    }

    document.execCommand?.('selectAll', false, null);
    let inserted = Boolean(document.execCommand?.('insertText', false, text));

    if (!inserted || !readEditorPlainText(editor).includes(text)) {
      // Try paste event simulation (works well with Draft.js / Slate / Lexical)
      try {
        if (typeof DataTransfer === 'function' && typeof ClipboardEvent === 'function') {
          const dt = new DataTransfer();
          dt.setData('text/plain', text);
          editor.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
          await sleep(120);
        }
      } catch {
        // ignore
      }
    }

    if (!readEditorPlainText(editor).includes(text)) {
      editor.textContent = text;
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    }
  }

  await sleep(350);

  if (!readEditorPlainText(editor).includes(text)) {
    return { ok: false, reason: '文案未能写入聊天输入框' };
  }

  const verifySent = async (waitMs = 600) => {
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      await sleep(150);
      if (readEditorPlainText(editor) === '') return true;
      if (beforeMsgCount > 0 && getActiveChatMessageNodes(chatRoot).length > beforeMsgCount) return true;
    }
    return false;
  };

  const sendBtn = findSendButtonInChat(chatRoot, editor);
  if (sendBtn) {
    triggerClickSequence(sendBtn);
    if (await verifySent(650)) {
      return { ok: true, reason: 'button' };
    }
  }

  // Fallback: press Enter in editor
  editor.focus();
  const enterInit = {
    key: 'Enter',
    code: 'Enter',
    keyCode: 13,
    which: 13,
    shiftKey: false,
    bubbles: true,
    cancelable: true,
  };
  editor.dispatchEvent(new KeyboardEvent('keydown', enterInit));
  editor.dispatchEvent(new KeyboardEvent('keypress', enterInit));
  editor.dispatchEvent(new KeyboardEvent('keyup', enterInit));

  if (await verifySent(750)) {
    return { ok: true, reason: 'enter' };
  }

  return { ok: false, reason: '已填入文案但发送未生效（输入框未清空）' };
}
function collectSparkDiagnostics() {
  if (typeof document === 'undefined') {
    return { route: null, panelFound: false, conversationCount: 0, sampleConversations: [], editorFound: false };
  }
  const route = parseDouyinRoute();
  const panel = findMessagePanelRoot();
  const convEls = findConversationElements();
  const editor = findActiveChatEditor();

  const summarizeNode = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect?.();
    const { reactProps } = getReactInstance(el);
    return {
      tag: el.tagName,
      className: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
      dataE2e: el.getAttribute?.('data-e2e') || '',
      role: el.getAttribute?.('role') || '',
      hasReactOnClick: typeof reactProps?.onClick === 'function',
      rect: r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null,
    };
  };

  const sampleConversations = convEls.slice(0, 5).map((el) => {
    const info = inspectConversationElement(el);
    const reactHit = findReactClickHandlerNode(el);
    return {
      nickname: info.nickname,
      hasSpark: info.hasSpark,
      sparkDays: info.sparkDays,
      sparkState: info.sparkState,
      sparkSource: info.sparkSource,
      hasFiberMeta: Boolean(info.conversationId || info.uid || info.secUid),
      rowNode: summarizeNode(el),
      reactClickNode: reactHit ? summarizeNode(reactHit.el) : null,
    };
  });

  return {
    href: route.href,
    page: route.page,
    cleanTopNavRightMenu: Boolean(settingsStore.get('cleanTopNavRightMenu')),
    panel: summarizeNode(panel),
    conversationCount: convEls.length,
    sampleConversations,
    editor: summarizeNode(editor),
    recentLogs: getLastSparkRunLogs().slice(-20),
  };
}
async function previewSparkTargets({ onLog } = {}) {
  dywLastSparkLogs = [];
  const route = parseDouyinRoute();
  if (!route.isMainHost) {
    appendSparkLog('当前不在抖音网页版 (www.douyin.com)', onLog);
    return { status: 'not_on_douyin', targets: [] };
  }
  const drawer = await ensureMessageDrawerOpen(onLog);
  if (!drawer.ready) {
    appendSparkLog('未能打开消息列表，请先手动点击右上角「消息/私信」图标', onLog);
    return { status: 'panel_unavailable', targets: [] };
  }

  const s = settingsStore.getAll();
  const mode = s.chatAutoSparkMode || 'auto_spark';
  const excludePatterns = parseSparkUserIds(s.chatAutoSparkExcludeIds);
  const manualPatterns = parseSparkUserIds(s.chatAutoSparkUserIds);

  const allConvs = await scanConversations();
  const filtered =
    mode === 'manual_list'
      ? allConvs.filter((c) => matchesSparkRuleList(c, manualPatterns))
      : allConvs.filter((c) => c.hasSpark);

  appendSparkLog(`检测完成：扫描 ${allConvs.length} 条会话，匹配 ${filtered.length} 位目标好友`, onLog);

  const targets = filtered.map((c) => ({
    key: getSparkTargetStableKey(c),
    nickname: c.nickname || c.uid || c.conversationId || '未知好友',
    uid: c.uid,
    secUid: c.secUid,
    conversationId: c.conversationId,
    sparkDays: c.sparkDays,
    sparkState: c.sparkState,
    excluded: mode === 'auto_spark' && matchesSparkRuleList(c, excludePatterns),
    sentToday: hasRecordedSparkSentToday(c),
  }));

  return { status: 'ok', mode, totalScanned: allConvs.length, targets };
}
async function runAutoKeepSpark({ force = false, onLog, confirmTargets } = {}) {
  if (dywSparkRunning) return { status: 'busy', detected: 0, sent: 0, skipped: 0, failed: 0 };
  const s = settingsStore.getAll();
  if (!force && !s.chatAutoSparkEnable) {
    return { status: 'disabled', detected: 0, sent: 0, skipped: 0, failed: 0 };
  }
  if (!force && isSameLocalDay(s.chatAutoSparkLastRun)) {
    return { status: 'already_ran_today', detected: 0, sent: 0, skipped: 0, failed: 0 };
  }

  dywLastSparkLogs = [];
  const route = parseDouyinRoute();
  if (!route.isMainHost) {
    appendSparkLog('请在抖音网页版 (www.douyin.com) 执行续火花', onLog);
    return { status: 'not_on_douyin', detected: 0, sent: 0, skipped: 0, failed: 0 };
  }

  const mode = s.chatAutoSparkMode || 'auto_spark';
  const message = String(s.chatAutoSparkText || '续火花').trim() || '续火花';
  const manualPatterns = parseSparkUserIds(s.chatAutoSparkUserIds);
  const excludePatterns = parseSparkUserIds(s.chatAutoSparkExcludeIds);

  if (mode === 'manual_list' && !manualPatterns.length) {
    appendSparkLog('当前为「仅指定好友」模式，但尚未配置目标好友列表', onLog);
    return { status: 'no_targets', detected: 0, sent: 0, skipped: 0, failed: 0 };
  }

  dywSparkRunning = true;
  let detected = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  try {
    const drawer = await ensureMessageDrawerOpen(onLog);
    if (!drawer.ready) {
      const hint = s.cleanTopNavRightMenu
        ? '未能打开「消息」列表（检测到已开启“精简顶部右侧菜单”），请先手动点开消息图标或前往 /chat 私信页'
        : '未能打开「消息」列表，请先手动点击页面右上角「消息/私信」图标或前往 /chat 私信页';
      appendSparkLog(hint, onLog);
      return { status: 'panel_unavailable', detected: 0, sent: 0, skipped: 0, failed: 0 };
    }

    await sleep(600);
    const allConvs = await scanConversations();

    const candidates =
      mode === 'manual_list'
        ? allConvs.filter((c) => matchesSparkRuleList(c, manualPatterns))
        : allConvs.filter((c) => c.hasSpark);

    detected = candidates.length;
    if (!candidates.length) {
      appendSparkLog(
        mode === 'auto_spark'
          ? `扫描 ${allConvs.length} 条会话，未检测到带火花的好友`
          : `扫描 ${allConvs.length} 条会话，未找到指定好友`,
        onLog,
      );
      return { status: 'no_targets', detected: 0, sent: 0, skipped: 0, failed: 0 };
    }

    if (force) {
      const names = candidates.filter(target =>
        !(mode === 'auto_spark' && (matchesSparkRuleList(target, excludePatterns) || target.sparkState === 'lit')) &&
        !hasRecordedSparkSentToday(target)
      ).map(target => target.nickname || target.uid || target.conversationId || '未知好友');
      if (!names.length) {
        appendSparkLog('没有需要发送的好友', onLog);
        return { status: 'no_targets', detected, sent, skipped: detected, failed };
      }
      if (!await confirmTargets?.(names, message)) return { status: 'cancelled', detected, sent, skipped, failed };
    }
    appendSparkLog(`检测到 ${detected} 位${mode === 'auto_spark' ? '带火花' : '匹配'}好友，开始检查并发送续火花...`, onLog);

    for (const target of candidates) {
      const displayName = target.nickname || target.uid || target.conversationId || '未知好友';

      if (mode === 'auto_spark' && matchesSparkRuleList(target, excludePatterns)) {
        skipped++;
        appendSparkLog(`在排除名单中，跳过: ${displayName}`, onLog);
        continue;
      }

      if (mode === 'auto_spark' && target.sparkState === 'lit') {
        skipped++;
        const daysTag = target.sparkDays ? ` (🔥${target.sparkDays})` : '';
        appendSparkLog(`火花今日已点亮，跳过: ${displayName}${daysTag}`, onLog);
        continue;
      }

      if (hasRecordedSparkSentToday(target)) {
        skipped++;
        appendSparkLog(`今日已续过火花，跳过: ${displayName}`, onLog);
        continue;
      }

      await ensureBackToConversationList();
      const convEl = await locateLiveConversationElement(target);
      if (!convEl) {
        failed++;
        appendSparkLog(`未在会话列表定位到好友: ${displayName}`, onLog);
        continue;
      }

      const opened = await openConversationAndWaitEditor(convEl, target);
      if (!opened.ok) {
        failed++;
        appendSparkLog(`打开会话失败（未找到聊天输入框）: ${displayName}`, onLog);
        continue;
      }

      if (hasSelfSentMessageTodayInActiveChat(opened.editor)) {
        recordTodaySentSparkKey(getSparkTargetKeys(target));
        skipped++;
        appendSparkLog(`今日我方已发过消息，跳过: ${displayName}`, onLog);
        await ensureBackToConversationList();
        continue;
      }

      const sendRes = await sendTextInActiveChat(message, opened.editor);
      if (sendRes.ok) {
        recordTodaySentSparkKey(getSparkTargetKeys(target));
        sent++;
        const stateTag = target.sparkDays ? ` (🔥${target.sparkDays})` : '';
        appendSparkLog(`已发送续火花给 ${displayName}${stateTag}`, onLog);
      } else {
        failed++;
        appendSparkLog(`发送失败（${sendRes.reason}）: ${displayName}`, onLog);
      }
      await sleep(2200);
      await ensureBackToConversationList();
    }

    if (sent > 0 || (skipped > 0 && failed === 0)) {
      settingsStore.set('chatAutoSparkLastRun', Date.now());
    }
    appendSparkLog(`续火花结束：检测 ${detected} 位，发送 ${sent}，跳过 ${skipped}，失败 ${failed}`, onLog);
    return { status: 'done', detected, sent, skipped, failed };
  } finally {
    dywSparkRunning = false;
  }
}
function resetSparkLastRun() {
  settingsStore.set('chatAutoSparkLastRun', 0);
  clearTodaySentSparkKeys();
  dywLastSparkLogs = [];
}
function initChatAutoSpark() {
  if (dywSparkInited || typeof document === 'undefined') return;
  dywSparkInited = true;

  let timer = null;
  const maybeRun = () => {
    const s = settingsStore.getAll();
    if (!s.chatAutoSparkEnable) return;
    if (isSameLocalDay(s.chatAutoSparkLastRun)) return;
    if (!parseDouyinRoute().isMainHost) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      runAutoKeepSpark().catch(() => {});
    }, 3500);
  };

  maybeRun();
  onRouteChange(() => maybeRun());
}

  // ===== src/modules/live-assistant.js =====
const liveAssistantEvents = createSimpleEmitter();

const DYW_LIVE_THIRTY_DAYS_MS = 30 * 24 * 3600 * 1000;

let dywLiveInited = false;
let dywLiveTimer = null;
let dywLiveMsgHooked = false;
let dywLiveWheelBound = false;
let dywLiveLastQualityRoom = '';
let dywLiveLastFullscreenRoom = '';
let dywLiveChatClosedRoom = '';
let dywLiveCustomRegexRaw = null;
let dywLiveCustomRegexList = [];

function getCompiledLiveCustomRules(raw) {
  const str = String(raw || '').trim();
  if (str === dywLiveCustomRegexRaw) return dywLiveCustomRegexList;
  dywLiveCustomRegexRaw = str;
  dywLiveCustomRegexList = str
    ? str
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((pattern) => {
          try {
            return { regex: new RegExp(pattern, 'i'), literal: null };
          } catch {
            return { regex: null, literal: pattern.toLowerCase() };
          }
        })
    : [];
  return dywLiveCustomRegexList;
}
function extractLiveRoomKey(urlOrId) {
  const s = String(urlOrId || '').trim();
  if (!s) return '';
  const m = s.match(/live\.douyin\.com\/([A-Za-z0-9_-]+)/i);
  if (m && m[1] && !['category', 'follow', 'channel'].includes(m[1].toLowerCase())) {
    return m[1];
  }
  if (/^[A-Za-z0-9_-]{4,}$/.test(s)) return s;
  return '';
}
const livePinsStore = {
  getAll() {
    const raw = gmStore.get(DYW_LIVE_PINS_KEY, null);
    return {
      tier1: Array.isArray(raw?.tier1) ? [...new Set(raw.tier1.map(String))] : [],
      tier2: Array.isArray(raw?.tier2) ? [...new Set(raw.tier2.map(String))] : [],
    };
  },
  saveAll(pins) {
    const tier1 = [...new Set((pins?.tier1 || []).map((x) => extractLiveRoomKey(x)).filter(Boolean))];
    const tier1Set = new Set(tier1);
    const tier2 = [...new Set((pins?.tier2 || []).map((x) => extractLiveRoomKey(x)).filter((k) => k && !tier1Set.has(k)))];
    const next = { tier1, tier2 };
    gmStore.set(DYW_LIVE_PINS_KEY, next);
    liveAssistantEvents.emit('change', { type: 'pins', pins: next });
    return next;
  },
  getTier(key) {
    const k = extractLiveRoomKey(key);
    if (!k) return 0;
    const { tier1, tier2 } = this.getAll();
    if (tier1.includes(k)) return 1;
    if (tier2.includes(k)) return 2;
    return 0;
  },
  setTier(key, tier) {
    const k = extractLiveRoomKey(key);
    if (!k) return this.getAll();
    const { tier1, tier2 } = this.getAll();
    const next1 = tier1.filter((x) => x !== k);
    const next2 = tier2.filter((x) => x !== k);
    if (tier === 1) next1.push(k);
    else if (tier === 2) next2.push(k);
    return this.saveAll({ tier1: next1, tier2: next2 });
  },
};
const liveInfoStore = {
  getAll() {
    const raw = gmStore.get(DYW_LIVE_INFO_KEY, {});
    return raw && typeof raw === 'object' ? { ...raw } : {};
  },
  saveAll(map) {
    const clean = map && typeof map === 'object' ? map : {};
    gmStore.set(DYW_LIVE_INFO_KEY, clean);
    liveAssistantEvents.emit('change', { type: 'info', info: clean });
    return clean;
  },
  get(key) {
    const k = extractLiveRoomKey(key);
    if (!k) return null;
    return this.getAll()[k] || null;
  },
  upsert(key, patch = {}) {
    const k = extractLiveRoomKey(key);
    if (!k) return null;
    const all = this.getAll();
    const prev = all[k] || { realname: '', realname2: '', nickname: '', lastlive: 0 };
    const next = { ...prev };

    if (patch.realname && patch.realname !== prev.realname) {
      if (prev.realname && prev.realname !== patch.realname) {
        next.realname2 = prev.realname;
      }
      next.realname = String(patch.realname).trim();
    }
    if (patch.nickname !== undefined) {
      next.nickname = String(patch.nickname || '').trim();
    }
    if (patch.lastlive) {
      next.lastlive = Math.max(Number(prev.lastlive) || 0, Number(patch.lastlive) || 0);
    }
    all[k] = next;
    this.saveAll(all);
    return next;
  },
  remove(key) {
    const k = extractLiveRoomKey(key);
    const all = this.getAll();
    delete all[k];
    return this.saveAll(all);
  },
  exportRemarksText() {
    const all = this.getAll();
    return Object.entries(all)
      .filter(([, info]) => info?.nickname)
      .map(([k, info]) => `https://live.douyin.com/${k}|${info.nickname}`)
      .join('\n');
  },
  importRemarksText(text) {
    const lines = String(text || '').split(/\r?\n/);
    const all = this.getAll();
    let count = 0;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.includes('|')) continue;
      const [rawKey, ...rest] = trimmed.split('|');
      const k = extractLiveRoomKey(rawKey);
      const nickname = rest.join('|').trim();
      if (!k || !nickname) continue;
      const prev = all[k] || { realname: '', realname2: '', nickname: '', lastlive: 0 };
      all[k] = { ...prev, nickname };
      count++;
    }
    if (count > 0) this.saveAll(all);
    return count;
  },
};

/**
 * Pure sorting function for follow-page live cards:
 * Tier 1 -> Tier 2 -> Lucky Bag -> Red Packet -> Normal
 * Inside Tier 1 / Tier 2, Lucky Bag & Red Packet cards float to top of their tier.
 */
function sortLiveFollowEntries(entries, pins = livePinsStore.getAll()) {
  const t1 = new Map((pins.tier1 || []).map((k, i) => [k, i]));
  const t2 = new Map((pins.tier2 || []).map((k, i) => [k, i]));

  const score = (entry) => {
    const key = extractLiveRoomKey(entry.key || entry.url);
    const hasBag = Boolean(entry.hasLuckyBag);
    const hasRed = Boolean(entry.hasRedPacket);
    const bonus = (hasBag ? 2 : 0) + (hasRed ? 1 : 0);

    if (t1.has(key)) return { group: 1, bonus, tie: t1.get(key) };
    if (t2.has(key)) return { group: 2, bonus, tie: t2.get(key) };
    if (hasBag) return { group: 3, bonus, tie: entry.index ?? 0 };
    if (hasRed) return { group: 4, bonus, tie: entry.index ?? 0 };
    return { group: 5, bonus: 0, tie: entry.index ?? 0 };
  };

  return [...entries].sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    if (sa.group !== sb.group) return sa.group - sb.group;
    if (sa.bonus !== sb.bonus) return sb.bonus - sa.bonus;
    return sa.tie - sb.tie;
  });
}
function shouldFilterLiveMessage(msg, settings = settingsStore.getAll()) {
  if (!settings.liveMessageFilterEnable || !msg) return false;
  const method = String(msg.method || msg.type || '');
  const content = String(msg.content || msg.text || '');

  if (settings.liveMessageFilterGift && (/WebcastGiftMessage/i.test(method) || /送出了|送给主播/.test(content))) {
    return true;
  }
  if (settings.liveMessageFilterLuckyBag && (/LuckyBox|Lottery|RedPacket/i.test(method) || /福袋|红包/.test(content))) {
    return true;
  }
  if (settings.liveMessageFilterEmoji && (/EmojiChatMessage/i.test(method) || /^\[[^\]]+\]$/.test(content.trim()))) {
    return true;
  }
  if (settings.liveMessageFilterRoomMsg && /WebcastRoomMessage|WebcastMemberMessage|WebcastSocialMessage|WebcastLikeMessage/i.test(method)) {
    return true;
  }

  const customRules = getCompiledLiveCustomRules(settings.liveMessageCustomRules);
  if (customRules.length && content) {
    const lowerContent = content.toLowerCase();
    for (const rule of customRules) {
      if (rule.regex ? rule.regex.test(content) : lowerContent.includes(rule.literal)) {
        return true;
      }
    }
  }
  return false;
}

function replaceTextPreservingImages(el, newText) {
  if (!el) return;
  const imgs = [...el.querySelectorAll('img')].map((img) => img.cloneNode(true));
  el.textContent = newText;
  for (const img of imgs) el.appendChild(img);
}

function findLiveCardNameElement(card) {
  const skipBadgeRe = /^(直播中|LIVE|福袋|红包|未开播|离线|\d+(?:\.\d+)?[万wW]?人?)$/i;
  const preferred = card.querySelectorAll('[class*="nickname"], [class*="anchorName"], [class*="userName"], [class*="name"], [class*="title"]');
  for (const el of preferred) {
    if (el.closest('.dyw-live-dot')) continue;
    const t = (el.dataset.dywRealname || el.textContent || '').trim();
    if (t && !skipBadgeRe.test(t)) return el;
  }
  for (const el of card.querySelectorAll('span, p')) {
    if (el.closest('.dyw-live-dot')) continue;
    if (el.children.length > 0 && !el.querySelector('img')) continue;
    const t = (el.dataset.dywRealname || el.textContent || '').trim();
    if (t && !skipBadgeRe.test(t)) return el;
  }
  return null;
}

function isContainerFlexOrGrid(container) {
  try {
    const display = getComputedStyle(container).display || '';
    return display.includes('flex') || display.includes('grid');
  } catch {
    return false;
  }
}

function processFollowLiveList() {
  const s = settingsStore.getAll();
  const route = parseDouyinRoute();
  if (route.page !== 'follow' && !location.pathname.includes('/follow')) return;

  if (!s.liveFollowPinEnable) {
    // Restore any CSS order / hidden cards if disabled
    document.querySelectorAll('[data-dyw-live-order="1"]').forEach((el) => {
      el.style.order = '';
      delete el.dataset.dywLiveOrder;
    });
    document.querySelectorAll('[data-dyw-hidden-nonlive="1"]').forEach((el) => {
      el.style.display = '';
      delete el.dataset.dywHiddenNonlive;
    });
    return;
  }

  const links = [...document.querySelectorAll('a[href*="live.douyin.com/"]')];
  if (!links.length) return;

  const parentGroups = new Map();
  const infoMap = liveInfoStore.getAll();
  const pins = livePinsStore.getAll();
  const now = Date.now();
  let infoDirty = false;

  for (const link of links) {
    if (link.closest('#dyw-root')) continue;
    const key = extractLiveRoomKey(link.href);
    if (!key) continue;
    const card = link.closest('li, [data-e2e="follow-live-item"], [class*="liveItem"], [class*="followItem"]') || link.parentElement;
    if (!card || !card.parentElement) continue;

    const text = card.textContent || '';
    const hasLuckyBag = /福袋/.test(text) || Boolean(card.querySelector('[class*="lucky"], img[alt*="福袋"]'));
    const hasRedPacket = /红包/.test(text) || Boolean(card.querySelector('[class*="redpacket"], img[alt*="红包"]'));
    const isExplicitOffline =
      /未开播|暂未开播|离线|已下播|回放/.test(text) ||
      Boolean(card.querySelector('[class*="offline"], [class*="notLive"], [class*="not-live"]'));
    const isLive = !isExplicitOffline;

    if (s.liveFollowHideNonLive && !isLive) {
      card.style.display = 'none';
      card.dataset.dywHiddenNonlive = '1';
      continue;
    } else if (card.dataset.dywHiddenNonlive === '1') {
      card.style.display = '';
      delete card.dataset.dywHiddenNonlive;
    }

    const nameEl = findLiveCardNameElement(card);
    const rawName = (nameEl?.dataset.dywRealname || nameEl?.textContent || '').trim();
    if (nameEl && !nameEl.dataset.dywRealname && rawName) {
      nameEl.dataset.dywRealname = rawName;
    }

    const existing = infoMap[key] || { realname: '', realname2: '', nickname: '', lastlive: 0 };
    if (rawName && existing.realname !== rawName) {
      if (existing.realname) existing.realname2 = existing.realname;
      existing.realname = rawName;
      infoDirty = true;
    }
    if (!existing.lastlive || now - existing.lastlive > 600000) {
      existing.lastlive = now;
      infoDirty = true;
    }
    infoMap[key] = existing;

    if (nameEl) {
      if (existing.nickname) {
        if (nameEl.textContent.trim() !== existing.nickname) {
          replaceTextPreservingImages(nameEl, existing.nickname);
        }
        nameEl.title = `原名: ${existing.realname || rawName}`;
      } else if (nameEl.dataset.dywRealname && nameEl.textContent.trim() !== nameEl.dataset.dywRealname) {
        replaceTextPreservingImages(nameEl, nameEl.dataset.dywRealname);
        nameEl.removeAttribute('title');
      }
    }

    // Add or update pin/locate dot
    const tier = pins.tier1.includes(key) ? 1 : pins.tier2.includes(key) ? 2 : 0;
    let dot = card.querySelector('.dyw-live-dot');
    if (!dot) {
      card.style.position = card.style.position || 'relative';
      dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'dyw-live-dot';
      dot.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const curInfo = liveInfoStore.get(key);
        liveAssistantEvents.emit('locate-streamer', { key, realname: curInfo?.realname || rawName });
      });
      card.appendChild(dot);
    }
    const nextDotText = tier ? `P${tier}` : '•';
    const nextDotTitle = tier ? `已置顶 (优先级 ${tier})，点击管理备注/置顶` : '点击在直播助手中置顶或备注';
    if (dot.textContent !== nextDotText) dot.textContent = nextDotText;
    if (dot.title !== nextDotTitle) dot.title = nextDotTitle;

    const container = card.parentElement;
    if (!parentGroups.has(container)) parentGroups.set(container, []);
    parentGroups.get(container).push({
      key,
      url: link.href,
      card,
      hasLuckyBag,
      hasRedPacket,
      index: parentGroups.get(container).length,
    });
  }

  if (infoDirty) {
    liveInfoStore.saveAll(infoMap);
  }

  for (const [container, items] of parentGroups.entries()) {
    if (items.length < 2) continue;
    const sorted = sortLiveFollowEntries(items, pins);
    if (isContainerFlexOrGrid(container)) {
      // Zero DOM mutation on Flex/Grid containers so React reconciliation is never disrupted
      sorted.forEach((item, idx) => {
        const orderVal = String(idx + 1);
        if (item.card.style.order !== orderVal) item.card.style.order = orderVal;
        item.card.dataset.dywLiveOrder = '1';
      });
    } else {
      const alreadyOrdered = sorted.every((item, idx) => item.card === items[idx].card);
      if (!alreadyOrdered) {
        for (const item of sorted) {
          container.appendChild(item.card);
        }
      }
    }
  }
}

function processLiveHomepageCards() {
  const route = parseDouyinRoute();
  if (!route.isLive || route.page !== 'live-home') return;
  const s = settingsStore.getAll();
  const infoMap = liveInfoStore.getAll();
  const now = Date.now();

  const cards = document.querySelectorAll('a[href*="live.douyin.com/"], [data-e2e="live-card"]');
  for (const el of cards) {
    if (el.closest('#dyw-root')) continue;
    const link = el.tagName === 'A' ? el : el.querySelector('a[href*="live.douyin.com/"]');
    const card = el.closest('[data-e2e="live-card"], li, [class*="card"]') || el;
    const text = card.textContent || '';

    const shouldHighlight = Boolean(s.liveHomeHighlightFollowBadge && text.includes('你的关注'));
    card.classList.toggle('dyw-live-followed-highlight', shouldHighlight);

    let shouldDim = false;
    if (s.liveHomeHideFollowed && link) {
      const key = extractLiveRoomKey(link.href);
      const rec = key ? infoMap[key] : null;
      const livedRecently = Boolean(rec?.lastlive && now - rec.lastlive < DYW_LIVE_THIRTY_DAYS_MS);
      shouldDim = (livedRecently || text.includes('已关注')) && !text.includes('你的关注');
    }
    card.classList.toggle('dyw-live-dimmed', shouldDim);
  }
}

function applyLiveRoomCss() {
  if (typeof document === 'undefined') return;
  const s = settingsStore.getAll();
  const route = parseDouyinRoute();
  const chunks = [
    `
    .dyw-live-dot {
      position: absolute;
      top: 4px;
      right: 4px;
      z-index: 12;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      border-radius: 999px;
      border: 1px solid rgba(254, 44, 85, 0.6);
      background: rgba(18, 19, 26, 0.85);
      color: #fe2c55;
      font-size: 10px;
      font-weight: 700;
      cursor: pointer;
      opacity: 0.72;
      transition: opacity 0.15s ease, transform 0.15s ease;
    }
    .dyw-live-dot:hover { opacity: 1; transform: scale(1.08); }
    .dyw-live-followed-highlight {
      outline: 2px solid #f5b942 !important;
      box-shadow: 0 0 14px rgba(245, 185, 66, 0.32) !important;
      border-radius: 10px !important;
    }
    .dyw-live-dimmed { opacity: 0.18 !important; transition: opacity 0.2s ease; }
    .dyw-live-dimmed:hover { opacity: 0.92 !important; }
    `,
  ];

  if (route.isLive) {
    if (s.customLiveBgEnable && s.customLiveBgColor) {
      chunks.push(`
        body, #_douyin_live_scroll_container_, [class*="liveRoom"], .xgplayer {
          background-color: ${s.customLiveBgColor} !important;
        }
      `);
    }
    if (s.liveCleanGiftBar) {
      chunks.push(`[data-e2e="gift-panel"], [class*="giftBar"], [class*="bottomGift"] { display: none !important; }`);
    }
    if (s.liveCleanGiftEffects) {
      chunks.push(`[class*="giftEffect"], [class*="giftTray"], canvas[class*="gift"] { display: none !important; }`);
    }
    if (s.liveCleanYellowCar) {
      chunks.push(`[data-e2e="live-shop-card"], [class*="ecommerceCard"], [class*="yellowCar"] { display: none !important; }`);
    }
    if (s.liveCleanLuckyBag) {
      chunks.push(`[class*="luckyBox"], [class*="redPacketIcon"], [data-e2e="lucky-bag"] { display: none !important; }`);
    }
    if (s.liveCleanDanmaku) {
      chunks.push(`xg-danmu, .xgplayer-danmu, [class*="danmaku"] { display: none !important; }`);
    }
    if (s.liveCleanChatVipSeats) {
      chunks.push(`[class*="vipSeat"], [class*="audienceRank"] { display: none !important; }`);
    }
    if (s.liveCleanChatLevelIcons) {
      chunks.push(`[class*="chatroom"] img[src*="grade"], [class*="badgeIcon"], [class*="levelIcon"] { display: none !important; }`);
    }
    if (s.liveCleanChatBroadcast) {
      chunks.push(`[class*="broadcastBanner"], [class*="roomNotice"], [class*="systemBroadcast"] { display: none !important; }`);
    }
  }

  addStyleTag('dyw-live-assistant-style', chunks.join('\n'));
}

function hookLiveRoomMessageDecoder() {
  if (dywLiveMsgHooked) return;
  const win = getUnsafeWindow();
  const decoder = win?.__MESSAGE_INSTANCE__?.decoder;
  if (!decoder || typeof decoder.decode !== 'function') return;
  dywLiveMsgHooked = true;
  const origDecode = decoder.decode.bind(decoder);
  decoder.decode = function dywDecodeLiveMsg(...args) {
    const res = origDecode(...args);
    try {
      if (Array.isArray(res?.messagesList)) {
        res.messagesList = res.messagesList.filter((m) => !shouldFilterLiveMessage(m, settingsStore.getAll()));
      } else if (res && shouldFilterLiveMessage(res, settingsStore.getAll())) {
        return null;
      }
    } catch {
      // ignore
    }
    return res;
  };
}

function filterLiveChatDomMessages() {
  const s = settingsStore.getAll();
  if (!s.liveMessageFilterEnable) return;
  const items = document.querySelectorAll('.webcast-chatroom___item, [data-e2e="chat-message"]');
  for (const item of items) {
    if (item.dataset.dywChecked === '1') continue;
    item.dataset.dywChecked = '1';
    const text = item.textContent || '';
    if (shouldFilterLiveMessage({ content: text }, s)) {
      item.style.display = 'none';
    }
  }
}

function updateExactLiveAudienceCount() {
  if (!settingsStore.get('liveShowExactAudience')) return;
  const el = document.querySelector('[data-e2e="live-room-audience"], [class*="onlineAudience"], [class*="viewerCount"]');
  if (!el) return;
  const fiber = findReactFiber(el);
  if (!fiber) return;
  const exact = walkFiberUp(
    fiber,
    (node) => {
      const p = node?.memoizedProps;
      const stats = p?.roomInfo?.room_view_stats || p?.room?.room_view_stats || p?.roomViewStats;
      const val = stats?.display_value || stats?.displayValue || p?.roomInfo?.user_count;
      return val ? Number(val) : null;
    },
    20,
  );
  if (exact && Number.isFinite(exact) && /[万wW+]/.test(el.textContent || '')) {
    el.textContent = exact.toLocaleString('zh-CN');
  }
}

function selectLivePreferredQuality() {
  const pref = settingsStore.get('livePreferredQuality');
  if (!pref || pref === 'auto') return;
  const roomKey = location.pathname;
  if (dywLiveLastQualityRoom === roomKey) return;

  const qualityMap = {
    origin: [/原画/i, /蓝光/i, /origin/i],
    uhd: [/蓝光/i, /超清/i, /uhd/i],
    hd: [/超清/i, /高清/i, /hd/i],
    sd: [/高清/i, /标清/i, /sd/i],
    ld: [/标清/i, /流畅/i, /ld/i],
  };
  const patterns = qualityMap[pref];
  if (!patterns) return;

  const items = [...document.querySelectorAll('[data-e2e="quality-item"], .xgplayer-definition li, [class*="qualityItem"]')];
  if (!items.length) return;
  for (const re of patterns) {
    const hit = items.find((el) => re.test(el.textContent || ''));
    if (hit) {
      dywLiveLastQualityRoom = roomKey;
      if (!hit.classList.contains('selected') && !hit.classList.contains('active')) {
        hit.click();
      }
      return;
    }
  }
}
function extractCurrentLiveStreamUrls() {
  const win = getUnsafeWindow();
  const urls = [];
  const pushUrl = (label, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url) && !urls.some((u) => u.url === url)) {
      urls.push({ label, url });
    }
  };

  try {
    const inst = win?.PlayerInstance || win?.player;
    const rawUrl = inst?.config?.url || inst?._config?.url || inst?.src;
    if (typeof rawUrl === 'string') pushUrl('当前播放流', rawUrl);
    else if (Array.isArray(rawUrl)) {
      rawUrl.forEach((u, i) => pushUrl(`流 #${i + 1}`, typeof u === 'string' ? u : u?.src));
    }
    const streamData = inst?.config?.streamData || inst?.roomInfo?.stream_url;
    if (streamData?.flv_pull_url) {
      for (const [k, v] of Object.entries(streamData.flv_pull_url)) pushUrl(`FLV (${k})`, v);
    }
    if (streamData?.hls_pull_url_map) {
      for (const [k, v] of Object.entries(streamData.hls_pull_url_map)) pushUrl(`HLS (${k})`, v);
    }
  } catch {
    // ignore
  }

  const video = document.querySelector('video');
  if (video) {
    const fiber = findReactFiber(video);
    const streamUrl = fiber
      ? walkFiberUp(
          fiber,
          (node) => node?.memoizedProps?.roomInfo?.stream_url || node?.memoizedProps?.stream_url || null,
          22,
        )
      : null;
    if (streamUrl?.flv_pull_url) {
      for (const [k, v] of Object.entries(streamUrl.flv_pull_url)) pushUrl(`FLV (${k})`, v);
    }
    if (streamUrl?.hls_pull_url_map) {
      for (const [k, v] of Object.entries(streamUrl.hls_pull_url_map)) pushUrl(`HLS (${k})`, v);
    }
    if (video.currentSrc && !video.currentSrc.startsWith('blob:')) {
      pushUrl('Video Src', video.currentSrc);
    }
  }

  return urls;
}

function liveTick() {
  if (typeof document !== 'undefined' && document.hidden) return;
  const route = parseDouyinRoute();
  const s = settingsStore.getAll();

  if (route.page === 'follow' || location.pathname.includes('/follow')) {
    processFollowLiveList();
  }
  if (!route.isLive) return;

  if (route.page === 'live-home') {
    processLiveHomepageCards();
    return;
  }

  // Live room enhancements
  hookLiveRoomMessageDecoder();
  filterLiveChatDomMessages();
  updateExactLiveAudienceCount();
  selectLivePreferredQuality();

  const roomKey = location.pathname;
  if (s.liveAutoWebFullscreen && dywLiveLastFullscreenRoom !== roomKey) {
    const fsBtn = document.querySelector('[data-e2e="live-page-fullscreen"], .xgplayer-page-full-screen');
    if (fsBtn) {
      dywLiveLastFullscreenRoom = roomKey;
      fsBtn.click();
    }
  }

  if (s.liveAutoCloseChatroom && dywLiveChatClosedRoom !== roomKey) {
    const closeBtn = document.querySelector('[data-e2e="close-chatroom-btn"], [class*="chatroomCollapse"]');
    if (closeBtn) {
      dywLiveChatClosedRoom = roomKey;
      closeBtn.click();
    }
  }

  if (s.liveDisableAutoPlay) {
    const video = document.querySelector('video');
    if (video && !video.paused && video.dataset.dywLivePaused !== roomKey) {
      video.dataset.dywLivePaused = roomKey;
      video.pause();
    }
  }

  if (s.liveRemovePauseDialog) {
    const dialogs = document.querySelectorAll('[role="dialog"], .semi-modal');
    for (const dlg of dialogs) {
      if (dlg.closest('#dyw-root')) continue;
      const text = (dlg.textContent || '').trim();
      if (!text || text.length > 300) continue;
      if (/长时间未操作|已暂停播放|继续观看/.test(text)) {
        const btn = [...dlg.querySelectorAll('button')].find((b) => /继续|恢复/.test(b.textContent || ''));
        if (btn) btn.click();
        else dlg.remove();
      }
    }
  }
}
function initLiveAssistant() {
  if (dywLiveInited || typeof document === 'undefined') return;
  dywLiveInited = true;

  applyLiveRoomCss();

  if (!dywLiveWheelBound) {
    dywLiveWheelBound = true;
    window.addEventListener(
      'wheel',
      (ev) => {
        if (!settingsStore.get('livePreventWheelSwitch')) return;
        if (!parseDouyinRoute().isLiveRoom) return;
        if (ev.target?.closest?.('.webcast-chatroom___list, [class*="chatroom"], #dyw-root')) return;
        ev.stopImmediatePropagation();
      },
      { capture: true, passive: true },
    );
  }

  // Multi-tab sync for pins & remarks (remote tab changes only to avoid double-emit locally)
  gmStore.watch(DYW_LIVE_PINS_KEY, (ev) => {
    if (!ev.remote) return;
    liveAssistantEvents.emit('change', { type: 'pins', pins: livePinsStore.getAll() });
    processFollowLiveList();
  });
  gmStore.watch(DYW_LIVE_INFO_KEY, (ev) => {
    if (!ev.remote) return;
    liveAssistantEvents.emit('change', { type: 'info', info: liveInfoStore.getAll() });
    processFollowLiveList();
  });

  dywLiveTimer = setInterval(liveTick, 1500);
  setTimeout(liveTick, 600);

  onRouteChange(() => {
    applyLiveRoomCss();
    dywLiveLastQualityRoom = '';
    dywLiveLastFullscreenRoom = '';
    dywLiveChatClosedRoom = '';
    setTimeout(liveTick, 600);
  });

  watchSettingsChange(() => {
    applyLiveRoomCss();
  });
}

  // ===== src/modules/fav-snapshot.js =====
const FAV_SNAPSHOT_STORE = 'fav_snapshots';
function getFavOwner() {
  const win = getUnsafeWindow();
  const uid = win?.__INITIAL_STATE__?.loginUser?.uid ?? win?._SSR_HYDRATED_DATA?.loginUser?.uid;
  if (typeof uid === 'number' && !Number.isSafeInteger(uid)) return '';
  return /^[1-9][0-9]*$/.test(String(uid)) ? String(uid) : '';
}
const DEFAULT_FAV_FOLDER_ID = '__all__';
const UNGROUPED_FAV_FOLDER_ID = '__ungrouped__';
function isVirtualFavFolderId(folderId) {
  return !folderId || folderId === DEFAULT_FAV_FOLDER_ID || folderId === UNGROUPED_FAV_FOLDER_ID;
}

let dywFavWriteChain = Promise.resolve();

function enqueueFavWrite(task) {
  const next = dywFavWriteChain.then(task, task);
  dywFavWriteChain = next.catch(() => {});
  return next;
}

function isPlaceholderDesc(desc) {
  const s = String(desc || '').trim();
  return !s || s === '无标题作品' || /^作品\s+\d+$/.test(s);
}

function isPlaceholderAuthor(name) {
  const s = String(name || '').trim();
  return !s || s === '未知作者';
}

function pickRichDesc(nextDesc, prevDesc) {
  if (!isPlaceholderDesc(nextDesc)) return String(nextDesc).trim();
  if (!isPlaceholderDesc(prevDesc)) return String(prevDesc).trim();
  return String(nextDesc || prevDesc || '无标题作品').trim();
}

function pickRichAuthor(nextAuthor, prevAuthor) {
  const nextNick = String(nextAuthor?.nickname || '').trim();
  const prevNick = String(prevAuthor?.nickname || '').trim();
  const useNext = !isPlaceholderAuthor(nextNick);
  return {
    uid: nextAuthor?.uid || prevAuthor?.uid || '',
    secUid: nextAuthor?.secUid || prevAuthor?.secUid || '',
    nickname: useNext ? nextNick : !isPlaceholderAuthor(prevNick) ? prevNick : '未知作者',
    avatarUrl: nextAuthor?.avatarUrl || prevAuthor?.avatarUrl || '',
  };
}

function pickRichNum(nextVal, prevVal) {
  const a = Number(nextVal || 0);
  const b = Number(prevVal || 0);
  return a > 0 ? a : b;
}

// Bind all asynchronous steps, including queued writes, to one namespace.
function scopedFavorites(prefix) {
  const FAV_META_KEY = prefix + '__meta_folders__';
  const FAV_ITEM_PREFIX = prefix + 'item:';
  const itemStorageKey = id => FAV_ITEM_PREFIX + String(id);

  async function saveFoldersUnsafe(folders) {
    const clean = (Array.isArray(folders) ? folders : [])
      .filter((f) => f && f.id && !isVirtualFavFolderId(String(f.id)))
      .map((f) => ({
        id: String(f.id),
        title: String(f.title || f.collects_name || '未命名收藏夹'),
        totalCount: Number(f.totalCount ?? f.total_number ?? 0),
        coverUrl: String(f.coverUrl || ''),
        isSystem: Boolean(f.isSystem),
        updatedAt: Date.now(),
      }));
    await idbStore.put(FAV_SNAPSHOT_STORE, {
      key: FAV_META_KEY,
      folders: clean,
      updatedAt: Date.now(),
    });
    return clean;
  }

  return {
    async loadMeta() {
      const rec = await idbStore.get(FAV_SNAPSHOT_STORE, FAV_META_KEY);
      return {
        folders: Array.isArray(rec?.folders) ? rec.folders : [],
        updatedAt: Number(rec?.updatedAt || 0),
      };
    },

    saveFolders(folders) {
      return enqueueFavWrite(() => saveFoldersUnsafe(folders));
    },

    mergeFolders(incomingFolders) {
      return enqueueFavWrite(async () => {
        const { folders } = await this.loadMeta();
        const map = new Map(folders.map((f) => [String(f.id), f]));
        for (const f of incomingFolders || []) {
          if (!f?.id) continue;
          const id = String(f.id);
          if (isVirtualFavFolderId(id)) continue;
          const prev = map.get(id) || {};
          map.set(id, {
            ...prev,
            id,
            title: String(f.title || f.collects_name || prev.title || '未命名收藏夹'),
            totalCount: Number(f.totalCount ?? f.total_number ?? prev.totalCount ?? 0),
            coverUrl: String(f.coverUrl || prev.coverUrl || ''),
            isSystem: Boolean(f.isSystem ?? prev.isSystem),
            updatedAt: Date.now(),
          });
        }
        return saveFoldersUnsafe([...map.values()]);
      });
    },

    removeFolder(folderId) {
      return enqueueFavWrite(async () => {
        const targetId = String(folderId || '');
        if (isVirtualFavFolderId(targetId)) return 0;
        const { folders } = await this.loadMeta();
        const remaining = folders.filter((f) => String(f.id) !== targetId);
        await saveFoldersUnsafe(remaining);

        const all = await this.loadAllItems();
        const toWrite = [];
        for (const item of all) {
          if (Array.isArray(item.folderIds) && item.folderIds.includes(targetId)) {
            const next = {
              ...item,
              folderIds: item.folderIds.filter((fid) => String(fid) !== targetId),
              updatedAt: Date.now(),
            };
            toWrite.push({ key: itemStorageKey(item.awemeId), item: next });
          }
        }
        if (toWrite.length) await idbStore.putMany(FAV_SNAPSHOT_STORE, toWrite);
        return toWrite.length;
      });
    },

    async loadAllItems() {
      const rows = await idbStore.getAll(FAV_SNAPSHOT_STORE);
      return rows
        .filter((r) => typeof r?.key === 'string' && r.key.startsWith(FAV_ITEM_PREFIX))
        .map((r) => r.item)
        .filter(Boolean);
    },

    async getItem(awemeId) {
      const rec = await idbStore.get(FAV_SNAPSHOT_STORE, itemStorageKey(awemeId));
      return rec?.item || null;
    },

    upsertItems(items, { folderId = null, markFullFolderScan = false, force = false } = {}) {
      return enqueueFavWrite(async () => {
        if (!force && !markFullFolderScan && !settingsStore.get('favSnapshotAutoSave')) return [];
        const now = Date.now();
        const isVirtualTarget = isVirtualFavFolderId(folderId);
        const realFolderId = isVirtualTarget ? null : String(folderId);
        const existingAll = await this.loadAllItems();
        const existingMap = new Map(existingAll.map((it) => [String(it.awemeId), it]));
        const seenIds = new Set();
        const toWrite = [];

        for (const raw of items || []) {
          const awemeId = String(raw?.awemeId || '');
          if (!awemeId) continue;
          seenIds.add(awemeId);
          const prev = existingMap.get(awemeId);
          const folderIds = new Set(
            (Array.isArray(prev?.folderIds) ? prev.folderIds : [])
              .map(String)
              .filter((fid) => !isVirtualFavFolderId(fid)),
          );
          if (Array.isArray(raw.folderIds)) {
            for (const fid of raw.folderIds) {
              const cleanFid = String(fid);
              if (!isVirtualFavFolderId(cleanFid)) folderIds.add(cleanFid);
            }
          }
          if (realFolderId) {
            folderIds.add(realFolderId);
          }

          const merged = {
            awemeId,
            groupId: raw.groupId || prev?.groupId || '',
            desc: pickRichDesc(raw.desc, prev?.desc),
            originDesc: !isPlaceholderDesc(raw.originDesc) ? raw.originDesc : prev?.originDesc || '',
            coverUrl: raw.coverUrl || prev?.coverUrl || '',
            author: pickRichAuthor(raw.author, prev?.author),
            stats: {
              diggCount: pickRichNum(raw.stats?.diggCount, prev?.stats?.diggCount),
              commentCount: pickRichNum(raw.stats?.commentCount, prev?.stats?.commentCount),
              collectCount: pickRichNum(raw.stats?.collectCount, prev?.stats?.collectCount),
              shareCount: pickRichNum(raw.stats?.shareCount, prev?.stats?.shareCount),
            },
            tags: Array.isArray(raw.tags) && raw.tags.length >= (prev?.tags?.length || 0) ? raw.tags : prev?.tags || [],
            videoTags: Array.isArray(raw.videoTags) && raw.videoTags.length ? raw.videoTags : prev?.videoTags || [],
            mixName: raw.mixName || prev?.mixName || '',
            folderIds: [...folderIds],
            status: raw.status === 'invalid' || (raw.status == null && prev?.status === 'invalid') ? 'invalid' : 'valid',
            needsReview: Boolean(raw.needsReview),
            firstSeenAt: prev?.firstSeenAt || raw.firstSeenAt || now,
            lastSeenAt: now,
            favTime: pickRichNum(raw.favTime, prev?.favTime) || now,
            createTime: pickRichNum(raw.createTime, prev?.createTime),
            durationMs: pickRichNum(raw.durationMs, prev?.durationMs),
            isPicture: Boolean(raw.isPicture ?? prev?.isPicture),
            shareUrl: raw.shareUrl || prev?.shareUrl || `https://www.douyin.com/${raw.isPicture ? 'note' : 'video'}/${awemeId}`,
          };
          existingMap.set(awemeId, merged);
          toWrite.push({ key: itemStorageKey(awemeId), item: merged });
        }

        // Full-scan reconciliation:
        // - Full scan of __all__: missing items need confirmation, since absence does not establish deletion.
        // - Full scan of a specific custom folder: remove that folderId from missing items without marking globally invalid.
        if (markFullFolderScan) {
          if (realFolderId) {
            for (const prev of existingAll) {
              if (seenIds.has(prev.awemeId)) continue;
              if (Array.isArray(prev.folderIds) && prev.folderIds.includes(realFolderId)) {
                const updated = {
                  ...prev,
                  folderIds: prev.folderIds.filter((fid) => String(fid) !== realFolderId),
                  updatedAt: now,
                };
                existingMap.set(prev.awemeId, updated);
                toWrite.push({ key: itemStorageKey(prev.awemeId), item: updated });
              }
            }
          } else {
            for (const prev of existingAll) {
              if (seenIds.has(prev.awemeId)) continue;
              if (prev.status !== 'invalid' && !prev.needsReview) {
                const updated = { ...prev, needsReview: true, updatedAt: now };
                existingMap.set(prev.awemeId, updated);
                toWrite.push({ key: itemStorageKey(prev.awemeId), item: updated });
              }
            }
          }
        }

        if (toWrite.length) {
          await idbStore.putMany(FAV_SNAPSHOT_STORE, toWrite);
        }
        return [...existingMap.values()];
      });
    },

    updateItemFolders(awemeIds, { addFolderId = null, removeFolderId = null } = {}) {
      return enqueueFavWrite(async () => {
        const ids = [...new Set((awemeIds || []).map(String).filter(Boolean))];
        if (!ids.length) return 0;
        const cleanAdd = isVirtualFavFolderId(addFolderId) ? null : String(addFolderId);
        const cleanRemove = isVirtualFavFolderId(removeFolderId) ? null : String(removeFolderId);
        const rows = await Promise.all(ids.map((id) => idbStore.get(FAV_SNAPSHOT_STORE, itemStorageKey(id))));
        const toWrite = [];
        for (const rec of rows) {
          const item = rec?.item;
          if (!item) continue;
          const set = new Set((item.folderIds || []).map(String).filter((fid) => !isVirtualFavFolderId(fid)));
          if (cleanAdd) set.add(cleanAdd);
          if (cleanRemove) set.delete(cleanRemove);
          const next = { ...item, folderIds: [...set], updatedAt: Date.now() };
          toWrite.push({ key: itemStorageKey(item.awemeId), item: next });
        }
        if (toWrite.length) await idbStore.putMany(FAV_SNAPSHOT_STORE, toWrite);
        return toWrite.length;
      });
    },

    removeItems(awemeIds) {
      return enqueueFavWrite(async () => {
        const keys = [...new Set((awemeIds || []).map((id) => itemStorageKey(id)))];
        if (keys.length) await idbStore.delMany(FAV_SNAPSHOT_STORE, keys);
      });
    },

    async exportSnapshot() {
      const meta = await this.loadMeta();
      const rawItems = await this.loadAllItems();
      // Strip any legacy heavy fields (bitRates/images/raw) and sort readable recent items first
      const items = rawItems
        .map((it) => {
          const clean = { ...it };
          delete clean.raw;
          delete clean.bitRates;
          delete clean.images;
          delete clean.playApi;
          delete clean.playApiH265;
          delete clean._source;
          return clean;
        })
        .sort((a, b) => {
          const aEmpty = isPlaceholderDesc(a.desc) ? 1 : 0;
          const bEmpty = isPlaceholderDesc(b.desc) ? 1 : 0;
          if (aEmpty !== bEmpty) return aEmpty - bEmpty;
          return (b.favTime || b.lastSeenAt || 0) - (a.favTime || a.lastSeenAt || 0);
        });
      return {
        version: 1,
        exportedAt: new Date().toISOString(),
        folders: meta.folders,
        items,
      };
    },

    async importSnapshot(data) {
      if (!data || typeof data !== 'object') throw new Error('无效的快照数据');
      if (Array.isArray(data.folders)) {
        await this.mergeFolders(data.folders);
      }
      if (Array.isArray(data.items)) {
        await this.upsertItems(data.items.map(item => ({ ...item, needsReview: true })), { markFullFolderScan: false, force: true });
      }
      return {
        folders: Array.isArray(data.folders) ? data.folders.length : 0,
        items: Array.isArray(data.items) ? data.items.length : 0,
      };
    },

    clearAll() {
      return enqueueFavWrite(async () => {
        const rows = await idbStore.getAll(FAV_SNAPSHOT_STORE);
        const keys = rows.map(row => row.key).filter(key => key === FAV_META_KEY || key?.startsWith(FAV_ITEM_PREFIX));
        if (keys.length) await idbStore.delMany(FAV_SNAPSHOT_STORE, keys);
      });
    },
  };
}

const legacyFavorites = scopedFavorites('');
const favSnapshotStore = {
  exportLegacy: () => legacyFavorites.exportSnapshot(),
  ...Object.fromEntries(Object.keys(legacyFavorites).map(method => [method, (...args) => {
    const scope = scopedFavorites('owner:' + (getFavOwner() || 'unverified') + ':');
    return scope[method](...args);
  }])),
};

  // ===== src/modules/fav-api.js =====
const favApiEvents = createSimpleEmitter();

// Only trust folder and item IDs observed by explicit API sync in this page.
let favVerified = { owner: '', folders: new Set(), items: new Map() };
function favSessionFor(owner) {
  if (owner !== getFavOwner()) throw new Error('登录账号已变化，请重新同步收藏');
  if (owner !== favVerified.owner) favVerified = { owner, folders: new Set(), items: new Map() };
  return favVerified;
}

function requireFavWrite({ folders = [], ids = [], source = null } = {}) {
  const session = favSessionFor(getFavOwner());
  if (!session.owner) throw new Error('无法确认登录账号，已暂停写入。请登录后刷新并同步收藏');
  if (folders.some(fid => !isVirtualFavFolderId(fid) && !session.folders.has(String(fid)))) {
    throw new Error('请先同步当前账号的收藏夹列表');
  }
  if (ids.some(id => ![...session.items].some(([fid, set]) =>
    (isVirtualFavFolderId(source) || fid === String(source)) && set.has(String(id))))) {
    throw new Error('所选作品归属尚未确认，请先同步来源收藏夹');
  }
  return session;
}

let dywFavHookInstalled = false;
const dywObservedQueryParams = {
  msToken: '',
  webid: '',
  device_platform: 'webapp',
  aid: '6383',
  channel: 'channel_pc_web',
  pc_client_type: '1',
  version_code: '170400',
  version_name: '17.4.0',
  cookie_enabled: 'true',
  platform: 'PC',
  verifyFp: '',
  fp: '',
};

const DYW_OBSERVED_KEYS = [
  'msToken',
  'webid',
  'device_platform',
  'aid',
  'channel',
  'pc_client_type',
  'version_code',
  'version_name',
  'cookie_enabled',
  'platform',
  'verifyFp',
  'fp',
];

function rememberParamsFromUrl(url) {
  try {
    const u = new URL(url, 'https://www.douyin.com');
    for (const key of DYW_OBSERVED_KEYS) {
      const val = u.searchParams.get(key);
      if (val) dywObservedQueryParams[key] = val;
    }
  } catch {
    // ignore
  }
}

function buildApiUrl(path, params = {}) {
  const u = new URL(path, 'https://www.douyin.com');
  const merged = {};
  for (const key of DYW_OBSERVED_KEYS) {
    if (dywObservedQueryParams[key]) {
      merged[key] = dywObservedQueryParams[key];
    }
  }
  Object.assign(merged, params);
  for (const [k, v] of Object.entries(merged)) {
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item !== undefined && item !== null && item !== '') {
          u.searchParams.append(k, String(item));
        }
      }
    } else if (v !== undefined && v !== null && v !== '') {
      u.searchParams.set(k, String(v));
    }
  }
  return u.toString();
}
function normalizeCollectFolder(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.collects_id_str || raw.collects_id || raw.id || '');
  if (!id) return null;
  const coverUrl =
    raw.collects_cover?.url_list?.[0] ||
    raw.cover?.url_list?.[0] ||
    raw.coverUrl ||
    '';
  return {
    id,
    title: String(raw.collects_name || raw.title || '未命名收藏夹').trim(),
    totalCount: Number(raw.total_number ?? raw.totalCount ?? raw.item_count ?? 0),
    coverUrl,
    isSystem: Boolean(raw.is_default || raw.isSystem),
    raw,
  };
}
function normalizeCollectedAweme(raw, folderId = null, source = 'network') {
  const norm = cacheAwemeItem(raw, source) || normalizeAwemeData(raw, source);
  if (!norm) return null;
  const isInvalid =
    raw?.status?.is_delete === true ||
    raw?.status?.private_status === 1 ||
    (!norm.desc && !norm.playApi && !norm.images?.length && !norm.coverUrl);
  const rawCollectTime = Number(raw?.collect_time || 0);
  const favTime = rawCollectTime > 0 ? (rawCollectTime < 1e11 ? rawCollectTime * 1000 : rawCollectTime) : 0;
  return {
    ...norm,
    status: isInvalid ? 'invalid' : 'valid',
    folderIds: !isVirtualFavFolderId(folderId) ? [String(folderId)] : [],
    favTime,
  };
}

function extractCollectsIdFromCtx(ctx) {
  try {
    const fromUrl = new URL(ctx.url, 'https://www.douyin.com').searchParams.get('collects_id');
    if (fromUrl) return fromUrl;
  } catch {
    // ignore
  }
  if (typeof ctx.requestBody === 'string') {
    const m = ctx.requestBody.match(/(?:^|&)collects_id=([^&]+)/);
    if (m) return decodeURIComponent(m[1]);
    const parsed = safeJsonParse(ctx.requestBody, null);
    if (parsed?.collects_id) return String(parsed.collects_id);
  }
  return null;
}
function installFavCaptureHook() {
  if (dywFavHookInstalled) return;
  dywFavHookInstalled = true;

  registerRequestHook((ctx) => {
    const url = ctx.url || '';
    if (/\/aweme\/v1\/web\//i.test(url)) {
      rememberParamsFromUrl(url);
    }
    return null;
  });

  registerResponseHook((ctx) => {
    const url = ctx.url || '';
    if (/\/aweme\/v1\/web\//i.test(url)) {
      rememberParamsFromUrl(url);
    }
    const isFolderList = /\/aweme\/v1\/web\/collects\/list/i.test(url);
    const isFolderVideo = /\/aweme\/v1\/web\/collects\/video\/list/i.test(url);
    const isAllCollected = /\/aweme\/v1\/web\/aweme\/listcollection/i.test(url);

    if (!isFolderList && !isFolderVideo && !isAllCollected) return null;
    const data = safeJsonParse(ctx.responseText, null);
    if (!isOwnCollectionPage() || data?.status_code !== 0) return null;

    const rawFolders = data.collects_list || data.data?.collects_list;
    if (isFolderList && Array.isArray(rawFolders)) {
      const folders = rawFolders.map(normalizeCollectFolder).filter(Boolean);
      if (folders.length) {
        favSnapshotStore.mergeFolders(folders).then((merged) => {
          favApiEvents.emit('folders-captured', { folders: merged, count: folders.length });
        });
      }
    }

    const rawAwemes = data.aweme_list || data.data?.aweme_list || data.item_list;
    if (isFolderVideo && Array.isArray(rawAwemes)) {
      const folderId = extractCollectsIdFromCtx(ctx) || DEFAULT_FAV_FOLDER_ID;
      const items = rawAwemes.map((raw) => normalizeCollectedAweme(raw, folderId, 'network')).filter(Boolean);
      if (items.length) {
        favSnapshotStore.upsertItems(items, { folderId }).then(() => {
          favApiEvents.emit('items-captured', { folderId, count: items.length, ids: items.map((i) => i.awemeId) });
        });
      }
    }

    if (isAllCollected && Array.isArray(rawAwemes)) {
      const items = rawAwemes.map((raw) => normalizeCollectedAweme(raw, DEFAULT_FAV_FOLDER_ID, 'network')).filter(Boolean);
      if (items.length) {
        favSnapshotStore.upsertItems(items, { folderId: DEFAULT_FAV_FOLDER_ID }).then(() => {
          favApiEvents.emit('items-captured', {
            folderId: DEFAULT_FAV_FOLDER_ID,
            count: items.length,
            ids: items.map((i) => i.awemeId),
          });
        });
      }
    }

    return null;
  });
}
async function fetchCollectFolders({ maxPages = 10, controller = null } = {}) {
  const owner = getFavOwner();
  const folders = [];
  let cursor = 0;
  let hasMore = true;
  let page = 0;

  while (hasMore && page < maxPages) {
    if (controller) await controller.waitIfPaused();
    const url = buildApiUrl('/aweme/v1/web/collects/list/', {
      cursor,
      count: 20,
    });
    const res = await retryOperation(() => dyFetchJson(url), { retries: 2, minDelay: 600, maxDelay: 1200 });
    favSessionFor(owner);
    const list = res?.collects_list ?? res?.data?.collects_list;
    if (res?.status_code !== 0 || !Array.isArray(list)) throw new Error('未能确认收藏夹列表');
    for (const raw of list) {
      const f = normalizeCollectFolder(raw);
      if (f && !folders.some((x) => x.id === f.id)) folders.push(f);
    }
    hasMore = Boolean(res?.has_more && list.length > 0);
    const nextCursor = Number(res?.cursor ?? cursor + list.length);
    if (nextCursor === cursor) break;
    cursor = nextCursor;
    page++;
    if (hasMore) await randomSleep(300, 600);
  }

  favSessionFor(owner).folders = new Set(folders.map(f => f.id));
  if (folders.length) {
    await favSnapshotStore.mergeFolders(folders);
    favSessionFor(owner);
  }
  return folders;
}
async function fetchCollectFolderVideos(
  folderId,
  { maxPages = 50, pageSize = settingsStore.get('favScanPageSize') || 20, controller = null, onProgress } = {},
) {
  const owner = getFavOwner();
  const items = [];
  const seen = new Set();
  let cursor = 0;
  let hasMore = true;
  let page = 0;
  const isAll = isVirtualFavFolderId(folderId);
  const cursors = new Set([0]);
  let completed = false;
  const targetFolderId = isAll ? DEFAULT_FAV_FOLDER_ID : String(folderId);

  while (hasMore && page < maxPages) {
    if (controller) await controller.waitIfPaused();
    const url = isAll
      ? buildApiUrl('/aweme/v1/web/aweme/listcollection/', {})
      : buildApiUrl('/aweme/v1/web/collects/video/list/', { collects_id: targetFolderId, cursor, count: pageSize });

    const reqOpts = isAll
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body: `cursor=${encodeURIComponent(cursor)}&count=${encodeURIComponent(pageSize)}`,
        }
      : { method: 'GET' };

    const res = await retryOperation(() => dyFetchJson(url, reqOpts), {
      retries: 2,
      minDelay: 800,
      maxDelay: 1500,
      shouldRetry: (err) => isRateLimitError(err) || /HTTP 5\d\d/.test(String(err?.message || '')),
    });

    favSessionFor(owner);
    const list = res?.aweme_list ?? res?.data?.aweme_list ?? res?.item_list;
    if (!Array.isArray(list) || res.status_code !== 0) break;
    const more = res.has_more ?? res.data?.has_more;
    let valid = true;
    for (const raw of list) {
      const norm = normalizeCollectedAweme(raw, targetFolderId, 'network');
      if (!norm) { valid = false; continue; }
      if (!seen.has(norm.awemeId)) {
        seen.add(norm.awemeId);
        items.push(norm);
      }
    }
    page++;
    hasMore = more === 1 || more === true;
    onProgress?.({ page, fetched: items.length, hasMore });
    if (!valid) break;
    if (more === 0 || more === false) {
      completed = true;
      break;
    }
    const nextCursor = Number(res.cursor ?? res.data?.cursor);
    if (!hasMore || !list.length || !Number.isSafeInteger(nextCursor) || nextCursor <= 0 || cursors.has(nextCursor)) break;
    cursors.add(nextCursor);
    cursor = nextCursor;
    if (page < maxPages) await randomSleep(350, 750);
  }

  const session = favSessionFor(owner);
  if (isAll && completed) session.items.clear();
  session.items.set(targetFolderId, seen);
  if (items.length || completed) {
    await favSnapshotStore.upsertItems(items, {
      folderId: targetFolderId, markFullFolderScan: completed && Boolean(owner), force: true,
    });
  }
  favSessionFor(owner);
  return { items, completed };
}

const FORM_POST_HEADERS = { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
const COLLECTS_API_VERSION = { version_code: '230000', version_name: '23.0.0' };

async function postFavChange(url, session) {
  const res = await dyFetchJson(url, { method: 'POST', headers: FORM_POST_HEADERS, body: '' });
  favSessionFor(session.owner);
  if (res?.status_code !== 0) throw new Error('接口未确认操作成功，请重新同步核对');
  return res;
}
async function createCollectFolder(title, { secret = '0' } = {}) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) throw new Error('收藏夹名称不能为空');
  const url = buildApiUrl('/aweme/v1/web/collects/maintain/', {
    ...COLLECTS_API_VERSION,
    action: 1,
    collects_name: cleanTitle,
    secret: String(secret),
  });
  const session = requireFavWrite();
  let res = null;
  let createErr = null;
  try {
    res = await postFavChange(url, session);
  } catch (err) {
    favSessionFor(session.owner);
    createErr = err;
  }

  const newId = String(
    res?.collects_id_str ||
      res?.collects_id ||
      res?.collects_info?.collects_id_str ||
      res?.collects_info?.collects_id ||
      res?.data?.collects_id_str ||
      res?.data?.collects_id ||
      '',
  );
  if (newId) {
    session.folders.add(newId);
    await favSnapshotStore.mergeFolders([{ id: newId, title: cleanTitle, totalCount: 0 }]);
    return { id: newId, title: cleanTitle, totalCount: 0 };
  }

  // Fallback: refresh folder list in case the folder was created without returning ID or already existed
  try {
    const folders = await fetchCollectFolders({ maxPages: 2 });
    const found = folders.find((f) => f.title === cleanTitle);
    if (found) return found;
  } catch {
    // preserve original create error below
  }

  if (createErr) throw createErr;
  throw new Error(res?.status_msg || '创建收藏夹失败（接口未返回收藏夹 ID）');
}
async function renameCollectFolder(folderId, newTitle) {
  const cleanTitle = String(newTitle || '').trim();
  if (!folderId || !cleanTitle) throw new Error('参数不完整');
  const url = buildApiUrl('/aweme/v1/web/collects/maintain/', {
    ...COLLECTS_API_VERSION,
    action: 0,
    collects_id: folderId,
    collects_name: cleanTitle,
  });
  const session = requireFavWrite({ folders: [folderId] });
  const res = await postFavChange(url, session);
  await favSnapshotStore.mergeFolders([{ id: String(folderId), title: cleanTitle }]);
  return res;
}
async function deleteCollectFolder(folderId) {
  if (!folderId || isVirtualFavFolderId(folderId)) throw new Error('缺少收藏夹 ID');
  const url = buildApiUrl('/aweme/v1/web/collects/maintain/', {
    ...COLLECTS_API_VERSION,
    action: 2,
    collects_id: folderId,
  });
  const session = requireFavWrite({ folders: [folderId] });
  const res = await postFavChange(url, session);
  session.folders.delete(String(folderId));
  session.items.delete(String(folderId));
  await favSnapshotStore.removeFolder(String(folderId));
  return res;
}
async function moveVideosBetweenFolders({
  awemeIds,
  fromFolderId = null,
  toFolderId,
  mode = 'move', // 'move' | 'copy' | 'remove'
}) {
  const ids = (Array.isArray(awemeIds) ? awemeIds : [awemeIds]).map(String).filter(Boolean);
  if (!ids.length) throw new Error('未选择作品');
  const hasSourceFolder = !isVirtualFavFolderId(fromFolderId);

  const session = requireFavWrite({ folders: [fromFolderId, toFolderId], ids, source: fromFolderId });
  if (mode === 'remove') {
    if (!hasSourceFolder) throw new Error('当前不是具体收藏夹，无法移出');
    const url = buildApiUrl('/aweme/v1/web/collects/video/move/', {
      ...COLLECTS_API_VERSION,
      item_type: '2',
      item_ids: ids,
      from_collects_id: fromFolderId,
      action: 2,
    });
    const res = await postFavChange(url, session);
    ids.forEach(id => session.items.get(String(fromFolderId))?.delete(id));
    await favSnapshotStore.updateItemFolders(ids, { removeFolderId: fromFolderId });
    return res;
  }

  if (!toFolderId || isVirtualFavFolderId(toFolderId)) throw new Error('缺少目标收藏夹');
  // Douyin Web API: /aweme/v1/web/collects/video/move/ expects item_type=2, repeated item_ids, to_collects_id,
  // action=1 to add into target folder from default collection, action=3 + from_collects_id to move between custom folders.
  const params = {
    ...COLLECTS_API_VERSION,
    item_type: '2',
    item_ids: ids,
    to_collects_id: toFolderId,
    action: mode === 'move' && hasSourceFolder ? 3 : 1,
  };
  if (mode === 'move' && hasSourceFolder) {
    params.from_collects_id = fromFolderId;
  }
  const url = buildApiUrl('/aweme/v1/web/collects/video/move/', params);
  const res = await postFavChange(url, session);
  if (mode === 'move' && hasSourceFolder) ids.forEach(id => session.items.get(String(fromFolderId))?.delete(id));
  const destination = session.items.get(String(toFolderId)) || new Set();
  ids.forEach(id => destination.add(id));
  session.items.set(String(toFolderId), destination);
  await favSnapshotStore.updateItemFolders(ids, {
    addFolderId: toFolderId,
    removeFolderId: mode === 'move' && hasSourceFolder ? fromFolderId : null,
  });
  return res;
}
async function cancelCollectVideo(awemeId) {
  const id = String(awemeId || '');
  if (!id) throw new Error('缺少作品 ID');
  const url = buildApiUrl('/aweme/v1/web/aweme/collect/', {
    aweme_id: id,
    action: 0,
  });
  const session = requireFavWrite({ ids: [id] });
  const res = await postFavChange(url, session);
  for (const set of session.items.values()) set.delete(id);
  await favSnapshotStore.removeItems([id]);
  return res;
}

function extractFallbackItemFromCardDom(el, folderId) {
  const link = el.tagName === 'A' ? el : el.querySelector('a[href*="/video/"], a[href*="/note/"]');
  const href = link?.getAttribute('href') || '';
  const m = href.match(/\/(video|note)\/(\d{6,})/);
  if (!m) return null;
  const isPicture = m[1] === 'note';
  const awemeId = m[2];
  const img = el.querySelector('img');
  const titleEl = el.querySelector('p, [class*="title"], [class*="desc"]');
  const desc = (titleEl?.textContent || img?.getAttribute('alt') || '').trim();
  const tags = [...desc.matchAll(/#([^\s#]+)/g)].map((x) => x[1]).filter(Boolean);
  return {
    awemeId,
    desc: desc || `作品 ${awemeId}`,
    originDesc: desc,
    tags,
    videoTags: [],
    coverUrl: img?.currentSrc || img?.src || '',
    isPicture,
    status: 'valid',
    author: { uid: '', secUid: '', nickname: '未知作者', avatarUrl: '' },
    stats: { diggCount: 0, commentCount: 0, collectCount: 0, shareCount: 0 },
    durationMs: 0,
    createTime: 0,
    favTime: 0,
    folderIds: !isVirtualFavFolderId(folderId) ? [String(folderId)] : [],
    shareUrl: `https://www.douyin.com/${isPicture ? 'note' : 'video'}/${awemeId}`,
  };
}
function isOwnCollectionPage() {
  const route = parseDouyinRoute();
  return route.isSelfUser && route.showTab === 'favorite_collection';
}
function harvestFavCardsFromDom() {
  if (typeof document === 'undefined' || !isOwnCollectionPage()) return { items: [], cardNodes: [] };
  // A workbench folder selection says nothing about the site's currently displayed folder.
  const safeFolderId = DEFAULT_FAV_FOLDER_ID;
  const byId = new Map();
  const cardNodes = [];
  const selectors = ['[data-e2e="user-favorite-list"] li', '[data-e2e="user-favorite-list"] a[href*="/video/"]',
    '[data-e2e="user-favorite-list"] a[href*="/note/"]'];

  const seenNodes = new Set();
  for (const sel of selectors) {
    for (const el of document.querySelectorAll(sel)) {
      if (seenNodes.has(el) || el.closest('#dyw-root, [hidden], [aria-hidden=true], [data-e2e=user-post-list]') || !el.getClientRects().length) continue;
      seenNodes.add(el);
      const raw = readAwemeInfoFromElement(el);
      let norm = raw ? normalizeCollectedAweme(raw, safeFolderId, 'dom') : null;
      if (!norm) {
        norm = extractFallbackItemFromCardDom(el, safeFolderId);
      }
      if (norm && norm.awemeId) {
        cardNodes.push(el);
        const existing = byId.get(norm.awemeId);
        // Prefer richer Fiber data over DOM fallback
        if (!existing || (existing.author?.nickname === '未知作者' && norm.author?.nickname !== '未知作者')) {
          byId.set(norm.awemeId, norm);
        }
      }
    }
  }
  return { items: [...byId.values()], cardNodes };
}

function findScrollableContainers(sampleNodes = []) {
  const candidates = new Set();
  const addIfScrollable = (el) => {
    if (!el || el === document || el.closest?.('#dyw-root')) return;
    const style = window.getComputedStyle(el);
    const oy = style.overflowY;
    const canScroll = el.scrollHeight > el.clientHeight + 24 && (oy === 'auto' || oy === 'scroll' || oy === 'overlay' || el === document.scrollingElement);
    if (canScroll) candidates.add(el);
  };

  for (const node of sampleNodes.slice(0, 5)) {
    let cur = node?.parentElement;
    while (cur && cur !== document.body) {
      addIfScrollable(cur);
      cur = cur.parentElement;
    }
  }

  // Only scroll ancestors of recognized collection cards.
  addIfScrollable(document.scrollingElement || document.documentElement);
  return [...candidates];
}

/**
 * Resilient scroll-assist collector:
 * - Finds the real Douyin scroll container (#douyin-right-container / list parent, NOT just window)
 * - Triggers last-card scrollIntoView so Douyin's IntersectionObserver pagination always fires
 * - Tracks BOTH passive network hook captures AND DOM/React Fiber cards
 */
async function autoScrollCollectPage({
  maxRounds = 120,
  folderId = DEFAULT_FAV_FOLDER_ID,
  controller = null,
  onProgress,
} = {}) {
  if (typeof document === 'undefined') return { captured: 0, items: [] };
  const safeFolderId = DEFAULT_FAV_FOLDER_ID;

  const owner = getFavOwner();
  const collected = new Map();
  const networkSeenIds = new Set();
  let staleRounds = 0;

  const unsubNet = favApiEvents.on('items-captured', ({ ids = [] }) => {
    for (const id of ids) networkSeenIds.add(String(id));
  });

  const harvestNow = async () => {
    favSessionFor(owner);
    if (!isOwnCollectionPage()) throw new Error('已离开本人收藏页，采集已停止');
    const { items, cardNodes } = harvestFavCardsFromDom();
    const newlyFound = [];
    for (const item of items) {
      if (!collected.has(item.awemeId)) {
        collected.set(item.awemeId, item);
        newlyFound.push(item);
      }
    }
    if (newlyFound.length) {
      await favSnapshotStore.upsertItems(newlyFound, { folderId: safeFolderId });
    }
    return cardNodes;
  };

  const getTotalCount = () => {
    const merged = new Set([...collected.keys(), ...networkSeenIds]);
    return merged.size;
  };

  try {
    let lastMaxScrollHeight = 0;

    for (let round = 1; round <= maxRounds; round++) {
      if (controller) await controller.waitIfPaused();

      const beforeCount = getTotalCount();
      const cardNodes = await harvestNow();
      const scrollers = findScrollableContainers(cardNodes);

      // Scroll every real scrollable container + bring last card into view to trigger IntersectionObserver
      let curMaxScrollHeight = document.documentElement.scrollHeight;
      for (const el of scrollers) {
        const step = Math.max(el.clientHeight * 0.9, 850);
        el.scrollTop = Math.min(el.scrollHeight, el.scrollTop + step);
        if (el.scrollHeight > curMaxScrollHeight) curMaxScrollHeight = el.scrollHeight;
      }
      window.scrollBy(0, Math.max(window.innerHeight * 0.9, 850));

      const lastCard = cardNodes[cardNodes.length - 1];
      if (lastCard && typeof lastCard.scrollIntoView === 'function') {
        try {
          lastCard.scrollIntoView({ behavior: 'auto', block: 'end' });
        } catch {
          // ignore
        }
      }

      // Wait for Douyin to fetch and render next page
      await sleep(1250);
      if (controller) await controller.waitIfPaused();

      await harvestNow();
      const afterCount = getTotalCount();
      let newMaxScrollHeight = document.documentElement.scrollHeight;
      for (const el of scrollers) {
        if (el.scrollHeight > newMaxScrollHeight) newMaxScrollHeight = el.scrollHeight;
      }

      onProgress?.({
        round,
        maxRounds,
        captured: afterCount,
        domCount: collected.size,
        netCount: networkSeenIds.size,
      });

      const progressed = afterCount > beforeCount || newMaxScrollHeight > Math.max(curMaxScrollHeight, lastMaxScrollHeight) + 40;
      lastMaxScrollHeight = Math.max(lastMaxScrollHeight, newMaxScrollHeight);

      if (!progressed) {
        staleRounds++;
        // Give one extra jump to very bottom on stale round in case smooth scroll stopped short
        for (const el of scrollers) el.scrollTop = el.scrollHeight;
        if (staleRounds >= 4) break;
      } else {
        staleRounds = 0;
      }
    }
  } finally {
    unsubNet();
  }

  return { captured: getTotalCount(), items: [...collected.values()] };
}

  // ===== src/modules/fav-manager.js =====
function decorateFavItems(items, folders = []) {
  const folderMap = new Map((folders || []).map((f) => [String(f.id), f.title]));
  return (items || []).map((item) => {
    const folderIds = Array.isArray(item.folderIds) ? item.folderIds.map(String) : [];
    const folderNames = folderIds.map((id) => folderMap.get(id)).filter(Boolean);
    return {
      ...item,
      folderIds,
      folderNames,
      status: item.status === 'invalid' ? 'invalid' : 'valid',
      mediaType: item.isPicture ? 'album' : 'video',
      durationSec: Math.round((Number(item.durationMs) || 0) / 1000),
      searchText: [
        item.desc,
        item.author?.nickname,
        item.author?.uid,
        item.awemeId,
        ...(item.tags || []),
        ...(item.videoTags || []),
        ...folderNames,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    };
  });
}
function filterFavItems(
  items,
  {
    folderId = DEFAULT_FAV_FOLDER_ID,
    keyword = '',
    status = 'all', // 'all' | 'valid' | 'invalid'
    mediaType = 'all', // 'all' | 'video' | 'album'
    tag = '',
    author = '',
  } = {},
) {
  const kw = String(keyword || '').trim().toLowerCase();
  const tagKw = String(tag || '').trim().toLowerCase();
  const authorKw = String(author || '').trim().toLowerCase();

  return (items || []).filter((item) => {
    if (folderId === UNGROUPED_FAV_FOLDER_ID) {
      if (Array.isArray(item.folderIds) && item.folderIds.length > 0) return false;
    } else if (folderId && folderId !== DEFAULT_FAV_FOLDER_ID) {
      if (!Array.isArray(item.folderIds) || !item.folderIds.includes(String(folderId))) return false;
    }

    if (status === 'review' && !item.needsReview) return false;
    if (status === 'valid' && (item.needsReview || item.status === 'invalid')) return false;
    if (status === 'invalid' && item.status !== 'invalid') return false;

    if (mediaType === 'video' && item.isPicture) return false;
    if (mediaType === 'album' && !item.isPicture) return false;

    if (tagKw) {
      const hasTag = [...(item.tags || []), ...(item.videoTags || [])].some((t) =>
        String(t || '').toLowerCase().includes(tagKw),
      );
      if (!hasTag) return false;
    }

    if (authorKw) {
      const name = String(item.author?.nickname || '').toLowerCase();
      if (!name.includes(authorKw)) return false;
    }

    if (kw) {
      const haystack =
        item.searchText ||
        [item.desc, item.author?.nickname, item.awemeId, ...(item.tags || [])].join(' ').toLowerCase();
      if (!haystack.includes(kw)) return false;
    }

    return true;
  });
}
function sortFavItems(items, sortKey = 'fav_desc') {
  const list = [...(items || [])];
  const cmp = {
    fav_desc: (a, b) => (b.favTime || b.lastSeenAt || 0) - (a.favTime || a.lastSeenAt || 0),
    fav_asc: (a, b) => (a.favTime || a.lastSeenAt || 0) - (b.favTime || b.lastSeenAt || 0),
    pub_desc: (a, b) => (b.createTime || 0) - (a.createTime || 0),
    digg_desc: (a, b) => (b.stats?.diggCount || 0) - (a.stats?.diggCount || 0),
    duration_desc: (a, b) => (b.durationMs || 0) - (a.durationMs || 0),
    title_asc: (a, b) => String(a.desc || '').localeCompare(String(b.desc || ''), 'zh-CN'),
    author_asc: (a, b) => String(a.author?.nickname || '').localeCompare(String(b.author?.nickname || ''), 'zh-CN'),
  }[sortKey];
  return cmp ? list.sort(cmp) : list;
}
function computeFavStats(items) {
  const list = items || [];
  let valid = 0;
  let invalid = 0;
  let videos = 0;
  let albums = 0;
  let ungrouped = 0;
  const tagCounts = new Map();
  const authorCounts = new Map();

  for (const it of list) {
    if (it.status === 'invalid') invalid++;
    else valid++;
    if (it.isPicture) albums++;
    else videos++;
    if (!it.folderIds || !it.folderIds.length) ungrouped++;

    for (const tag of it.tags || []) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
    const nickname = it.author?.nickname;
    if (nickname) {
      authorCounts.set(nickname, (authorCounts.get(nickname) || 0) + 1);
    }
  }

  const topTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([name, count]) => ({ name, count }));

  const topAuthors = [...authorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([name, count]) => ({ name, count }));

  return {
    total: list.length,
    valid,
    invalid,
    videos,
    albums,
    ungrouped,
    topTags,
    topAuthors,
  };
}
function searchAcrossFolders(items, folders, keyword) {
  const decorated = decorateFavItems(items, folders);
  const hits = filterFavItems(decorated, { folderId: DEFAULT_FAV_FOLDER_ID, keyword });
  return hits;
}
function findDuplicateVideos(items, folders = []) {
  const decorated = decorateFavItems(items, folders);
  const multiFolder = [];
  const byDescAuthor = new Map();

  for (const item of decorated) {
    if ((item.folderIds || []).length > 1) {
      multiFolder.push({
        type: 'multi_folder',
        awemeId: item.awemeId,
        desc: item.desc,
        author: item.author?.nickname || '',
        folders: item.folderNames,
        folderIds: item.folderIds,
        item,
      });
    }
    const sig = `${String(item.author?.nickname || '').trim()}|${String(item.desc || '').trim().slice(0, 40)}`;
    if (sig.length > 5) {
      if (!byDescAuthor.has(sig)) byDescAuthor.set(sig, []);
      byDescAuthor.get(sig).push(item);
    }
  }

  const similarCopies = [];
  for (const [sig, group] of byDescAuthor.entries()) {
    if (group.length > 1) {
      similarCopies.push({
        type: 'similar_content',
        signature: sig,
        count: group.length,
        items: group,
      });
    }
  }

  return { multiFolder, similarCopies };
}
function buildFavExportJSON(items, folders = []) {
  const decorated = decorateFavItems(items, folders);
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      total: decorated.length,
      folders: (folders || []).map((f) => ({ id: f.id, title: f.title, totalCount: f.totalCount })),
      items: decorated.map((it) => ({
        awemeId: it.awemeId,
        desc: it.desc,
        author: it.author?.nickname || '',
        authorSecUid: it.author?.secUid || '',
        mediaType: it.mediaType,
        status: it.status,
        tags: it.tags || [],
        durationSec: it.durationSec,
        diggCount: it.stats?.diggCount || 0,
        createTime: it.createTime ? formatDate(it.createTime, 'YYYY-MM-DD HH:mm:ss') : '',
        folders: it.folderNames,
        shareUrl: it.shareUrl,
      })),
    },
    null,
    2,
  );
}
function buildFavExportCSV(items, folders = []) {
  const decorated = decorateFavItems(items, folders);
  const headers = ['作品ID', '标题文案', '作者', '作者secUid', '类型', '状态', '时长', '点赞数', '评论数', '收藏数', '分享数', '话题标签', '所属收藏夹', '发布时间', '封面链接', '作品链接'];
  const lines = [headers.map(escapeCSV).join(',')];
  for (const it of decorated) {
    lines.push(
      [
        it.awemeId,
        it.desc,
        it.author?.nickname || '',
        it.author?.secUid || '',
        it.isPicture ? '图文' : '视频',
        it.status === 'invalid' ? '已失效(快照保留)' : '正常',
        formatDuration(it.durationMs || 0),
        it.stats?.diggCount || 0,
        it.stats?.commentCount || 0,
        it.stats?.collectCount || 0,
        it.stats?.shareCount || 0,
        (it.tags || []).join(' '),
        (it.folderNames || []).join(' / '),
        it.createTime ? formatDate(it.createTime, 'YYYY-MM-DD HH:mm') : '',
        it.coverUrl || '',
        it.shareUrl,
      ]
        .map(escapeCSV)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\n')}`;
}
async function batchOperateFavorites({
  action, // 'move' | 'copy' | 'remove' | 'cancel_collect'
  awemeIds,
  fromFolderId = null,
  toFolderId = null,
  controller = null,
  onProgress,
  delayMs = settingsStore.get('favBatchDelayMs') || 450,
  ops = { moveVideosBetweenFolders, cancelCollectVideo },
}) {
  const owner = getFavOwner();
  const ids = [...new Set((awemeIds || []).map(String).filter(Boolean))];
  const total = ids.length;
  let done = 0;
  let succeeded = 0;
  const failures = [];

  if (action === 'cancel_collect') {
    for (const id of ids) {
      if (controller) await controller.waitIfPaused();
      if (owner !== getFavOwner()) throw new Error('账号已变化，已停止操作');
      try {
        await ops.cancelCollectVideo(id);
        succeeded++;
      } catch (err) {
        failures.push({ awemeId: id, reason: err?.message || String(err) });
      }
      done++;
      onProgress?.({ done, total, succeeded, failed: failures.length, currentId: id });
      if (done < total) await randomSleep(Math.max(200, delayMs * 0.7), Math.max(400, delayMs * 1.4));
    }
    return { total, succeeded, failures };
  }

  const batches = chunkArray(ids, 10);
  for (let i = 0; i < batches.length; i++) {
    if (controller) await controller.waitIfPaused();
    if (owner !== getFavOwner()) throw new Error('账号已变化，已停止操作');
    const batch = batches[i];
    try {
      await ops.moveVideosBetweenFolders({
        awemeIds: batch,
        fromFolderId,
        toFolderId,
        mode: action,
      });
      succeeded += batch.length;
    } catch (err) {
      for (const id of batch) {
        failures.push({ awemeId: id, reason: err?.message || String(err) });
      }
    }
    done += batch.length;
    onProgress?.({ done, total, succeeded, failed: failures.length, currentId: batch[0] });
    if (i < batches.length - 1) {
      await randomSleep(Math.max(250, delayMs * 0.8), Math.max(500, delayMs * 1.5));
    }
  }

  return { total, succeeded, failures };
}

  // ===== src/modules/fav-classifier.js =====
const FAV_AI_PROMPT_TEMPLATE = `你是一个专业的短视频内容整理助手。我会提供一批抖音收藏夹里的作品列表（含 awemeId、标题文案、作者、话题标签）。
请你根据内容主题，将它们归类到合适的新建或已有收藏夹分组中，并严格只返回如下 JSON（不要附加 Markdown 解释）：

{
  "version": 2,
  "mode": "move",
  "groups": [
    {
      "name": "分组名称（2-12字，简洁清晰）",
      "reason": "归类依据",
      "awemeIds": ["7300000000000000001", "7300000000000000002"]
    }
  ]
}

要求：
1. 每个 awemeId 只能出现一次，不要编造不存在的 awemeId。
2. 分组数量控制在 3 ~ 12 个之间，避免过碎；少量无法归类的放入「待整理」。
3. 若下面给出了已有收藏夹名称，请优先复用语义匹配的已有收藏夹名称。`;
function buildDouyinAiGroupingPrompt(
  items,
  { existingFolders = [], maxItems = 300, startIndex = 0, totalBatches = 1, batchIndex = 1 } = {},
) {
  const all = Array.isArray(items) ? items : [];
  const sliced = all.slice(startIndex, startIndex + maxItems);
  const folderNames = (existingFolders || [])
    .filter((f) => !f.isSystem)
    .map((f) => f.title)
    .filter(Boolean);

  const lines = [FAV_AI_PROMPT_TEMPLATE];
  if (folderNames.length) {
    lines.push('', `已有收藏夹参考：${folderNames.join('、')}`);
  }
  const batchLabel = totalBatches > 1 ? `（第 ${batchIndex}/${totalBatches} 批，共 ${sliced.length} 条）` : `（共 ${sliced.length} 条）`;
  lines.push('', `待整理作品列表${batchLabel}：`);
  for (const it of sliced) {
    const desc = String(it.desc || '无标题').replace(/\s+/g, ' ').slice(0, 72);
    const author = it.author?.nickname && it.author.nickname !== '未知作者' ? String(it.author.nickname).slice(0, 20) : '';
    const tags = (it.tags || []).slice(0, 5).map((t) => `#${t}`).join(' ');
    lines.push(`- ${it.awemeId}${author ? ` | ${author}` : ''} | ${desc}${tags ? ` | ${tags}` : ''}`);
  }
  return lines.join('\n');
}
function buildAiCompactExportJSON(items, { existingFolders = [] } = {}) {
  const folderNames = (existingFolders || [])
    .filter((f) => !f.isSystem)
    .map((f) => f.title)
    .filter(Boolean);

  const compactItems = (items || []).map((it) => {
    const row = {
      id: String(it.awemeId),
      title: String(it.desc || '').replace(/\s+/g, ' ').slice(0, 100),
    };
    if (it.author?.nickname && it.author.nickname !== '未知作者') {
      row.author = String(it.author.nickname).slice(0, 30);
    }
    if (Array.isArray(it.tags) && it.tags.length) {
      row.tags = it.tags.slice(0, 6);
    }
    if (it.isPicture) row.type = 'album';
    return row;
  });

  return JSON.stringify(
    {
      instruction:
        '请根据每条作品的 id、title、author、tags 归类到 4~15 个清晰主题收藏夹中，仅返回 JSON：{"version":2,"mode":"move","groups":[{"name":"收藏夹名","reason":"依据","awemeIds":["id1","id2"]}]}。每个 id 仅出现一次。',
      existingFolders: folderNames,
      total: compactItems.length,
      items: compactItems,
    },
    null,
    2,
  );
}

function stripJsonCodeFence(text) {
  const s = String(text || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : s;
}
function parseAndValidateGroupingPlan(rawInput, validItems = null) {
  let data = rawInput;
  if (typeof rawInput === 'string') {
    const cleaned = stripJsonCodeFence(rawInput);
    try {
      data = JSON.parse(cleaned);
    } catch (err) {
      throw new Error(`JSON 解析失败: ${err.message}`);
    }
  }
  if (!data || typeof data !== 'object') {
    throw new Error('分组方案必须为 JSON 对象');
  }

  // Support v2 { groups: [{ name, awemeIds }] } or v1 { folders: { [name]: [...] } }
  let rawGroups = [];
  if (Array.isArray(data.groups)) {
    rawGroups = data.groups.map((g) => ({
      name: String(g?.name || g?.folder || g?.title || '').trim(),
      reason: String(g?.reason || '').trim(),
      awemeIds: Array.isArray(g?.awemeIds) ? g.awemeIds : Array.isArray(g?.ids) ? g.ids : [],
    }));
  } else if (data.folders && typeof data.folders === 'object' && !Array.isArray(data.folders)) {
    rawGroups = Object.entries(data.folders).map(([name, ids]) => ({
      name: String(name || '').trim(),
      reason: '',
      awemeIds: Array.isArray(ids) ? ids : [],
    }));
  } else {
    throw new Error('缺少 groups 数组（或 folders 映射）');
  }

  const validSet = Array.isArray(validItems) ? new Set(validItems.map((it) => String(it.awemeId))) : null;
  const seen = new Set();
  const groupsByName = new Map();
  const warnings = [];
  let totalItems = 0;

  for (const g of rawGroups) {
    if (!g.name) {
      warnings.push('已忽略空名称分组');
      continue;
    }
    const cleanName = g.name.slice(0, 30).trim();
    if (!cleanName) {
      warnings.push('已忽略空名称分组');
      continue;
    }
    const cleanIds = [];
    for (const rawId of g.awemeIds) {
      const id = String(rawId || '').trim();
      if (!id) continue;
      if (validSet && !validSet.has(id)) {
        warnings.push(`跳过未知作品 ID: ${id}`);
        continue;
      }
      if (seen.has(id)) {
        warnings.push(`作品 ${id} 在多个分组中重复出现，已保留首次归类`);
        continue;
      }
      seen.add(id);
      cleanIds.push(id);
    }
    if (!cleanIds.length) continue;
    const existingGroup = groupsByName.get(cleanName);
    if (existingGroup) {
      existingGroup.awemeIds.push(...cleanIds);
      if (!existingGroup.reason && g.reason) existingGroup.reason = g.reason;
    } else {
      groupsByName.set(cleanName, {
        name: cleanName,
        reason: g.reason,
        awemeIds: cleanIds,
      });
    }
    totalItems += cleanIds.length;
  }

  const groups = [...groupsByName.values()];
  if (!groups.length) {
    throw new Error('没有可执行的有效分组条目');
  }

  return {
    version: 2,
    mode: data.mode === 'copy' ? 'copy' : 'move',
    groups,
    totalItems,
    warnings,
  };
}
function prepareGroupingExecution(plan, existingFolders = []) {
  const byName = new Map((existingFolders || []).map((f) => [String(f.title).trim(), f]));
  const foldersToCreate = [];
  const tasks = [];

  for (const g of plan.groups || []) {
    const existing = byName.get(g.name);
    if (!existing) {
      foldersToCreate.push(g.name);
    }
    tasks.push({
      folderName: g.name,
      existingFolderId: existing?.id || null,
      willCreate: !existing,
      awemeIds: [...g.awemeIds],
      reason: g.reason || '',
    });
  }

  return {
    mode: plan.mode || 'move',
    foldersToCreate: [...new Set(foldersToCreate)],
    tasks,
    totalItems: tasks.reduce((sum, t) => sum + t.awemeIds.length, 0),
  };
}

const pendingFavKey = (owner = getFavOwner()) => DYW_FAV_AI_PENDING_KEY + ':' + (owner || 'unverified');
const favAiPendingStore = {
  get() {
    return gmStore.get(pendingFavKey(), null);
  },
  save(payload, owner) {
    gmStore.set(pendingFavKey(owner), payload);
  },
  clear(owner) {
    gmStore.del(pendingFavKey(owner));
  },
};
function buildGroupingRetryPlan(pending) {
  if (!pending?.failures?.length) return null;
  const byFolder = new Map();
  for (const fail of pending.failures) {
    if (!byFolder.has(fail.folderName)) byFolder.set(fail.folderName, []);
    byFolder.get(fail.folderName).push(fail.awemeId);
  }
  const groups = [...byFolder.entries()].map(([name, awemeIds]) => ({
    name,
    reason: '失败重试',
    awemeIds: [...new Set(awemeIds)],
  }));
  return {
    version: 2,
    mode: pending.mode || 'move',
    groups,
    totalItems: groups.reduce((sum, g) => sum + g.awemeIds.length, 0),
    warnings: [],
  };
}
async function applyGroupingPlan({
  plan,
  existingFolders = [],
  fromFolderId = null,
  controller = null,
  onProgress,
  delayMs = settingsStore.get('favBatchDelayMs') || 500,
  ops = { createCollectFolder, moveVideosBetweenFolders },
}) {
  const owner = getFavOwner();
  const checkOwner = () => {
    if (owner !== getFavOwner()) throw new Error('账号已变化，已停止分类');
  };
  const prep = prepareGroupingExecution(plan, existingFolders);
  const normalizedFromFolderId = isVirtualFavFolderId(fromFolderId) ? null : String(fromFolderId);
  const folderNameToId = new Map((existingFolders || []).map((f) => [String(f.title).trim(), String(f.id)]));

  let done = 0;
  let succeeded = 0;
  const failures = [];
  const createdFolders = [];
  let completedNormally = false;

  try {
    for (const task of prep.tasks) {
      if (controller) await controller.waitIfPaused();

      checkOwner();
      let targetFolderId = folderNameToId.get(task.folderName) || task.existingFolderId;
      if (!targetFolderId) {
        try {
          const created = await ops.createCollectFolder(task.folderName);
          targetFolderId = String(created.id);
          folderNameToId.set(task.folderName, targetFolderId);
          createdFolders.push(created);
          await randomSleep(350, 700);
        } catch (err) {
          const reason = `创建收藏夹失败: ${err?.message || err}`;
          for (const id of task.awemeIds) {
            failures.push({ folderName: task.folderName, awemeId: id, reason });
            done++;
          }
          onProgress?.({ done, total: prep.totalItems, succeeded, failed: failures.length, folderName: task.folderName, lastError: reason });
          continue;
        }
      }

      // Execute in small chunks of 10
      for (let i = 0; i < task.awemeIds.length; i += 10) {
        if (controller) await controller.waitIfPaused();
        checkOwner();
        const chunk = task.awemeIds.slice(i, i + 10);
        let chunkErr = '';
        try {
          await ops.moveVideosBetweenFolders({
            awemeIds: chunk,
            fromFolderId: normalizedFromFolderId,
            toFolderId: targetFolderId,
            mode: prep.mode,
          });
          succeeded += chunk.length;
        } catch (err) {
          chunkErr = err?.message || String(err);
          for (const id of chunk) {
            failures.push({ folderName: task.folderName, awemeId: id, reason: chunkErr });
          }
        }
        done += chunk.length;
        onProgress?.({ done, total: prep.totalItems, succeeded, failed: failures.length, folderName: task.folderName, lastError: chunkErr });
        if (done < prep.totalItems) {
          await randomSleep(Math.max(250, delayMs * 0.8), Math.max(550, delayMs * 1.5));
        }
      }
    }
    completedNormally = true;
  } finally {
    if (failures.length > 0) {
      favAiPendingStore.save({
        mode: prep.mode,
        fromFolderId: normalizedFromFolderId,
        savedAt: Date.now(),
        failures,
      }, owner);
    } else if (completedNormally) {
      favAiPendingStore.clear(owner);
    }
  }

  return {
    total: prep.totalItems,
    succeeded,
    failures,
    createdFolders,
  };
}

const DYW_NOISY_CAMPAIGN_TAG_RE = /创作激励|创作者激励|破壁计划|抖音小助手|上热门|我要上热门|推荐|douyin|fyp/i;

/**
 * Local zero-LLM automatic classification rule engine:
 * strategy: 'hashtag' | 'author' | 'media_type'
 */
function buildAutoRuleGroupingPlan(
  items,
  { strategy = 'hashtag', minGroupSize = 2, maxGroups = 15, fallbackGroupName = '其他待整理', mode = 'move' } = {},
) {
  const buckets = new Map();
  const push = (name, id) => {
    const clean = String(name || fallbackGroupName).trim().slice(0, 24) || fallbackGroupName;
    if (!buckets.has(clean)) buckets.set(clean, []);
    buckets.get(clean).push(String(id));
  };

  if (strategy === 'hashtag') {
    const tagFreq = new Map();
    const canonicalName = new Map();
    for (const it of items || []) {
      for (const rawTag of it.tags || []) {
        const t = String(rawTag || '').trim();
        if (!t) continue;
        const normKey = t.toLowerCase();
        tagFreq.set(normKey, (tagFreq.get(normKey) || 0) + 1);
        // Prefer uppercase/non-lowercase display variant if seen (e.g., MMD over mmd)
        const prevName = canonicalName.get(normKey);
        if (!prevName || (/[A-Z]/.test(t) && !/[A-Z]/.test(prevName))) {
          canonicalName.set(normKey, t);
        }
      }
    }
    for (const it of items || []) {
      const tags = (it.tags || []).map((t) => String(t || '').trim()).filter(Boolean);
      if (!tags.length) {
        push(fallbackGroupName, it.awemeId);
        continue;
      }
      // Prefer meaningful topic tags over noisy Douyin event/campaign tags
      const cleanTags = tags.filter((t) => !DYW_NOISY_CAMPAIGN_TAG_RE.test(t));
      const pool = cleanTags.length ? cleanTags : tags;
      const bestTag = [...pool].sort((a, b) => (tagFreq.get(b.toLowerCase()) || 0) - (tagFreq.get(a.toLowerCase()) || 0))[0];
      push(canonicalName.get(bestTag.toLowerCase()) || bestTag, it.awemeId);
    }
  } else if (strategy === 'author') {
    for (const it of items || []) {
      const nick = it.author?.nickname;
      push(nick && nick !== '未知作者' ? nick : fallbackGroupName, it.awemeId);
    }
  } else if (strategy === 'media_type') {
    for (const it of items || []) {
      push(it.isPicture ? '图文笔记' : '短视频', it.awemeId);
    }
  }

  // Sort candidate groups by size descending, keep top (maxGroups - 1) groups meeting minGroupSize, fold rest to fallback
  const sortedEntries = [...buckets.entries()]
    .filter(([name]) => name !== fallbackGroupName)
    .sort((a, b) => b[1].length - a[1].length);

  const merged = new Map();
  const limit = Math.max(2, Number(maxGroups) || 15);
  const existingFallback = buckets.get(fallbackGroupName) || [];
  if (existingFallback.length) merged.set(fallbackGroupName, [...existingFallback]);

  const willNeedFallback =
    existingFallback.length > 0 ||
    sortedEntries.some(([, ids]) => ids.length < minGroupSize) ||
    sortedEntries.length > limit;
  const maxNamedGroups = willNeedFallback ? Math.max(1, limit - 1) : limit;

  let keptGroups = 0;
  for (const [name, ids] of sortedEntries) {
    if (ids.length >= minGroupSize && keptGroups < maxNamedGroups) {
      merged.set(name, [...ids]);
      keptGroups++;
    } else {
      if (!merged.has(fallbackGroupName)) merged.set(fallbackGroupName, []);
      merged.get(fallbackGroupName).push(...ids);
    }
  }

  const groups = [...merged.entries()]
    .map(([name, ids]) => ({
      name,
      reason: strategy === 'hashtag' ? '按热门话题自动归类' : strategy === 'author' ? '按作者自动归类' : '按作品类型自动归类',
      awemeIds: [...new Set(ids)],
    }))
    .sort((a, b) => {
      if (a.name === fallbackGroupName) return 1;
      if (b.name === fallbackGroupName) return -1;
      return b.awemeIds.length - a.awemeIds.length;
    });

  return {
    version: 2,
    mode,
    groups,
    totalItems: groups.reduce((s, g) => s + g.awemeIds.length, 0),
    warnings: [],
  };
}

  // ===== src/ui/icons.js =====
const DYW_ICONS = {
  logo: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/></svg>`,
  fav: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  download: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  filter: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`,
  live: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  close: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
  spark: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z"/></svg>`,
  tools: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  grid: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`,
  list: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  search: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  history: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-4v5l3 2"/></svg>`,
};

  // ===== src/ui/design-tokens.js =====
// Synchronized Workbench Design System Tokens (Douyin Edition)
// Neutral palette, spacing, radii, and elevation match Bilibili Workbench 1:1;
// only platform accent colors (--dyw-accent / --dyw-cyan) are customized.
const DYW_DESIGN_TOKENS_CSS = `
#dyw-root {
  /* Platform Accents */
  --dyw-accent: #FE2C55;
  --dyw-accent-hover: #FF4468;
  --dyw-accent-soft: rgba(254, 44, 85, 0.14);
  --dyw-cyan: #25F4EE;
  --dyw-cyan-soft: rgba(37, 244, 238, 0.14);

  /* Semantic Colors (Shared) */
  --dyw-success: #22C55E;
  --dyw-success-soft: rgba(34, 197, 94, 0.14);
  --dyw-warn: #F59E0B;
  --dyw-warn-soft: rgba(245, 158, 11, 0.16);
  --dyw-danger: #EF4444;
  --dyw-danger-soft: rgba(239, 68, 68, 0.14);

  /* Neutral Dark Palette (Shared) */
  --dyw-bg: #121318;
  --dyw-bg-elev: #1A1C24;
  --dyw-bg-card: #222531;
  --dyw-bg-hover: #292D3B;
  --dyw-border: rgba(255, 255, 255, 0.09);
  --dyw-border-strong: rgba(255, 255, 255, 0.16);
  --dyw-text: #F3F5FA;
  --dyw-text-muted: #9AA3B5;
  --dyw-text-subtle: #6E778A;
  --dyw-shadow: 0 24px 68px rgba(0, 0, 0, 0.54);
  --dyw-card-shadow: 0 2px 12px rgba(0, 0, 0, 0.28);

  /* Geometry & Typography (Shared) */
  --dyw-radius-shell: 16px;
  --dyw-radius-card: 12px;
  --dyw-radius-ctrl: 8px;
  --dyw-radius-pill: 999px;
  --dyw-sidebar-w: 196px;
  --dyw-topbar-h: 52px;

  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  color: var(--dyw-text);
  color-scheme: dark;
  line-height: 1.48;
  box-sizing: border-box;
}

#dyw-root[data-theme="amoled"] {
  color-scheme: dark;
  --dyw-bg: #000000;
  --dyw-bg-elev: #090A0E;
  --dyw-bg-card: #12141B;
  --dyw-bg-hover: #1B1E28;
  --dyw-border: rgba(255, 255, 255, 0.11);
  --dyw-border-strong: rgba(255, 255, 255, 0.19);
  --dyw-shadow: 0 24px 72px rgba(0, 0, 0, 0.78);
  --dyw-card-shadow: 0 2px 12px rgba(0, 0, 0, 0.45);
}

#dyw-root[data-theme="light"] {
  color-scheme: light;
  --dyw-bg: #F5F6FA;
  --dyw-bg-elev: #FFFFFF;
  --dyw-bg-card: #EEF0F6;
  --dyw-bg-hover: #E5E8F0;
  --dyw-border: rgba(15, 23, 42, 0.09);
  --dyw-border-strong: rgba(15, 23, 42, 0.18);
  --dyw-text: #141824;
  --dyw-text-muted: #5B6475;
  --dyw-text-subtle: #8A93A5;
  --dyw-cyan: #0891B2;
  --dyw-cyan-soft: rgba(8, 145, 178, 0.12);
  --dyw-shadow: 0 22px 60px rgba(15, 23, 42, 0.16);
  --dyw-card-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
}
`;

  // ===== src/ui/styles.js =====
const DYW_STYLES_CSS = `
  ${DYW_DESIGN_TOKENS_CSS}

  #dyw-root [hidden] { display: none !important; }
  #dyw-root h2, #dyw-root h3 { margin: 0; }
  #dyw-root :focus-visible { outline: 2px solid var(--dyw-accent); outline-offset: 2px; }

  #dyw-root *, #dyw-root *::before, #dyw-root *::after {
    box-sizing: border-box;
  }

  /* Unified Floating Dock (Edge-Tucking) */
  .dyw-dock {
    position: fixed !important;
    z-index: 2147483000 !important;
    display: flex !important;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 8px 6px;
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border-strong);
    border-radius: 14px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.36);
    backdrop-filter: blur(14px);
    user-select: none;
    opacity: 0.65;
    transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease, box-shadow 0.18s ease;
  }
  .dyw-dock::before {
    content: "";
    position: absolute;
    inset: -8px -10px;
    z-index: -1;
  }
  .dyw-dock.is-left {
    border-left: none;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
    transform: translateX(calc(-100% + 8px));
  }
  .dyw-dock.is-right {
    border-right: none;
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
    transform: translateX(calc(100% - 8px));
  }
  .dyw-dock.is-left.is-expanded {
    border-left: 1px solid var(--dyw-border-strong);
    border-radius: 14px;
    transform: translateX(6px);
    opacity: 1;
  }
  .dyw-dock.is-right.is-expanded {
    border-right: 1px solid var(--dyw-border-strong);
    border-radius: 14px;
    transform: translateX(-6px);
    opacity: 1;
  }
  .dyw-dock.is-dragging {
    border-radius: 14px;
    transform: none !important;
    transition: none !important;
    opacity: 1;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
  }
  .dyw-dock-tab {
    position: absolute;
    top: 50%;
    width: 3px;
    height: 36px;
    border-radius: 999px;
    background: linear-gradient(180deg, var(--dyw-accent), var(--dyw-cyan));
    transform: translateY(-50%);
    pointer-events: none;
    transition: opacity 0.16s ease;
  }
  .dyw-dock.is-left .dyw-dock-tab { right: 2px; }
  .dyw-dock.is-right .dyw-dock-tab { left: 2px; }
  .dyw-dock.is-expanded .dyw-dock-tab,
  .dyw-dock.is-dragging .dyw-dock-tab { opacity: 0; }
  .dyw-dock-handle {
    width: 24px;
    height: 6px;
    border-radius: 99px;
    background: var(--dyw-border-strong);
    cursor: grab;
    opacity: 0.25;
    transition: opacity 0.16s ease;
  }
  .dyw-dock.is-expanded .dyw-dock-handle,
  .dyw-dock.is-dragging .dyw-dock-handle { opacity: 1; }
  .dyw-dock.is-dragging .dyw-dock-handle { cursor: grabbing; }
  .dyw-dock-btn {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    border: none;
    background: transparent;
    color: var(--dyw-text-muted);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    pointer-events: none;
    opacity: 0.2;
    transition: all 0.15s ease;
  }
  .dyw-dock.is-expanded .dyw-dock-btn,
  .dyw-dock.is-dragging .dyw-dock-btn {
    pointer-events: auto;
    opacity: 1;
  }
  .dyw-dock-btn:hover {
    background: var(--dyw-accent-soft);
    color: var(--dyw-accent);
  }
  .dyw-dock-btn.primary {
    background: linear-gradient(135deg, var(--dyw-accent), var(--dyw-cyan));
    color: #fff;
  }
  .dyw-dock-btn.primary:hover { filter: brightness(1.08); }

  /* Unified Overlay & Shell Dialog */
  .dyw-backdrop {
    position: fixed !important;
    inset: 0 !important;
    z-index: 2147483100 !important;
    background: rgba(8, 10, 16, 0.62);
    backdrop-filter: blur(6px);
    display: flex !important;
    align-items: center;
    justify-content: center;
    padding: 18px;
  }
  .dyw-backdrop[hidden] { display: none !important; }

  .dyw-shell {
    width: min(1240px, calc(100vw - 36px));
    height: min(820px, calc(100vh - 36px));
    background: var(--dyw-bg);
    border: 1px solid var(--dyw-border-strong);
    border-radius: var(--dyw-radius-shell);
    box-shadow: var(--dyw-shadow);
    display: grid;
    grid-template-columns: var(--dyw-sidebar-w) minmax(0, 1fr);
    overflow: hidden;
  }

  .dyw-sidebar {
    background: var(--dyw-bg-elev);
    border-right: 1px solid var(--dyw-border);
    display: flex;
    flex-direction: column;
    padding: 16px 12px;
    gap: 10px;
  }
  .dyw-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 8px 12px;
    border-bottom: 1px solid var(--dyw-border);
  }
  .dyw-brand-icon {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: linear-gradient(135deg, var(--dyw-accent), var(--dyw-cyan));
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .dyw-brand-title { font-weight: 700; font-size: 14px; line-height: 1.25; }
  .dyw-brand-sub { font-size: 11px; color: var(--dyw-text-muted); margin-top: 1px; }

  .dyw-nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
  }
  .dyw-nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    border-radius: 10px;
    border: none;
    background: transparent;
    color: var(--dyw-text-muted);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    text-align: left;
    transition: background 0.14s ease, color 0.14s ease;
  }
  .dyw-nav-item:hover {
    background: var(--dyw-bg-hover);
    color: var(--dyw-text);
  }
  .dyw-nav-item.active {
    background: var(--dyw-accent-soft);
    color: var(--dyw-accent);
    font-weight: 600;
  }
  .dyw-sidebar-footer {
    border-top: 1px solid var(--dyw-border);
    padding-top: 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 11px;
    color: var(--dyw-text-subtle);
    line-height: 1.45;
  }

  .dyw-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--dyw-bg);
  }
  .dyw-topbar {
    height: var(--dyw-topbar-h);
    padding: 0 18px;
    background: var(--dyw-bg-elev);
    border-bottom: 1px solid var(--dyw-border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-shrink: 0;
  }
  .dyw-topbar-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .dyw-topbar-title {
    font-size: 15px;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  .dyw-topbar-tabs {
    display: inline-flex;
    align-items: center;
    min-width: 0;
  }
  .dyw-topbar-status {
    font-size: 12px;
    color: var(--dyw-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dyw-topbar-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .dyw-topbar-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .dyw-content {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
  }
  .dyw-content.is-flush {
    padding: 0;
    overflow: hidden;
  }

  /* Buttons, Inputs, Badges */
  .dyw-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: var(--dyw-radius-ctrl);
    border: 1px solid var(--dyw-border-strong);
    background: var(--dyw-bg-card);
    color: var(--dyw-text);
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }
  .dyw-btn:hover:not(:disabled) {
    background: var(--dyw-bg-hover);
    border-color: var(--dyw-accent);
  }
  .dyw-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .dyw-btn-primary {
    background: var(--dyw-accent);
    border-color: var(--dyw-accent);
    color: #fff;
  }
  .dyw-btn-primary:hover:not(:disabled) {
    background: var(--dyw-accent-hover);
    border-color: var(--dyw-accent-hover);
  }
  .dyw-btn-cyan {
    background: var(--dyw-cyan-soft);
    border-color: rgba(37, 244, 238, 0.35);
    color: var(--dyw-cyan);
  }
  .dyw-btn-danger {
    background: var(--dyw-danger-soft);
    border-color: rgba(239, 68, 68, 0.38);
    color: var(--dyw-danger);
  }
  .dyw-btn-danger:hover:not(:disabled) {
    background: var(--dyw-danger);
    border-color: var(--dyw-danger);
    color: #fff;
  }
  .dyw-btn-ghost {
    background: transparent;
    border-color: transparent;
    color: var(--dyw-text-muted);
  }
  .dyw-btn-ghost:hover:not(:disabled) {
    background: var(--dyw-bg-hover);
    border-color: transparent;
    color: var(--dyw-text);
  }
  .dyw-btn-sm { padding: 4px 9px; font-size: 12px; border-radius: 7px; }
  .dyw-btn-icon { width: 30px; height: 30px; padding: 0; }

  .dyw-input, .dyw-select, .dyw-textarea {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border-strong);
    color: var(--dyw-text);
    border-radius: var(--dyw-radius-ctrl);
    padding: 6px 10px;
    font-size: 12.5px;
    outline: none;
    transition: border-color 0.14s ease;
  }
  .dyw-input:focus, .dyw-select:focus, .dyw-textarea:focus {
    border-color: var(--dyw-accent);
  }
  .dyw-textarea { width: 100%; min-height: 92px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

  .dyw-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: var(--dyw-radius-pill);
    font-size: 11px;
    font-weight: 600;
    background: var(--dyw-bg-hover);
    color: var(--dyw-text-muted);
  }
  .dyw-badge-accent { background: var(--dyw-accent-soft); color: var(--dyw-accent); }
  .dyw-badge-cyan { background: var(--dyw-cyan-soft); color: var(--dyw-cyan); }
  .dyw-badge-warn { background: var(--dyw-warn-soft); color: var(--dyw-warn); }
  .dyw-badge-danger { background: var(--dyw-danger-soft); color: var(--dyw-danger); }
  .dyw-badge-success { background: var(--dyw-success-soft); color: var(--dyw-success); }

  /* Cards & Layout */
  .dyw-card {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border);
    border-radius: var(--dyw-radius-card);
    padding: 14px 16px;
    box-shadow: var(--dyw-card-shadow);
  }
  .dyw-card-title { font-size: 13.5px; font-weight: 700; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .dyw-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .dyw-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .dyw-stack { display: flex; flex-direction: column; gap: 12px; }
  .dyw-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .dyw-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .dyw-muted { color: var(--dyw-text-muted); font-size: 12px; }

  .dyw-segmented {
    display: inline-flex;
    background: var(--dyw-bg-card);
    border: 1px solid var(--dyw-border);
    border-radius: 9px;
    padding: 2px;
    gap: 2px;
  }
  .dyw-segmented button {
    border: none;
    background: transparent;
    color: var(--dyw-text-muted);
    padding: 4px 11px;
    border-radius: 7px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.14s ease, color 0.14s ease;
  }
  .dyw-segmented button:hover:not(.active) {
    color: var(--dyw-text);
  }
  .dyw-segmented button.active {
    background: var(--dyw-bg-elev);
    color: var(--dyw-accent);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
  }

  .dyw-layout-toggle {
    display: inline-flex;
    background: var(--dyw-bg-card);
    border: 1px solid var(--dyw-border);
    border-radius: 8px;
    padding: 2px;
    gap: 2px;
  }
  .dyw-layout-toggle button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 26px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--dyw-text-muted);
    cursor: pointer;
  }
  .dyw-layout-toggle button.active {
    background: var(--dyw-bg-elev);
    color: var(--dyw-accent);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }

  /* Settings Toggle Row */
  .dyw-setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 0;
    border-bottom: 1px solid var(--dyw-border);
  }
  .dyw-setting-row:last-child { border-bottom: none; }
  .dyw-setting-label { font-weight: 500; font-size: 12.5px; }
  .dyw-setting-desc { font-size: 11.5px; color: var(--dyw-text-muted); margin-top: 2px; }

  .dyw-switch {
    position: relative;
    width: 36px;
    height: 20px;
    flex-shrink: 0;
    display: inline-block;
  }
  .dyw-switch input { opacity: 0; width: 0; height: 0; }
  .dyw-switch-track {
    position: absolute;
    inset: 0;
    border-radius: 999px;
    background: var(--dyw-bg-hover);
    border: 1px solid var(--dyw-border-strong);
    cursor: pointer;
    transition: background 0.16s ease;
  }
  .dyw-switch-track::after {
    content: "";
    position: absolute;
    width: 14px;
    height: 14px;
    top: 2px;
    left: 2px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.16s ease;
  }
  .dyw-switch input:checked + .dyw-switch-track {
    background: var(--dyw-accent);
    border-color: var(--dyw-accent);
  }
  .dyw-switch input:checked + .dyw-switch-track::after {
    transform: translateX(16px);
  }

  /* Favorites Split Pane (Unified with Bilibili Split View) */
  .dyw-fav-layout {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    gap: 14px;
    height: 100%;
    min-height: 0;
    flex: 1;
  }
  .dyw-fav-rail {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border);
    border-radius: var(--dyw-radius-card);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow: auto;
  }
  .dyw-folder-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 7px 9px;
    border-radius: 8px;
    border: none;
    background: transparent;
    color: var(--dyw-text);
    cursor: pointer;
    text-align: left;
    font-size: 12.5px;
    width: 100%;
  }
  .dyw-folder-item:hover { background: var(--dyw-bg-hover); }
  .dyw-folder-item.active { background: var(--dyw-accent-soft); color: var(--dyw-accent); font-weight: 600; }
  .dyw-folder-row {
    display: flex;
    align-items: center;
    gap: 2px;
    border-radius: 8px;
  }
  .dyw-folder-row:hover { background: var(--dyw-bg-hover); }
  .dyw-folder-row.active { background: var(--dyw-accent-soft); }
  .dyw-folder-row .dyw-folder-item {
    flex: 1;
    min-width: 0;
    background: transparent !important;
  }
  .dyw-folder-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    padding-right: 4px;
    opacity: 0;
    transition: opacity 0.14s ease;
    flex-shrink: 0;
  }
  .dyw-folder-row:hover .dyw-folder-actions,
  .dyw-folder-row:focus-within .dyw-folder-actions {
    opacity: 1;
  }
  .dyw-folder-act-btn {
    width: 22px;
    height: 22px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--dyw-text-muted);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    padding: 0;
  }
  .dyw-folder-act-btn:hover { background: var(--dyw-bg-card); color: var(--dyw-text); }
  .dyw-folder-act-btn.danger:hover { color: var(--dyw-danger); }

  .dyw-fav-stage {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    min-height: 0;
    position: relative;
  }
  .dyw-fav-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding-bottom: 64px;
  }
  .dyw-fav-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
    gap: 10px;
  }
  .dyw-fav-card {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border);
    border-radius: 10px;
    overflow: hidden;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    transition: border-color 0.14s ease, transform 0.14s ease;
    position: relative;
  }
  .dyw-fav-card:hover { border-color: var(--dyw-border-strong); transform: translateY(-1px); }
  .dyw-fav-card.selected { border-color: var(--dyw-accent); box-shadow: 0 0 0 1px var(--dyw-accent); }
  .dyw-fav-card.invalid { opacity: 0.74; }
  .dyw-fav-thumb {
    aspect-ratio: 16 / 10;
    background: #0b0d12;
    position: relative;
    overflow: hidden;
  }
  .dyw-fav-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .dyw-fav-check {
    position: absolute;
    top: 7px;
    left: 7px;
    width: 18px;
    height: 18px;
    border-radius: 5px;
    border: 1.5px solid rgba(255, 255, 255, 0.85);
    background: rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-size: 11px;
    font-weight: 700;
  }
  .dyw-fav-card.selected .dyw-fav-check { background: var(--dyw-accent); border-color: var(--dyw-accent); }
  .dyw-fav-meta { padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; flex: 1; }
  .dyw-fav-desc {
    font-size: 12.5px;
    font-weight: 500;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .dyw-fav-list-row {
    display: grid;
    grid-template-columns: 24px 68px 1fr 120px 80px 90px;
    align-items: center;
    gap: 10px;
    padding: 7px 10px;
    border-bottom: 1px solid var(--dyw-border);
    cursor: pointer;
  }
  .dyw-fav-list-row:hover { background: var(--dyw-bg-hover); }
  .dyw-fav-list-row.selected { background: var(--dyw-accent-soft); }

  .dyw-action-dock {
    position: sticky;
    bottom: 0;
    z-index: 15;
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-accent);
    border-radius: var(--dyw-radius-card);
    padding: 9px 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32);
  }

  /* Progress & Matrix */
  .dyw-progress-bar {
    height: 7px;
    border-radius: 999px;
    background: var(--dyw-bg-hover);
    overflow: hidden;
  }
  .dyw-progress-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--dyw-accent), var(--dyw-cyan));
    transition: width 0.2s ease;
  }
  .dyw-matrix {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    max-height: 96px;
    overflow: auto;
  }
  .dyw-matrix-cell {
    width: 11px;
    height: 11px;
    border-radius: 3px;
    background: var(--dyw-bg-hover);
  }
  .dyw-matrix-cell.downloading { background: var(--dyw-cyan); }
  .dyw-matrix-cell.done { background: var(--dyw-success); }
  .dyw-matrix-cell.failed { background: var(--dyw-danger); }
  .dyw-matrix-cell.skipped { background: var(--dyw-warn); }

  /* Modal & Toast (Unified) */
  .dyw-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483200;
    background: rgba(5, 7, 12, 0.68);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }
  .dyw-modal {
    width: min(680px, calc(100vw - 40px));
    max-height: calc(100vh - 60px);
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border-strong);
    border-radius: 14px;
    box-shadow: var(--dyw-shadow);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .dyw-modal-head {
    padding: 13px 16px;
    border-bottom: 1px solid var(--dyw-border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-weight: 700;
    font-size: 14.5px;
  }
  .dyw-modal-body { padding: 14px 16px; overflow: auto; flex: 1; }
  .dyw-modal-foot {
    padding: 11px 16px;
    border-top: 1px solid var(--dyw-border);
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .dyw-toast-wrap {
    position: fixed;
    top: 18px;
    right: 18px;
    z-index: 2147483300;
    display: flex;
    flex-direction: column;
    gap: 8px;
    pointer-events: none;
  }
  .dyw-toast {
    background: var(--dyw-bg-elev);
    border: 1px solid var(--dyw-border-strong);
    color: var(--dyw-text);
    padding: 10px 14px;
    border-radius: 10px;
    font-size: 12.5px;
    font-weight: 500;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38);
    pointer-events: auto;
    max-width: 390px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .dyw-toast-text { flex: 1; min-width: 0; word-break: break-word; }
  .dyw-toast-action {
    flex-shrink: 0;
    padding: 3px 10px;
    border-radius: 6px;
    border: 1px solid var(--dyw-accent);
    background: var(--dyw-accent-soft);
    color: var(--dyw-accent);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.14s ease;
  }
  .dyw-toast-action:hover:not(:disabled) {
    background: var(--dyw-accent);
    color: #fff;
  }
  .dyw-toast-action:disabled { opacity: 0.55; cursor: not-allowed; }
  .dyw-toast.success { border-left: 3px solid var(--dyw-success); }
  .dyw-toast.error { border-left: 3px solid var(--dyw-danger); }
  .dyw-toast.warn { border-left: 3px solid var(--dyw-warn); }
  .dyw-toast.info { border-left: 3px solid var(--dyw-cyan); }

  /* Player Tool Button & Popover */
  .dyw-player-btn-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    margin: 0 6px;
    z-index: 40;
  }
  .dyw-player-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 28px;
    padding: 0 9px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(18, 19, 24, 0.72);
    color: #fff;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    backdrop-filter: blur(8px);
  }
  .dyw-player-btn:hover { background: rgba(254, 44, 85, 0.85); border-color: #fe2c55; }
  .dyw-player-popover {
    position: absolute;
    bottom: 36px;
    right: 0;
    min-width: 204px;
    background: #181a22;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 12px;
    padding: 6px;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.56);
    display: flex;
    flex-direction: column;
    gap: 2px;
    z-index: 2147483050;
  }
  .dyw-player-popover button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 7px 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: #f3f5fa;
    font-size: 12px;
    cursor: pointer;
    text-align: left;
  }
  .dyw-player-popover button:hover { background: rgba(254, 44, 85, 0.22); color: #fff; }
  .dyw-player-popover hr { border: none; border-top: 1px solid rgba(255, 255, 255, 0.1); margin: 4px 2px; }

  .dyw-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  .dyw-table th, .dyw-table td {
    padding: 8px 9px;
    border-bottom: 1px solid var(--dyw-border);
    text-align: left;
    vertical-align: middle;
  }
  .dyw-table th { color: var(--dyw-text-muted); font-weight: 600; }

  .dyw-dropzone {
    border: 1.5px dashed var(--dyw-border-strong);
    border-radius: 10px;
    padding: 16px;
    text-align: center;
    color: var(--dyw-text-muted);
    cursor: pointer;
    transition: border-color 0.15s ease, background 0.15s ease;
  }
  .dyw-dropzone.dragover, .dyw-dropzone:hover {
    border-color: var(--dyw-accent);
    background: var(--dyw-accent-soft);
    color: var(--dyw-text);
  }

  @media (min-width: 861px) {
    .dyw-nav-item[data-tab="settings"] { margin-top: auto; }
  }
  .dyw-backdrop:not([hidden]) ~ .dyw-toast-wrap { top: 84px; }
  .dyw-action-dock [data-batch="cancel_collect"] { margin-left: 8px; }
  .dyw-card:has(> .dyw-table) { overflow-x: auto; }
  @media (min-width:861px) and (max-width:1160px) {
    .dyw-shell { grid-template-columns: 156px minmax(0, 1fr); }
    .dyw-fav-layout { grid-template-columns: 176px minmax(0,1fr); gap: 10px; }
  }
  @media (max-width: 1050px) {
    .dyw-topbar { height: auto; flex-wrap: wrap; padding: 8px 12px; gap: 6px; }
    .dyw-topbar-left { flex-wrap: wrap; }
    .dyw-topbar-right { margin-left: auto; }
    .dyw-topbar-tabs { overflow-x: auto; }
    .dyw-segmented button { white-space: nowrap; }
  }
  @media (max-width: 860px) {
    .dyw-shell {
      width: 100%;
      height: 100dvh;
      border-radius: 0;
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr);
    }
    .dyw-sidebar {
      flex-direction: row;
      overflow-x: auto;
      padding: 8px;
      border-right: none;
      border-bottom: 1px solid var(--dyw-border);
    }
    .dyw-brand, .dyw-sidebar-footer { display: none; }
    .dyw-nav { flex-direction: row; }
    .dyw-nav-item { white-space: nowrap; }
    .dyw-fav-layout { grid-template-columns: 1fr; grid-template-rows: auto minmax(0, 1fr); }
    .dyw-fav-rail { max-height: 148px; }
  }
`;
function ensureWorkbenchStyles() {
  if (typeof document === 'undefined') return;
  addStyleTag('dyw-workbench-styles', DYW_STYLES_CSS);
}

  // ===== src/ui/components.js =====
let dywToastContainer = null;
function isEditableKeyboardTarget(target) {
  return Boolean(target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName));
}
function getWorkbenchRoot() {
  if (typeof document === 'undefined') return null;
  let root = document.getElementById('dyw-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'dyw-root';
    document.body.appendChild(root);
  }
  return root;
}
function showToast(message, type = 'info', duration = 3000, options = null) {
  if (typeof document === 'undefined') return null;
  const root = getWorkbenchRoot();
  if (!dywToastContainer || !root.contains(dywToastContainer)) {
    dywToastContainer = document.createElement('div');
    dywToastContainer.className = 'dyw-toast-wrap';
    root.appendChild(dywToastContainer);
  }
  const toast = document.createElement('div');
  toast.className = `dyw-toast ${type}`;

  const textEl = document.createElement('span');
  textEl.className = 'dyw-toast-text';
  textEl.textContent = String(message || '');
  toast.appendChild(textEl);

  let closed = false;
  let timer = null;
  const dismiss = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.2s ease';
    setTimeout(() => toast.remove(), 220);
  };

  if (options && typeof options === 'object' && options.actionLabel && typeof options.onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'dyw-toast-action';
    actionBtn.textContent = String(options.actionLabel);
    actionBtn.addEventListener('click', async () => {
      if (actionBtn.disabled) return;
      actionBtn.disabled = true;
      clearTimeout(timer);
      try {
        await options.onAction();
      } finally {
        dismiss();
      }
    });
    toast.appendChild(actionBtn);
  }

  const scheduleDismiss = (ms = duration) => {
    clearTimeout(timer);
    timer = setTimeout(dismiss, ms);
  };
  toast.addEventListener('mouseenter', () => clearTimeout(timer));
  toast.addEventListener('mouseleave', () => {
    if (!closed) scheduleDismiss(Math.min(duration, 1800));
  });

  dywToastContainer.appendChild(toast);
  scheduleDismiss(duration);
  return { el: toast, dismiss };
}
function openModal({ title, content, footer = null, width = 680, onClose } = {}) {
  const root = getWorkbenchRoot();
  const backdrop = document.createElement('div');
  backdrop.className = 'dyw-modal-backdrop';

  const modal = document.createElement('div');
  modal.className = 'dyw-modal';
  modal.style.width = `min(${width}px, calc(100vw - 40px))`;

  const head = document.createElement('div');
  head.className = 'dyw-modal-head';
  head.innerHTML = `<span>${escapeHTML(title || '')}</span>`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'dyw-btn dyw-btn-ghost dyw-btn-icon';
  closeBtn.innerHTML = DYW_ICONS.close;
  head.appendChild(closeBtn);

  const body = document.createElement('div');
  body.className = 'dyw-modal-body';
  if (typeof content === 'string') body.innerHTML = content;
  else if (content instanceof Node) body.appendChild(content);

  modal.append(head, body);

  if (footer) {
    const foot = document.createElement('div');
    foot.className = 'dyw-modal-foot';
    if (typeof footer === 'string') foot.innerHTML = footer;
    else if (footer instanceof Node) foot.appendChild(footer);
    modal.appendChild(foot);
  }

  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  let closed = false;
  const onKeyDown = (ev) => {
    if (ev.key !== 'Escape') return;
    const modals = root.querySelectorAll('.dyw-modal-backdrop');
    if (modals[modals.length - 1] !== backdrop) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation?.();
    close();
  };
  document.addEventListener('keydown', onKeyDown, true);

  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown, true);
    backdrop.remove();
    onClose?.();
  };
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) close();
  });

  return { backdrop, modal, body, close };
}
function confirmDialog({ title = '确认操作', message = '', confirmText = '确认', danger = false } = {}) {
  return new Promise((resolve) => {
    const foot = document.createElement('div');
    foot.className = 'dyw-row';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dyw-btn';
    cancelBtn.textContent = '取消';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = `dyw-btn ${danger ? 'dyw-btn-danger' : 'dyw-btn-primary'}`;
    okBtn.textContent = confirmText;
    foot.append(cancelBtn, okBtn);

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      dlg.close();
      resolve(val);
    };

    const dlg = openModal({
      title,
      width: 440,
      content: `<div style="line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere">${escapeHTML(message)}</div>`,
      footer: foot,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });

    cancelBtn.addEventListener('click', () => finish(false));
    okBtn.addEventListener('click', () => finish(true));
  });
}
function promptDialog({
  title = '请输入',
  label = '',
  placeholder = '',
  defaultValue = '',
  confirmText = '确定',
} = {}) {
  return new Promise((resolve) => {
    const content = document.createElement('div');
    content.className = 'dyw-stack';
    if (label) {
      const lbl = document.createElement('div');
      lbl.className = 'dyw-muted';
      lbl.textContent = label;
      content.appendChild(lbl);
    }
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'dyw-input';
    input.style.width = '100%';
    input.placeholder = placeholder;
    input.value = String(defaultValue ?? '');
    content.appendChild(input);

    const foot = document.createElement('div');
    foot.className = 'dyw-row';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dyw-btn';
    cancelBtn.textContent = '取消';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'dyw-btn dyw-btn-primary';
    okBtn.textContent = confirmText;
    foot.append(cancelBtn, okBtn);

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      dlg.close();
      resolve(val);
    };

    const dlg = openModal({
      title,
      width: 440,
      content,
      footer: foot,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });

    cancelBtn.addEventListener('click', () => finish(null));
    okBtn.addEventListener('click', () => finish(input.value));
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        finish(input.value);
      }
    });
    setTimeout(() => {
      input.focus();
      input.select();
    }, 0);
  });
}
function createSwitchControl({ checked, onChange }) {
  const label = document.createElement('label');
  label.className = 'dyw-switch';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = Boolean(checked);
  const track = document.createElement('span');
  track.className = 'dyw-switch-track';
  input.addEventListener('change', () => onChange?.(input.checked));
  label.append(input, track);
  return { el: label, input };
}
function createSettingRow({ label, desc = '', control }) {
  const row = document.createElement('div');
  row.className = 'dyw-setting-row';
  const left = document.createElement('div');
  left.innerHTML = `<div class="dyw-setting-label">${escapeHTML(label)}</div>${
    desc ? `<div class="dyw-setting-desc">${escapeHTML(desc)}</div>` : ''
  }`;
  row.append(left, control);
  return row;
}
function createSegmentedTabs({ options = [], active = '', onChange, ariaLabel = '切换视图' }) {
  const wrap = document.createElement('div');
  wrap.className = 'dyw-segmented';
  wrap.setAttribute('aria-label', ariaLabel);
  const buttons = new Map();
  let current = options.some((o) => o.value === active) ? active : (options[0]?.value || '');

  const syncDom = () => {
    for (const [val, btn] of buttons) {
      const isActive = val === current;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  };

  const setActive = (val, { silent = false } = {}) => {
    if (!buttons.has(val)) return false;
    const changed = val !== current;
    current = val;
    syncDom();
    if (!silent && changed) onChange?.(val);
    return true;
  };

  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.subtab = opt.value;
    btn.textContent = opt.label;
    btn.addEventListener('click', () => setActive(opt.value));
    buttons.set(opt.value, btn);
    wrap.appendChild(btn);
  }
  syncDom();
  wrap.setActive = setActive;
  wrap.getActive = () => current;
  return wrap;
}
function bindJsonDropInput(dropEl, onText) {
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,.txt,application/json,text/plain';
  fileInput.style.display = 'none';
  dropEl.appendChild(fileInput);

  const readFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onText(String(reader.result || ''), file.name);
    reader.readAsText(file, 'utf-8');
  };

  dropEl.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    readFile(fileInput.files?.[0]);
    fileInput.value = '';
  });
  dropEl.addEventListener('dragover', (ev) => {
    ev.preventDefault();
    dropEl.classList.add('dragover');
  });
  dropEl.addEventListener('dragleave', () => dropEl.classList.remove('dragover'));
  dropEl.addEventListener('drop', (ev) => {
    ev.preventDefault();
    dropEl.classList.remove('dragover');
    readFile(ev.dataTransfer?.files?.[0]);
  });
}

  // ===== src/ui/floating-dock.js =====
let dywDockCleanup = null;
const DYW_DOCK_COLLAPSE_DELAY_MS = 320;
const DYW_DOCK_DEFAULT = { side: 'left', x: 0, y: 0.54 };
const dockListeners = new EventTarget();
function resetFloatingDock() {
  uiPrefsStore.set('floatingDockPlacement', { ...DYW_DOCK_DEFAULT });
  dockListeners.dispatchEvent(new Event('change'));
}
function mountFloatingDock({ onOpenTab, onQuickDownload }) {
  const root = getWorkbenchRoot();
  if (!root) return null;

  dywDockCleanup?.();
  dywDockCleanup = null;

  const existing = root.querySelector('.dyw-dock');
  if (existing) existing.remove();

  const dock = document.createElement('div');
  dock.className = 'dyw-dock';

  const edgeTab = document.createElement('div');
  edgeTab.className = 'dyw-dock-tab';
  edgeTab.setAttribute('aria-hidden', 'true');

  const handle = document.createElement('div');
  handle.className = 'dyw-dock-handle';
  handle.title = '拖动停靠位置';

  const makeBtn = (icon, title, onClick, isPrimary = false) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `dyw-dock-btn${isPrimary ? ' primary' : ''}`;
    btn.title = title;
    btn.innerHTML = icon;
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onClick?.();
    });
    return btn;
  };

  dock.append(
    edgeTab,
    handle,
    makeBtn(DYW_ICONS.logo, '打开抖音工作台 (Alt+M)', () => onOpenTab?.(), true),
    makeBtn(DYW_ICONS.fav, '收藏管理', () => onOpenTab?.('favorites')),
    makeBtn(DYW_ICONS.download, '下载中心', () => onOpenTab?.('download')),
    makeBtn(DYW_ICONS.filter, '内容过滤', () => onOpenTab?.('filter')),
    makeBtn(DYW_ICONS.live, '直播助手', () => onOpenTab?.('live')),
  );

  let collapseTimer = null;
  let dragging = false;
  let pointerInside = false;
  let offsetX = 0;
  let offsetY = 0;

  const cancelCollapse = () => {
    if (collapseTimer) {
      clearTimeout(collapseTimer);
      collapseTimer = null;
    }
  };

  const expandDock = () => {
    cancelCollapse();
    dock.classList.add('is-expanded');
  };

  const scheduleCollapse = (delay = DYW_DOCK_COLLAPSE_DELAY_MS) => {
    cancelCollapse();
    if (dragging) return;
    collapseTimer = setTimeout(() => {
      collapseTimer = null;
      if (!dragging && !pointerInside) {
        dock.classList.remove('is-expanded');
      }
    }, delay);
  };

  const applyPlacement = (placement) => {
    const side = placement?.side === 'right' ? 'right' : 'left';
    const dockHeight = dock.offsetHeight || 228;
    const maxTop = Math.max(12, window.innerHeight - dockHeight - 12);
    const ratioY = Math.max(0.06, Math.min(0.88, Number(placement?.y ?? DYW_DOCK_DEFAULT.y)));
    const clampedTop = Math.max(12, Math.min(maxTop, Math.round(window.innerHeight * ratioY)));
    dock.classList.toggle('is-left', side === 'left');
    dock.classList.toggle('is-right', side === 'right');
    dock.style.top = `${clampedTop}px`;
    if (side === 'left') {
      dock.style.left = '0px';
      dock.style.right = 'auto';
    } else {
      dock.style.right = '0px';
      dock.style.left = 'auto';
    }
  };

  dock.addEventListener('pointerenter', () => {
    pointerInside = true;
    expandDock();
  });

  dock.addEventListener('pointerleave', () => {
    pointerInside = false;
    scheduleCollapse();
  });

  dock.addEventListener('focusin', () => {
    expandDock();
  });

  dock.addEventListener('focusout', (ev) => {
    if (!dock.contains(ev.relatedTarget)) {
      pointerInside = false;
      scheduleCollapse();
    }
  });

  handle.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    dragging = true;
    cancelCollapse();
    const rect = dock.getBoundingClientRect();
    offsetX = ev.clientX - rect.left;
    offsetY = ev.clientY - rect.top;
    dock.classList.add('is-expanded', 'is-dragging');
    dock.style.left = `${Math.round(rect.left)}px`;
    dock.style.right = 'auto';
    dock.style.top = `${Math.round(rect.top)}px`;
    handle.setPointerCapture?.(ev.pointerId);
  });

  const onPointerMove = (ev) => {
    if (!dragging) return;
    const dockWidth = dock.offsetWidth || 48;
    const dockHeight = dock.offsetHeight || 228;
    const x = Math.max(0, Math.min(window.innerWidth - dockWidth, ev.clientX - offsetX));
    const y = Math.max(12, Math.min(Math.max(12, window.innerHeight - dockHeight - 12), ev.clientY - offsetY));
    dock.style.left = `${Math.round(x)}px`;
    dock.style.right = 'auto';
    dock.style.top = `${Math.round(y)}px`;
  };

  const onPointerUp = (ev) => {
    if (!dragging) return;
    dragging = false;
    const rect = dock.getBoundingClientRect();
    const side = rect.left + rect.width / 2 > window.innerWidth / 2 ? 'right' : 'left';
    const y = Math.max(0.06, Math.min(0.88, rect.top / Math.max(1, window.innerHeight)));
    const next = { side, x: side === 'right' ? 1 : 0, y };
    dock.classList.remove('is-dragging');
    uiPrefsStore.set('floatingDockPlacement', next);
    applyPlacement(next);

    const insideNow =
      ev &&
      typeof ev.clientX === 'number' &&
      typeof ev.clientY === 'number' &&
      ev.clientX >= rect.left &&
      ev.clientX <= rect.right &&
      ev.clientY >= rect.top &&
      ev.clientY <= rect.bottom;
    pointerInside = Boolean(insideNow);
    if (!pointerInside) {
      scheduleCollapse();
    }
  };

  const onResize = () => applyPlacement(uiPrefsStore.get('floatingDockPlacement'));
  const onLocalChange = () => applyPlacement(uiPrefsStore.get('floatingDockPlacement'));
  const unwatchRemote = gmStore.watch(DYW_UI_PREFS_KEY, ({ remote, newValue }) => {
    if (remote && newValue?.floatingDockPlacement) {
      applyPlacement(newValue.floatingDockPlacement);
    }
  });

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('resize', onResize);
  dockListeners.addEventListener('change', onLocalChange);

  dywDockCleanup = () => {
    cancelCollapse();
    unwatchRemote();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('resize', onResize);
    dockListeners.removeEventListener('change', onLocalChange);
  };

  root.appendChild(dock);
  applyPlacement(uiPrefsStore.get('floatingDockPlacement'));
  return dock;
}

  // ===== src/ui/player-menu.js =====
let dywPlayerMenuTimer = null;
let dywPlayerMenuWatchUnsub = null;
function openMediaDetailModal(media) {
  if (!media) {
    showToast('未识别到当前播放作品', 'warn');
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'dyw-stack';

  const bitRatesHtml = (media.bitRates || [])
    .map(
      (b, idx) => `
      <tr>
        <td>${escapeHTML(b.gearName || `流 #${idx + 1}`)}</td>
        <td>${b.width}×${b.height}</td>
        <td>${b.isH265 ? 'H.265' : 'H.264'}</td>
        <td>${b.fps || '-'} fps</td>
        <td>${formatFileSize(b.dataSize || 0)}</td>
        <td><button type="button" class="dyw-btn dyw-btn-sm" data-copy-url="${escapeHTML(b.urls[0] || '')}">复制链接</button></td>
      </tr>`,
    )
    .join('');

  wrap.innerHTML = `
    <div class="dyw-card">
      <div class="dyw-row" style="align-items:flex-start;flex-wrap:nowrap">
        ${media.coverUrl ? `<img src="${escapeHTML(media.coverUrl)}" style="width:96px;height:128px;object-fit:cover;border-radius:8px;flex-shrink:0" referrerpolicy="no-referrer"/>` : ''}
        <div class="dyw-stack" style="gap:6px;min-width:0;flex:1">
          <div style="font-weight:700;font-size:13.5px">${escapeHTML(media.desc || '无标题')}</div>
          <div class="dyw-muted">作者：${escapeHTML(media.author?.nickname || '-')} · UID: ${escapeHTML(media.author?.uid || '-')}</div>
          <div class="dyw-muted">ID: ${escapeHTML(media.awemeId)} · 发布: ${media.createTime ? formatDate(media.createTime, 'YYYY-MM-DD HH:mm') : '-'} · 时长: ${formatDuration(media.durationMs || 0)}</div>
          <div class="dyw-row">
            <span class="dyw-badge">赞 ${formatCount(media.stats?.diggCount)}</span>
            <span class="dyw-badge">评 ${formatCount(media.stats?.commentCount)}</span>
            <span class="dyw-badge">藏 ${formatCount(media.stats?.collectCount)}</span>
            <span class="dyw-badge">转 ${formatCount(media.stats?.shareCount)}</span>
            ${media.isPicture ? `<span class="dyw-badge dyw-badge-cyan">图文 (${media.images?.length || 0}P)</span>` : '<span class="dyw-badge dyw-badge-accent">视频</span>'}
          </div>
          <div class="dyw-row" style="margin-top:4px">
            <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="download">立即下载</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="cover">下载封面</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="danmaku">导出 ASS 弹幕</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="copy-json">复制原始 JSON</button>
          </div>
        </div>
      </div>
    </div>
    ${
      bitRatesHtml
        ? `<div class="dyw-card">
            <div class="dyw-card-title">可用码率流 (${media.bitRates.length})</div>
            <table class="dyw-table">
              <thead><tr><th>档位</th><th>分辨率</th><th>编码</th><th>帧率</th><th>大小</th><th>操作</th></tr></thead>
              <tbody>${bitRatesHtml}</tbody>
            </table>
          </div>`
        : ''
    }
    ${
      media.music
        ? `<div class="dyw-card">
            <div class="dyw-card-title">背景音乐</div>
            <div class="dyw-between">
              <div>${escapeHTML(media.music.title)} - ${escapeHTML(media.music.author || '未知')}</div>
              ${media.music.urls?.[0] ? `<button type="button" class="dyw-btn dyw-btn-sm" data-copy-url="${escapeHTML(media.music.urls[0])}">复制音频链接</button>` : ''}
            </div>
          </div>`
        : ''
    }
  `;

  wrap.addEventListener('click', async (ev) => {
    const copyUrl = ev.target?.closest?.('[data-copy-url]')?.dataset?.copyUrl;
    if (copyUrl) {
      await copyToClipboard(copyUrl);
      showToast('链接已复制到剪贴板', 'success');
      return;
    }
    const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
    if (act === 'download') {
      showToast('正在下载媒体...', 'info');
      const res = await downloadMediaItem(media);
      showToast(res.ok ? `下载已触发 (${res.count || 1} 项)` : `下载失败: ${res.message || '未知错误'}`, res.ok ? 'success' : 'error');
    } else if (act === 'cover') {
      const res = await downloadMediaCover(media);
      showToast(res.ok ? '已提交封面下载' : `封面下载失败: ${res.message || '未知错误'}`, res.ok ? 'success' : 'error');
    } else if (act === 'danmaku') {
      const res = exportCurrentDanmakuAss(getDouyinPlayer(), media);
      showToast(res.ok ? `已导出 ${res.count} 条弹幕` : res.message || '暂无弹幕', res.ok ? 'success' : 'warn');
    } else if (act === 'copy-json') {
      await copyToClipboard(JSON.stringify(media.raw || media, null, 2));
      showToast('已复制作品 JSON', 'success');
    }
  });

  openModal({ title: '作品媒体详情', content: wrap, width: 720 });
}
async function triggerQuickDownloadCurrent(fallbackEl = null) {
  const media = getCurrentActiveMedia(fallbackEl);
  if (!media) {
    showToast('未检测到当前播放的视频/图文', 'warn');
    return;
  }
  showToast(`开始下载：${(media.desc || media.awemeId).slice(0, 24)}...`, 'info');
  const res = await downloadMediaItem(media);
  showToast(
    res.ok ? `已提交下载（${media.isPicture ? `${res.count || 1} 张图文` : '视频'}）` : `下载失败: ${res.message || '未知错误'}`,
    res.ok ? 'success' : 'error',
  );
}

function createPlayerMenuElement(onOpenWorkbench) {
  const wrap = document.createElement('div');
  wrap.className = 'dyw-player-btn-wrap';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dyw-player-btn';
  btn.innerHTML = `${DYW_ICONS.tools}<span>工具</span>`;

  let popover = null;
  let activeDocClick = null;

  const closePopover = () => {
    popover?.remove();
    popover = null;
    if (activeDocClick) {
      document.removeEventListener('click', activeDocClick, true);
      activeDocClick = null;
    }
  };

  btn.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (popover) {
      closePopover();
      return;
    }
    popover = document.createElement('div');
    popover.className = 'dyw-player-popover';

    const actions = [
      { label: '下载当前视频 / 图集', hint: 'M', run: () => triggerQuickDownloadCurrent(wrap) },
      {
        label: '下载原始封面',
        run: async () => {
          const m = getCurrentActiveMedia(wrap);
          if (!m) return showToast('未识别作品', 'warn');
          const res = await downloadMediaCover(m);
          showToast(res.ok ? '已提交封面下载' : res.message || '封面下载失败', res.ok ? 'success' : 'error');
        },
      },
      {
        label: '导出 ASS 弹幕',
        run: () => {
          const r = exportCurrentDanmakuAss(getDouyinPlayer(), getCurrentActiveMedia(wrap));
          showToast(r.ok ? `导出 ${r.count} 条弹幕` : r.message || '暂无弹幕', r.ok ? 'success' : 'warn');
        },
      },
      {
        label: '截取当前视频帧 (PNG)',
        run: async () => {
          const r = await captureVideoFrame({ copy: false });
          showToast(r.message || (r.ok ? '视频帧已保存' : '截帧失败'), r.ok ? 'success' : 'warn');
        },
      },
      {
        label: '复制当前帧到剪贴板',
        run: async () => {
          const r = await captureVideoFrame({ copy: true });
          showToast(r.message || (r.ok ? '当前帧已复制' : '截帧失败'), r.ok ? 'success' : 'warn');
        },
      },
      { divider: true },
      {
        label: isVideoMirrored() ? '关闭画面水平镜像' : '开启画面水平镜像',
        hint: '/',
        run: () => {
          const on = toggleVideoMirror();
          showToast(on ? '已开启画面镜像' : '已关闭画面镜像', 'info');
        },
      },
      {
        label: '屏蔽当前作者',
        run: () => {
          const m = getCurrentActiveMedia(wrap);
          if (!m) return showToast('未识别当前作品', 'warn');
          const uid = String(m.author?.uid || '').trim();
          const name = String(m.author?.nickname || '').trim() || uid;
          if (!uid && !name) return showToast('无法获取作者信息', 'warn');
          const ruleId = generateUUID();
          if (!settingsStore.get('videoFilterEnable')) settingsStore.set('videoFilterEnable', true);
          videoFilterRuleStore.upsert({
            id: ruleId,
            name: `屏蔽作者: ${name}`,
            field: uid ? 'author.uid' : 'author.nickname',
            value: uid ? `^${uid}$` : name,
            scopes: ['all'],
          });
          showToast(`已屏蔽作者「${name}」`, 'success', 4800, {
            actionLabel: '撤销',
            onAction: () => {
              videoFilterRuleStore.remove(ruleId);
              showToast(`已撤销屏蔽「${name}」`, 'info');
            },
          });
        },
      },
      {
        label: '屏蔽当前作品标题关键词',
        run: () => {
          const m = getCurrentActiveMedia(wrap);
          if (!m) return showToast('未识别当前作品', 'warn');
          const kw = String(m.desc || '').trim().slice(0, 18);
          if (!kw) return showToast('当前作品无可用标题文案', 'warn');
          const ruleId = generateUUID();
          if (!settingsStore.get('videoFilterEnable')) settingsStore.set('videoFilterEnable', true);
          videoFilterRuleStore.upsert({
            id: ruleId,
            name: `屏蔽文案: ${kw}`,
            field: 'desc',
            value: kw,
            scopes: ['all'],
          });
          showToast(`已添加屏蔽规则「${kw}」`, 'success', 4800, {
            actionLabel: '撤销',
            onAction: () => {
              videoFilterRuleStore.remove(ruleId);
              showToast('已撤销该屏蔽规则', 'info');
            },
          });
        },
      },
      { divider: true },
      {
        label: '查看作品媒体详情',
        run: () => openMediaDetailModal(getCurrentActiveMedia(wrap)),
      },
      {
        label: '打开抖音工作台',
        hint: 'Alt+M',
        run: () => onOpenWorkbench?.(),
      },
    ];

    for (const item of actions) {
      if (item.divider) {
        popover.appendChild(document.createElement('hr'));
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `<span>${escapeHTML(item.label)}</span>${item.hint ? `<span style="opacity:.55;font-size:11px">${escapeHTML(item.hint)}</span>` : ''}`;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closePopover();
        Promise.resolve(item.run()).catch((err) => showToast(err.message, 'error'));
      });
      popover.appendChild(b);
    }

    wrap.appendChild(popover);
    activeDocClick = (e) => {
      if (!wrap.contains(e.target)) {
        closePopover();
      }
    };
    setTimeout(() => {
      if (activeDocClick) document.addEventListener('click', activeDocClick, true);
    }, 0);
  });

  wrap.appendChild(btn);
  return wrap;
}
function initPlayerToolMenu({ onOpenWorkbench } = {}) {
  if (typeof document === 'undefined') return;
  if (dywPlayerMenuTimer) clearInterval(dywPlayerMenuTimer);
  dywPlayerMenuWatchUnsub?.();

  const removeAllInjected = () => {
    document.querySelectorAll('.dyw-player-btn-wrap').forEach((el) => el.remove());
  };

  const inject = () => {
    if (document.hidden) return;
    if (!settingsStore.get('enablePlayerMenu')) {
      removeAllInjected();
      return;
    }
    const grids = document.querySelectorAll('xg-right-grid, .douyin-player-controls-right');
    for (const grid of grids) {
      if (grid.querySelector('.dyw-player-btn-wrap')) continue;
      if (grid.offsetParent === null) continue;
      grid.prepend(createPlayerMenuElement(onOpenWorkbench));
    }
  };

  dywPlayerMenuWatchUnsub = watchSettingsChange((curr, prev) => {
    if (curr.enablePlayerMenu !== prev.enablePlayerMenu) {
      if (!curr.enablePlayerMenu) removeAllInjected();
      else inject();
    }
  });

  dywPlayerMenuTimer = setInterval(inject, 1400);
  setTimeout(inject, 700);
}

  // ===== src/ui/views/fav-classifier-panels.js =====
function openAiGroupingModal({ items, allItems = null, folders, currentFolderId, onApplied }) {
  const owner = getFavOwner();
  const wrap = document.createElement('div');
  wrap.className = 'dyw-stack';

  let parsedPlan = null;
  let batchSize = 300;
  let batchIndex = 0;
  let executing = false;
  let activeController = null;
  const validationPool = Array.isArray(allItems) && allItems.length ? allItems : items;
  const pending = favAiPendingStore.get();
  const readableCount = items.filter((i) => i.desc && !/^作品\s+\d{6,}$/.test(i.desc)).length;

  const buildBatchOptionsHtml = () => {
    const totalBatches = Math.max(1, Math.ceil(items.length / batchSize));
    return Array.from({ length: totalBatches }, (_, idx) => {
      const start = idx * batchSize + 1;
      const end = Math.min(items.length, (idx + 1) * batchSize);
      return `<option value="${idx}" ${idx === batchIndex ? 'selected' : ''}>第 ${idx + 1}/${totalBatches} 批（第 ${start}-${end} 条）</option>`;
    }).join('');
  };

  wrap.innerHTML = `
    <div class="dyw-card dyw-stack" style="gap:8px">
      <div class="dyw-card-title" style="margin-bottom:0">
        <span>步骤 1：给 AI 提供精简数据（共 ${items.length} 条 · 含完整标题/话题 ${readableCount} 条）</span>
      </div>
      <div class="dyw-row">
        <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="download-compact">导出 AI 专用精简 JSON（推荐直接上传给 AI）</button>
        <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="copy-prompt">复制当前批次 Prompt</button>
        <button type="button" class="dyw-btn dyw-btn-sm" data-act="download-prompt">导出当前批次 .txt</button>
      </div>
      <div class="dyw-row dyw-muted">
        <label>每批条数：
          <select class="dyw-select" data-role="batch-size">
            <option value="200">200 条/批</option>
            <option value="300" selected>300 条/批</option>
            <option value="500">500 条/批</option>
            <option value="2000">全部一次</option>
          </select>
        </label>
        <label>选择批次：
          <select class="dyw-select" data-role="batch-index">${buildBatchOptionsHtml()}</select>
        </label>
      </div>
      <div class="dyw-muted">提示：「AI 专用精简 JSON」已剔除冗余视频流地址，仅保留 ID、标题、作者与话题（1000+ 条仅约 250KB），可直接上传给 Gemini / ChatGPT / Claude / DeepSeek 一次完成分类！</div>
    </div>

    ${
      pending?.failures?.length
        ? `<div class="dyw-card" style="border-color:rgba(245,158,11,0.45)">
            <div class="dyw-between">
              <div><strong>检测到上次失败记录</strong>：共 ${pending.failures.length} 条未完成迁移</div>
              <div class="dyw-row">
                <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="load-retry">加载重试方案</button>
                <button type="button" class="dyw-btn dyw-btn-sm" data-act="clear-retry">清除</button>
              </div>
            </div>
          </div>`
        : ''
    }

    <div class="dyw-card">
      <div class="dyw-card-title">步骤 2：粘贴或拖入 AI 返回的 JSON 方案</div>
      <div class="dyw-dropzone" data-role="dropzone">点击选择 JSON 文件，或直接将文件拖放至此</div>
      <textarea class="dyw-textarea" style="margin-top:8px;min-height:110px" data-role="json-input" placeholder='{"version":2,"mode":"move","groups":[{"name":"摄影教程","awemeIds":["..."]}]}'></textarea>
      <div class="dyw-row" style="margin-top:8px">
        <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="preview">解析并预览执行计划</button>
      </div>
    </div>

    <div class="dyw-card" data-role="preview-box" hidden></div>
    <div class="dyw-card" data-role="progress-box" hidden></div>
  `;

  const jsonInput = wrap.querySelector('[data-role="json-input"]');
  const previewBox = wrap.querySelector('[data-role="preview-box"]');
  const progressBox = wrap.querySelector('[data-role="progress-box"]');
  const dropzone = wrap.querySelector('[data-role="dropzone"]');
  const batchSizeSel = wrap.querySelector('[data-role="batch-size"]');
  const batchIdxSel = wrap.querySelector('[data-role="batch-index"]');

  batchSizeSel?.addEventListener('change', () => {
    batchSize = Number(batchSizeSel.value) || 300;
    batchIndex = 0;
    batchIdxSel.innerHTML = buildBatchOptionsHtml();
  });
  batchIdxSel?.addEventListener('change', () => {
    batchIndex = Number(batchIdxSel.value) || 0;
  });

  bindJsonDropInput(dropzone, (text) => {
    jsonInput.value = text;
    renderPreview();
  });

  const renderPreview = (forcedPlan = null) => {
    try {
      parsedPlan = forcedPlan || parseAndValidateGroupingPlan(jsonInput.value, validationPool);
      const prep = prepareGroupingExecution(parsedPlan, folders);
      previewBox.hidden = false;
      previewBox.innerHTML = `
        <div class="dyw-card-title">
          <span>步骤 3：预览执行计划（${prep.tasks.length} 个分组 · ${prep.totalItems} 条作品 · 模式: ${prep.mode === 'copy' ? '复制' : '移动'}）</span>
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="execute">开始执行分组</button>
        </div>
        ${
          prep.foldersToCreate.length
            ? `<div class="dyw-muted" style="margin-bottom:8px">将自动新建收藏夹：${prep.foldersToCreate.map((n) => `<span class="dyw-badge dyw-badge-accent">${escapeHTML(n)}</span>`).join(' ')}</div>`
            : ''
        }
        ${
          parsedPlan.warnings?.length
            ? `<div class="dyw-muted" style="color:var(--dyw-warn);margin-bottom:8px">提示：${escapeHTML(parsedPlan.warnings.slice(0, 4).join('；'))}</div>`
            : ''
        }
        <table class="dyw-table">
          <thead><tr><th>目标收藏夹</th><th>状态</th><th>数量</th><th>归类说明</th></tr></thead>
          <tbody>
            ${prep.tasks
              .map(
                (t) => `
                <tr>
                  <td><strong>${escapeHTML(t.folderName)}</strong></td>
                  <td>${t.willCreate ? '<span class="dyw-badge dyw-badge-accent">新建</span>' : '<span class="dyw-badge dyw-badge-success">已有</span>'}</td>
                  <td>${t.awemeIds.length}</td>
                  <td class="dyw-muted">${escapeHTML(t.reason || '-')}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      `;
    } catch (err) {
      previewBox.hidden = false;
      previewBox.innerHTML = `<div style="color:var(--dyw-danger)">校验失败：${escapeHTML(err.message)}</div>`;
      parsedPlan = null;
    }
  };

  wrap.addEventListener('click', async (ev) => {
    const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
    if (!act) return;
    if (act === 'download-compact') {
      const compact = buildAiCompactExportJSON(items, { existingFolders: folders });
      const kb = (compact.length / 1024).toFixed(1);
      downloadTextFile(compact, `douyin-fav-ai-compact-${Date.now()}.json`, 'application/json;charset=utf-8');
      showToast(`已导出 AI 专用精简 JSON（${items.length} 条，约 ${kb} KB）`, 'success');
    } else if (act === 'copy-prompt') {
      const totalBatches = Math.max(1, Math.ceil(items.length / batchSize));
      const prompt = buildDouyinAiGroupingPrompt(items, {
        existingFolders: folders,
        startIndex: batchIndex * batchSize,
        maxItems: batchSize,
        totalBatches,
        batchIndex: batchIndex + 1,
      });
      await copyToClipboard(prompt);
      showToast(`第 ${batchIndex + 1}/${totalBatches} 批 AI Prompt 已复制`, 'success');
    } else if (act === 'download-prompt') {
      const totalBatches = Math.max(1, Math.ceil(items.length / batchSize));
      const prompt = buildDouyinAiGroupingPrompt(items, {
        existingFolders: folders,
        startIndex: batchIndex * batchSize,
        maxItems: batchSize,
        totalBatches,
        batchIndex: batchIndex + 1,
      });
      downloadTextFile(prompt, `douyin-fav-ai-prompt-part${batchIndex + 1}-${Date.now()}.txt`, 'text/plain;charset=utf-8');
      showToast('Prompt 文件已导出', 'success');
    } else if (act === 'load-retry') {
      const retryPlan = buildGroupingRetryPlan(pending);
      if (retryPlan) {
        jsonInput.value = JSON.stringify(retryPlan, null, 2);
        renderPreview(retryPlan);
      }
    } else if (act === 'clear-retry') {
      favAiPendingStore.clear(owner);
      showToast('已清除重试队列', 'info');
      dlg.close();
    } else if (act === 'preview') {
      renderPreview();
    } else if (act === 'execute' && parsedPlan) {
      if (executing) return;
      executing = true;
      const execBtn = ev.target.closest('button');
      if (execBtn) {
        execBtn.disabled = true;
        execBtn.textContent = '执行中...';
      }
      const controller = createPauseController();
      activeController = controller;
      progressBox.hidden = false;
      progressBox.innerHTML = `
        <div class="dyw-between" style="margin-bottom:8px">
          <span data-role="status">准备执行...</span>
          <div class="dyw-row">
            <button type="button" class="dyw-btn dyw-btn-sm" data-role="pause">暂停</button>
            <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-role="abort">中止</button>
          </div>
        </div>
        <div class="dyw-progress-bar"><div class="dyw-progress-fill" data-role="fill" style="width:0%"></div></div>
        <div data-role="live-err" style="display:none;margin-top:8px;padding:6px 10px;border-radius:6px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.35);font-size:12px;color:#fca5a5"></div>
      `;
      const statusEl = progressBox.querySelector('[data-role="status"]');
      const fillEl = progressBox.querySelector('[data-role="fill"]');
      const liveErrEl = progressBox.querySelector('[data-role="live-err"]');
      const pauseBtn = progressBox.querySelector('[data-role="pause"]');
      const abortBtn = progressBox.querySelector('[data-role="abort"]');

      pauseBtn.addEventListener('click', () => {
        if (controller.isPaused()) {
          controller.resume();
          pauseBtn.textContent = '暂停';
        } else {
          controller.pause();
          pauseBtn.textContent = '继续';
        }
      });
      abortBtn.addEventListener('click', () => controller.abort());

      try {
        let activeFolders = folders;
        if (!activeFolders?.length) {
          try {
            const latest = await fetchCollectFolders({ maxPages: 3 });
            if (latest?.length) activeFolders = latest;
          } catch {
            // proceed with current folders list
          }
        }
        if (!owner || owner !== getFavOwner()) throw new Error('无法确认原登录账号，请重新同步后分类');
        const res = await applyGroupingPlan({
          plan: parsedPlan,
          existingFolders: activeFolders,
          fromFolderId: isVirtualFavFolderId(currentFolderId) ? null : currentFolderId,
          controller,
          onProgress: ({ done, total, succeeded, failed, folderName, lastError }) => {
            const pct = total ? Math.round((done / total) * 100) : 100;
            fillEl.style.width = `${pct}%`;
            statusEl.textContent = `正在处理「${folderName}」(${done}/${total}) · 成功 ${succeeded} · 失败 ${failed}`;
            if (lastError && liveErrEl) {
              liveErrEl.style.display = 'block';
              liveErrEl.textContent = `最近错误：${lastError}`;
            }
          },
        });
        statusEl.textContent = `执行完成：成功 ${res.succeeded}/${res.total}，失败 ${res.failures.length}${res.createdFolders.length ? `，新建 ${res.createdFolders.length} 个收藏夹` : ''}`;
        fillEl.style.width = '100%';
        if (res.failures.length) {
          const reasonCounts = new Map();
          for (const f of res.failures) {
            const key = String(f.reason || '未知错误');
            reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
          }
          const summaryHtml = [...reasonCounts.entries()]
            .slice(0, 5)
            .map(([reason, cnt]) => `<li>${escapeHTML(reason)}（${cnt} 条）</li>`)
            .join('');
          const errBox = document.createElement('div');
          errBox.style.cssText = 'margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.35);font-size:12px;color:#fca5a5';
          errBox.innerHTML = `<div style="font-weight:600;margin-bottom:4px">失败原因汇总：</div><ul style="margin:0;padding-left:18px">${summaryHtml}</ul>`;
          progressBox.appendChild(errBox);
        }
        showToast(`AI 分组执行完成：成功 ${res.succeeded} 条`, res.failures.length ? 'warn' : 'success');
        onApplied?.(res);
      } catch (err) {
        statusEl.textContent = `已中止/失败：${err.message}`;
        showToast(err.message, 'warn');
      } finally {
        executing = false;
        activeController = null;
        if (execBtn) {
          execBtn.disabled = false;
          execBtn.textContent = '开始执行分组';
        }
      }
    }
  });

  const dlg = openModal({
    title: 'AI 智能整理收藏夹',
    content: wrap,
    width: 760,
    onClose: () => {
      activeController?.abort();
    },
  });
  return dlg;
}
function openAutoRuleClassifierModal({ items, folders, currentFolderId, onApplied }) {
  const owner = getFavOwner();
  const wrap = document.createElement('div');
  wrap.className = 'dyw-stack';

  let currentPlan = null;
  let executing = false;
  let activeController = null;

  wrap.innerHTML = `
    <div class="dyw-card">
      <div class="dyw-row">
        <label>归类维度：
          <select class="dyw-select" data-role="strategy">
            <option value="hashtag">按热门 #话题标签 归类</option>
            <option value="author">按作者昵称归类</option>
            <option value="media_type">按类型（视频 / 图文）归类</option>
          </select>
        </label>
        <label>最小成组数：
          <input type="number" class="dyw-input" data-role="min-size" value="3" min="1" max="50" style="width:68px"/>
        </label>
        <label>最多分组数：
          <input type="number" class="dyw-input" data-role="max-groups" value="15" min="2" max="40" style="width:68px"/>
        </label>
        <label>操作模式：
          <select class="dyw-select" data-role="mode">
            <option value="move">移动到目标夹</option>
            <option value="copy">复制到目标夹</option>
          </select>
        </label>
        <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="generate">生成预分类方案</button>
      </div>
    </div>
    <div class="dyw-card" data-role="result-box">
      <div class="dyw-muted">选择归类维度后点击「生成预分类方案」预览结果，确认后再批量执行。</div>
    </div>
    <div class="dyw-card" data-role="rule-progress-box" hidden></div>
  `;

  const resultBox = wrap.querySelector('[data-role="result-box"]');
  const progressBox = wrap.querySelector('[data-role="rule-progress-box"]');

  const regenerate = () => {
    const strategy = wrap.querySelector('[data-role="strategy"]').value;
    const minGroupSize = Math.max(1, Number(wrap.querySelector('[data-role="min-size"]').value) || 3);
    const maxGroups = Math.max(2, Number(wrap.querySelector('[data-role="max-groups"]').value) || 15);
    const mode = wrap.querySelector('[data-role="mode"]').value;
    currentPlan = buildAutoRuleGroupingPlan(items, { strategy, minGroupSize, maxGroups, mode });
    const prep = prepareGroupingExecution(currentPlan, folders);

    resultBox.innerHTML = `
      <div class="dyw-card-title">
        <span>预分类结果（共 ${prep.tasks.length} 组 · ${prep.totalItems} 条）</span>
        <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="apply">执行自动归类</button>
      </div>
      <table class="dyw-table">
        <thead><tr><th>收藏夹名</th><th>状态</th><th>作品数</th></tr></thead>
        <tbody>
          ${prep.tasks
            .map(
              (t) => `
              <tr>
                <td>${escapeHTML(t.folderName)}</td>
                <td>${t.willCreate ? '<span class="dyw-badge dyw-badge-accent">新建</span>' : '<span class="dyw-badge dyw-badge-success">已有</span>'}</td>
                <td>${t.awemeIds.length}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    `;
  };

  wrap.addEventListener('click', async (ev) => {
    const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
    if (act === 'generate') {
      if (!executing) regenerate();
    } else if (act === 'apply' && currentPlan) {
      if (executing) return;
      executing = true;
      const btn = ev.target.closest('button');
      if (btn) {
        btn.disabled = true;
        btn.textContent = '执行中...';
      }
      const controller = createPauseController();
      activeController = controller;
      progressBox.hidden = false;
      progressBox.innerHTML = `
        <div class="dyw-between" style="margin-bottom:8px">
          <span data-role="r-status">准备执行...</span>
          <div class="dyw-row">
            <button type="button" class="dyw-btn dyw-btn-sm" data-role="r-pause">暂停</button>
            <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-role="r-abort">中止</button>
          </div>
        </div>
        <div class="dyw-progress-bar"><div class="dyw-progress-fill" data-role="r-fill" style="width:0%"></div></div>
      `;
      const statusEl = progressBox.querySelector('[data-role="r-status"]');
      const fillEl = progressBox.querySelector('[data-role="r-fill"]');
      const pauseBtn = progressBox.querySelector('[data-role="r-pause"]');
      const abortBtn = progressBox.querySelector('[data-role="r-abort"]');

      pauseBtn.addEventListener('click', () => {
        if (controller.isPaused()) {
          controller.resume();
          pauseBtn.textContent = '暂停';
        } else {
          controller.pause();
          pauseBtn.textContent = '继续';
        }
      });
      abortBtn.addEventListener('click', () => controller.abort());

      try {
        if (!owner || owner !== getFavOwner()) throw new Error('无法确认原登录账号，请重新同步后分类');
        const res = await applyGroupingPlan({
          plan: currentPlan,
          existingFolders: folders,
          fromFolderId: isVirtualFavFolderId(currentFolderId) ? null : currentFolderId,
          controller,
          onProgress: ({ done, total, succeeded, failed, folderName }) => {
            const pct = total ? Math.round((done / total) * 100) : 100;
            fillEl.style.width = `${pct}%`;
            statusEl.textContent = `正在归类「${folderName}」(${done}/${total}) · 成功 ${succeeded} · 失败 ${failed}`;
          },
        });
        fillEl.style.width = '100%';
        statusEl.textContent = `自动归类完成：成功 ${res.succeeded}/${res.total}，失败 ${res.failures.length}`;
        showToast(`自动归类完成：成功 ${res.succeeded}/${res.total}`, res.failures.length ? 'warn' : 'success');
        onApplied?.(res);
        if (!res.failures.length) dlg.close();
      } catch (err) {
        statusEl.textContent = `已中止/失败：${err.message}`;
        showToast(`执行失败: ${err.message}`, 'warn');
      } finally {
        executing = false;
        activeController = null;
        if (btn) {
          btn.disabled = false;
          btn.textContent = '执行自动归类';
        }
      }
    }
  });

  const dlg = openModal({
    title: '规则自动分类（话题 / 作者 / 类型）',
    content: wrap,
    width: 680,
    onClose: () => {
      activeController?.abort();
    },
  });
  regenerate();
  return dlg;
}

  // ===== src/ui/views/fav-manager-view.js =====
let favSession = null;
function renderFavManagerView(container, { onNavigate, onMinimize, setHeaderStatus, setHeaderTabs, setHeaderActions } = {}) {
  let disposed = false;
  let loadSequence = 0;
  let owner = getFavOwner();
  if (favSession?.owner !== owner) favSession = null;
  const state = {
    folders: [],
    items: [],
    activeFolderId: DEFAULT_FAV_FOLDER_ID,
    keyword: '',
    statusFilter: 'all',
    mediaType: 'all',
    sortKey: uiPrefsStore.get('favSort', 'fav_desc'),
    layout: uiPrefsStore.get('favLayout', 'grid'),
    selectedIds: new Set(),
    anchorId: null,
    ...favSession?.filters,
    loadingText: '',
  };

  let isComposingSearch = false;
  let lastVisibleItems = [];

  const root = document.createElement('div');
  root.className = 'dyw-fav-layout';
  root.innerHTML = `
    <aside class="dyw-fav-rail" data-role="rail"></aside>
    <section class="dyw-fav-stage">
      <div class="dyw-card" style="padding:10px 12px">
        <div class="dyw-row" data-organize hidden style="margin-bottom:10px">
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="auto-rule">规则自动分类</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="ai-group">AI 智能分组</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="dedup">去重与统计</button>
          <label class="dyw-muted">操作间隔 (ms) <input class="dyw-input" data-delay type="number" min="150" max="5000" step="50" style="width:84px"></label>
        </div>
        <div class="dyw-row" data-fav-more hidden style="margin-bottom:10px">
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="scroll-capture">采集本人收藏页</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="transfer">导入 / 导出</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="goto-fav">前往我的收藏页</button>
        </div>
        <div class="dyw-row">
          <input type="search" class="dyw-input" style="flex:1;min-width:170px" data-role="search" placeholder="搜索标题、作者、#话题、作品ID..."/>
          <select class="dyw-select" data-role="status">
            <option value="all">全部状态</option>
            <option value="valid">仅正常</option>
            <option value="invalid">已失效快照</option>
            <option value="review">待核对</option>
          </select>
          <select class="dyw-select" data-role="media">
            <option value="all">全部类型</option>
            <option value="video">视频</option>
            <option value="album">图文</option>
          </select>
          <select class="dyw-select" data-role="sort">
            <option value="fav_desc">最近捕获</option>
            <option value="pub_desc">最新发布</option>
            <option value="digg_desc">点赞最多</option>
            <option value="duration_desc">时长最长</option>
            <option value="author_asc">作者排序</option>
          </select>
          <div class="dyw-layout-toggle" role="group" aria-label="显示方式">
            <button type="button" data-layout-btn="grid" title="网格视图" aria-label="网格视图">${DYW_ICONS.grid}</button>
            <button type="button" data-layout-btn="list" title="列表视图" aria-label="列表视图">${DYW_ICONS.list}</button>
          </div>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="select-all">全选</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="invert-select">反选</button>
        </div>
      </div>

      <div class="dyw-fav-scroll" data-role="scroll-wrap"></div>
      <div data-role="dock-wrap"></div>
    </section>
  `;

  container.innerHTML = '';
  container.appendChild(root);

  const railEl = root.querySelector('[data-role="rail"]');
  const scrollWrapEl = root.querySelector('[data-role="scroll-wrap"]');
  const dockWrapEl = root.querySelector('[data-role="dock-wrap"]');
  const more = root.querySelector('[data-fav-more]');
  const organize = root.querySelector('[data-organize]');
  const delay = root.querySelector('[data-delay]');
  delay.value = settingsStore.get('favBatchDelayMs');
  delay.onchange = () => {
    if (delay.value && delay.reportValidity()) settingsStore.set('favBatchDelayMs', Number(delay.value));
    delay.value = settingsStore.get('favBatchDelayMs');
  };
  const syncButton = document.createElement('button');
  syncButton.className = 'dyw-btn dyw-btn-primary dyw-btn-sm';
  syncButton.dataset.act = 'sync';
  syncButton.textContent = '同步收藏';
  syncButton.onclick = () => { if (!state.loadingText && !changedOwner()) void syncRemoteFoldersAndCurrent(); };
  const moreButton = document.createElement('button');
  moreButton.className = 'dyw-btn dyw-btn-sm';
  moreButton.textContent = '更多 ▾';
  moreButton.onclick = () => { more.hidden = !more.hidden; moreButton.setAttribute('aria-expanded', String(!more.hidden)); };
  setHeaderActions?.(moreButton, syncButton);
  const tabs = createSegmentedTabs({
    active: favSession?.tab || 'list',
    options: [{value:'list',label:'收藏列表'}, {value:'organize',label:'整理分类'}, {value:'invalid',label:'失效快照'}],
    onChange(value) {
      organize.hidden = value !== 'organize';
      state.statusFilter = value === 'invalid' ? 'invalid' : 'all';
      state.selectedIds.clear();
      renderItemsList({ preserveScroll: false });
    },
  });
  organize.hidden = tabs.getActive() !== 'organize';
  setHeaderTabs?.(tabs);
  const searchEl = root.querySelector('[data-role="search"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const mediaEl = root.querySelector('[data-role="media"]');
  const sortEl = root.querySelector('[data-role="sort"]');

  searchEl.value = state.keyword;
  sortEl.value = state.sortKey;
  function syncLayoutButtons() {
    for (const btn of root.querySelectorAll('[data-layout-btn]')) {
      const active = btn.dataset.layoutBtn === state.layout;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }
  syncLayoutButtons();

  function getRealFolderIdOrNull(folderId = state.activeFolderId) {
    return isVirtualFavFolderId(folderId) ? null : String(folderId);
  }

  function getVisibleItems() {
    const filtered = filterFavItems(state.items, {
      folderId: state.activeFolderId,
      keyword: state.keyword,
      status: state.statusFilter,
      mediaType: state.mediaType,
    });
    return sortFavItems(filtered, state.sortKey);
  }

  function renderHeaderStatusOnly() {
    setHeaderStatus?.(state.loadingText || (!owner ? '账号未确认 · 仅本地查看与同步' : ''));
    syncButton.disabled = Boolean(state.loadingText);
  }

  function renderRail(stats) {
    const folderCounts = new Map();
    for (const it of state.items) {
      for (const fid of it.folderIds || []) {
        folderCounts.set(fid, (folderCounts.get(fid) || 0) + 1);
      }
    }

    railEl.innerHTML = `
      <div class="dyw-between" style="padding:2px 4px 6px">
        <strong style="font-size:12.5px">收藏夹</strong>
        <button type="button" class="dyw-btn dyw-btn-sm" data-act="new-folder">+ 新建</button>
      </div>
      <button type="button" class="dyw-folder-item ${state.activeFolderId === DEFAULT_FAV_FOLDER_ID ? 'active' : ''}" data-folder="${DEFAULT_FAV_FOLDER_ID}">
        <span>全部收藏</span><span class="dyw-badge">${stats.total}</span>
      </button>
      <button type="button" class="dyw-folder-item ${state.activeFolderId === UNGROUPED_FAV_FOLDER_ID ? 'active' : ''}" data-folder="${UNGROUPED_FAV_FOLDER_ID}">
        <span>未归类作品</span><span class="dyw-badge">${stats.ungrouped}</span>
      </button>
      <div style="border-top:1px solid var(--dyw-border);margin:4px 0"></div>
      ${
        state.folders.length
          ? state.folders
              .map(
                (f) => `
                <div class="dyw-folder-row ${state.activeFolderId === f.id ? 'active' : ''}">
                  <button type="button" class="dyw-folder-item ${state.activeFolderId === f.id ? 'active' : ''}" data-folder="${escapeHTML(f.id)}">
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escapeHTML(f.title)}">${escapeHTML(f.title)}</span>
                    <span class="dyw-badge">${folderCounts.get(f.id) || f.totalCount || 0}</span>
                  </button>
                  ${
                    f.isSystem
                      ? ''
                      : `<div class="dyw-folder-actions">
                          <button type="button" class="dyw-folder-act-btn" data-rename-folder="${escapeHTML(f.id)}" title="重命名收藏夹">✎</button>
                          <button type="button" class="dyw-folder-act-btn danger" data-delete-folder="${escapeHTML(f.id)}" title="删除收藏夹">×</button>
                        </div>`
                  }
                </div>`,
              )
              .join('')
          : '<div class="dyw-muted" style="padding:8px">暂无自定义收藏夹，可点击「同步」或浏览收藏页自动捕获。</div>'
      }
    `;
  }

  function renderFilterOptions(stats, visibleCount) {
    const allOpt = statusEl.querySelector('option[value="all"]');
    const invOpt = statusEl.querySelector('option[value="invalid"]');
    if (allOpt) allOpt.textContent = `全部状态 (${visibleCount})`;
    if (invOpt) invOpt.textContent = `已失效快照 (${stats.invalid})`;
    statusEl.value = state.statusFilter;
    mediaEl.value = state.mediaType;
    sortEl.value = state.sortKey;
    syncLayoutButtons();
  }

  function renderActionDock() {
    if (state.selectedIds.size === 0) {
      dockWrapEl.innerHTML = '';
      return;
    }
    const inRealFolder = !isVirtualFavFolderId(state.activeFolderId);
    const hidden = state.selectedIds.size - lastVisibleItems.filter(it => state.selectedIds.has(it.awemeId)).length;
    dockWrapEl.innerHTML = `
      <div class="dyw-action-dock">
        <div class="dyw-row">
          <strong>已选 ${state.selectedIds.size} 条${hidden ? ' · 隐藏 ' + hidden : ''}</strong>
          ${hidden ? '<button type="button" class="dyw-btn dyw-btn-sm" data-act="visible-only">仅保留可见项</button>' : ''}
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="clear-sel">取消选择</button>
        </div>
        <div class="dyw-row">
          <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-batch="push-download">加入下载队列</button>
          ${inRealFolder ? '<button type="button" class="dyw-btn dyw-btn-sm" data-batch="move">移动到…</button>' : ''}
          <button type="button" class="dyw-btn dyw-btn-sm" data-batch="copy">${inRealFolder ? '复制到…' : '加入收藏夹…'}</button>
          ${inRealFolder ? '<button type="button" class="dyw-btn dyw-btn-sm" data-batch="remove">移出当前夹</button>' : ''}
          <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-batch="cancel_collect">取消收藏</button>
        </div>
      </div>
    `;
  }

  function syncSelectionDomInPlace() {
    const nodes = scrollWrapEl.querySelectorAll('[data-aweme-id]');
    for (const node of nodes) {
      const id = node.dataset.awemeId;
      const sel = state.selectedIds.has(id);
      node.classList.toggle('selected', sel);
      const checkBox = node.querySelector('.dyw-fav-check');
      if (checkBox) checkBox.textContent = sel ? '✓' : '';
      const inputCb = node.querySelector('input[type="checkbox"]');
      if (inputCb) inputCb.checked = sel;
    }
    renderActionDock();
  }

  function renderItemsList({ preserveScroll = true } = {}) {
    const prevTop = preserveScroll ? scrollWrapEl.scrollTop : 0;
    const visibleItems = getVisibleItems();
    lastVisibleItems = visibleItems;
    const stats = computeFavStats(state.items);
    renderFilterOptions(stats, visibleItems.length);

    if (visibleItems.length === 0) {
      scrollWrapEl.innerHTML = `
        <div class="dyw-card" style="text-align:center;padding:38px 20px">
          <div style="font-size:14px;font-weight:600;margin-bottom:6px">${state.items.length ? '当前筛选条件下无匹配作品' : '暂无收藏作品快照'}</div>
          <div class="dyw-muted" style="margin-bottom:14px">${
            state.items.length
              ? '可尝试清空关键词或切换筛选状态与收藏夹。'
              : '点击上方「同步收藏」，或前往抖音「我的 -> 收藏」页面浏览或使用「更多 → 采集本人收藏页」，工作台会自动无感捕获并建立本地防失效快照。'
          }</div>
          ${state.items.length ? '' : '<button type="button" class="dyw-btn dyw-btn-primary" data-act="goto-fav">前往抖音我的收藏页</button>'}
        </div>`;
    } else if (state.layout === 'grid') {
      scrollWrapEl.innerHTML = `
        <div class="dyw-fav-grid">
          ${visibleItems
            .map((it) => {
              const sel = state.selectedIds.has(it.awemeId);
              return `
                <article class="dyw-fav-card ${sel ? 'selected' : ''} ${it.status === 'invalid' ? 'invalid' : ''}" data-aweme-id="${escapeHTML(it.awemeId)}">
                  <div class="dyw-fav-thumb">
                    ${it.coverUrl ? `<img src="${escapeHTML(it.coverUrl)}" loading="lazy" referrerpolicy="no-referrer"/>` : ''}
                    <div class="dyw-fav-check">${sel ? '✓' : ''}</div>
                    <span class="dyw-badge" style="position:absolute;bottom:6px;right:6px;background:rgba(0,0,0,.72);color:#fff">${it.isPicture ? '图文' : formatDuration(it.durationMs || 0)}</span>
                    ${it.status === 'invalid' ? '<span class="dyw-badge dyw-badge-warn" style="position:absolute;top:6px;right:6px">已失效快照</span>' : ''}
                  </div>
                  <div class="dyw-fav-meta">
                    <div class="dyw-fav-desc" title="${escapeHTML(it.desc)}">${it.needsReview ? '［待核对］' : ''}${escapeHTML(it.desc || '无标题')}</div>
                    <div class="dyw-between dyw-muted" style="font-size:11px">
                      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">@${escapeHTML(it.author?.nickname || '未知')}</span>
                      <span>赞 ${formatCount(it.stats?.diggCount)}</span>
                    </div>
                    <div class="dyw-row" style="gap:4px">
                      ${(it.folderNames || []).slice(0, 2).map((fn) => `<span class="dyw-badge" style="font-size:10px">${escapeHTML(fn)}</span>`).join('')}
                      <a href="${escapeHTML(it.shareUrl)}" target="_blank" rel="noopener" class="dyw-muted" style="margin-left:auto;font-size:11px;text-decoration:none" data-stop-select="1">打开 ↗</a>
                    </div>
                  </div>
                </article>`;
            })
            .join('')}
        </div>`;
    } else {
      scrollWrapEl.innerHTML = `
        <div class="dyw-card" style="padding:0;overflow:hidden">
          ${visibleItems
            .map((it) => {
              const sel = state.selectedIds.has(it.awemeId);
              const safeTags = (it.tags || [])
                .slice(0, 3)
                .map((t) => `#${escapeHTML(t)}`)
                .join(' ');
              return `
                <div class="dyw-fav-list-row ${sel ? 'selected' : ''}" data-aweme-id="${escapeHTML(it.awemeId)}">
                  <input type="checkbox" ${sel ? 'checked' : ''} style="pointer-events:none"/>
                  <div style="width:62px;height:38px;border-radius:5px;overflow:hidden;background:#0b0d12">
                    ${it.coverUrl ? `<img src="${escapeHTML(it.coverUrl)}" style="width:100%;height:100%;object-fit:cover" loading="lazy" referrerpolicy="no-referrer"/>` : ''}
                  </div>
                  <div style="min-width:0">
                    <div style="font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${it.needsReview ? '［待核对］' : ''}${escapeHTML(it.desc || '无标题')}</div>
                    <div class="dyw-muted" style="font-size:11px">${it.status === 'invalid' ? '[已失效快照] ' : ''}${safeTags}</div>
                  </div>
                  <div class="dyw-muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">@${escapeHTML(it.author?.nickname || '-')}</div>
                  <div class="dyw-muted">赞 ${formatCount(it.stats?.diggCount)}</div>
                  <div class="dyw-muted">${it.createTime ? formatDate(it.createTime, 'YYYY-MM-DD') : '-'}</div>
                </div>`;
            })
            .join('')}
        </div>`;
    }

    if (preserveScroll) scrollWrapEl.scrollTop = prevTop;
    renderActionDock();
  }

  function renderAll({ preserveScroll = true } = {}) {
    const stats = computeFavStats(state.items);
    renderRail(stats);
    renderHeaderStatusOnly();
    renderItemsList({ preserveScroll });
  }

  function changedOwner() {
    if (owner === getFavOwner()) return false;
    owner = getFavOwner();
    favSession = null;
    state.selectedIds.clear();
    state.anchorId = null;
    state.activeFolderId = DEFAULT_FAV_FOLDER_ID;
    state.items = [];
    state.folders = [];
    renderAll({ preserveScroll: false });
    void loadFromSnapshot();
    showToast('登录身份变化，已切换收藏并清除选择，请重新同步', 'warn');
    return true;
  }

  async function loadFromSnapshot() {
    const sequence = ++loadSequence;
    const [meta, rawItems] = await Promise.all([favSnapshotStore.loadMeta(), favSnapshotStore.loadAllItems()]);
    if (disposed || sequence !== loadSequence || changedOwner()) return;
    state.folders = meta.folders || [];
    if (
      !isVirtualFavFolderId(state.activeFolderId) &&
      !state.folders.some((f) => String(f.id) === String(state.activeFolderId))
    ) {
      state.activeFolderId = DEFAULT_FAV_FOLDER_ID;
    }
    state.items = decorateFavItems(rawItems, state.folders);
    const ids = new Set(state.items.map(item => item.awemeId));
    state.selectedIds = new Set([...state.selectedIds].filter(id => ids.has(id)));
    renderAll({ preserveScroll: true });
  }

  async function syncRemoteFoldersAndCurrent() {
    const syncFolderId = isVirtualFavFolderId(state.activeFolderId) ? DEFAULT_FAV_FOLDER_ID : state.activeFolderId;
    state.loadingText = '正在同步收藏夹列表与当前内容...';
    renderHeaderStatusOnly();
    try {
      const folders = await fetchCollectFolders({ maxPages: 8 });
      if (folders.length) state.folders = folders;
      const res = await fetchCollectFolderVideos(syncFolderId, {
        maxPages: 25,
        onProgress: ({ page, fetched }) => {
          state.loadingText = `正在拉取第 ${page} 页，已获取 ${fetched} 条...`;
          renderHeaderStatusOnly();
        },
      });
      await loadFromSnapshot();
      showToast(
        res.completed ? `同步完成，获取 ${res.items.length} 条作品` : `仅同步 ${res.items.length} 条，分页不完整，已保留原有快照`,
        res.completed ? 'success' : 'warn',
        4500,
      );
    } catch (err) {
      await loadFromSnapshot();
      showToast(`接口同步受限（${err.message}），已保留本地记录。可前往本人收藏页使用「更多 → 采集本人收藏页」`, 'warn', 4500);
    } finally {
      state.loadingText = '';
      renderHeaderStatusOnly();
    }
  }

  async function runScrollAssistCapture() {
    if (!isOwnCollectionPage()) {
      showToast('请先打开抖音「我的 -> 收藏」页面再启动滚动辅助采集', 'warn', 4000);
      return;
    }
    const captureFolderId = DEFAULT_FAV_FOLDER_ID;
    const controller = createPauseController();
    onMinimize?.(true);

    const hudRoot = getWorkbenchRoot();
    const hud = document.createElement('div');
    hud.style.cssText =
      'position:fixed;right:20px;bottom:22px;z-index:2147483250;background:var(--dyw-bg-card);border:1px solid var(--dyw-accent);border-radius:12px;padding:12px 14px;box-shadow:0 12px 36px rgba(0,0,0,.52);min-width:290px;display:flex;flex-direction:column;gap:8px;color:var(--dyw-text);';
    hud.innerHTML = `
      <div class="dyw-between">
        <strong style="font-size:13px">页面滚动采集中...</strong>
        <span class="dyw-badge dyw-badge-cyan" data-hud="count">0 条</span>
      </div>
      <div class="dyw-muted" data-hud="detail">正在定位滚动容器并读取已加载作品...</div>
      <div class="dyw-row" style="justify-content:flex-end">
        <button type="button" class="dyw-btn dyw-btn-sm" data-hud="pause">暂停</button>
        <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-hud="stop">停止并返回工作台</button>
      </div>
    `;
    hudRoot.appendChild(hud);

    const countEl = hud.querySelector('[data-hud="count"]');
    const detailEl = hud.querySelector('[data-hud="detail"]');
    const pauseBtn = hud.querySelector('[data-hud="pause"]');
    const stopBtn = hud.querySelector('[data-hud="stop"]');

    pauseBtn.addEventListener('click', () => {
      if (controller.isPaused()) {
        controller.resume();
        pauseBtn.textContent = '暂停';
      } else {
        controller.pause();
        pauseBtn.textContent = '继续';
        detailEl.textContent = '已暂停滚动，可手动滚动页面或点击继续';
      }
    });
    stopBtn.addEventListener('click', () => {
      controller.cancel();
    });

    try {
      const res = await autoScrollCollectPage({
        maxRounds: 120,
        folderId: captureFolderId,
        controller,
        onProgress: ({ round, maxRounds, captured, domCount, netCount }) => {
          countEl.textContent = `${captured} 条`;
          detailEl.textContent = `第 ${round}/${maxRounds} 轮 · 页面识别 ${domCount} · 接口捕获 ${netCount}`;
        },
      });
      await loadFromSnapshot();
      showToast(`滚动采集完成，本次共捕获 ${res.captured} 条作品`, res.captured ? 'success' : 'warn', 4000);
    } catch (err) {
      await loadFromSnapshot();
      if (err?.message === 'TASK_CANCELLED') {
        showToast('已手动停止采集并保存已捕获作品', 'info');
      } else {
        showToast(`采集失败: ${err.message}`, 'error');
      }
    } finally {
      hud.remove();
      onMinimize?.(false);
      state.loadingText = '';
      renderHeaderStatusOnly();
    }
  }

  function openDedupAndStatsModal() {
    const stats = computeFavStats(state.items);
    const { multiFolder, similarCopies } = findDuplicateVideos(state.items, state.folders);
    const wrap = document.createElement('div');
    wrap.className = 'dyw-stack';
    wrap.innerHTML = `
      <div class="dyw-grid-3">
        <div class="dyw-card"><div class="dyw-muted">总收藏快照</div><div style="font-size:20px;font-weight:700">${stats.total}</div></div>
        <div class="dyw-card"><div class="dyw-muted">正常 / 已失效保留</div><div style="font-size:20px;font-weight:700">${stats.valid} / <span style="color:var(--dyw-warn)">${stats.invalid}</span></div></div>
        <div class="dyw-card"><div class="dyw-muted">跨夹重复 / 疑似相似</div><div style="font-size:20px;font-weight:700">${multiFolder.length} / ${similarCopies.length}</div></div>
      </div>
      <div class="dyw-card">
        <div class="dyw-card-title">高频话题 TOP 10</div>
        <div class="dyw-row">
          ${stats.topTags.slice(0, 10).map((t) => `<span class="dyw-badge dyw-badge-cyan">#${escapeHTML(t.name)} (${t.count})</span>`).join('') || '<span class="dyw-muted">暂无话题数据</span>'}
        </div>
      </div>
      <div class="dyw-card">
        <div class="dyw-card-title">跨收藏夹重复作品 (${multiFolder.length})</div>
        ${
          multiFolder.length
            ? `<table class="dyw-table"><thead><tr><th>作品</th><th>作者</th><th>所在收藏夹</th></tr></thead><tbody>
              ${multiFolder
                .slice(0, 40)
                .map(
                  (d) => `<tr><td>${escapeHTML((d.desc || d.awemeId).slice(0, 40))}</td><td>${escapeHTML(d.author)}</td><td>${d.folders.map((f) => `<span class="dyw-badge">${escapeHTML(f)}</span>`).join(' ')}</td></tr>`,
                )
                .join('')}
              </tbody></table>`
            : '<div class="dyw-muted">未发现跨夹重复作品。</div>'
        }
      </div>
    `;
    openModal({ title: '收藏统计与跨夹去重分析', content: wrap, width: 720 });
  }

  function openSnapshotTransferModal() {
    const transferOwner = owner;
    const wrap = document.createElement('div');
    wrap.className = 'dyw-stack';
    wrap.innerHTML = `
      <div class="dyw-card">
        <div class="dyw-card-title">导出收藏数据（当前总计 ${state.items.length} 条 · 当前筛选 ${getVisibleItems().length} 条）</div>
        <div class="dyw-row">
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="exp-json">导出全部 JSON（含快照）</button>
          <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="exp-csv-all">导出全部 CSV</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="exp-legacy">导出旧版未归属快照</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="exp-csv">导出当前筛选 CSV</button>
        </div>
      </div>
      <div class="dyw-card">
        <div class="dyw-card-title">导入快照 JSON</div>
        <div class="dyw-dropzone" data-role="snap-drop">点击或拖入此前导出的抖音收藏快照 JSON 文件</div>
      </div>
    `;
    const drop = wrap.querySelector('[data-role="snap-drop"]');
    bindJsonDropInput(drop, async (text) => {
      try {
        const parsed = safeJsonParse(text, null);
        if (changedOwner() || transferOwner !== owner) throw new Error('账号已变化，请重新打开导入窗口');
        const res = await favSnapshotStore.importSnapshot(parsed);
        showToast(`已恢复快照：${res.folders} 个收藏夹，${res.items} 条作品`, 'success');
        await loadFromSnapshot();
        dlg.close();
      } catch (err) {
        showToast(`导入失败: ${err.message}`, 'error');
      }
    });
    wrap.addEventListener('click', async (ev) => {
      const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
      if (changedOwner()) return;
      if (act === 'exp-json' || act === 'exp-legacy') {
        const snap = await (act === 'exp-legacy' ? favSnapshotStore.exportLegacy() : favSnapshotStore.exportSnapshot());
        if (!snap.items.length && !snap.folders.length) return showToast('没有可导出的快照', 'info');
        downloadTextFile(JSON.stringify(snap, null, 2), `douyin-favorites-snapshot-${Date.now()}.json`, 'application/json;charset=utf-8');
        showToast(`已导出 JSON 快照（${snap.items.length} 条）`, 'success');
      } else if (act === 'exp-csv-all') {
        const csv = buildFavExportCSV(state.items, state.folders);
        downloadTextFile(csv, `douyin-favorites-all-${Date.now()}.csv`, 'text/csv;charset=utf-8');
        showToast(`已导出全部收藏 CSV（${state.items.length} 条）`, 'success');
      } else if (act === 'exp-csv') {
        const vis = getVisibleItems();
        const csv = buildFavExportCSV(vis, state.folders);
        downloadTextFile(csv, `douyin-favorites-${Date.now()}.csv`, 'text/csv;charset=utf-8');
        showToast(`已导出当前筛选 CSV（${vis.length} 条）`, 'success');
      }
    });
    const dlg = openModal({ title: '收藏快照导入 / 导出', content: wrap, width: 520 });
  }

  async function runBatchAction(action) {
    const actionOwner = owner;
    const ids = [...state.selectedIds];
    if (!ids.length) return;

    if (action === 'push-download') {
      const selectedItems = state.items.filter((it) => state.selectedIds.has(it.awemeId));
      const added = batchDownloadQueue.addItems(selectedItems, { select: true });
      showToast(`已将 ${added} 个作品加入批量下载队列`, 'success');
      onNavigate?.('download', { tab: 'queue' });
      return;
    }

    if (!owner) return showToast('无法确认登录账号，已暂停写入。请登录后刷新并同步收藏', 'warn');
    const hidden = ids.length - lastVisibleItems.filter(it => state.selectedIds.has(it.awemeId)).length;
    let toFolderId = null;
    if (action === 'move' || action === 'copy') {
      const targets = state.folders.filter(f => String(f.id) !== String(state.activeFolderId));
      if (!targets.length) {
        showToast('暂无目标收藏夹，请先同步或新建收藏夹', 'warn');
        return;
      }
      const chosen = await new Promise((resolve) => {
        const sel = document.createElement('select');
        sel.className = 'dyw-select';
        sel.style.width = '100%';
        sel.innerHTML = targets
          .map((f) => `<option value="${escapeHTML(f.id)}">${escapeHTML(f.title)} (${f.totalCount || 0})</option>`)
          .join('');
        const foot = document.createElement('div');
        foot.className = 'dyw-row';
        const cBtn = document.createElement('button');
        cBtn.type = 'button';
        cBtn.className = 'dyw-btn';
        cBtn.textContent = '取消';
        const oBtn = document.createElement('button');
        oBtn.type = 'button';
        oBtn.className = 'dyw-btn dyw-btn-primary';
        oBtn.textContent = action === 'move' ? '确认移动' : getRealFolderIdOrNull() ? '确认复制' : '确认加入';
        foot.append(cBtn, oBtn);
        let done = false;
        const finish = (v) => {
          if (done) return;
          done = true;
          dlg.close();
          resolve(v);
        };
        const dlg = openModal({
          title: `${action === 'move' ? '移动' : getRealFolderIdOrNull() ? '复制' : '加入收藏夹'} · ${ids.length} 条（隐藏 ${hidden} 条）`,
          width: 420,
          content: sel,
          footer: foot,
          onClose: () => finish(null),
        });
        cBtn.addEventListener('click', () => finish(null));
        oBtn.addEventListener('click', () => finish(sel.value));
      });
      if (!chosen) return;
      toFolderId = chosen;
    }

    const source = state.folders.find(f => String(f.id) === state.activeFolderId)?.title || '全部收藏';
    if (action === 'remove' && !await confirmDialog({
      title: '移出当前收藏夹', message: `从「${source}」移出 ${ids.length} 条，其中隐藏 ${hidden} 条。作品仍在全部收藏中。`,
      confirmText: '确认移出', danger: true,
    })) return;
    if (action === 'cancel_collect') {
      const ok = await confirmDialog({
        title: '确认取消收藏',
        message: `确定要取消收藏选中的 ${ids.length} 条作品吗？其中隐藏 ${hidden} 条，操作将同步到抖音账号。`,
        confirmText: '确认取消收藏',
        danger: true,
      });
      if (!ok) return;
    }

    if (changedOwner() || actionOwner !== owner || state.loadingText) return;
    state.loadingText = `正在批量执行 (${ids.length} 条)...`;
    renderHeaderStatusOnly();
    try {
      const res = await batchOperateFavorites({
        action,
        awemeIds: ids,
        fromFolderId: getRealFolderIdOrNull(),
        toFolderId,
        onProgress: ({ done, total }) => {
          state.loadingText = `批量处理进度：${done}/${total}`;
          renderHeaderStatusOnly();
        },
      });
      state.selectedIds = new Set(res.failures.map(f => f.awemeId));
      await loadFromSnapshot();
      showToast(`批量操作完成：成功 ${res.succeeded}/${res.total}，失败 ${res.failures.length}${res.failures.length ? ' · ' + res.failures[0].reason : ''}`, res.failures.length ? 'warn' : 'success');
    } catch (err) {
      showToast(`操作失败: ${err.message}`, 'error');
    } finally {
      state.loadingText = '';
      renderHeaderStatusOnly();
    }
  }

  // Persistent input/select bindings (never torn down during list updates -> IME & scroll stay intact)
  const triggerSearchRender = debounce(() => {
    renderItemsList({ preserveScroll: false });
  }, 120);

  searchEl.addEventListener('compositionstart', () => {
    isComposingSearch = true;
  });
  searchEl.addEventListener('compositionend', (e) => {
    isComposingSearch = false;
    state.keyword = e.target.value;
    triggerSearchRender();
  });
  searchEl.addEventListener('input', (e) => {
    state.keyword = e.target.value;
    if (!isComposingSearch) triggerSearchRender();
  });

  statusEl.addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    if (tabs.getActive() === 'invalid' && state.statusFilter !== 'invalid') tabs.setActive('list', {silent:true});
    renderItemsList({ preserveScroll: false });
  });
  mediaEl.addEventListener('change', (e) => {
    state.mediaType = e.target.value;
    renderItemsList({ preserveScroll: false });
  });
  sortEl.addEventListener('change', (e) => {
    state.sortKey = e.target.value;
    uiPrefsStore.set('favSort', state.sortKey);
    renderItemsList({ preserveScroll: false });
  });

  // Single delegated click listener on root
  root.addEventListener('click', async (ev) => {
    if (changedOwner() || ev.target?.closest?.('[data-stop-select]')) return;

    const actionOwner = owner;
    const renameId = ev.target?.closest?.('[data-rename-folder]')?.dataset?.renameFolder;
    if (renameId) {
      const folder = state.folders.find((f) => String(f.id) === String(renameId));
      const newName = await promptDialog({
        title: '重命名收藏夹',
        label: `请输入「${folder?.title || ''}」的新名称：`,
        defaultValue: folder?.title || '',
        placeholder: '输入收藏夹名称',
        confirmText: '保存名称',
      });
      if (newName && newName.trim() && newName.trim() !== folder?.title) {
        try {
          if (changedOwner() || actionOwner !== owner) return;
          await renameCollectFolder(renameId, newName.trim());
          await loadFromSnapshot();
          showToast(`已重命名为「${newName.trim()}」`, 'success');
        } catch (err) {
          showToast(`重命名失败: ${err.message}`, 'error');
        }
      }
      return;
    }

    const deleteId = ev.target?.closest?.('[data-delete-folder]')?.dataset?.deleteFolder;
    if (deleteId) {
      const folder = state.folders.find((f) => String(f.id) === String(deleteId));
      const ok = await confirmDialog({
        title: '确认删除收藏夹',
        message: `确定要删除收藏夹「${folder?.title || deleteId}」吗？夹内作品仍保留在「全部收藏」中。`,
        confirmText: '确认删除',
        danger: true,
      });
      if (ok) {
        try {
          if (changedOwner() || actionOwner !== owner) return;
          await deleteCollectFolder(deleteId);
          if (state.activeFolderId === deleteId) state.activeFolderId = DEFAULT_FAV_FOLDER_ID;
          state.selectedIds.clear();
          await loadFromSnapshot();
          showToast(`已删除收藏夹「${folder?.title || deleteId}」`, 'success');
        } catch (err) {
          showToast(`删除失败: ${err.message}`, 'error');
        }
      }
      return;
    }

    const folderBtn = ev.target?.closest?.('[data-folder]');
    if (folderBtn) {
      state.activeFolderId = folderBtn.dataset.folder;
      state.selectedIds.clear();
      state.anchorId = null;
      renderAll({ preserveScroll: false });
      return;
    }

    const card = ev.target?.closest?.('[data-aweme-id]');
    if (card) {
      const id = card.dataset.awemeId;
      const orderedIds = lastVisibleItems.map((it) => it.awemeId);
      const nextChecked = !state.selectedIds.has(id);
      if (ev.shiftKey && state.anchorId) {
        state.selectedIds = computeRangeSelection(orderedIds, state.anchorId, id, nextChecked, state.selectedIds);
        state.anchorId = id;
      } else {
        if (nextChecked) state.selectedIds.add(id);
        else state.selectedIds.delete(id);
        state.anchorId = id;
      }
      syncSelectionDomInPlace();
      return;
    }

    const batchAct = ev.target?.closest?.('[data-batch]')?.dataset?.batch;
    if (batchAct) {
      await runBatchAction(batchAct);
      return;
    }

    const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
    if (!act) return;

    if (act === 'sync') {
      await syncRemoteFoldersAndCurrent();
    } else if (act === 'scroll-capture') {
      await runScrollAssistCapture();
    } else if (act === 'new-folder') {
      const name = await promptDialog({
        title: '新建收藏夹',
        label: '请输入新收藏夹名称（2-20 字）：',
        placeholder: '例如：摄影教程 / 美食探店',
        confirmText: '创建',
      });
      if (name && name.trim()) {
        try {
          if (changedOwner() || actionOwner !== owner) return;
          await createCollectFolder(name.trim());
          await loadFromSnapshot();
          showToast(`收藏夹「${name.trim()}」已创建`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    } else if (act === 'ai-group') {
      const targetItems = state.selectedIds.size
        ? state.items.filter((i) => state.selectedIds.has(i.awemeId))
        : lastVisibleItems;
      if (!targetItems.length) return showToast('当前列表没有可整理的作品', 'warn');
      openAiGroupingModal({
        items: targetItems,
        allItems: state.items,
        folders: state.folders,
        currentFolderId: getRealFolderIdOrNull(),
        onApplied: () => loadFromSnapshot(),
      });
    } else if (act === 'auto-rule') {
      const targetItems = state.selectedIds.size
        ? state.items.filter((i) => state.selectedIds.has(i.awemeId))
        : lastVisibleItems;
      if (!targetItems.length) return showToast('当前列表没有可分类的作品', 'warn');
      openAutoRuleClassifierModal({
        items: targetItems,
        folders: state.folders,
        currentFolderId: getRealFolderIdOrNull(),
        onApplied: () => loadFromSnapshot(),
      });
    } else if (act === 'dedup') {
      openDedupAndStatsModal();
    } else if (act === 'transfer') {
      openSnapshotTransferModal();
    } else if (act === 'select-all') {
      for (const it of lastVisibleItems) state.selectedIds.add(it.awemeId);
      syncSelectionDomInPlace();
    } else if (act === 'invert-select') {
      for (const it of lastVisibleItems) {
        if (state.selectedIds.has(it.awemeId)) state.selectedIds.delete(it.awemeId);
        else state.selectedIds.add(it.awemeId);
      }
      syncSelectionDomInPlace();
    } else if (act === 'visible-only') {
      state.selectedIds = new Set(lastVisibleItems.map(it => it.awemeId).filter(id => state.selectedIds.has(id)));
      syncSelectionDomInPlace();
    } else if (act === 'clear-sel') {
      state.selectedIds.clear();
      syncSelectionDomInPlace();
    } else if (act === 'goto-fav') {
      window.open('https://www.douyin.com/user/self?showTab=favorite_collection', '_blank', 'noopener');
    }
  });

  for (const btn of root.querySelectorAll('[data-layout-btn]')) {
    btn.addEventListener('click', () => {
      state.layout = btn.dataset.layoutBtn;
      uiPrefsStore.set('favLayout', state.layout);
      syncLayoutButtons();
      renderItemsList({ preserveScroll: false });
    });
  }

  const unsubFolders = favApiEvents.on('folders-captured', () => loadFromSnapshot());
  const unsubItems = favApiEvents.on('items-captured', () => loadFromSnapshot());
  const ownerTimer = setInterval(changedOwner, 1500);
  const initialTop = favSession?.top || 0;
  void loadFromSnapshot().then(() => { if (!disposed) scrollWrapEl.scrollTop = initialTop; });

  return {
    cleanup() {
      disposed = true;
      clearInterval(ownerTimer);
      const { keyword, activeFolderId, mediaType, statusFilter } = state;
      favSession = { owner, top: scrollWrapEl.scrollTop, tab: tabs.getActive(),
        filters: { keyword, activeFolderId, mediaType, statusFilter, selectedIds: new Set(state.selectedIds) } };
      unsubFolders();
      unsubItems();
    },
    focusSearch() {
      searchEl.focus();
      searchEl.select();
      return true;
    },
    selectAll() {
      if (!lastVisibleItems.length) return false;
      for (const it of lastVisibleItems) state.selectedIds.add(it.awemeId);
      syncSelectionDomInPlace();
      return true;
    },
    clearSelection() {
      if (!state.selectedIds.size) return false;
      state.selectedIds.clear();
      syncSelectionDomInPlace();
      return true;
    },
  };
}

  // ===== src/ui/views/batch-download-view.js =====
function buildTemplatePreview(template, maxLength = 80) {
  const sample = {
    nickname: '示例作者',
    uid: '123456789',
    short_id: 'dy_demo',
    id: '7350123456789012345',
    aweme_id: '7350123456789012345',
    tags: '#Vlog #日常',
    desc: '周末城市漫步记录',
    create_time: '2026-06-01_18-30-00',
    create_date_YYYYMMDD: '20260601',
    now_YYYYMMDD: formatDate(Date.now(), 'YYYYMMDD'),
  };
  const rendered = renderTemplateString(template, sample, 'douyin_video');
  return `${normalizeFilename(rendered, { maxLength: Number(maxLength) || 80 })}.mp4`;
}
function renderBatchDownloadView(container, ctx = {}) {
  let subTab = ctx?.tab || 'queue'; // 'queue' | 'config' | 'history'
  let search = '';
  let isComposing = false;
  let concurrency = batchDownloadQueue.concurrency || 2;
  let downloadType = batchDownloadQueue.downloadType || 'content';

  const root = document.createElement('div');
  root.className = 'dyw-stack';
  container.innerHTML = '';
  container.appendChild(root);

  let queueRefs = null;
  let tabQueueBtn = null;
  let headerSeg = null;
  let searchInputEl = null;

  function syncTopbarChrome() {
    const state = batchDownloadQueue.getSnapshot(downloadType);
    const historyCount = downloadHistoryStore.getAll().length;
    if (!headerSeg) {
      headerSeg = createSegmentedTabs({
        active: subTab,
        options: [
          { value: 'current', label: '当前作品' },
          { value: 'queue', label: `批量队列 (${state.items.length})` },
          { value: 'history', label: `下载记录 (${historyCount})` },
          { value: 'config', label: '下载设置' },
        ],
        onChange: (val) => {
          subTab = val;
          render();
        },
      });
      tabQueueBtn = headerSeg.querySelector('[data-subtab=queue]');
    } else {
      headerSeg.setActive?.(subTab);
      const btns = headerSeg.querySelectorAll('button');
      if (btns[1]) btns[1].textContent = `批量队列 (${state.items.length})`;
      if (btns[2]) btns[2].textContent = `下载记录 (${historyCount})`;
    }
    ctx.setHeaderTabs?.(headerSeg);
    if (ctx?.setHeaderActions) {
      const quickBtn = document.createElement('button');
      quickBtn.type = 'button';
      quickBtn.className = 'dyw-btn dyw-btn-primary dyw-btn-sm';
      quickBtn.textContent = '一键下载当前作品';
      quickBtn.addEventListener('click', () => triggerQuickDownloadCurrent());
      ctx.setHeaderActions(subTab === 'current' ? quickBtn : null);
    }
  }

  function updateHeaderStatus() {
    if (!ctx?.setHeaderStatus) return;
    const state = batchDownloadQueue.getSnapshot(downloadType);
    if (subTab === 'queue') {
      const statusText = state.running
        ? (state.paused ? '已暂停' : `下载中 ${state.counts.doneInRun}/${state.counts.totalInRun}`)
        : `队列 ${state.items.length} · 已选 ${state.counts.selected}`;
      ctx.setHeaderStatus(statusText);
    } else if (subTab === 'history') {
      ctx.setHeaderStatus(`已记录 ${downloadHistoryStore.getAll().length} 条`);
    } else {
      ctx.setHeaderStatus('');
    }
  }

  function renderQueueDynamic() {
    if (!queueRefs) return;
    const state = batchDownloadQueue.getSnapshot(downloadType);
    if (tabQueueBtn) tabQueueBtn.textContent = `批量队列 (${state.items.length})`;
    updateHeaderStatus();

    const doneSet = downloadType === 'cover' ? state.coverDownloadedIds : state.downloadedIds;
    const doneCount = downloadType === 'cover' ? state.counts.coverDownloaded : state.counts.downloaded;
    const filteredItems = state.items.filter((it) => {
      if (!search.trim()) return true;
      const kw = search.toLowerCase();
      return (
        String(it.desc || '').toLowerCase().includes(kw) ||
        String(it.author?.nickname || '').toLowerCase().includes(kw) ||
        String(it.awemeId || '').includes(kw)
      );
    });

    const pct = state.running && state.counts.totalInRun > 0
      ? Math.min(100, Math.round((state.counts.doneInRun / state.counts.totalInRun) * 100))
      : state.counts.total > 0
        ? Math.min(100, Math.round((doneCount / state.counts.total) * 100))
        : 0;

    queueRefs.controls.innerHTML = `
      <div class="dyw-between" style="margin-bottom:10px">
        <div class="dyw-row">
          <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="scan-profile">扫描当前主页作品</button>
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="start" ${state.running || !state.counts.pending ? 'disabled' : ''}>开始下载 (${state.counts.pending})</button>
          ${
            state.running
              ? `<button type="button" class="dyw-btn dyw-btn-sm" data-act="toggle-pause">${state.paused ? '继续' : '暂停'}</button>
                 <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-act="stop">停止</button>`
              : ''
          }
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="retry-failed" ${state.counts.failed && !state.running ? '' : 'disabled'}>重试失败 (${state.counts.failed})</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="clear" ${state.running ? 'disabled' : ''}>清空队列</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="reset-progress" title="清除当前主页的已下载与失败记录">重置进度</button>
        </div>
        <div class="dyw-row">
          <label class="dyw-muted">类型
            <select class="dyw-select" data-role="dl-type" ${state.running ? 'disabled' : ''}>
              <option value="content" ${downloadType === 'content' ? 'selected' : ''}>视频/图集</option>
              <option value="cover" ${downloadType === 'cover' ? 'selected' : ''}>仅封面</option>
            </select>
          </label>
          <label class="dyw-muted">并发数
            <select class="dyw-select" data-role="concurrency">
              ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${concurrency === n ? 'selected' : ''}>${n}</option>`).join('')}
            </select>
          </label>
        </div>
      </div>

      <div class="dyw-progress-bar"><div class="dyw-progress-fill" style="width:${pct}%"></div></div>
      <div class="dyw-between dyw-muted" style="margin-top:6px;font-size:11.5px">
        <span>总计 ${state.counts.total} · 已选 ${state.counts.selected} · 已处理(${downloadType === 'cover' ? '封面' : '内容'}) ${doneCount} · 失败 ${state.counts.failed}</span>
        <span>${pct}%</span>
      </div>
      ${
        state.items.length
          ? `<div class="dyw-matrix" style="margin-top:8px">
              ${state.items
                .map((it) => {
                  const rawSt = state.itemStatuses[it.awemeId] || (doneSet.has(it.awemeId) ? 'success' : state.failedItems[it.awemeId] ? 'failed' : 'pending');
                  const cls = rawSt === 'running' ? 'downloading' : rawSt === 'success' ? 'done' : rawSt;
                  return `<span class="dyw-matrix-cell ${cls}" title="${escapeHTML(it.desc || it.awemeId)}"></span>`;
                })
                .join('')}
            </div>`
          : ''
      }
    `;

    queueRefs.controls.querySelector('[data-role="concurrency"]')?.addEventListener('change', (e) => {
      concurrency = Number(e.target.value) || 2;
    });
    queueRefs.controls.querySelector('[data-role="dl-type"]')?.addEventListener('change', (e) => {
      downloadType = e.target.value;
      renderQueueDynamic();
    });

    queueRefs.tableWrap.innerHTML = filteredItems.length
      ? `<div style="max-height:300px;overflow:auto">
          <table class="dyw-table">
            <thead><tr><th style="width:28px"></th><th>作品标题</th><th>作者</th><th>类型</th><th>状态</th><th style="width:86px">操作</th></tr></thead>
            <tbody>
              ${filteredItems
                .map((it) => {
                  const checked = state.selectedIds.has(it.awemeId);
                  const st = state.itemStatuses[it.awemeId] || (doneSet.has(it.awemeId) ? 'success' : state.failedItems[it.awemeId] ? 'failed' : 'pending');
                  const badgeMap = {
                    pending: '<span class="dyw-badge">待下载</span>',
                    running: '<span class="dyw-badge dyw-badge-cyan">下载中</span>',
                    success: '<span class="dyw-badge dyw-badge-success">已提交</span>',
                    failed: `<span class="dyw-badge dyw-badge-danger" title="${escapeHTML(state.failedItems[it.awemeId]?.message || '')}">失败</span>`,
                  };
                  const itemUrl = `https://www.douyin.com/${it.isPicture ? 'note' : 'video'}/${encodeURIComponent(it.awemeId)}`;
                  return `
                    <tr>
                      <td><input type="checkbox" data-toggle-id="${escapeHTML(it.awemeId)}" ${checked ? 'checked' : ''}/></td>
                      <td>${escapeHTML((it.desc || it.awemeId).slice(0, 48))}</td>
                      <td class="dyw-muted">${escapeHTML(it.author?.nickname || '-')}</td>
                      <td>${it.isPicture ? '图文' : '视频'}</td>
                      <td>${badgeMap[st] || st}</td>
                      <td><button type="button" class="dyw-btn dyw-btn-ghost dyw-btn-sm" data-copy-url="${escapeHTML(itemUrl)}">复制链接</button></td>
                    </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`
      : state.items.length ? '<div class="dyw-muted" style="padding:18px;text-align:center">未匹配到作品，请清空搜索词查看全部队列。</div>'
      : '<div class="dyw-muted" style="padding:18px;text-align:center">队列为空。可在作者主页点击「扫描当前主页作品」，或从「收藏管理」勾选作品推送至此队列。</div>';

    queueRefs.logsWrap.innerHTML = state.logs.length
      ? `<div class="dyw-card">
          <div class="dyw-card-title">任务日志</div>
          <div style="max-height:110px;overflow:auto;font-family:monospace;font-size:11px;color:var(--dyw-text-muted)">
            ${state.logs.slice(-25).reverse().map((l) => `<div>[${formatDate(l.time, 'HH:mm:ss')}] ${escapeHTML(l.message)}</div>`).join('')}
          </div>
        </div>`
      : '';
  }

  function render() {
    const s = settingsStore.getAll();
    const state = batchDownloadQueue.getSnapshot(downloadType);
    queueRefs = null;
    searchInputEl = null;
    root.innerHTML = '';

    syncTopbarChrome();
    updateHeaderStatus();

    if (!ctx?.setHeaderTabs && headerSeg) root.appendChild(headerSeg);
    if (subTab === 'current') {
      const media = getCurrentActiveMedia();
      const panel = document.createElement('div');
      panel.className = 'dyw-card dyw-stack';
      panel.innerHTML = `<strong>${escapeHTML(media?.desc || media?.awemeId || '尚未识别到作品')}</strong>
        <span class="dyw-muted">${media ? escapeHTML(media.author?.nickname || '') : '请在本页打开视频或图集，再刷新作品。'}</span>
        <div class="dyw-row"><button class="dyw-btn" data-refresh>刷新作品</button>
        <button class="dyw-btn" data-detail ${media ? '' : 'disabled'}>作品详情与更多下载</button></div>`;
      panel.querySelector('[data-refresh]').onclick = render;
      panel.querySelector('[data-detail]').onclick = () => openMediaDetailModal(getCurrentActiveMedia());
      root.append(panel);
      return;
    }

    if (subTab === 'queue') {
      const panel = document.createElement('div');
      panel.className = 'dyw-stack';

      const controlsCard = document.createElement('div');
      controlsCard.className = 'dyw-card';

      const listCard = document.createElement('div');
      listCard.className = 'dyw-card';
      listCard.innerHTML = `
        <div class="dyw-between" style="margin-bottom:8px">
          <input type="search" class="dyw-input" style="width:280px" data-role="q-search" value="${escapeHTML(search)}" placeholder="搜索队列中的作品标题/作者/ID..."/>
          <div class="dyw-row">
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="sel-all">全选当前筛选</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="sel-none">取消全选</button>
          </div>
        </div>
        <div data-role="table-wrap"></div>
      `;

      const logsWrap = document.createElement('div');
      panel.append(controlsCard, listCard, logsWrap);
      root.appendChild(panel);

      queueRefs = {
        controls: controlsCard,
        tableWrap: listCard.querySelector('[data-role="table-wrap"]'),
        logsWrap,
      };

      searchInputEl = listCard.querySelector('[data-role="q-search"]');
      searchInputEl.addEventListener('compositionstart', () => {
        isComposing = true;
      });
      searchInputEl.addEventListener('compositionend', (e) => {
        isComposing = false;
        search = e.target.value;
        renderQueueDynamic();
      });
      searchInputEl.addEventListener('input', (e) => {
        search = e.target.value;
        if (!isComposing) renderQueueDynamic();
      });

      panel.addEventListener('change', (ev) => {
        const id = ev.target?.dataset?.toggleId;
        if (id) batchDownloadQueue.setSelected(id, ev.target.checked);
      });
      panel.addEventListener('click', async (ev) => {
        const copyUrl = ev.target?.closest?.('[data-copy-url]')?.dataset?.copyUrl;
        if (copyUrl) {
          const ok = await copyToClipboard(copyUrl);
          showToast(ok ? '已复制作品链接' : '复制失败，请手动复制', ok ? 'success' : 'error', 1800);
          return;
        }
        const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
        if (!act) return;
        const curState = batchDownloadQueue.getSnapshot(downloadType);
        const curFiltered = curState.items.filter((it) => {
          if (!search.trim()) return true;
          const kw = search.toLowerCase();
          return (
            String(it.desc || '').toLowerCase().includes(kw) ||
            String(it.author?.nickname || '').toLowerCase().includes(kw) ||
            String(it.awemeId || '').includes(kw)
          );
        });
        if ((act === 'start' || act === 'retry-failed') && search.trim()) {
          const retry = act === 'retry-failed';
          const done = downloadType === 'cover' ? curState.coverDownloadedIds : curState.downloadedIds;
          const visible = curFiltered.filter(({ awemeId: id }) => retry ? curState.failedItems[id] :
            curState.selectedIds.has(id) && (!done.has(id) || curState.failedItems[id])).length;
          const total = retry ? curState.counts.failed : curState.counts.pending;
          if (total > visible && !await confirmDialog({ title: '确认下载范围',
            message: `即将处理 ${total} 条，其中 ${total - visible} 条被搜索条件隐藏。继续下载全部任务？` })) return;
        }
        if (act === 'scan-profile') {
          const added = batchDownloadQueue.scanCurrentPage();
          showToast(added ? `已扫描并加入 ${added} 个作品` : '未在当前页扫描到新作品，请先向下滚动主页加载更多卡片', added ? 'success' : 'warn');
        } else if (act === 'start') {
          batchDownloadQueue.start({ downloadType, concurrency }).catch((err) => showToast(err.message, 'error'));
        } else if (act === 'toggle-pause') {
          if (curState.paused) batchDownloadQueue.resume();
          else batchDownloadQueue.pause();
        } else if (act === 'stop') {
          batchDownloadQueue.stop();
        } else if (act === 'retry-failed') {
          batchDownloadQueue.start({ downloadType, concurrency, onlyFailed: true }).catch((err) => showToast(err.message, 'error'));
        } else if (act === 'clear') {
          if (curState.items.length && await confirmDialog({ title: '清空队列', message: '移除所有队列作品？保留历史及已处理标记。' })) batchDownloadQueue.clearQueue();
        } else if (act === 'reset-progress') {
          const ok = await confirmDialog({
            title: '重置批量下载进度',
            message: '确定清除当前页面持久化的「已下载」与「失败」状态记录吗？（不会删除已保存到本地的文件）',
            confirmText: '确认重置',
            danger: true,
          });
          if (ok) {
            await batchDownloadQueue.resetProgress();
            showToast('批量下载进度已重置', 'info');
          }
        } else if (act === 'sel-all') {
          batchDownloadQueue.selectMany(curFiltered.map((i) => i.awemeId), true);
        } else if (act === 'sel-none') {
          batchDownloadQueue.selectMany(curFiltered.map((i) => i.awemeId), false);
        }
      });

      renderQueueDynamic();
    } else if (subTab === 'config') {
      const cfg = document.createElement('div');
      cfg.className = 'dyw-stack';
      const initialPreview = buildTemplatePreview(s.filenameTemplate, s.filenameMaxLength);
      cfg.innerHTML = `
        <div class="dyw-card dyw-grid-2">
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">视频清晰度选择策略</span>
            <select class="dyw-select" data-key="downloadVideoMode">
              ${[
                ['max', '最高画质（默认）'],
                ['default', '默认播放流'],
                ['4K', '优先 4K (2160P)'],
                ['2K', '优先 2K (1440P)'],
                ['1080P', '优先 1080P'],
                ['720P', '优先 720P'],
                ['max_file', '最大文件体积'],
                ['min_file', '最小文件体积'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.downloadVideoMode === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">视频编码偏好</span>
            <select class="dyw-select" data-key="videoDownloadCodec">
              ${[
                ['default', '不限制'],
                ['h264_prefer', '优先 H.264（兼容性最好）'],
                ['h265_prefer', '优先 H.265 / HEVC（体积更小）'],
                ['h264', '仅 H.264'],
                ['h265', '仅 H.265'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.videoDownloadCodec === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">图片格式转换（浏览器下载时生效）</span>
            <select class="dyw-select" data-key="imageConvertCodec">
              ${[
                ['default', '保持原格式'],
                ['jpg', '转为 JPG'],
                ['png', '转为 PNG'],
                ['webp', '转为 WebP'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.imageConvertCodec === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">图片长边缩放上限</span>
            <select class="dyw-select" data-key="imageResizeCodec">
              ${[
                ['default', '保持原分辨率'],
                ['2k_max', '最长边 ≤ 2048px'],
                ['1k_max', '最长边 ≤ 1024px'],
                ['960_max', '最长边 ≤ 960px'],
                ['640_max', '最长边 ≤ 640px'],
                ['512_max', '最长边 ≤ 512px'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.imageResizeCodec === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">图片压缩质量 (10-100)</span>
            <input type="number" class="dyw-input" min="10" max="100" data-key="imageQuality" data-type="number" value="${escapeHTML(String(s.imageQuality ?? 85))}"/>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">下载引擎</span>
            <select class="dyw-select" data-key="usingDownloader">
              ${[
                ['browser', '浏览器内置下载（默认）'],
                ['aria2', 'Aria2 JSON-RPC'],
                ['idm', 'IDM (自定义协议调用)'],
                ['bc', 'BitComet WebUI'],
                ['abdm', 'AB Download Manager'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.usingDownloader === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px;grid-column:1 / -1">
            <span class="dyw-setting-label">作品文件命名模板（支持 {nickname} {uid} {short_id} {id} {aweme_id} {tags} {desc} {create_time} {create_date_YYYYMMDD} {now_YYYYMMDD}）</span>
            <input type="text" class="dyw-input" data-key="filenameTemplate" value="${escapeHTML(s.filenameTemplate)}"/>
            <div class="dyw-muted" style="font-size:11.5px;margin-top:2px">实时预览：<code data-role="tpl-preview">${escapeHTML(initialPreview)}</code></div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">音频命名模板（支持 {author} {title} {album} {duration}）</span>
            <input type="text" class="dyw-input" data-key="musicFilenameTemplate" value="${escapeHTML(s.musicFilenameTemplate)}"/>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">文件名最大长度 (16-180)</span>
            <input type="number" class="dyw-input" min="16" max="180" data-key="filenameMaxLength" data-type="number" value="${escapeHTML(String(s.filenameMaxLength ?? 80))}"/>
          </label>
        </div>

        <div class="dyw-card dyw-grid-2">
          <div style="grid-column:1 / -1;font-weight:700">外部下载器参数（仅选择对应下载引擎时使用）</div>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">Aria2 地址 & 端口</span>
            <div class="dyw-row">
              <input type="text" class="dyw-input" style="flex:1" data-dl="aria2.domain" value="${escapeHTML(s.downloaderConfig.aria2.domain)}"/>
              <input type="text" class="dyw-input" style="width:76px" data-dl="aria2.port" value="${escapeHTML(s.downloaderConfig.aria2.port)}"/>
            </div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">Aria2 RPC Token（可选）</span>
            <input type="password" class="dyw-input" data-dl="aria2.token" value="${escapeHTML(s.downloaderConfig.aria2.token)}"/>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">BitComet 地址 & 端口</span>
            <div class="dyw-row">
              <input type="text" class="dyw-input" style="flex:1" data-dl="bc.domain" value="${escapeHTML(s.downloaderConfig.bc.domain)}"/>
              <input type="text" class="dyw-input" style="width:76px" data-dl="bc.port" value="${escapeHTML(s.downloaderConfig.bc.port)}"/>
            </div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">BitComet 用户名 & 密码</span>
            <div class="dyw-row">
              <input type="text" class="dyw-input" style="flex:1" placeholder="用户名" data-dl="bc.authName" value="${escapeHTML(s.downloaderConfig.bc.authName)}"/>
              <input type="password" class="dyw-input" style="flex:1" placeholder="密码" data-dl="bc.authPass" value="${escapeHTML(s.downloaderConfig.bc.authPass)}"/>
            </div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">AB Download Manager 地址 & 端口</span>
            <div class="dyw-row">
              <input type="text" class="dyw-input" style="flex:1" data-dl="abdm.domain" value="${escapeHTML(s.downloaderConfig.abdm.domain)}"/>
              <input type="text" class="dyw-input" style="width:76px" data-dl="abdm.port" value="${escapeHTML(s.downloaderConfig.abdm.port)}"/>
            </div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">IDM 协议调用 ID</span>
            <input type="text" class="dyw-input" data-dl="idm.id" value="${escapeHTML(s.downloaderConfig.idm.id)}"/>
          </label>
        </div>
      `;

      const previewEl = cfg.querySelector('[data-role="tpl-preview"]');
      const tplInput = cfg.querySelector('[data-key="filenameTemplate"]');
      const maxLenInput = cfg.querySelector('[data-key="filenameMaxLength"]');
      const updatePreview = () => {
        if (!previewEl) return;
        previewEl.textContent = buildTemplatePreview(tplInput?.value, maxLenInput?.value);
      };
      tplInput?.addEventListener('input', updatePreview);
      maxLenInput?.addEventListener('input', updatePreview);

      const updateDownloaderFields = () => {
        const engine = cfg.querySelector('[data-key=usingDownloader]').value;
        for (const input of cfg.querySelectorAll('[data-dl]')) {
          input.closest('label').hidden = !input.dataset.dl.startsWith(engine + '.');
          input.closest('.dyw-card').hidden = engine === 'browser';
        }
      };
      updateDownloaderFields();
      cfg.addEventListener('change', (ev) => {
        if (ev.target.dataset.key === 'usingDownloader') updateDownloaderFields();
        const key = ev.target?.dataset?.key;
        if (key) {
          let val = ev.target.value;
          if (ev.target.dataset.type === 'number') {
            val = Number(val);
            if (key === 'imageQuality') val = Math.min(100, Math.max(10, Number.isFinite(val) ? val : 85));
            if (key === 'filenameMaxLength') val = Math.min(180, Math.max(16, Number.isFinite(val) ? val : 80));
            ev.target.value = String(val);
          }
          settingsStore.set(key, val);
          updatePreview();
          showToast('下载设置已保存', 'success');
          return;
        }
        const dlPath = ev.target?.dataset?.dl;
        if (dlPath) {
          const [engine, prop] = dlPath.split('.');
          const nextCfg = structuredClone(settingsStore.get('downloaderConfig'));
          nextCfg[engine][prop] = ev.target.value;
          settingsStore.set('downloaderConfig', nextCfg);
          showToast('外部下载器配置已保存', 'success');
        }
      });
      root.appendChild(cfg);
    } else {
      const history = downloadHistoryStore.getAll();
      const histCard = document.createElement('div');
      histCard.className = 'dyw-card';
      histCard.innerHTML = `
        <div class="dyw-card-title">
          <span>下载提交记录 (${history.length})</span>
          <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-act="clear-hist">清空记录</button>
        </div>
        ${
          history.length
            ? `<table class="dyw-table"><thead><tr><th>作品 ID</th><th>标题</th><th>作者</th><th>下载方式</th><th>时间</th></tr></thead><tbody>
              ${history
                .map(
                  (h) => `<tr><td>${escapeHTML(h.awemeId)}</td><td>${escapeHTML(h.desc || '-')}</td><td>${escapeHTML(h.author || '-')}</td><td>${escapeHTML(h.downloader || '旧记录')}</td><td class="dyw-muted">${formatDate(h.downloadTime, 'YYYY-MM-DD HH:mm')}</td></tr>`,
                )
                .join('')}
              </tbody></table>`
            : '<div class="dyw-muted">暂无下载历史。</div>'
        }
      `;
      histCard.querySelector('[data-act="clear-hist"]')?.addEventListener('click', async () => {
        if (!await confirmDialog({ title: '清空下载记录', message: '清除全部本地记录？不删除文件。', danger: true })) return;
        downloadHistoryStore.clear();
        showToast('已清空下载记录', 'info');
        render();
      });
      root.appendChild(histCard);
    }
  }

  const unsub = batchDownloadQueue.on('change', () => {
    if (subTab === 'queue') renderQueueDynamic();
  });
  const unsubRoute = onRouteChange(() => {
    if (subTab === 'current') render();
    const nextKey = getProfileKey();
    if (!batchDownloadQueue.running && batchDownloadQueue.profileKey !== nextKey) {
      batchDownloadQueue.loadPersistedState(nextKey).catch(() => {});
    }
  });

  render();
  if (!batchDownloadQueue.running) {
    batchDownloadQueue.loadPersistedState(getProfileKey()).catch(() => {});
  }

  return {
    cleanup() {
      unsub();
      unsubRoute();
    },
    focusSearch() {
      if (subTab !== 'queue' || !searchInputEl) return false;
      searchInputEl.focus();
      searchInputEl.select?.();
      return true;
    },
    selectAll() {
      if (subTab !== 'queue') return false;
      const curState = batchDownloadQueue.getSnapshot(downloadType);
      const curFiltered = curState.items.filter((it) => {
        if (!search.trim()) return true;
        const kw = search.toLowerCase();
        return (
          String(it.desc || '').toLowerCase().includes(kw) ||
          String(it.author?.nickname || '').toLowerCase().includes(kw) ||
          String(it.awemeId || '').includes(kw)
        );
      });
      if (!curFiltered.length) return false;
      batchDownloadQueue.selectMany(curFiltered.map((i) => i.awemeId), true);
      return true;
    },
    clearSelection() {
      if (subTab !== 'queue') return false;
      const curState = batchDownloadQueue.getSnapshot(downloadType);
      if (!curState.counts.selected) return false;
      batchDownloadQueue.selectMany(curState.items.map((i) => i.awemeId), false);
      return true;
    },
  };
}

  // ===== src/ui/views/video-filter-view.js =====
function renderVideoFilterView(container) {
  const root = document.createElement('div');
  root.className = 'dyw-stack';
  container.innerHTML = '';
  container.appendChild(root);

  function openRuleEditor(existingRule = null) {
    const rule = existingRule || {
      name: '',
      enable: true,
      scopes: ['all'],
      field: 'desc',
      value: '',
      flags: 'i',
      mode: 'match',
    };

    const form = document.createElement('div');
    form.className = 'dyw-stack';
    form.innerHTML = `
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">规则名称</span>
        <input type="text" class="dyw-input" data-f="name" value="${escapeHTML(rule.name)}" placeholder="例如：屏蔽低赞广告或指定关键词"/>
      </label>
      <div class="dyw-grid-2">
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">匹配模式</span>
          <select class="dyw-select" data-f="mode">
            <option value="match" ${rule.mode !== 'custom_fn' ? 'selected' : ''}>字段正则 / 数值 / 布尔匹配</option>
            <option value="custom_fn" ${rule.mode === 'custom_fn' ? 'selected' : ''}>自定义 JS 条件函数</option>
          </select>
        </label>
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">匹配字段</span>
          <select class="dyw-select" data-f="field">
            ${FILTER_RULE_FIELDS.map((f) => `<option value="${escapeHTML(f.key)}" ${rule.field === f.key ? 'selected' : ''}>${escapeHTML(f.label)}</option>`).join('')}
          </select>
        </label>
      </div>
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">匹配表达式（文本支持正则，数值支持 &lt;1000 / &gt;=5000，布尔填 true/false；自定义函数可使用 video/raw 参数并 return true）</span>
        <textarea class="dyw-textarea" data-f="value" placeholder="例如：带货|推广|剧本  或  <500  或  return video.stats.diggCount < 100 && video.durationMs > 60000;">${escapeHTML(rule.value)}</textarea>
      </label>
      <div>
        <div class="dyw-setting-label" style="margin-bottom:6px">生效范围</div>
        <div class="dyw-row">
          ${FILTER_SCOPES.map(
            (sc) => `
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px">
                <input type="checkbox" data-scope="${escapeHTML(sc.id)}" ${(rule.scopes || ['all']).includes(sc.id) ? 'checked' : ''}/> ${escapeHTML(sc.label)}
              </label>`,
          ).join('')}
        </div>
      </div>
    `;

    const foot = document.createElement('div');
    foot.className = 'dyw-row';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dyw-btn';
    cancelBtn.textContent = '取消';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'dyw-btn dyw-btn-primary';
    saveBtn.textContent = '保存规则';
    foot.append(cancelBtn, saveBtn);

    const dlg = openModal({
      title: existingRule ? '编辑过滤规则' : '新增过滤规则',
      content: form,
      footer: foot,
      width: 620,
    });

    cancelBtn.addEventListener('click', () => dlg.close());

    // Mutual exclusivity between 'all' scope and specific scopes
    form.addEventListener('change', (ev) => {
      const scopeId = ev.target?.dataset?.scope;
      if (!scopeId) return;
      const allCb = form.querySelector('[data-scope="all"]');
      if (scopeId === 'all' && ev.target.checked) {
        form.querySelectorAll('[data-scope]').forEach((cb) => {
          if (cb.dataset.scope !== 'all') cb.checked = false;
        });
      } else if (scopeId !== 'all' && ev.target.checked && allCb) {
        allCb.checked = false;
      }
    });

    saveBtn.addEventListener('click', () => {
      const mode = form.querySelector('[data-f="mode"]').value;
      const field = form.querySelector('[data-f="field"]').value;
      const value = form.querySelector('[data-f="value"]').value.trim();
      if (!value) {
        showToast('匹配表达式或条件函数不能为空', 'warn');
        return;
      }
      if (mode === 'custom_fn') {
        try {
          // Validate syntax before persisting
          new Function('video', 'raw', `return Boolean((function(video, raw){ ${value} })(video, raw));`);
        } catch (err) {
          showToast(`自定义 JS 语法错误：${err.message}`, 'error');
          return;
        }
      } else {
        const fieldMeta = FILTER_RULE_FIELDS.find((f) => f.key === field);
        if (fieldMeta && (fieldMeta.type === 'string' || fieldMeta.type === 'array')) {
          try {
            new RegExp(value, rule.flags || 'i');
          } catch (err) {
            showToast(`正则表达式语法错误：${err.message}`, 'error');
            return;
          }
        }
      }
      const scopes = [...form.querySelectorAll('[data-scope]:checked')].map((c) => c.dataset.scope);
      videoFilterRuleStore.upsert({
        ...rule,
        name: form.querySelector('[data-f="name"]').value.trim() || '自定义规则',
        mode,
        field,
        value,
        scopes: scopes.length ? scopes : ['all'],
      });
      showToast('规则已保存，将在下次刷流时生效', 'success');
      dlg.close();
      render();
    });
  }

  function render() {
    const s = settingsStore.getAll();
    const rules = videoFilterRuleStore.getAll();
    root.innerHTML = '';

    // Quick Presets Card
    const presetCard = document.createElement('div');
    presetCard.className = 'dyw-card';
    presetCard.innerHTML = `
      <div class="dyw-card-title">
        <span>快捷视频流过滤器</span>
        <span class="dyw-badge dyw-badge-cyan" data-role="filter-session-count">本次会话已拦截 ${getFilteredSessionCount()} 条</span>
      </div>
    `;

    const toggleItems = [
      ['videoFilterEnable', '启用视频过滤总开关', '通过网络层 XHR/Fetch 拦截过滤推荐流、关注流、搜索与相关推荐中的目标作品'],
      ['videoFilterBlockAds', '屏蔽广告与商业推广', '自动过滤 is_ads、brand_ad 等推广视频'],
      ['videoFilterBlockLive', '屏蔽推荐流中的直播卡片', '过滤刷视频时穿插的直播间引流卡片'],
      ['videoFilterBlockShop', '屏蔽购物 / 挂车带货视频', '过滤带商品锚点或小黄车推广的作品'],
      ['videoFilterBlockPicture', '屏蔽图文笔记作品', '仅保留短视频，过滤图文模式'],
      ['videoFilterOnlyShowMatched', '反向调试模式（仅显示命中的视频）', '开启后仅保留被规则命中的作品，用于验证自定义规则'],
    ];

    let debugRow;
    for (const [key, label, desc] of toggleItems) {
      const sw = createSwitchControl({
        checked: s[key],
        onChange: (val) => {
          settingsStore.set(key, val);
          showToast('过滤设置已更新', 'success');
        },
      });
      const row = createSettingRow({ label, desc, control: sw.el });
      if (key === 'videoFilterOnlyShowMatched') debugRow = row;
      else presetCard.appendChild(row);
    }

    const minLikesInput = document.createElement('input');
    minLikesInput.type = 'number';
    minLikesInput.className = 'dyw-input';
    minLikesInput.style.width = '110px';
    minLikesInput.min = '0';
    minLikesInput.value = String(s.videoFilterMinLikes || 0);
    minLikesInput.addEventListener('change', () => {
      settingsStore.set('videoFilterMinLikes', Math.max(0, Number(minLikesInput.value) || 0));
      showToast('最低点赞阈值已保存', 'success');
    });
    presetCard.appendChild(
      createSettingRow({
        label: '最低点赞数门槛（0 表示不限制）',
        desc: '自动过滤低于此点赞数的推荐视频',
        control: minLikesInput,
      }),
    );
    root.appendChild(presetCard);

    // Custom Rules Card
    const rulesCard = document.createElement('div');
    rulesCard.className = 'dyw-card';
    rulesCard.innerHTML = `
      <div class="dyw-card-title">
        <span>自定义过滤规则 (${rules.length})</span>
        <div class="dyw-row">
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="add">+ 新增规则</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="export">导出 JSON</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="import">导入 JSON</button>
        </div>
      </div>
      ${
        rules.length
          ? `<table class="dyw-table">
              <thead><tr><th>启用</th><th>规则名称</th><th>字段 / 模式</th><th>条件</th><th>范围</th><th>操作</th></tr></thead>
              <tbody>
                ${rules
                  .map(
                    (r) => `
                    <tr>
                      <td><input type="checkbox" data-toggle="${escapeHTML(r.id)}" ${r.enable ? 'checked' : ''}/></td>
                      <td><strong>${escapeHTML(r.name)}</strong></td>
                      <td class="dyw-muted">${r.mode === 'custom_fn' ? '自定义 JS' : escapeHTML(r.field)}</td>
                      <td style="font-family:monospace;font-size:11.5px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHTML(r.value)}</td>
                      <td>${(r.scopes || ['all']).map((sc) => `<span class="dyw-badge">${escapeHTML(sc)}</span>`).join(' ')}</td>
                      <td>
                        <div class="dyw-row">
                          <button type="button" class="dyw-btn dyw-btn-sm" data-edit="${escapeHTML(r.id)}">编辑</button>
                          <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-del="${escapeHTML(r.id)}">删除</button>
                        </div>
                      </td>
                    </tr>`,
                  )
                  .join('')}
              </tbody>
            </table>`
          : '<div class="dyw-muted" style="padding:14px;text-align:center">暂无自定义规则，点击「+ 新增规则」创建正则、数值或自定义 JS 过滤条件。</div>'
      }
    `;

    rulesCard.addEventListener('change', async (ev) => {
      const id = ev.target?.dataset?.toggle;
      if (id) {
        const rule = rules.find(r => r.id === id);
        if (ev.target.checked && rule?.mode === 'custom_fn' && !await confirmDialog({
          title: '启用自定义脚本', message: '请仅运行已核对的规则。将执行以下内容：\n' + rule.value, confirmText: '启用脚本', danger: true,
        })) { ev.target.checked = false; return; }
        videoFilterRuleStore.toggle(id, ev.target.checked);
        showToast('规则状态已更新', 'info');
      }
    });

    rulesCard.addEventListener('click', (ev) => {
      const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
      if (act === 'add') return openRuleEditor(null);
      if (act === 'export') {
        downloadTextFile(videoFilterRuleStore.exportJSON(), `douyin-filter-rules-${Date.now()}.json`);
        showToast('过滤规则已导出', 'success');
        return;
      }
      if (act === 'import') {
        const drop = document.createElement('div');
        drop.className = 'dyw-dropzone';
        drop.textContent = '导入规则 JSON，脚本规则默认关闭，请审核后手动开启';
        const dlg = openModal({ title: '导入过滤规则 JSON', content: drop, width: 460 });
        bindJsonDropInput(drop, (text) => {
          try {
            const cnt = videoFilterRuleStore.importJSON(text);
            showToast(`已导入 ${cnt} 条规则`, 'success');
            dlg.close();
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        return;
      }

      const editId = ev.target?.closest?.('[data-edit]')?.dataset?.edit;
      if (editId) {
        const found = rules.find((r) => r.id === editId);
        if (found) openRuleEditor(found);
        return;
      }
      const delId = ev.target?.closest?.('[data-del]')?.dataset?.del;
      if (delId) {
        videoFilterRuleStore.remove(delId);
        showToast('规则已删除', 'info');
        render();
      }
    });

    rulesCard.appendChild(debugRow);
    root.appendChild(rulesCard);
  }

  const unsubFilter = videoFilterEvents.on('filtered', ({ count }) => {
    const badge = root.querySelector('[data-role="filter-session-count"]');
    if (badge) badge.textContent = `本次会话已拦截 ${count} 条`;
  });

  render();
  return () => unsubFilter();
}

  // ===== src/ui/views/live-assistant-view.js =====
function renderLiveAssistantView(container, { focusStreamerKey = '' } = {}) {
  let subTab = !focusStreamerKey && parseDouyinRoute().isLiveRoom ? 'room' : 'follow'; // 'follow' | 'room' | 'streams'
  let keyword = focusStreamerKey || '';
  let isComposing = false;
  let followRefs = null;

  const root = document.createElement('div');
  root.className = 'dyw-stack';
  container.innerHTML = '';
  container.appendChild(root);

  function openAddStreamerModal() {
    const form = document.createElement('div');
    form.className = 'dyw-stack';
    form.innerHTML = `
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">主播直播间 URL 或房间号</span>
        <input type="text" class="dyw-input" data-f="url" placeholder="例如 https://live.douyin.com/123456 或 123456"/>
      </label>
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">自定义备注名（可选）</span>
        <input type="text" class="dyw-input" data-f="nick" placeholder="留空则保留原名"/>
      </label>
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">置顶优先级</span>
        <select class="dyw-select" data-f="tier">
          <option value="1" selected>优先级 1 (最高)</option>
          <option value="2">优先级 2</option>
          <option value="0">普通</option>
        </select>
      </label>
    `;
    const foot = document.createElement('div');
    foot.className = 'dyw-row';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dyw-btn';
    cancelBtn.textContent = '取消';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'dyw-btn dyw-btn-primary';
    saveBtn.textContent = '添加主播';
    foot.append(cancelBtn, saveBtn);

    const dlg = openModal({ title: '添加置顶 / 备注主播', content: form, footer: foot, width: 460 });
    cancelBtn.addEventListener('click', () => dlg.close());
    saveBtn.addEventListener('click', () => {
      const rawUrl = form.querySelector('[data-f="url"]').value;
      const key = extractLiveRoomKey(rawUrl);
      if (!key) {
        showToast('未识别到有效房间号', 'warn');
        return;
      }
      const nick = form.querySelector('[data-f="nick"]').value.trim();
      const tier = Number(form.querySelector('[data-f="tier"]').value) || 0;
      liveInfoStore.upsert(key, { nickname: nick });
      livePinsStore.setTier(key, tier);
      showToast(`已添加主播 ${key}`, 'success');
      dlg.close();
    });
    setTimeout(() => form.querySelector('[data-f="url"]')?.focus(), 0);
  }

  function renderFollowTableOnly() {
    if (!followRefs) return;
    const pins = livePinsStore.getAll();
    const infoMap = liveInfoStore.getAll();
    if (followRefs.countTitle) {
      followRefs.countTitle.textContent = `关注页直播置顶与备注管理（已记录 ${Object.keys(infoMap).length} 位主播）`;
    }

    const keys = [...new Set([...pins.tier1, ...pins.tier2, ...Object.keys(infoMap)])].filter((k) => {
      if (!keyword.trim()) return true;
      const kw = keyword.toLowerCase();
      const rec = infoMap[k] || {};
      return (
        k.toLowerCase().includes(kw) ||
        String(rec.realname || '').toLowerCase().includes(kw) ||
        String(rec.nickname || '').toLowerCase().includes(kw)
      );
    });

    followRefs.tableWrap.innerHTML = keys.length
      ? `<div style="max-height:330px;overflow:auto">
          <table class="dyw-table">
            <thead><tr><th>房间号</th><th>原名（曾用名）</th><th>自定义备注</th><th>置顶优先级</th><th>最近开播</th><th>操作</th></tr></thead>
            <tbody>
              ${keys
                .map((k) => {
                  const rec = infoMap[k] || {};
                  const tier = pins.tier1.includes(k) ? 1 : pins.tier2.includes(k) ? 2 : 0;
                  return `
                    <tr>
                      <td><a href="https://live.douyin.com/${escapeHTML(k)}" target="_blank" rel="noopener" style="color:var(--dyw-cyan);text-decoration:none">${escapeHTML(k)}</a></td>
                      <td>${escapeHTML(rec.realname || '-')}${rec.realname2 ? `<div class="dyw-muted" style="font-size:10.5px">曾: ${escapeHTML(rec.realname2)}</div>` : ''}</td>
                      <td><input type="text" class="dyw-input" style="width:130px;padding:3px 7px" data-nick="${escapeHTML(k)}" value="${escapeHTML(rec.nickname || '')}" placeholder="输入备注"/></td>
                      <td>
                        <select class="dyw-select" style="padding:3px 7px" data-tier="${escapeHTML(k)}">
                          <option value="0" ${tier === 0 ? 'selected' : ''}>普通</option>
                          <option value="1" ${tier === 1 ? 'selected' : ''}>优先级 1 (最高)</option>
                          <option value="2" ${tier === 2 ? 'selected' : ''}>优先级 2</option>
                        </select>
                      </td>
                      <td class="dyw-muted">${rec.lastlive ? formatDate(rec.lastlive, 'MM-DD HH:mm') : '-'}</td>
                      <td><button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-del="${escapeHTML(k)}">删除</button></td>
                    </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`
      : '<div class="dyw-muted" style="padding:18px;text-align:center">暂无匹配主播记录。浏览抖音关注页直播列表时会自动记录主播名与开播时间，也可点击「+ 添加主播」。</div>';
  }

  function render() {
    const s = settingsStore.getAll();
    followRefs = null;
    root.innerHTML = '';

    root.appendChild(
      createSegmentedTabs({
        active: subTab,
        options: [
          { value: 'room', label: '当前直播间' },
          { value: 'follow', label: '关注与备注' },
          { value: 'streams', label: '直播流地址解析' },
        ],
        onChange: (val) => {
          subTab = val;
          render();
        },
      }),
    );

    if (subTab === 'follow') {
      const card = document.createElement('div');
      card.className = 'dyw-stack';

      const mainCard = document.createElement('div');
      mainCard.className = 'dyw-card';
      mainCard.innerHTML = `
        <div class="dyw-card-title">
          <span data-role="count-title"></span>
          <div class="dyw-row">
            <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="add-streamer">+ 添加主播</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="batch-io">批量导入 / 导出备注</button>
          </div>
        </div>
        <div class="dyw-row" style="margin-bottom:10px">
          <input type="search" class="dyw-input" style="flex:1" data-role="search" value="${escapeHTML(keyword)}" placeholder="按房间号、原名或备注搜索主播..."/>
          <span class="dyw-muted">排序规则：优先级1 → 优先级2 → 福袋 → 红包 → 其他</span>
        </div>
        <div data-role="table-wrap"></div>
      `;
      card.appendChild(mainCard);

      followRefs = {
        countTitle: mainCard.querySelector('[data-role="count-title"]'),
        tableWrap: mainCard.querySelector('[data-role="table-wrap"]'),
      };

      const toggleBox = document.createElement('div');
      toggleBox.className = 'dyw-card';
      toggleBox.innerHTML = '<div class="dyw-card-title">关注页与直播广场行为</div>';
      for (const [key, label, desc] of [
        ['liveFollowPinEnable', '启用关注页直播排序与备注替换', '自动按优先级/福袋/红包排序（Flex/Grid 优先零侵入 CSS order），并替换主播备注名'],
        ['liveFollowHideNonLive', '关注页隐藏非直播中条目', '隐藏未开播 / 离线 / 回放条目'],
        ['liveHomeHideFollowed', '直播首页淡化 30 天内已关注/开播过的主播', '方便在直播广场发现新主播（悬停可恢复清晰）'],
        ['liveHomeHighlightFollowBadge', '直播首页金色高亮「你的关注」卡片', '快速识别首页推荐流里的已关注主播'],
      ]) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (v) => {
            settingsStore.set(key, v);
            showToast('设置已保存', 'success');
          },
        });
        toggleBox.appendChild(createSettingRow({ label, desc, control: sw.el }));
      }
      card.appendChild(toggleBox);

      const searchInput = mainCard.querySelector('[data-role="search"]');
      searchInput.addEventListener('compositionstart', () => {
        isComposing = true;
      });
      searchInput.addEventListener('compositionend', (e) => {
        isComposing = false;
        keyword = e.target.value;
        renderFollowTableOnly();
      });
      searchInput.addEventListener('input', (e) => {
        keyword = e.target.value;
        if (!isComposing) renderFollowTableOnly();
      });

      mainCard.addEventListener('change', (ev) => {
        const nickKey = ev.target?.dataset?.nick;
        if (nickKey) {
          liveInfoStore.upsert(nickKey, { nickname: ev.target.value });
          showToast('主播备注已保存（多标签页同步）', 'success');
          return;
        }
        const tierKey = ev.target?.dataset?.tier;
        if (tierKey) {
          livePinsStore.setTier(tierKey, Number(ev.target.value));
          showToast('置顶优先级已更新', 'success');
        }
      });

      mainCard.addEventListener('click', (ev) => {
        const delKey = ev.target?.closest?.('[data-del]')?.dataset?.del;
        if (delKey) {
          livePinsStore.setTier(delKey, 0);
          liveInfoStore.remove(delKey);
          showToast('已移除主播记录', 'info');
          return;
        }
        const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
        if (act === 'add-streamer') {
          openAddStreamerModal();
        } else if (act === 'batch-io') {
          const wrap = document.createElement('div');
          wrap.className = 'dyw-stack';
          wrap.innerHTML = `
            <div class="dyw-muted">每行格式：<code>https://live.douyin.com/房间号|备注名</code></div>
            <textarea class="dyw-textarea" style="min-height:180px">${escapeHTML(liveInfoStore.exportRemarksText())}</textarea>
          `;
          const foot = document.createElement('div');
          foot.className = 'dyw-row';
          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'dyw-btn';
          copyBtn.textContent = '复制全部';
          const impBtn = document.createElement('button');
          impBtn.type = 'button';
          impBtn.className = 'dyw-btn dyw-btn-primary';
          impBtn.textContent = '保存导入';
          foot.append(copyBtn, impBtn);
          const dlg = openModal({ title: '批量导入 / 导出主播备注', content: wrap, footer: foot, width: 560 });
          copyBtn.addEventListener('click', async () => {
            await copyToClipboard(wrap.querySelector('textarea').value);
            showToast('已复制到剪贴板', 'success');
          });
          impBtn.addEventListener('click', () => {
            const cnt = liveInfoStore.importRemarksText(wrap.querySelector('textarea').value);
            showToast(`已导入 ${cnt} 条主播备注`, 'success');
            dlg.close();
          });
        }
      });

      root.appendChild(card);
      renderFollowTableOnly();
    } else if (subTab === 'room') {
      const wrap = document.createElement('div');
      wrap.className = 'dyw-stack';

      const mainCard = document.createElement('div');
      mainCard.className = 'dyw-card';
      mainCard.innerHTML = '<div class="dyw-card-title">直播间画质与交互增强</div>';

      const qualSel = document.createElement('select');
      qualSel.className = 'dyw-select';
      qualSel.innerHTML = [
        ['origin', '原画（默认）'],
        ['uhd', '蓝光'],
        ['hd', '超清'],
        ['sd', '高清'],
        ['ld', '标清'],
        ['auto', '不自动切换'],
      ]
        .map(([v, l]) => `<option value="${v}" ${s.livePreferredQuality === v ? 'selected' : ''}>${l}</option>`)
        .join('');
      qualSel.addEventListener('change', () => {
        settingsStore.set('livePreferredQuality', qualSel.value);
        showToast('直播间画质偏好已保存', 'success');
      });
      mainCard.appendChild(createSettingRow({ label: '自动切换直播间清晰度', control: qualSel }));

      const liveBgCtrl = document.createElement('div');
      liveBgCtrl.className = 'dyw-row';
      const liveBgColor = document.createElement('input');
      liveBgColor.type = 'color';
      liveBgColor.value = s.customLiveBgColor || '#000000';
      liveBgColor.style.cssText = 'width:32px;height:26px;border:none;background:transparent;cursor:pointer;';
      liveBgColor.addEventListener('change', () => {
        settingsStore.set('customLiveBgColor', liveBgColor.value);
      });
      const liveBgSw = createSwitchControl({
        checked: s.customLiveBgEnable,
        onChange: (v) => {
          settingsStore.set('customLiveBgEnable', v);
          showToast('直播间背景设置已生效', 'success');
        },
      });
      liveBgCtrl.append(liveBgColor, liveBgSw.el);
      mainCard.appendChild(
        createSettingRow({
          label: '自定义直播间背景色',
          desc: '替换直播间默认底色',
          control: liveBgCtrl,
        }),
      );

      const roomToggles = [
        ['liveAutoWebFullscreen', '进入直播间自动网页全屏', '自动点击直播间网页全屏按钮'],
        ['liveDisableAutoPlay', '禁止进入直播间自动播放', '适合静默打开多个直播间'],
        ['livePreventWheelSwitch', '禁止鼠标滚轮上下切换直播间', '仅在直播间内生效，防止误触滚轮切走当前直播'],
        ['liveAutoCloseChatroom', '自动折叠右侧聊天室', '获得更宽敞的直播画面'],
        ['liveShowExactAudience', '显示真实在线观众人数', '将「1.2万」替换为精确数字'],
        ['liveRemovePauseDialog', '自动关闭长时间未操作暂停弹窗', '保持直播连续播放'],
        ['liveCleanGiftBar', '隐藏底部礼物栏', ''],
        ['liveCleanGiftEffects', '屏蔽礼物全屏特效动画', ''],
        ['liveCleanYellowCar', '隐藏直播间小黄车 / 商品卡', ''],
        ['liveCleanLuckyBag', '隐藏福袋 / 红包悬浮图标', '（注：已彻底移除自动抢福袋/红包功能）'],
        ['liveCleanDanmaku', '隐藏直播间弹幕层', ''],
        ['liveCleanChatVipSeats', '隐藏聊天室 VIP 贵宾席 / 贡献榜', ''],
        ['liveCleanChatLevelIcons', '隐藏聊天室用户等级徽章图标', ''],
        ['liveCleanChatBroadcast', '隐藏聊天室系统广播横幅', ''],
      ];
      for (const [key, label, desc] of roomToggles) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (v) => {
            settingsStore.set(key, v);
            showToast('直播间设置已生效', 'success');
          },
        });
        mainCard.appendChild(createSettingRow({ label, desc, control: sw.el }));
      }
      wrap.appendChild(mainCard);

      const filterCard = document.createElement('div');
      filterCard.className = 'dyw-card';
      filterCard.innerHTML = '<div class="dyw-card-title">直播间聊天室消息过滤（协议层 + DOM 双重过滤）</div>';
      for (const [key, label] of [
        ['liveMessageFilterEnable', '启用聊天室消息过滤'],
        ['liveMessageFilterGift', '屏蔽送礼消息'],
        ['liveMessageFilterLuckyBag', '屏蔽福袋 / 红包口令消息'],
        ['liveMessageFilterEmoji', '屏蔽纯表情消息'],
        ['liveMessageFilterRoomMsg', '屏蔽进入直播间 / 点赞 / 关注提示'],
      ]) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (v) => settingsStore.set(key, v),
        });
        filterCard.appendChild(createSettingRow({ label, control: sw.el }));
      }

      const customArea = document.createElement('textarea');
      customArea.className = 'dyw-textarea';
      customArea.style.marginTop = '8px';
      customArea.placeholder = '自定义屏蔽词 / 正则表达式（每行一条）';
      customArea.value = s.liveMessageCustomRules || '';
      customArea.addEventListener('change', () => {
        settingsStore.set('liveMessageCustomRules', customArea.value);
        showToast('自定义屏蔽词已保存', 'success');
      });
      filterCard.appendChild(customArea);
      wrap.appendChild(filterCard);
      root.appendChild(wrap);
    } else {
      const urls = extractCurrentLiveStreamUrls();
      const card = document.createElement('div');
      card.className = 'dyw-card';
      card.innerHTML = `
        <div class="dyw-card-title">
          <span>当前直播间拉流地址（可用于 PotPlayer / VLC / FFmpeg）</span>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="refresh-streams">重新解析</button>
        </div>
        ${
          urls.length
            ? `<table class="dyw-table"><thead><tr><th>流类型</th><th>地址</th><th>操作</th></tr></thead><tbody>
                ${urls
                  .map(
                    (u) => `
                    <tr>
                      <td><strong>${escapeHTML(u.label)}</strong></td>
                      <td style="font-family:monospace;font-size:11px;word-break:break-all">${escapeHTML(u.url)}</td>
                      <td><button type="button" class="dyw-btn dyw-btn-sm" data-copy="${escapeHTML(u.url)}">复制</button></td>
                    </tr>`,
                  )
                  .join('')}
              </tbody></table>`
            : '<div class="dyw-muted" style="padding:18px;text-align:center">未检测到直播拉流地址。请确保当前标签页已打开正在开播的 <code>live.douyin.com</code> 直播间。</div>'
        }
      `;
      card.addEventListener('click', async (ev) => {
        if (ev.target?.closest?.('[data-act="refresh-streams"]')) return render();
        const url = ev.target?.closest?.('[data-copy]')?.dataset?.copy;
        if (url) {
          await copyToClipboard(url);
          showToast('直播流地址已复制', 'success');
        }
      });
      root.appendChild(card);
    }
  }

  const unsub = liveAssistantEvents.on('change', () => {
    if (subTab === 'follow') {
      // Avoid ripping focus out of an inline remark input if the user is still editing inside the table
      const activeEl = document.activeElement;
      if (activeEl?.dataset?.nick && followRefs?.tableWrap?.contains(activeEl)) return;
      renderFollowTableOnly();
    }
  });
  render();
  return () => unsub();
}

  // ===== src/ui/views/settings-view.js =====
function renderSettingsView(container, { onMinimize, setHeaderTabs } = {}) {
  let subTab = 'playback'; // 'playback' | 'clean' | 'hotkeys' | 'spark' | 'backup'
  let sparkPreview = null;

  const root = document.createElement('div');
  root.className = 'dyw-stack';
  container.innerHTML = '';
  container.appendChild(root);

  function render() {
    const s = settingsStore.getAll();
    root.innerHTML = '';

    const seg = createSegmentedTabs({
      active: subTab,
      options: [
        { value: 'playback', label: '播放与外观' },
        { value: 'clean', label: '界面净化' },
        { value: 'hotkeys', label: '快捷键' },
        { value: 'spark', label: '消息与续火花' },
        { value: 'backup', label: '备份恢复' },
      ],
      onChange: (val) => {
        subTab = val;
        render();
      },
    });
    if (setHeaderTabs) setHeaderTabs(seg);
    else root.appendChild(seg);

    if (subTab === 'playback') {
      const card = document.createElement('div');
      card.className = 'dyw-card';
      card.innerHTML = '<div class="dyw-card-title">画质解锁、播放增强与主题</div>';

      const makeSelect = (key, options) => {
        const sel = document.createElement('select');
        sel.className = 'dyw-select';
        sel.innerHTML = options
          .map(([v, l]) => `<option value="${escapeHTML(String(v))}" ${String(s[key]) === String(v) ? 'selected' : ''}>${escapeHTML(l)}</option>`)
          .join('');
        sel.addEventListener('change', () => {
          const val = key === 'preferredQuality' || key === 'fixedPlaybackRate' ? Number(sel.value) : sel.value;
          settingsStore.set(key, val);
          showToast('设置已保存', 'success');
        });
        return sel;
      };

      const makeNumberInput = (key, { min = 0, max = 60000, step = 100, width = '96px' } = {}) => {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.className = 'dyw-input';
        inp.style.width = width;
        inp.min = String(min);
        inp.max = String(max);
        inp.step = String(step);
        inp.value = String(s[key] ?? min);
        inp.addEventListener('change', () => {
          const val = Math.min(max, Math.max(min, Number(inp.value) || min));
          inp.value = String(val);
          settingsStore.set(key, val);
          showToast('设置已保存', 'success');
        });
        return inp;
      };

      card.appendChild(
        createSettingRow({
          label: '工作台主题外观',
          control: makeSelect('theme', [
            ['dark', '深邃暗色（默认）'],
            ['amoled', 'AMOLED 纯黑'],
            ['light', '浅色模式'],
            ['auto', '跟随系统'],
          ]),
        }),
      );
      const resetDockBtn = document.createElement('button');
      resetDockBtn.type = 'button';
      resetDockBtn.className = 'dyw-btn dyw-btn-sm';
      resetDockBtn.textContent = '恢复默认位置';
      resetDockBtn.addEventListener('click', () => {
        resetFloatingDock();
        showToast('已恢复悬浮条到默认位置', 'success');
      });
      card.appendChild(
        createSettingRow({
          label: '悬浮入口位置',
          desc: '拖动悬浮条顶部的横条可自由贴合屏幕左/右侧边缘',
          control: resetDockBtn,
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '自动选择播放清晰度',
          desc: '默认优先最高清晰度；手动点击切换清晰度时自动尊重你的选择',
          control: makeSelect('preferredQuality', [
            [2160, '最高优先 4K (2160P)'],
            [1440, '最高优先 2K (1440P)'],
            [1080, '最高优先 1080P'],
            [720, '最高优先 720P'],
            [0, '智能'],
            [-1, '不自动切换'],
          ]),
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '沉浸模式',
          desc: '隐藏视频叠层信息获得纯净观看体验',
          control: makeSelect('immersionMode', [
            ['off', '关闭'],
            ['bottom-right', '隐藏底部文案与右侧栏'],
            ['all', '全界面隐藏（含导航栏）'],
            ['hover', '悬停显示（平时淡出）'],
          ]),
        }),
      );

      const bottomHideCtrl = document.createElement('div');
      bottomHideCtrl.className = 'dyw-row';
      bottomHideCtrl.append(
        makeSelect('autoHideBottomMode', [
          ['off', '关闭'],
          ['info', '隐藏底部文案'],
          ['controls', '隐藏底部进度条/控件'],
          ['both', '同时隐藏文案与控件'],
        ]),
        makeNumberInput('autoHideBottomDelay', { min: 500, max: 30000, step: 500, width: '84px' }),
      );
      card.appendChild(
        createSettingRow({
          label: '鼠标静止自动隐藏底栏（毫秒）',
          desc: '移动鼠标时立即恢复显示',
          control: bottomHideCtrl,
        }),
      );

      const rightHideCtrl = document.createElement('div');
      rightHideCtrl.className = 'dyw-row';
      const rightHideSw = createSwitchControl({
        checked: s.autoHideRightToolbar,
        onChange: (val) => {
          settingsStore.set('autoHideRightToolbar', val);
          showToast('设置已保存', 'success');
        },
      });
      rightHideCtrl.append(
        makeNumberInput('autoHideRightDelay', { min: 500, max: 30000, step: 500, width: '84px' }),
        rightHideSw.el,
      );
      card.appendChild(
        createSettingRow({
          label: '鼠标静止自动隐藏右侧交互栏（毫秒）',
          desc: '包含点赞/评论/收藏/转发侧栏',
          control: rightHideCtrl,
        }),
      );

      const videoBgCtrl = document.createElement('div');
      videoBgCtrl.className = 'dyw-row';
      const videoBgColor = document.createElement('input');
      videoBgColor.type = 'color';
      videoBgColor.value = s.customVideoBgColor || '#000000';
      videoBgColor.style.cssText = 'width:32px;height:26px;border:none;background:transparent;cursor:pointer;';
      videoBgColor.addEventListener('change', () => {
        settingsStore.set('customVideoBgColor', videoBgColor.value);
      });
      const videoBgSw = createSwitchControl({
        checked: s.customVideoBgEnable,
        onChange: (val) => {
          settingsStore.set('customVideoBgEnable', val);
          showToast('设置已保存', 'success');
        },
      });
      videoBgCtrl.append(videoBgColor, videoBgSw.el);
      card.appendChild(
        createSettingRow({
          label: '自定义视频播放器背景色',
          desc: '开启后隐藏毛玻璃模糊底图并替换为指定颜色',
          control: videoBgCtrl,
        }),
      );

      card.appendChild(
        createSettingRow({
          label: '自动连播策略',
          control: makeSelect('autoContinuousPlay', [
            ['off', '关闭（默认循环）'],
            ['sequence', '播完自动切下一个视频'],
            ['sequence-collection', '合集优先连播，播完切推荐'],
          ]),
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '双击视频画面动作',
          control: makeSelect('doubleClickAction', [
            ['default', '保持原生（点赞）'],
            ['web-fullscreen', '切换网页全屏'],
            ['fullscreen', '切换全屏'],
          ]),
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '视频画面填充方式 (object-fit)',
          control: makeSelect('videoObjectFit', [
            ['default', '默认'],
            ['contain', '完整包含 (contain)'],
            ['cover', '铺满裁剪 (cover)'],
            ['fill', '拉伸填满 (fill)'],
          ]),
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '锁定固定倍速',
          desc: '也可使用快捷键 Shift+< / Shift+> 调节倍速，/ 键水平镜像',
          control: makeSelect('fixedPlaybackRate', [
            [0.5, '0.5x'],
            [0.75, '0.75x'],
            [1, '1.0x'],
            [1.25, '1.25x'],
            [1.5, '1.5x'],
            [1.75, '1.75x'],
            [2, '2.0x'],
            [2.5, '2.5x'],
            [3, '3.0x'],
            [4, '4.0x'],
          ]),
        }),
      );

      const toggles = [
        ['unlockHigherQuality', '解锁 2K / 4K / HDR 画质选项（安全模式，刷新生效）', '在浏览器真实支持编码时补齐解码评估、硬件提示与 AB 实验标志'],
        ['pageAmoledTheme', '抖音网页全局 AMOLED 纯黑主题', '将整个抖音网页背景改为纯黑 #000000，适合 OLED 屏幕'],
        ['enablePlayerMenu', '播放器控制栏注入「工具」快捷菜单', '关闭后立即隐藏播放器右下角工作台工具按钮'],
        ['favSnapshotAutoSave', '收藏作品自动写入本地防失效快照', '浏览或捕获收藏时自动保存到本地 IndexedDB'],
        ['fixedPlaybackRateEnable', '启用锁定倍速', '切换视频时自动保持上方选择的倍速'],
        ['autoWebFullscreen', '进入视频自动网页全屏', ''],
        ['disableAutoPlay', '推荐页禁止自动播放', ''],
        ['removePauseDialog', '自动关闭「长时间无操作已暂停」弹窗', ''],
        ['allowSelectVideoDesc', '允许自由选中与复制视频标题文案', ''],
        ['cleanCopyShareLink', '净化复制的抖音分享链接', '自动剔除分享文案中链接的追踪查询参数，保留正文'],
        ['commentTimeJump', '评论区时间戳自动转可点击跳转链接', '点击评论里的 01:23 可直接跳到对应进度'],
        ['showExactCounts', '显示精确赞/评/藏/转数字', '将「1.5万」替换为完整精确数字'],
        ['collectScrollBar', '优化收藏弹窗滚动条样式', ''],
        ['closeLoginDialog', '自动关闭干扰登录弹窗', '仅关闭弹窗，不伪装登录态'],
        ['disableReportPlayRecord', '禁止上报播放进度与埋点统计', '从 document-start 拦截 history/write、stats 与日志上报请求'],
        ['disableSatisfactionSurvey', '屏蔽满意度调查问卷', ''],
        ['searchOpenInNewTab', '搜索结果卡片在新标签页打开', ''],
        ['collapseLeftNav', '自动折叠左侧导航栏', ''],
        ['showUserUid', '用户主页显示可一键复制的 sec_uid 标签', ''],
        ['userMusicDownload', '我的收藏音乐与评论表情下载按钮', ''],
        ['randomRecommendProfile', '匿名随机推荐流（实验性）', '通过无 Cookie 请求刷新随机推荐流，失败自动无缝回退原请求'],
      ];

      for (const [key, label, desc] of toggles) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (val) => {
            settingsStore.set(key, val);
            showToast('设置已保存', 'success');
          },
        });
        card.appendChild(createSettingRow({ label, desc, control: sw.el }));
      }
      root.appendChild(card);
    } else if (subTab === 'clean') {
      const card = document.createElement('div');
      card.className = 'dyw-card';
      card.innerHTML = '<div class="dyw-card-title">页面元素净化（实时生效）</div>';
      const cleanItems = [
        ['cleanClientTips', '隐藏顶部「下载客户端」提示'],
        ['cleanRechargeBtn', '隐藏「充钻石」入口'],
        ['cleanVideoShopAnchor', '隐藏视频左下角商品 / 小黄车锚点'],
        ['cleanLeftNavGame', '隐藏左侧导航「小游戏」'],
        ['cleanLeftNavLive', '隐藏左侧导航「直播」'],
        ['cleanLeftNavAiSearch', '隐藏左侧导航「AI 搜索」'],
        ['cleanLeftNavSeries', '隐藏左侧导航「短剧/放映厅」'],
        ['cleanLeftNav', '完全隐藏整个左侧导航栏'],
        ['cleanTopNavWallpaper', '隐藏顶部壁纸按钮'],
        ['cleanTopNavAiSearch', '隐藏顶部 AI 搜索入口'],
        ['cleanTopNavRightMenu', '精简顶部右侧菜单（仅保留头像）'],
        ['cleanSearchHotspot', '隐藏搜索框热榜下拉'],
        ['cleanSearchAiAsk', '隐藏搜索页 AI 回答卡片'],
        ['cleanSearchSidebar', '隐藏搜索页右侧栏'],
        ['cleanVideoDanmaku', '隐藏视频弹幕层'],
        ['cleanVideoTitleTags', '隐藏视频文案中的 #话题 标签'],
        ['cleanVideoAiIdentify', '隐藏视频 AI 识图按钮'],
        ['cleanVideoHoverTips', '隐藏播放器图标悬停气泡'],
        ['cleanRightExpandComment', '隐藏右侧展开评论按钮'],
        ['cleanCommentAiTab', '隐藏评论区 AI 摘要'],
        ['cleanCommentEveryoneSearch', '隐藏评论区「大家都在搜」'],
        ['cleanHotRightList', '隐藏热点页右侧榜单'],
        ['cleanFollowFlashingAvatar', '关闭关注头像直播呼吸闪烁动画'],
      ];

      for (const [key, label] of cleanItems) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (val) => {
            settingsStore.set(key, val);
          },
        });
        card.appendChild(createSettingRow({ label, control: sw.el }));
      }
      root.appendChild(card);
    } else if (subTab === 'hotkeys') {
      const card = document.createElement('div');
      card.className = 'dyw-card';
      card.innerHTML = '<div class="dyw-card-title">屏蔽抖音原生单键快捷键（防止误触）</div>';

      const dlShortcutCtrl = document.createElement('div');
      dlShortcutCtrl.className = 'dyw-row';
      const dlKeyInput = document.createElement('input');
      dlKeyInput.type = 'text';
      dlKeyInput.className = 'dyw-input';
      dlKeyInput.style.width = '88px';
      dlKeyInput.value = s.downloadShortcut || 'm';
      dlKeyInput.placeholder = '例如 m';
      dlKeyInput.addEventListener('change', () => {
        const clean = dlKeyInput.value.trim().toLowerCase() || 'm';
        dlKeyInput.value = clean;
        settingsStore.set('downloadShortcut', clean);
        showToast(`下载快捷键已更新为 ${clean.toUpperCase()}`, 'success');
      });
      const dlKeySw = createSwitchControl({
        checked: s.enableDownloadShortcut,
        onChange: (val) => {
          settingsStore.set('enableDownloadShortcut', val);
          showToast('设置已保存', 'success');
        },
      });
      dlShortcutCtrl.append(dlKeyInput, dlKeySw.el);
      card.appendChild(
        createSettingRow({
          label: '一键下载当前作品快捷键',
          desc: '默认按 M 键下载当前播放的视频或图集（支持组合键如 alt+d）',
          control: dlShortcutCtrl,
        }),
      );

      const master = createSwitchControl({
        checked: s.disableNativeHotkeysEnable,
        onChange: (val) => {
          settingsStore.set('disableNativeHotkeysEnable', val);
          showToast(val ? '已开启原生快捷键屏蔽' : '已关闭原生快捷键屏蔽', 'info');
          render();
        },
      });
      card.appendChild(createSettingRow({ label: '启用原生快捷键屏蔽总开关', desc: '仅屏蔽下方勾选的按键', control: master.el }));

      const grid = document.createElement('div');
      grid.className = 'dyw-grid-3';
      grid.style.marginTop = '12px';
      for (const def of NATIVE_HOTKEY_DEFINITIONS) {
        const checked = Boolean(s.disabledNativeHotkeys?.[def.id]);
        const item = document.createElement('label');
        item.style.cssText = 'display:flex;align-items:center;gap:6px;padding:7px 9px;border:1px solid var(--dyw-border);border-radius:8px;cursor:pointer';
        item.innerHTML = `<input type="checkbox" data-hk-id="${escapeHTML(def.id)}" ${checked ? 'checked' : ''}/> <span>${escapeHTML(def.label)} <span class="dyw-muted">(${escapeHTML(def.hint)})</span></span>`;
        grid.appendChild(item);
      }
      grid.addEventListener('change', (ev) => {
        const hkId = ev.target?.dataset?.hkId;
        if (!hkId) return;
        const nextMap = { ...(settingsStore.get('disabledNativeHotkeys') || {}), [hkId]: ev.target.checked };
        settingsStore.set('disabledNativeHotkeys', nextMap);
      });
      card.appendChild(grid);
      root.appendChild(card);
    } else if (subTab === 'spark') {
      const card = document.createElement('div');
      card.className = 'dyw-card dyw-stack';
      card.innerHTML = '<div class="dyw-card-title">聊天自动续火花（支持首页右侧「消息」抽屉与 /chat，每日自动执行一次）</div>';

      const sw = createSwitchControl({
        checked: s.chatAutoSparkEnable,
        onChange: (val) => {
          settingsStore.set('chatAutoSparkEnable', val);
          showToast(val ? '已开启聊天自动续火花' : '已关闭聊天自动续火花', 'info');
        },
      });
      card.appendChild(
        createSettingRow({
          label: '启用自动续火花',
          desc: `开启后每日进入抖音自动检测并发送一次；上次运行：${s.chatAutoSparkLastRun ? formatDate(s.chatAutoSparkLastRun, 'YYYY-MM-DD HH:mm:ss') : '从未运行'}`,
          control: sw.el,
        }),
      );

      const sparkMode = s.chatAutoSparkMode || 'auto_spark';
      const modeSel = document.createElement('select');
      modeSel.className = 'dyw-select';
      modeSel.innerHTML = `
        <option value="auto_spark" ${sparkMode === 'auto_spark' ? 'selected' : ''}>自动检测火花好友（推荐）</option>
        <option value="manual_list" ${sparkMode === 'manual_list' ? 'selected' : ''}>仅指定好友列表</option>
      `;
      modeSel.addEventListener('change', () => {
        settingsStore.set('chatAutoSparkMode', modeSel.value);
        sparkPreview = null;
        showToast('续火花模式已切换', 'success');
        render();
      });
      card.appendChild(
        createSettingRow({
          label: '好友筛选模式',
          desc:
            sparkMode === 'auto_spark'
              ? '自动识别消息列表中所有带火花标识的好友（含橙色与灰色火花），自动跳过今日我方已发过消息的会话'
              : '仅向下方手动配置的目标好友发送续火花消息',
          control: modeSel,
        }),
      );

      const form = document.createElement('div');
      form.className = 'dyw-stack';
      const listFieldHtml =
        sparkMode === 'auto_spark'
          ? `
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">排除名单（不给这些人续火花，每行一个或逗号分隔，支持昵称 / UID / sec_uid）</span>
          <textarea class="dyw-textarea" data-spark="exclude" placeholder="可选：每行填一个不想自动续火花的好友昵称、UID 或 sec_uid">${escapeHTML(s.chatAutoSparkExcludeIds || '')}</textarea>
        </label>`
          : `
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">目标好友 UID / sec_uid / 昵称关键词（每行一个或逗号分隔）</span>
          <textarea class="dyw-textarea" data-spark="uids" placeholder="每行填一个好友 UID、sec_uid 或准确昵称">${escapeHTML(s.chatAutoSparkUserIds || '')}</textarea>
        </label>`;

      form.innerHTML = `
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">自动发送文案</span>
          <input type="text" class="dyw-input" data-spark="text" value="${escapeHTML(s.chatAutoSparkText || '续火花')}"/>
        </label>
        ${listFieldHtml}
        <div class="dyw-row" style="flex-wrap:wrap">
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="run-spark">核对并发送</button>
          <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="preview-spark">检测当前火花好友</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="open-chat">前往抖音私信页 ↗</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="reset-spark">重置今日运行记录</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="diag-spark">复制页面诊断信息</button>
        </div>
      `;
      form.addEventListener('change', (ev) => {
        const k = ev.target?.dataset?.spark;
        if (k === 'text') settingsStore.set('chatAutoSparkText', ev.target.value.trim() || '续火花');
        if (k === 'uids') settingsStore.set('chatAutoSparkUserIds', ev.target.value);
        if (k === 'exclude') settingsStore.set('chatAutoSparkExcludeIds', ev.target.value);
        showToast('续火花配置已保存', 'success');
      });
      form.addEventListener('click', async (ev) => {
        const btn = ev.target?.closest?.('[data-act]');
        const act = btn?.dataset?.act;
        if (!act) return;
        if (act === 'open-chat') {
          window.open('https://www.douyin.com/chat', '_blank', 'noopener');
        } else if (act === 'reset-spark') {
          if (!await confirmDialog({title:'重置今日记录', message:'重置后可能重复发送，确定继续？', danger:true})) return;
          resetSparkLastRun();
          sparkPreview = null;
          showToast('已重置今日运行记录与当日已发缓存', 'info');
          render();
        } else if (act === 'diag-spark') {
          onMinimize?.(true);
          try {
            await new Promise((r) => setTimeout(r, 150));
            const diag = collectSparkDiagnostics();
            const text = JSON.stringify(diag, null, 2);
            await navigator.clipboard?.writeText?.(text);
            showToast(`已复制诊断信息（会话 ${diag.conversationCount} 条，输入框${diag.editor ? '已找到' : '未找到'}）`, 'success');
          } catch {
            showToast('复制诊断信息失败，请允许剪贴板权限', 'warn');
          } finally {
            onMinimize?.(false);
          }
        } else if (act === 'preview-spark') {
          btn.disabled = true;
          onMinimize?.(true);
          try {
            const res = await previewSparkTargets({
              onLog: (msg) => showToast(msg, 'info'),
            });
            sparkPreview = res;
            if (res.status === 'ok') {
              showToast(`扫描完成：共扫描 ${res.totalScanned} 条会话，检测到 ${res.targets.length} 位目标好友`, 'success');
            } else if (res.status === 'not_on_douyin') {
              showToast('请在抖音网页版 (www.douyin.com) 执行检测', 'warn');
            } else {
              showToast('未能打开消息列表，请先点击右上角「消息」图标后再试', 'warn');
            }
          } finally {
            onMinimize?.(false);
            render();
          }
        } else if (act === 'run-spark') {
          btn.disabled = true;
          onMinimize?.(true);
          try {
            const res = await runAutoKeepSpark({
              force: true,
              confirmTargets: (targets, message) => confirmDialog({
                title: '确认发送私信',
                message: `将为以下 ${targets.length} 位好友检查并发送「${message}」。今日已发送的会跳过。\n${targets.join('、')}`,
                confirmText: '确认发送', danger: true,
              }),
              onLog: (msg) => showToast(msg, 'info'),
            });
            if (res.status === 'done') {
              showToast(`续火花完成：检测 ${res.detected} 位，发送 ${res.sent}，跳过 ${res.skipped}，失败 ${res.failed}`, res.failed ? 'warn' : 'success');
            }
          } finally {
            btn.disabled = false;
            onMinimize?.(false);
            render();
          }
        }
      });
      card.appendChild(form);

      if (sparkPreview?.status === 'ok') {
        const previewBox = document.createElement('div');
        previewBox.className = 'dyw-stack';
        previewBox.style.cssText = 'margin-top:4px;padding-top:10px;border-top:1px solid var(--dyw-border);gap:8px;';
        if (!sparkPreview.targets.length) {
          previewBox.innerHTML = `<div class="dyw-muted">本次扫描 ${sparkPreview.totalScanned} 条会话，未检测到匹配的火花好友。</div>`;
        } else {
          const rows = sparkPreview.targets
            .map((t) => {
              const sparkBadge =
                t.sparkState === 'lit'
                  ? `<span class="dyw-badge dyw-badge-warn">🔥 ${t.sparkDays || ''} 已点亮</span>`
                  : t.sparkState === 'unlit'
                    ? `<span class="dyw-badge">🩶 ${t.sparkDays || ''} 待续</span>`
                    : `<span class="dyw-badge dyw-badge-cyan">🔥 ${t.sparkDays || '火花'}</span>`;
              const statusBadge = t.excluded
                ? '<span class="dyw-badge dyw-badge-danger">已排除</span>'
                : sparkMode === 'auto_spark' && t.sparkState === 'lit'
                  ? '<span class="dyw-badge dyw-badge-success">今日已点亮（跳过）</span>'
                  : t.sentToday
                    ? '<span class="dyw-badge dyw-badge-success">今日已续</span>'
                    : '<span class="dyw-badge dyw-badge-accent">待检查发送</span>';
              return `<tr><td>${escapeHTML(t.nickname)}</td><td>${sparkBadge}</td><td>${statusBadge}</td></tr>`;
            })
            .join('');
          previewBox.innerHTML = `
            <div class="dyw-between">
              <span class="dyw-setting-label">本次检测结果（${sparkPreview.targets.length} / ${sparkPreview.totalScanned}）</span>
            </div>
            <table class="dyw-table">
              <thead><tr><th>好友</th><th>火花状态</th><th>计划动作</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          `;
        }
        card.appendChild(previewBox);
      }

      const recentLogs = getLastSparkRunLogs();
      if (recentLogs.length) {
        const logBox = document.createElement('div');
        logBox.className = 'dyw-stack';
        logBox.style.cssText = 'margin-top:4px;padding-top:10px;border-top:1px solid var(--dyw-border);gap:6px;';
        logBox.innerHTML = `
          <span class="dyw-setting-label">最近一次运行日志</span>
          <pre style="margin:0;padding:8px 10px;max-height:140px;overflow:auto;font-size:12px;line-height:1.5;border-radius:8px;background:rgba(0,0,0,0.22);border:1px solid var(--dyw-border);white-space:pre-wrap;">${escapeHTML(recentLogs.join('\n'))}</pre>
        `;
        card.appendChild(logBox);
      }

      root.appendChild(card);
    } else {
      const card = document.createElement('div');
      card.className = 'dyw-card dyw-stack';
      card.innerHTML = `
        <div class="dyw-card-title">全局配置导入 / 导出与重置</div>
        <div class="dyw-muted">包含通用偏好和过滤规则。排除下载器连接及凭据、主播备注、消息设置和历史。请检查规则内容后再分享。</div>
        <div class="dyw-row">
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="export-all">导出脱敏配置 JSON</button>
          <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-act="reset-all">恢复默认设置</button>
        </div>
        <div class="dyw-dropzone" data-role="cfg-drop">点击选择或拖入配置 JSON 文件进行恢复</div>
      `;

      bindJsonDropInput(card.querySelector('[data-role="cfg-drop"]'), async (text) => {
        try {
          const parsed = safeJsonParse(text, null);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('无效的 JSON 配置文件');
          }
          const allowed = portableConfig(parsed);
          const keys = Object.keys(allowed);
          if (!keys.length) throw new Error('没有可恢复的设置');
          if (!await confirmDialog({ title: '预览配置恢复', message:
            '将更新 ' + keys.join('、') + '。如含规则将替换现有列表，导入的 JS 规则保持关闭。下载器连接与消息设置保持原样。',
            confirmText: '确认恢复' })) return;
          const count = gmStore.importAll(allowed);
          if (!count) {
            throw new Error('文件中未找到有效的抖音工作台配置项 (dyw:*)');
          }
          showToast(`已导入 ${count} 项存储配置并立即生效`, 'success');
          render();
        } catch (err) {
          showToast(`导入失败: ${err.message}`, 'error');
        }
      });

      card.addEventListener('click', async (ev) => {
        const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
        if (act === 'export-all') {
          downloadTextFile(JSON.stringify(gmStore.exportAll(), null, 2), `douyin-workbench-config-${Date.now()}.json`);
          showToast('全局配置已导出', 'success');
        } else if (act === 'reset-all') {
          const ok = await confirmDialog({
            title: '确认恢复默认设置',
            message: '将重置所有外观、播放、净化与下载配置为默认值（不会删除收藏快照与主播备注）。',
            confirmText: '确认重置',
            danger: true,
          });
          if (ok) {
            settingsStore.reset();
            showToast('已恢复默认设置', 'success');
            render();
          }
        }
      });
      root.appendChild(card);
    }
  }

  render();
  return () => {};
}

  // ===== src/ui/shell.js =====
const DYW_TABS = [
  { id: 'favorites', label: '收藏管理', icon: DYW_ICONS.fav },
  { id: 'download', label: '下载中心', icon: DYW_ICONS.download },
  { id: 'filter', label: '内容过滤', icon: DYW_ICONS.filter },
  { id: 'live', label: '直播助手', icon: DYW_ICONS.live },
  { id: 'settings', label: '设置', icon: DYW_ICONS.settings },
];

const THEME_CYCLE = ['dark', 'amoled', 'light', 'auto'];
const THEME_LABELS = { dark: '深色', amoled: 'AMOLED 纯黑', light: '浅色', auto: '跟随系统' };

let dywShellMounted = false;
let dywActiveTab = uiPrefsStore.get('lastTab', 'favorites');
if (!DYW_TABS.some(tab => tab.id === dywActiveTab)) dywActiveTab = 'favorites';
let dywLastTool = dywActiveTab === 'settings' ? 'favorites' : dywActiveTab;
let dywRenderId = 0;
let dywBackdropEl = null;
let dywContentEl = null;
let dywTopbarTitleEl = null;
let dywTopbarTabsEl = null;
let dywTopbarStatusEl = null;
let dywTopbarActionsEl = null;
let dywThemeBtnEl = null;
let dywCurrentViewHandle = null;

function resolveTheme(theme) {
  if (theme === 'auto') {
    return window.matchMedia?.('(prefers-color-scheme: light)')?.matches ? 'light' : 'dark';
  }
  return theme || 'dark';
}

function applyThemeToRoot() {
  const root = getWorkbenchRoot();
  if (!root) return;
  const rawTheme = settingsStore.get('theme') || 'dark';
  const resolved = resolveTheme(rawTheme);
  root.setAttribute('data-theme', resolved);
  if (dywThemeBtnEl) {
    dywThemeBtnEl.innerHTML = resolved === 'light' ? DYW_ICONS.sun : DYW_ICONS.moon;
    dywThemeBtnEl.title = `当前主题：${THEME_LABELS[rawTheme] || rawTheme}（点击切换）`;
  }
}

function clearTopbarSlots() {
  if (dywTopbarTabsEl) {
    dywTopbarTabsEl.replaceChildren();
    dywTopbarTabsEl.hidden = true;
  }
  if (dywTopbarStatusEl) {
    dywTopbarStatusEl.textContent = '';
    dywTopbarStatusEl.hidden = true;
  }
  if (dywTopbarActionsEl) {
    dywTopbarActionsEl.replaceChildren();
  }
}

function normalizeViewHandle(result) {
  if (!result) return null;
  if (typeof result === 'function') return { cleanup: result };
  return result;
}

function renderActiveTab(extra = {}) {
  if (!dywContentEl || !dywBackdropEl) return;
  dywCurrentViewHandle?.cleanup?.();
  dywCurrentViewHandle = null;
  clearTopbarSlots();
  dywContentEl.classList.remove('is-flush');

  for (const btn of dywBackdropEl.querySelectorAll('.dyw-nav-item')) {
    const active = btn.dataset.tab === dywActiveTab;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  const tabMeta = DYW_TABS.find((t) => t.id === dywActiveTab) || DYW_TABS[0];
  if (dywTopbarTitleEl) {
    dywTopbarTitleEl.innerHTML = `${tabMeta.icon}<span>${tabMeta.label}</span>`;
  }

  const renderId = ++dywRenderId;
  dywBackdropEl.querySelector('[data-hints]').textContent =
    dywActiveTab === 'favorites' ? '/ 搜索 · Ctrl/⌘+A 全选' : 'Esc 返回';
  const ctx = {
    onNavigate: (tabId, opts) => openWorkbench(tabId, opts),
    onMinimize: (hidden) => {
      if (dywBackdropEl) dywBackdropEl.hidden = Boolean(hidden);
    },
    setHeaderTabs: (node) => {
      if (!dywTopbarTabsEl || renderId !== dywRenderId) return;
      dywTopbarTabsEl.replaceChildren(...(node ? [node] : []));
      dywTopbarTabsEl.hidden = !node;
    },
    setHeaderStatus: (text) => {
      if (!dywTopbarStatusEl || renderId !== dywRenderId) return;
      const str = String(text || '');
      dywTopbarStatusEl.textContent = str;
      dywTopbarStatusEl.hidden = !str;
    },
    setHeaderActions: (...nodes) => {
      if (!dywTopbarActionsEl) return;
      dywTopbarActionsEl.replaceChildren(...nodes.filter(Boolean));
    },
    ...extra,
  };

  if (dywActiveTab === 'favorites') {
    dywCurrentViewHandle = normalizeViewHandle(renderFavManagerView(dywContentEl, ctx));
  } else if (dywActiveTab === 'download') {
    dywCurrentViewHandle = normalizeViewHandle(renderBatchDownloadView(dywContentEl, ctx));
  } else if (dywActiveTab === 'filter') {
    dywCurrentViewHandle = normalizeViewHandle(renderVideoFilterView(dywContentEl, ctx));
  } else if (dywActiveTab === 'live') {
    dywCurrentViewHandle = normalizeViewHandle(renderLiveAssistantView(dywContentEl, ctx));
  } else {
    dywCurrentViewHandle = normalizeViewHandle(renderSettingsView(dywContentEl, ctx));
  }
}
function openWorkbench(tabId = null, extra = {}) {
  if (!dywShellMounted || !dywBackdropEl || !document.body?.contains(dywBackdropEl) || !dywBackdropEl.contains(dywContentEl)) {
    dywShellMounted = false;
    mountWorkbenchUI();
  }
  ensureWorkbenchStyles();
  if (!tabId) {
    const route = parseDouyinRoute();
    if (route.isLive) tabId = 'live';
    else if (route.isSelfUser && route.showTab === 'favorite_collection') tabId = 'favorites';
    else if (route.isVideo || route.isNote || new URL(route.href).searchParams.has('modal_id')) {
      tabId = 'download';
      extra = { ...extra, tab: 'current' };
    } else tabId = dywLastTool;
  }
  if (tabId && DYW_TABS.some((t) => t.id === tabId)) {
    dywActiveTab = tabId;
    if (tabId !== 'settings') { dywLastTool = tabId; uiPrefsStore.set('lastTab', tabId); }
  }
  if (dywBackdropEl) {
    dywBackdropEl.hidden = false;
    renderActiveTab(extra);
  }
}
function closeWorkbench() {
  dywCurrentViewHandle?.cleanup?.();
  dywCurrentViewHandle = null;
  if (dywBackdropEl) dywBackdropEl.hidden = true;
}
function toggleWorkbench(tabId = null) {
  if (!dywBackdropEl || dywBackdropEl.hidden) openWorkbench(tabId);
  else closeWorkbench();
}

let dywMenuRegistered = false;
let dywShellGlobalBound = false;
function mountWorkbenchUI() {
  if (typeof document === 'undefined' || !document.body) return;
  if (dywShellMounted && dywBackdropEl && document.body.contains(dywBackdropEl)) return;
  dywShellMounted = true;

  ensureWorkbenchStyles();
  const root = getWorkbenchRoot();
  root.querySelector('.dyw-backdrop')?.remove();

  const backdrop = document.createElement('div');
  backdrop.className = 'dyw-backdrop';
  backdrop.hidden = true;
  backdrop.innerHTML = `
    <div class="dyw-shell" role="dialog" aria-label="${DYW_NAME}">
      <aside class="dyw-sidebar">
        <div class="dyw-brand">
          <div class="dyw-brand-icon">${DYW_ICONS.logo}</div>
          <div>
            <div class="dyw-brand-title">${DYW_NAME}</div>
            <div class="dyw-brand-sub">v${DYW_VERSION}</div>
          </div>
        </div>
        <nav class="dyw-nav">
          ${DYW_TABS.map(
            (t) => `<button type="button" class="dyw-nav-item" data-tab="${t.id}">${t.icon}<span>${t.label}</span></button>`,
          ).join('')}
        </nav>
        <div class="dyw-sidebar-footer">
          <div>Alt+M 开关面板</div>
          <div data-hints></div>
        </div>
      </aside>
      <main class="dyw-main">
        <header class="dyw-topbar">
          <div class="dyw-topbar-left">
            <div class="dyw-topbar-title" data-role="title"></div>
            <div class="dyw-topbar-tabs" data-role="topbar-tabs" hidden></div>
            <div class="dyw-topbar-status" data-role="topbar-status" hidden></div>
          </div>
          <div class="dyw-topbar-right">
            <div class="dyw-topbar-actions" data-role="topbar-actions"></div>
            <button type="button" class="dyw-btn dyw-btn-ghost dyw-btn-icon" data-act="cycle-theme" aria-label="切换主题">${DYW_ICONS.moon}</button>
            <button type="button" class="dyw-btn dyw-btn-ghost dyw-btn-icon" data-act="close" title="关闭 (Esc)" aria-label="关闭">${DYW_ICONS.close}</button>
          </div>
        </header>
        <div class="dyw-content" data-role="content"></div>
      </main>
    </div>
  `;

  dywBackdropEl = backdrop;
  dywContentEl = backdrop.querySelector('[data-role="content"]');
  dywTopbarTitleEl = backdrop.querySelector('[data-role="title"]');
  dywTopbarTabsEl = backdrop.querySelector('[data-role="topbar-tabs"]');
  dywTopbarStatusEl = backdrop.querySelector('[data-role="topbar-status"]');
  dywTopbarActionsEl = backdrop.querySelector('[data-role="topbar-actions"]');
  dywThemeBtnEl = backdrop.querySelector('[data-act="cycle-theme"]');
  applyThemeToRoot();

  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop || ev.target?.closest?.('[data-act="close"]')) {
      closeWorkbench();
      return;
    }
    if (ev.target?.closest?.('[data-act="cycle-theme"]')) {
      const curr = settingsStore.get('theme') || 'dark';
      const next = THEME_CYCLE[(THEME_CYCLE.indexOf(curr) + 1) % THEME_CYCLE.length];
      settingsStore.set('theme', next);
      showToast(`主题已切换为：${THEME_LABELS[next]}`, 'info', 1800);
      return;
    }
    const navBtn = ev.target?.closest?.('.dyw-nav-item');
    if (navBtn?.dataset?.tab) {
      if (dywActiveTab !== navBtn.dataset.tab) openWorkbench(navBtn.dataset.tab);
    }
  });

  root.appendChild(backdrop);

  mountFloatingDock({
    onOpenTab: (tab) => openWorkbench(tab),
    onQuickDownload: () => triggerQuickDownloadCurrent(),
  });
  initPlayerToolMenu({ onOpenWorkbench: () => openWorkbench() });

  if (!dywShellGlobalBound) {
    dywShellGlobalBound = true;

    document.addEventListener('keydown', (ev) => {
      if (ev.isComposing || ev.defaultPrevented || !dywBackdropEl || dywBackdropEl.hidden) return;
      if (document.querySelector('#dyw-root .dyw-modal-backdrop')) return;

      if (ev.key === 'Escape') {
        if (dywCurrentViewHandle?.clearSelection?.()) {
          ev.preventDefault();
          return;
        }
        ev.preventDefault();
        closeWorkbench();
        return;
      }

      if (isEditableKeyboardTarget(ev.target)) return;

      if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (dywCurrentViewHandle?.focusSearch?.()) {
          ev.preventDefault();
          ev.stopPropagation();
        }
        return;
      }

      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'a') {
        if (dywCurrentViewHandle?.selectAll?.()) {
          ev.preventDefault();
        }
      }
    });

    registerHotkey('open-workbench', 'alt+m', () => toggleWorkbench());
    registerHotkey(
      'quick-download',
      () => (settingsStore.get('enableDownloadShortcut') ? settingsStore.get('downloadShortcut') || 'm' : ''),
      () => {
        triggerQuickDownloadCurrent();
      },
    );

    liveAssistantEvents.on('locate-streamer', ({ key }) => {
      openWorkbench('live', { focusStreamerKey: key });
    });

    playbackEvents.on('toast', ({ message, type }) => {
      if (message) showToast(message, type || 'info', 2200);
    });

    watchSettingsChange(() => applyThemeToRoot());
    window.matchMedia?.('(prefers-color-scheme: light)')?.addEventListener?.('change', () => applyThemeToRoot());
  }

  if (!dywMenuRegistered && typeof GM_registerMenuCommand === 'function') {
    dywMenuRegistered = true;
    GM_registerMenuCommand('打开抖音工作台 (Alt+M)', () => openWorkbench());
    GM_registerMenuCommand('收藏管理', () => openWorkbench('favorites'));
    GM_registerMenuCommand('下载中心', () => openWorkbench('download'));
    GM_registerMenuCommand('内容过滤', () => openWorkbench('filter'));
    GM_registerMenuCommand('直播助手', () => openWorkbench('live'));
    GM_registerMenuCommand('下载当前作品', () => triggerQuickDownloadCurrent());
    GM_registerMenuCommand('设置', () => openWorkbench('settings'));
  }

  setTimeout(() => {
    if (document.body && (!document.getElementById('dyw-root') || !document.body.contains(dywBackdropEl))) {
      dywShellMounted = false;
      mountWorkbenchUI();
    }
  }, 2000);
}

  // ===== src/main.js =====
function bootstrapEarlyHooks() {
  // Must run at document-start before Douyin boots its player & network stack
  installNetworkHook();
  installQualityUnlock();
  installPlaybackNetworkHooks();
  installVideoFilterHook();
  installFavCaptureHook();
}

function bootstrapDomReady() {
  startRouterWatcher();
  initLayoutClean();
  initAutoQuality();
  initPlaybackEnhancements();
  initExtraMediaDownloaders();
  initChatAutoSpark();
  initLiveAssistant();
  mountWorkbenchUI();
}
function startDouyinWorkbench() {
  if (typeof window === 'undefined') return;
  if (!isTopWindow()) return;
  if (window.__DOUYIN_WORKBENCH_LOADED__) return;
  window.__DOUYIN_WORKBENCH_LOADED__ = true;

  bootstrapEarlyHooks();

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootstrapDomReady, { once: true });
    } else {
      bootstrapDomReady();
    }
  }
}

startDouyinWorkbench();
})();
