export const DYW_VERSION = '1.1.0';
export const DYW_NAME = '抖音工作台';

export function getUnsafeWindow() {
  if (typeof unsafeWindow !== 'undefined' && unsafeWindow) return unsafeWindow;
  if (typeof window !== 'undefined') return window;
  return globalThis;
}

export function isTopWindow() {
  try {
    const win = getUnsafeWindow();
    return win.top === win.self;
  } catch {
    return true;
  }
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function randomSleep(minMs = 250, maxMs = 600) {
  const min = Math.max(0, Number(minMs) || 0);
  const max = Math.max(min, Number(maxMs) || min);
  const delay = min + Math.floor(Math.random() * (max - min + 1));
  return sleep(delay);
}

export function debounce(fn, wait = 200) {
  let timer = null;
  return function debounced(...args) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(this, args);
    }, wait);
  };
}

export function throttle(fn, limit = 300) {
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

export function chunkArray(list, size = 20) {
  const n = Math.max(1, Number(size) || 20);
  const out = [];
  for (let i = 0; i < list.length; i += n) {
    out.push(list.slice(i, i + n));
  }
  return out;
}

export function safeJsonParse(raw, fallback = null) {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeRegExp(str) {
  return String(str ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function escapeCSV(value) {
  const text = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/[",\n]/.test(text)) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

export function formatDate(input, format = 'YYYY-MM-DD HH:mm:ss') {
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

export function formatDuration(rawDuration) {
  const num = Number(rawDuration);
  if (!Number.isFinite(num) || num <= 0) return '00:00';
  const totalSec = Math.max(1, Math.round(num >= 1000 ? num / 1000 : num));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (v) => String(v).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '-';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(num) / Math.log(1024)));
  const val = num / Math.pow(1024, idx);
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

export function formatCount(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return String(Math.floor(n));
}

export function toShortId(bigintStr) {
  try {
    return BigInt(String(bigintStr)).toString(36);
  } catch {
    return String(bigintStr || '');
  }
}

export function generateUUID() {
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

export function truncateUtf16(value, maxLength = 80) {
  const str = String(value ?? '');
  if (str.length <= maxLength) return str;
  let out = '';
  for (const ch of str) {
    if (out.length + ch.length > maxLength) break;
    out += ch;
  }
  return out;
}

export function normalizeBasename(name, { maxLength = 80, replacementChar = '_', fallback = 'douyin_file' } = {}) {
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

export function normalizeFilename(name, { maxLength = 120, replacementChar = '_', fallback = 'douyin_file' } = {}) {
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

export function normalizePathSegment(name, { maxLength = 80, replacementChar = '_' } = {}) {
  let clean = String(name ?? '')
    .replace(ILLEGAL_FILENAME_RE, replacementChar)
    .trim()
    .replace(/^\.+|[.\s]+$/g, '');
  if (!clean || clean === '.' || clean === '..') clean = 'unknown';
  if (RESERVED_FILENAME_RE.test(clean)) clean = `${replacementChar}${clean}`;
  return truncateUtf16(clean, maxLength) || 'unknown';
}

export function renderTemplateString(template, context = {}, fallback = '') {
  const tpl = String(template || '').trim();
  if (!tpl) return fallback;
  return tpl.replace(/\$\{([a-zA-Z0-9_.-]+)\}|\{([a-zA-Z0-9_.-]+)\}/g, (_m, k1, k2) => {
    const key = k1 || k2;
    const val = context[key];
    return val === undefined || val === null ? '' : String(val);
  });
}

export function fixHttpUrl(url) {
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

export function cleanShareUrl(url) {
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

export function cleanShareText(text) {
  const raw = String(text ?? '');
  if (!raw || !/douyin\.com/i.test(raw)) return raw;
  return raw.replace(/https?:\/\/[^\s"'<>]*douyin\.com[^\s"'<>]*/gi, (matched) => {
    const trailMatch = matched.match(/[.,;:!?)\]}>，。；：！？】》」』]+$/);
    const trail = trailMatch ? trailMatch[0] : '';
    const core = trail ? matched.slice(0, -trail.length) : matched;
    return `${cleanShareUrl(core)}${trail}`;
  });
}

export async function copyToClipboard(text) {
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

export function downloadTextFile(content, filename = 'export.txt', mime = 'text/plain;charset=utf-8') {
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

export function createSimpleEmitter() {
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

export function isEditableTarget(target) {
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

export function addStyleTag(idOrCss, maybeCss = undefined) {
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

export function computeRangeSelection(orderedKeys, anchorKey, targetKey, targetChecked = true, currentSet = new Set()) {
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
