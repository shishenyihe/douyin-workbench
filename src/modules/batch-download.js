import { createSimpleEmitter, randomSleep } from '../core/utils.js';
import { createPauseController, runWithConcurrency } from '../core/http.js';
import { idbStore } from '../core/storage.js';
import { awemeCache, cacheAwemeItem, normalizeAwemeData, readAwemeInfoFromElement } from '../core/fiber.js';
import { downloadMediaCover, downloadMediaItem, getCurrentActiveMedia } from './downloader.js';

const PROFILE_CARD_SELECTOR = '.waterfall-videoCardContainer[href], a[href*="/video/"][target="_blank"], a[href*="/note/"][target="_blank"]';
const PROFILE_STATE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export function getProfileKey() {
  if (typeof location === 'undefined') return 'global';
  const segs = location.pathname.split('/').filter(Boolean);
  if (segs[0] === 'user' && segs[1]) {
    const tab = new URLSearchParams(location.search).get('showTab') || 'post';
    return `user:${segs[1]}:${tab}`;
  }
  return 'workbench:queue';
}

export function scanProfileFeedCards() {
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

export class BatchDownloadQueue {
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

export const batchDownloadQueue = new BatchDownloadQueue();
