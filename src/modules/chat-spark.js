import { DYW_SPARK_SENT_KEY, gmStore, settingsStore } from '../core/storage.js';
import { findReactFiber, getReactInstance, walkFiberUp } from '../core/fiber.js';
import { onRouteChange, parseDouyinRoute } from '../core/router.js';
import { sleep } from '../core/utils.js';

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

export function getLastSparkRunLogs() {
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

export function parseSparkUserIds(raw) {
  return String(raw || '')
    .split(/[\n,;，；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getLocalDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isSameLocalDay(tsA, tsB = Date.now()) {
  if (!tsA) return false;
  const a = new Date(tsA);
  const b = new Date(tsB);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function getSparkTargetKeys(target) {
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

export function getSparkTargetStableKey(target) {
  return getSparkTargetKeys(target)[0] || '';
}

export function readTodaySentSparkKeys(now = Date.now()) {
  const today = getLocalDateKey(now);
  const saved = gmStore.get(DYW_SPARK_SENT_KEY, null);
  if (!saved || typeof saved !== 'object' || saved.date !== today || !Array.isArray(saved.keys)) {
    return new Set();
  }
  return new Set(saved.keys.map(String).filter(Boolean));
}

export function recordTodaySentSparkKey(keyOrKeys, now = Date.now()) {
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

export function hasRecordedSparkSentToday(target, now = Date.now()) {
  const sent = readTodaySentSparkKeys(now);
  if (!sent.size) return false;
  const keys = getSparkTargetKeys(target);
  return keys.some((k) => sent.has(k));
}

export function clearTodaySentSparkKeys() {
  gmStore.del(DYW_SPARK_SENT_KEY);
}

export function matchesSparkRuleList(target, patterns) {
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

export function extractSparkInfoFromObject(rootObj, maxDepth = 3) {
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

export function extractConversationMetaFromFiberProps(props) {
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

export function classifyColorSparkState(colorStr) {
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

export function cleanExtractedNickname(raw, sparkDays = 0) {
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

export function detectSparkInConversationEl(el) {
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

export function extractNicknameFromConversationEl(el, sparkDays = 0) {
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

export function isSelfMessageCandidate({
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
export function hasSelfMessageTodayInEntries(entries, now = Date.now()) {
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

export function collectSparkDiagnostics() {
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

export async function previewSparkTargets({ onLog } = {}) {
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

export async function runAutoKeepSpark({ force = false, onLog, confirmTargets } = {}) {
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

export function resetSparkLastRun() {
  settingsStore.set('chatAutoSparkLastRun', 0);
  clearTodaySentSparkKeys();
  dywLastSparkLogs = [];
}

export function initChatAutoSpark() {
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
