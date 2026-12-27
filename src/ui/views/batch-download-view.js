import { settingsStore } from '../../core/storage.js';
import { onRouteChange } from '../../core/router.js';
import {
  copyToClipboard,
  escapeHTML,
  formatDate,
  normalizeFilename,
  renderTemplateString,
} from '../../core/utils.js';
import { batchDownloadQueue, getProfileKey } from '../../modules/batch-download.js';
import { downloadHistoryStore, getCurrentActiveMedia } from '../../modules/downloader.js';
import { confirmDialog, createSegmentedTabs, showToast } from '../components.js';
import { triggerQuickDownloadCurrent, openMediaDetailModal } from '../player-menu.js';

function buildTemplatePreview(template, maxLength = 80) {
  const sample = {
    nickname: '示例作者',
    uid: '123456789',
    short_id: 'dy_demo',
    id: '7350123456789012345',
    aweme_id: '7350123456789012345',
    tags: '#Vlog #日常',
    desc: '周末城市漫步记录',
    create_time: '2026-06-01_18-30-00',
    create_date_YYYYMMDD: '20260601',
    now_YYYYMMDD: formatDate(Date.now(), 'YYYYMMDD'),
  };
  const rendered = renderTemplateString(template, sample, 'douyin_video');
  return `${normalizeFilename(rendered, { maxLength: Number(maxLength) || 80 })}.mp4`;
}

