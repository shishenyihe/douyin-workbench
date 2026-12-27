import { isEditableTarget } from './utils.js';
import { settingsStore } from './storage.js';
import { parseDouyinRoute } from './router.js';

export const NATIVE_HOTKEY_DEFINITIONS = [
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

export function parseShortcutString(shortcut) {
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

export function dispatchSyntheticKeyEvent(target, init = {}) {
  if (!target || typeof KeyboardEvent !== 'function') return false;
  const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  ev.__dywSynthetic = true;
  return target.dispatchEvent(ev);
}

export function matchesShortcutEvent(ev, parsed) {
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

export function registerHotkey(id, shortcut, handler, { allowInEditable = false, when = null } = {}) {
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

export function unregisterHotkey(id) {
  dywHotkeys.delete(id);
}

export function ensureHotkeyListener() {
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
