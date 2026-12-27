import { uiPrefsStore, settingsStore } from '../../core/storage.js';
import { createPauseController } from '../../core/http.js';
import {
  computeRangeSelection,
  debounce,
  downloadTextFile,
  escapeHTML,
  formatCount,
  formatDate,
  formatDuration,
  safeJsonParse,
} from '../../core/utils.js';
import {
  autoScrollCollectPage,
  createCollectFolder,
  deleteCollectFolder,
  favApiEvents,
  fetchCollectFolders,
  fetchCollectFolderVideos,
  isOwnCollectionPage,
  renameCollectFolder,
} from '../../modules/fav-api.js';
import {
  DEFAULT_FAV_FOLDER_ID,
  favSnapshotStore,
  getFavOwner,
  isVirtualFavFolderId,
  UNGROUPED_FAV_FOLDER_ID,
} from '../../modules/fav-snapshot.js';
import {
  batchOperateFavorites,
  buildFavExportCSV,
  computeFavStats,
  decorateFavItems,
  filterFavItems,
  findDuplicateVideos,
  sortFavItems,
} from '../../modules/fav-manager.js';
import { batchDownloadQueue } from '../../modules/batch-download.js';
import {
  bindJsonDropInput,
  confirmDialog,
  createSegmentedTabs,
  getWorkbenchRoot,
  openModal,
  promptDialog,
  showToast,
} from '../components.js';
import { DYW_ICONS } from '../icons.js';
import { openAiGroupingModal, openAutoRuleClassifierModal } from './fav-classifier-panels.js';

let favSession = null;

export function renderFavManagerView(container, { onNavigate, onMinimize, setHeaderStatus, setHeaderTabs, setHeaderActions } = {}) {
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
