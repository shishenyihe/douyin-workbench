import { DYW_FILTER_RULES_KEY, gmStore, settingsStore } from '../core/storage.js';
import { registerResponseHook } from '../core/network-hook.js';
import { cacheAwemeItem, normalizeAwemeData } from '../core/fiber.js';
import { createSimpleEmitter, generateUUID, safeJsonParse } from '../core/utils.js';

export const videoFilterEvents = createSimpleEmitter();

export const FILTER_SCOPES = [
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

export const FILTER_RULE_FIELDS = [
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

export const videoFilterRuleStore = {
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

export function getFilteredSessionCount() {
  return dywFilteredSessionCount;
}

export function detectFeedScope(url) {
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

export function evaluateNumericCondition(actual, expr) {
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

export function evaluateFilterRule(norm, rule, scope = 'all') {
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

export function checkAwemeAgainstRules(rawOrNorm, { settings = settingsStore.getAll(), rules = videoFilterRuleStore.getAll(), scope = 'all' } = {}) {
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

export function filterAwemeList(list, { settings = settingsStore.getAll(), rules = videoFilterRuleStore.getAll(), scope = 'all' } = {}) {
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

export function installVideoFilterHook() {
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
