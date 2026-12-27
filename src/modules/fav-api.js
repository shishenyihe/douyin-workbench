import { parseDouyinRoute } from '../core/router.js';
import { registerRequestHook, registerResponseHook } from '../core/network-hook.js';
import { dyFetchJson, isRateLimitError, retryOperation } from '../core/http.js';
import { cacheAwemeItem, normalizeAwemeData, readAwemeInfoFromElement } from '../core/fiber.js';
import { settingsStore } from '../core/storage.js';
import { createSimpleEmitter, randomSleep, safeJsonParse, sleep } from '../core/utils.js';
import { DEFAULT_FAV_FOLDER_ID, favSnapshotStore, getFavOwner, isVirtualFavFolderId } from './fav-snapshot.js';

export const favApiEvents = createSimpleEmitter();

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

export function normalizeCollectFolder(raw) {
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

export function normalizeCollectedAweme(raw, folderId = null, source = 'network') {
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

export function installFavCaptureHook() {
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

export async function fetchCollectFolders({ maxPages = 10, controller = null } = {}) {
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

export async function fetchCollectFolderVideos(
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

export async function createCollectFolder(title, { secret = '0' } = {}) {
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

export async function renameCollectFolder(folderId, newTitle) {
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

export async function deleteCollectFolder(folderId) {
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

export async function moveVideosBetweenFolders({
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

export async function cancelCollectVideo(awemeId) {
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

export function isOwnCollectionPage() {
  const route = parseDouyinRoute();
  return route.isSelfUser && route.showTab === 'favorite_collection';
}

export function harvestFavCardsFromDom() {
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
export async function autoScrollCollectPage({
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