export function renderBatchDownloadView(container, ctx = {}) {
  let subTab = ctx?.tab || 'queue'; // 'queue' | 'config' | 'history'
  let search = '';
  let isComposing = false;
  let concurrency = batchDownloadQueue.concurrency || 2;
  let downloadType = batchDownloadQueue.downloadType || 'content';

  const root = document.createElement('div');
  root.className = 'dyw-stack';
  container.innerHTML = '';
  container.appendChild(root);

  let queueRefs = null;
  let tabQueueBtn = null;
  let headerSeg = null;
  let searchInputEl = null;

  function syncTopbarChrome() {
    const state = batchDownloadQueue.getSnapshot(downloadType);
    const historyCount = downloadHistoryStore.getAll().length;
    if (!headerSeg) {
      headerSeg = createSegmentedTabs({
        active: subTab,
        options: [
          { value: 'current', label: '当前作品' },
          { value: 'queue', label: `批量队列 (${state.items.length})` },
          { value: 'history', label: `下载记录 (${historyCount})` },
          { value: 'config', label: '下载设置' },
        ],
        onChange: (val) => {
          subTab = val;
          render();
        },
      });
      tabQueueBtn = headerSeg.querySelector('[data-subtab=queue]');
    } else {
      headerSeg.setActive?.(subTab);
      const btns = headerSeg.querySelectorAll('button');
      if (btns[1]) btns[1].textContent = `批量队列 (${state.items.length})`;
      if (btns[2]) btns[2].textContent = `下载记录 (${historyCount})`;
    }
    ctx.setHeaderTabs?.(headerSeg);
    if (ctx?.setHeaderActions) {
      const quickBtn = document.createElement('button');
      quickBtn.type = 'button';
      quickBtn.className = 'dyw-btn dyw-btn-primary dyw-btn-sm';
      quickBtn.textContent = '一键下载当前作品';
      quickBtn.addEventListener('click', () => triggerQuickDownloadCurrent());
      ctx.setHeaderActions(subTab === 'current' ? quickBtn : null);
    }
  }

  function updateHeaderStatus() {
    if (!ctx?.setHeaderStatus) return;
    const state = batchDownloadQueue.getSnapshot(downloadType);
    if (subTab === 'queue') {
      const statusText = state.running
        ? (state.paused ? '已暂停' : `下载中 ${state.counts.doneInRun}/${state.counts.totalInRun}`)
        : `队列 ${state.items.length} · 已选 ${state.counts.selected}`;
      ctx.setHeaderStatus(statusText);
    } else if (subTab === 'history') {
      ctx.setHeaderStatus(`已记录 ${downloadHistoryStore.getAll().length} 条`);
    } else {
      ctx.setHeaderStatus('');
    }
  }

  function renderQueueDynamic() {
    if (!queueRefs) return;
    const state = batchDownloadQueue.getSnapshot(downloadType);
    if (tabQueueBtn) tabQueueBtn.textContent = `批量队列 (${state.items.length})`;
    updateHeaderStatus();

    const doneSet = downloadType === 'cover' ? state.coverDownloadedIds : state.downloadedIds;
    const doneCount = downloadType === 'cover' ? state.counts.coverDownloaded : state.counts.downloaded;
    const filteredItems = state.items.filter((it) => {
      if (!search.trim()) return true;
      const kw = search.toLowerCase();
      return (
        String(it.desc || '').toLowerCase().includes(kw) ||
        String(it.author?.nickname || '').toLowerCase().includes(kw) ||
        String(it.awemeId || '').includes(kw)
      );
    });

    const pct = state.running && state.counts.totalInRun > 0
      ? Math.min(100, Math.round((state.counts.doneInRun / state.counts.totalInRun) * 100))
      : state.counts.total > 0
        ? Math.min(100, Math.round((doneCount / state.counts.total) * 100))
        : 0;

    queueRefs.controls.innerHTML = `
      <div class="dyw-between" style="margin-bottom:10px">
        <div class="dyw-row">
          <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="scan-profile">扫描当前主页作品</button>
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="start" ${state.running || !state.counts.pending ? 'disabled' : ''}>开始下载 (${state.counts.pending})</button>
          ${
            state.running
              ? `<button type="button" class="dyw-btn dyw-btn-sm" data-act="toggle-pause">${state.paused ? '继续' : '暂停'}</button>
                 <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-act="stop">停止</button>`
              : ''
          }
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="retry-failed" ${state.counts.failed && !state.running ? '' : 'disabled'}>重试失败 (${state.counts.failed})</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="clear" ${state.running ? 'disabled' : ''}>清空队列</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="reset-progress" title="清除当前主页的已下载与失败记录">重置进度</button>
        </div>
        <div class="dyw-row">
          <label class="dyw-muted">类型
            <select class="dyw-select" data-role="dl-type" ${state.running ? 'disabled' : ''}>
              <option value="content" ${downloadType === 'content' ? 'selected' : ''}>视频/图集</option>
              <option value="cover" ${downloadType === 'cover' ? 'selected' : ''}>仅封面</option>
            </select>
          </label>
          <label class="dyw-muted">并发数
            <select class="dyw-select" data-role="concurrency">
              ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${concurrency === n ? 'selected' : ''}>${n}</option>`).join('')}
            </select>
          </label>
        </div>
      </div>

      <div class="dyw-progress-bar"><div class="dyw-progress-fill" style="width:${pct}%"></div></div>
      <div class="dyw-between dyw-muted" style="margin-top:6px;font-size:11.5px">
        <span>总计 ${state.counts.total} · 已选 ${state.counts.selected} · 已处理(${downloadType === 'cover' ? '封面' : '内容'}) ${doneCount} · 失败 ${state.counts.failed}</span>
        <span>${pct}%</span>
      </div>
      ${
        state.items.length
          ? `<div class="dyw-matrix" style="margin-top:8px">
              ${state.items
                .map((it) => {
                  const rawSt = state.itemStatuses[it.awemeId] || (doneSet.has(it.awemeId) ? 'success' : state.failedItems[it.awemeId] ? 'failed' : 'pending');
                  const cls = rawSt === 'running' ? 'downloading' : rawSt === 'success' ? 'done' : rawSt;
                  return `<span class="dyw-matrix-cell ${cls}" title="${escapeHTML(it.desc || it.awemeId)}"></span>`;
                })
                .join('')}
            </div>`
          : ''
      }
    `;

    queueRefs.controls.querySelector('[data-role="concurrency"]')?.addEventListener('change', (e) => {
      concurrency = Number(e.target.value) || 2;
    });
    queueRefs.controls.querySelector('[data-role="dl-type"]')?.addEventListener('change', (e) => {
      downloadType = e.target.value;
      renderQueueDynamic();
    });

    queueRefs.tableWrap.innerHTML = filteredItems.length
      ? `<div style="max-height:300px;overflow:auto">
          <table class="dyw-table">
            <thead><tr><th style="width:28px"></th><th>作品标题</th><th>作者</th><th>类型</th><th>状态</th><th style="width:86px">操作</th></tr></thead>
            <tbody>
              ${filteredItems
                .map((it) => {
                  const checked = state.selectedIds.has(it.awemeId);
                  const st = state.itemStatuses[it.awemeId] || (doneSet.has(it.awemeId) ? 'success' : state.failedItems[it.awemeId] ? 'failed' : 'pending');
                  const badgeMap = {
                    pending: '<span class="dyw-badge">待下载</span>',
                    running: '<span class="dyw-badge dyw-badge-cyan">下载中</span>',
                    success: '<span class="dyw-badge dyw-badge-success">已提交</span>',
                    failed: `<span class="dyw-badge dyw-badge-danger" title="${escapeHTML(state.failedItems[it.awemeId]?.message || '')}">失败</span>`,
                  };
                  const itemUrl = `https://www.douyin.com/${it.isPicture ? 'note' : 'video'}/${encodeURIComponent(it.awemeId)}`;
                  return `
                    <tr>
                      <td><input type="checkbox" data-toggle-id="${escapeHTML(it.awemeId)}" ${checked ? 'checked' : ''}/></td>
                      <td>${escapeHTML((it.desc || it.awemeId).slice(0, 48))}</td>
                      <td class="dyw-muted">${escapeHTML(it.author?.nickname || '-')}</td>
                      <td>${it.isPicture ? '图文' : '视频'}</td>
                      <td>${badgeMap[st] || st}</td>
                      <td><button type="button" class="dyw-btn dyw-btn-ghost dyw-btn-sm" data-copy-url="${escapeHTML(itemUrl)}">复制链接</button></td>
                    </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`
      : state.items.length ? '<div class="dyw-muted" style="padding:18px;text-align:center">未匹配到作品，请清空搜索词查看全部队列。</div>'
      : '<div class="dyw-muted" style="padding:18px;text-align:center">队列为空。可在作者主页点击「扫描当前主页作品」，或从「收藏管理」勾选作品推送至此队列。</div>';

    queueRefs.logsWrap.innerHTML = state.logs.length
      ? `<div class="dyw-card">
          <div class="dyw-card-title">任务日志</div>
          <div style="max-height:110px;overflow:auto;font-family:monospace;font-size:11px;color:var(--dyw-text-muted)">
            ${state.logs.slice(-25).reverse().map((l) => `<div>[${formatDate(l.time, 'HH:mm:ss')}] ${escapeHTML(l.message)}</div>`).join('')}
          </div>
        </div>`
      : '';
  }

  function render() {
    const s = settingsStore.getAll();
    const state = batchDownloadQueue.getSnapshot(downloadType);
    queueRefs = null;
    searchInputEl = null;
    root.innerHTML = '';

    syncTopbarChrome();
    updateHeaderStatus();

    if (!ctx?.setHeaderTabs && headerSeg) root.appendChild(headerSeg);
    if (subTab === 'current') {
      const media = getCurrentActiveMedia();
      const panel = document.createElement('div');
      panel.className = 'dyw-card dyw-stack';
      panel.innerHTML = `<strong>${escapeHTML(media?.desc || media?.awemeId || '尚未识别到作品')}</strong>
        <span class="dyw-muted">${media ? escapeHTML(media.author?.nickname || '') : '请在本页打开视频或图集，再刷新作品。'}</span>
        <div class="dyw-row"><button class="dyw-btn" data-refresh>刷新作品</button>
        <button class="dyw-btn" data-detail ${media ? '' : 'disabled'}>作品详情与更多下载</button></div>`;
      panel.querySelector('[data-refresh]').onclick = render;
      panel.querySelector('[data-detail]').onclick = () => openMediaDetailModal(getCurrentActiveMedia());
      root.append(panel);
      return;
    }

    if (subTab === 'queue') {
      const panel = document.createElement('div');
      panel.className = 'dyw-stack';

      const controlsCard = document.createElement('div');
      controlsCard.className = 'dyw-card';

      const listCard = document.createElement('div');
      listCard.className = 'dyw-card';
      listCard.innerHTML = `
        <div class="dyw-between" style="margin-bottom:8px">
          <input type="search" class="dyw-input" style="width:280px" data-role="q-search" value="${escapeHTML(search)}" placeholder="搜索队列中的作品标题/作者/ID..."/>
          <div class="dyw-row">
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="sel-all">全选当前筛选</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="sel-none">取消全选</button>
          </div>
        </div>
        <div data-role="table-wrap"></div>
      `;

      const logsWrap = document.createElement('div');
      panel.append(controlsCard, listCard, logsWrap);
      root.appendChild(panel);

      queueRefs = {
        controls: controlsCard,
        tableWrap: listCard.querySelector('[data-role="table-wrap"]'),
        logsWrap,
      };

      searchInputEl = listCard.querySelector('[data-role="q-search"]');
      searchInputEl.addEventListener('compositionstart', () => {
        isComposing = true;
      });
      searchInputEl.addEventListener('compositionend', (e) => {
        isComposing = false;
        search = e.target.value;
        renderQueueDynamic();
      });
      searchInputEl.addEventListener('input', (e) => {
        search = e.target.value;
        if (!isComposing) renderQueueDynamic();
      });

      panel.addEventListener('change', (ev) => {
        const id = ev.target?.dataset?.toggleId;
        if (id) batchDownloadQueue.setSelected(id, ev.target.checked);
      });
      panel.addEventListener('click', async (ev) => {
        const copyUrl = ev.target?.closest?.('[data-copy-url]')?.dataset?.copyUrl;
        if (copyUrl) {
          const ok = await copyToClipboard(copyUrl);
          showToast(ok ? '已复制作品链接' : '复制失败，请手动复制', ok ? 'success' : 'error', 1800);
          return;
        }
        const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
        if (!act) return;
        const curState = batchDownloadQueue.getSnapshot(downloadType);
        const curFiltered = curState.items.filter((it) => {
          if (!search.trim()) return true;
          const kw = search.toLowerCase();
          return (
            String(it.desc || '').toLowerCase().includes(kw) ||
            String(it.author?.nickname || '').toLowerCase().includes(kw) ||
            String(it.awemeId || '').includes(kw)
          );
        });
        if ((act === 'start' || act === 'retry-failed') && search.trim()) {
          const retry = act === 'retry-failed';
          const done = downloadType === 'cover' ? curState.coverDownloadedIds : curState.downloadedIds;
          const visible = curFiltered.filter(({ awemeId: id }) => retry ? curState.failedItems[id] :
            curState.selectedIds.has(id) && (!done.has(id) || curState.failedItems[id])).length;
          const total = retry ? curState.counts.failed : curState.counts.pending;
          if (total > visible && !await confirmDialog({ title: '确认下载范围',
            message: `即将处理 ${total} 条，其中 ${total - visible} 条被搜索条件隐藏。继续下载全部任务？` })) return;
        }
        if (act === 'scan-profile') {
          const added = batchDownloadQueue.scanCurrentPage();
          showToast(added ? `已扫描并加入 ${added} 个作品` : '未在当前页扫描到新作品，请先向下滚动主页加载更多卡片', added ? 'success' : 'warn');
        } else if (act === 'start') {
          batchDownloadQueue.start({ downloadType, concurrency }).catch((err) => showToast(err.message, 'error'));
        } else if (act === 'toggle-pause') {
          if (curState.paused) batchDownloadQueue.resume();
          else batchDownloadQueue.pause();
        } else if (act === 'stop') {
          batchDownloadQueue.stop();
        } else if (act === 'retry-failed') {
          batchDownloadQueue.start({ downloadType, concurrency, onlyFailed: true }).catch((err) => showToast(err.message, 'error'));
        } else if (act === 'clear') {
          if (curState.items.length && await confirmDialog({ title: '清空队列', message: '移除所有队列作品？保留历史及已处理标记。' })) batchDownloadQueue.clearQueue();
        } else if (act === 'reset-progress') {
          const ok = await confirmDialog({
            title: '重置批量下载进度',
            message: '确定清除当前页面持久化的「已下载」与「失败」状态记录吗？（不会删除已保存到本地的文件）',
            confirmText: '确认重置',
            danger: true,
          });
          if (ok) {
            await batchDownloadQueue.resetProgress();
            showToast('批量下载进度已重置', 'info');
          }
        } else if (act === 'sel-all') {
          batchDownloadQueue.selectMany(curFiltered.map((i) => i.awemeId), true);
        } else if (act === 'sel-none') {
          batchDownloadQueue.selectMany(curFiltered.map((i) => i.awemeId), false);
        }
      });

      renderQueueDynamic();
    } else if (subTab === 'config') {
      const cfg = document.createElement('div');
      cfg.className = 'dyw-stack';
      const initialPreview = buildTemplatePreview(s.filenameTemplate, s.filenameMaxLength);
      cfg.innerHTML = `
        <div class="dyw-card dyw-grid-2">
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">视频清晰度选择策略</span>
            <select class="dyw-select" data-key="downloadVideoMode">
              ${[
                ['max', '最高画质（默认）'],
                ['default', '默认播放流'],
                ['4K', '优先 4K (2160P)'],
                ['2K', '优先 2K (1440P)'],
                ['1080P', '优先 1080P'],
                ['720P', '优先 720P'],
                ['max_file', '最大文件体积'],
                ['min_file', '最小文件体积'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.downloadVideoMode === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">视频编码偏好</span>
            <select class="dyw-select" data-key="videoDownloadCodec">
              ${[
                ['default', '不限制'],
                ['h264_prefer', '优先 H.264（兼容性最好）'],
                ['h265_prefer', '优先 H.265 / HEVC（体积更小）'],
                ['h264', '仅 H.264'],
                ['h265', '仅 H.265'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.videoDownloadCodec === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">图片格式转换（浏览器下载时生效）</span>
            <select class="dyw-select" data-key="imageConvertCodec">
              ${[
                ['default', '保持原格式'],
                ['jpg', '转为 JPG'],
                ['png', '转为 PNG'],
                ['webp', '转为 WebP'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.imageConvertCodec === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">图片长边缩放上限</span>
            <select class="dyw-select" data-key="imageResizeCodec">
              ${[
                ['default', '保持原分辨率'],
                ['2k_max', '最长边 ≤ 2048px'],
                ['1k_max', '最长边 ≤ 1024px'],
                ['960_max', '最长边 ≤ 960px'],
                ['640_max', '最长边 ≤ 640px'],
                ['512_max', '最长边 ≤ 512px'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.imageResizeCodec === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">图片压缩质量 (10-100)</span>
            <input type="number" class="dyw-input" min="10" max="100" data-key="imageQuality" data-type="number" value="${escapeHTML(String(s.imageQuality ?? 85))}"/>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">下载引擎</span>
            <select class="dyw-select" data-key="usingDownloader">
              ${[
                ['browser', '浏览器内置下载（默认）'],
                ['aria2', 'Aria2 JSON-RPC'],
                ['idm', 'IDM (自定义协议调用)'],
                ['bc', 'BitComet WebUI'],
                ['abdm', 'AB Download Manager'],
              ]
                .map(([v, l]) => `<option value="${v}" ${s.usingDownloader === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </label>
          <label class="dyw-stack" style="gap:4px;grid-column:1 / -1">
            <span class="dyw-setting-label">作品文件命名模板（支持 {nickname} {uid} {short_id} {id} {aweme_id} {tags} {desc} {create_time} {create_date_YYYYMMDD} {now_YYYYMMDD}）</span>
            <input type="text" class="dyw-input" data-key="filenameTemplate" value="${escapeHTML(s.filenameTemplate)}"/>
            <div class="dyw-muted" style="font-size:11.5px;margin-top:2px">实时预览：<code data-role="tpl-preview">${escapeHTML(initialPreview)}</code></div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">音频命名模板（支持 {author} {title} {album} {duration}）</span>
            <input type="text" class="dyw-input" data-key="musicFilenameTemplate" value="${escapeHTML(s.musicFilenameTemplate)}"/>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-setting-label">文件名最大长度 (16-180)</span>
            <input type="number" class="dyw-input" min="16" max="180" data-key="filenameMaxLength" data-type="number" value="${escapeHTML(String(s.filenameMaxLength ?? 80))}"/>
          </label>
        </div>

        <div class="dyw-card dyw-grid-2">
          <div style="grid-column:1 / -1;font-weight:700">外部下载器参数（仅选择对应下载引擎时使用）</div>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">Aria2 地址 & 端口</span>
            <div class="dyw-row">
              <input type="text" class="dyw-input" style="flex:1" data-dl="aria2.domain" value="${escapeHTML(s.downloaderConfig.aria2.domain)}"/>
              <input type="text" class="dyw-input" style="width:76px" data-dl="aria2.port" value="${escapeHTML(s.downloaderConfig.aria2.port)}"/>
            </div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">Aria2 RPC Token（可选）</span>
            <input type="password" class="dyw-input" data-dl="aria2.token" value="${escapeHTML(s.downloaderConfig.aria2.token)}"/>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">BitComet 地址 & 端口</span>
            <div class="dyw-row">
              <input type="text" class="dyw-input" style="flex:1" data-dl="bc.domain" value="${escapeHTML(s.downloaderConfig.bc.domain)}"/>
              <input type="text" class="dyw-input" style="width:76px" data-dl="bc.port" value="${escapeHTML(s.downloaderConfig.bc.port)}"/>
            </div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">BitComet 用户名 & 密码</span>
            <div class="dyw-row">
              <input type="text" class="dyw-input" style="flex:1" placeholder="用户名" data-dl="bc.authName" value="${escapeHTML(s.downloaderConfig.bc.authName)}"/>
              <input type="password" class="dyw-input" style="flex:1" placeholder="密码" data-dl="bc.authPass" value="${escapeHTML(s.downloaderConfig.bc.authPass)}"/>
            </div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">AB Download Manager 地址 & 端口</span>
            <div class="dyw-row">
              <input type="text" class="dyw-input" style="flex:1" data-dl="abdm.domain" value="${escapeHTML(s.downloaderConfig.abdm.domain)}"/>
              <input type="text" class="dyw-input" style="width:76px" data-dl="abdm.port" value="${escapeHTML(s.downloaderConfig.abdm.port)}"/>
            </div>
          </label>
          <label class="dyw-stack" style="gap:4px">
            <span class="dyw-muted">IDM 协议调用 ID</span>
            <input type="text" class="dyw-input" data-dl="idm.id" value="${escapeHTML(s.downloaderConfig.idm.id)}"/>
          </label>
        </div>
      `;

      const previewEl = cfg.querySelector('[data-role="tpl-preview"]');
      const tplInput = cfg.querySelector('[data-key="filenameTemplate"]');
      const maxLenInput = cfg.querySelector('[data-key="filenameMaxLength"]');
      const updatePreview = () => {
        if (!previewEl) return;
        previewEl.textContent = buildTemplatePreview(tplInput?.value, maxLenInput?.value);
      };
      tplInput?.addEventListener('input', updatePreview);
      maxLenInput?.addEventListener('input', updatePreview);

      const updateDownloaderFields = () => {
        const engine = cfg.querySelector('[data-key=usingDownloader]').value;
        for (const input of cfg.querySelectorAll('[data-dl]')) {
          input.closest('label').hidden = !input.dataset.dl.startsWith(engine + '.');
          input.closest('.dyw-card').hidden = engine === 'browser';
        }
      };
      updateDownloaderFields();
      cfg.addEventListener('change', (ev) => {
        if (ev.target.dataset.key === 'usingDownloader') updateDownloaderFields();
        const key = ev.target?.dataset?.key;
        if (key) {
          let val = ev.target.value;
          if (ev.target.dataset.type === 'number') {
            val = Number(val);
            if (key === 'imageQuality') val = Math.min(100, Math.max(10, Number.isFinite(val) ? val : 85));
            if (key === 'filenameMaxLength') val = Math.min(180, Math.max(16, Number.isFinite(val) ? val : 80));
            ev.target.value = String(val);
          }
          settingsStore.set(key, val);
          updatePreview();
          showToast('下载设置已保存', 'success');
          return;
        }
        const dlPath = ev.target?.dataset?.dl;
        if (dlPath) {
          const [engine, prop] = dlPath.split('.');
          const nextCfg = structuredClone(settingsStore.get('downloaderConfig'));
          nextCfg[engine][prop] = ev.target.value;
          settingsStore.set('downloaderConfig', nextCfg);
          showToast('外部下载器配置已保存', 'success');
        }
      });
      root.appendChild(cfg);
    } else {
      const history = downloadHistoryStore.getAll();
      const histCard = document.createElement('div');
      histCard.className = 'dyw-card';
      histCard.innerHTML = `
        <div class="dyw-card-title">
          <span>下载提交记录 (${history.length})</span>
          <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-act="clear-hist">清空记录</button>
        </div>
        ${
          history.length
            ? `<table class="dyw-table"><thead><tr><th>作品 ID</th><th>标题</th><th>作者</th><th>下载方式</th><th>时间</th></tr></thead><tbody>
              ${history
                .map(
                  (h) => `<tr><td>${escapeHTML(h.awemeId)}</td><td>${escapeHTML(h.desc || '-')}</td><td>${escapeHTML(h.author || '-')}</td><td>${escapeHTML(h.downloader || '旧记录')}</td><td class="dyw-muted">${formatDate(h.downloadTime, 'YYYY-MM-DD HH:mm')}</td></tr>`,
                )
                .join('')}
              </tbody></table>`
            : '<div class="dyw-muted">暂无下载历史。</div>'
        }
      `;
      histCard.querySelector('[data-act="clear-hist"]')?.addEventListener('click', async () => {
        if (!await confirmDialog({ title: '清空下载记录', message: '清除全部本地记录？不删除文件。', danger: true })) return;
        downloadHistoryStore.clear();
        showToast('已清空下载记录', 'info');
        render();
      });
      root.appendChild(histCard);
    }
  }

  const unsub = batchDownloadQueue.on('change', () => {
    if (subTab === 'queue') renderQueueDynamic();
  });
  const unsubRoute = onRouteChange(() => {
    if (subTab === 'current') render();
    const nextKey = getProfileKey();
    if (!batchDownloadQueue.running && batchDownloadQueue.profileKey !== nextKey) {
      batchDownloadQueue.loadPersistedState(nextKey).catch(() => {});
    }
  });

  render();
  if (!batchDownloadQueue.running) {
    batchDownloadQueue.loadPersistedState(getProfileKey()).catch(() => {});
  }

  return {
    cleanup() {
      unsub();
      unsubRoute();
    },
    focusSearch() {
      if (subTab !== 'queue' || !searchInputEl) return false;
      searchInputEl.focus();
      searchInputEl.select?.();
      return true;
    },
    selectAll() {
      if (subTab !== 'queue') return false;
      const curState = batchDownloadQueue.getSnapshot(downloadType);
      const curFiltered = curState.items.filter((it) => {
        if (!search.trim()) return true;
        const kw = search.toLowerCase();
        return (
          String(it.desc || '').toLowerCase().includes(kw) ||
          String(it.author?.nickname || '').toLowerCase().includes(kw) ||
          String(it.awemeId || '').includes(kw)
        );
      });
      if (!curFiltered.length) return false;
      batchDownloadQueue.selectMany(curFiltered.map((i) => i.awemeId), true);
      return true;
    },
    clearSelection() {
      if (subTab !== 'queue') return false;
      const curState = batchDownloadQueue.getSnapshot(downloadType);
      if (!curState.counts.selected) return false;
      batchDownloadQueue.selectMany(curState.items.map((i) => i.awemeId), false);
      return true;
    },
  };
}
