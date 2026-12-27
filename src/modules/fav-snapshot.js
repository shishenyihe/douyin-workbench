import { idbStore, settingsStore } from '../core/storage.js';

import { getUnsafeWindow } from '../core/utils.js';

const FAV_SNAPSHOT_STORE = 'fav_snapshots';

export function getFavOwner() {
  const win = getUnsafeWindow();
  const uid = win?.__INITIAL_STATE__?.loginUser?.uid ?? win?._SSR_HYDRATED_DATA?.loginUser?.uid;
  if (typeof uid === 'number' && !Number.isSafeInteger(uid)) return '';
  return /^[1-9][0-9]*$/.test(String(uid)) ? String(uid) : '';
}

export const DEFAULT_FAV_FOLDER_ID = '__all__';
export const UNGROUPED_FAV_FOLDER_ID = '__ungrouped__';

export function isVirtualFavFolderId(folderId) {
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
export const favSnapshotStore = {
  exportLegacy: () => legacyFavorites.exportSnapshot(),
  ...Object.fromEntries(Object.keys(legacyFavorites).map(method => [method, (...args) => {
    const scope = scopedFavorites('owner:' + (getFavOwner() || 'unverified') + ':');
    return scope[method](...args);
  }])),
};
