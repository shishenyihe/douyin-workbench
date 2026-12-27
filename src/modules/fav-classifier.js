import { DYW_FAV_AI_PENDING_KEY, gmStore, settingsStore } from '../core/storage.js';
import { randomSleep } from '../core/utils.js';
import { createCollectFolder, moveVideosBetweenFolders } from './fav-api.js';
import { getFavOwner, isVirtualFavFolderId } from './fav-snapshot.js';

export const FAV_AI_PROMPT_TEMPLATE = `你是一个专业的短视频内容整理助手。我会提供一批抖音收藏夹里的作品列表（含 awemeId、标题文案、作者、话题标签）。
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

export function buildDouyinAiGroupingPrompt(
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

export function buildAiCompactExportJSON(items, { existingFolders = [] } = {}) {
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

export function parseAndValidateGroupingPlan(rawInput, validItems = null) {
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

export function prepareGroupingExecution(plan, existingFolders = []) {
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
export const favAiPendingStore = {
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

export function buildGroupingRetryPlan(pending) {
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

export async function applyGroupingPlan({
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
export function buildAutoRuleGroupingPlan(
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
