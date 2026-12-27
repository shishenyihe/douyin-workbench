import { chunkArray, escapeCSV, formatDate, formatDuration, randomSleep } from '../core/utils.js';
import { settingsStore } from '../core/storage.js';
import {
  cancelCollectVideo,
  moveVideosBetweenFolders,
} from './fav-api.js';
import { DEFAULT_FAV_FOLDER_ID, UNGROUPED_FAV_FOLDER_ID, getFavOwner } from './fav-snapshot.js';

export function decorateFavItems(items, folders = []) {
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

export function filterFavItems(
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

export function sortFavItems(items, sortKey = 'fav_desc') {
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

export function computeFavStats(items) {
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

export function searchAcrossFolders(items, folders, keyword) {
  const decorated = decorateFavItems(items, folders);
  const hits = filterFavItems(decorated, { folderId: DEFAULT_FAV_FOLDER_ID, keyword });
  return hits;
}

export function findDuplicateVideos(items, folders = []) {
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

export function buildFavExportJSON(items, folders = []) {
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

export function buildFavExportCSV(items, folders = []) {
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

export async function batchOperateFavorites({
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
