import { createPauseController } from '../../core/http.js';
import { copyToClipboard, downloadTextFile, escapeHTML } from '../../core/utils.js';
import {
  applyGroupingPlan,
  buildAiCompactExportJSON,
  buildAutoRuleGroupingPlan,
  buildDouyinAiGroupingPrompt,
  buildGroupingRetryPlan,
  favAiPendingStore,
  parseAndValidateGroupingPlan,
  prepareGroupingExecution,
} from '../../modules/fav-classifier.js';
import { fetchCollectFolders } from '../../modules/fav-api.js';
import { getFavOwner, isVirtualFavFolderId } from '../../modules/fav-snapshot.js';
import { bindJsonDropInput, openModal, showToast } from '../components.js';

export function openAiGroupingModal({ items, allItems = null, folders, currentFolderId, onApplied }) {
  const owner = getFavOwner();
  const wrap = document.createElement('div');
  wrap.className = 'dyw-stack';

  let parsedPlan = null;
  let batchSize = 300;
  let batchIndex = 0;
  let executing = false;
  let activeController = null;
  const validationPool = Array.isArray(allItems) && allItems.length ? allItems : items;
  const pending = favAiPendingStore.get();
  const readableCount = items.filter((i) => i.desc && !/^作品\s+\d{6,}$/.test(i.desc)).length;

  const buildBatchOptionsHtml = () => {
    const totalBatches = Math.max(1, Math.ceil(items.length / batchSize));
    return Array.from({ length: totalBatches }, (_, idx) => {
      const start = idx * batchSize + 1;
      const end = Math.min(items.length, (idx + 1) * batchSize);
      return `<option value="${idx}" ${idx === batchIndex ? 'selected' : ''}>第 ${idx + 1}/${totalBatches} 批（第 ${start}-${end} 条）</option>`;
    }).join('');
  };

  wrap.innerHTML = `
    <div class="dyw-card dyw-stack" style="gap:8px">
      <div class="dyw-card-title" style="margin-bottom:0">
        <span>步骤 1：给 AI 提供精简数据（共 ${items.length} 条 · 含完整标题/话题 ${readableCount} 条）</span>
      </div>
      <div class="dyw-row">
        <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="download-compact">导出 AI 专用精简 JSON（推荐直接上传给 AI）</button>
        <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="copy-prompt">复制当前批次 Prompt</button>
        <button type="button" class="dyw-btn dyw-btn-sm" data-act="download-prompt">导出当前批次 .txt</button>
      </div>
      <div class="dyw-row dyw-muted">
        <label>每批条数：
          <select class="dyw-select" data-role="batch-size">
            <option value="200">200 条/批</option>
            <option value="300" selected>300 条/批</option>
            <option value="500">500 条/批</option>
            <option value="2000">全部一次</option>
          </select>
        </label>
        <label>选择批次：
          <select class="dyw-select" data-role="batch-index">${buildBatchOptionsHtml()}</select>
        </label>
      </div>
      <div class="dyw-muted">提示：「AI 专用精简 JSON」已剔除冗余视频流地址，仅保留 ID、标题、作者与话题（1000+ 条仅约 250KB），可直接上传给 Gemini / ChatGPT / Claude / DeepSeek 一次完成分类！</div>
    </div>

    ${
      pending?.failures?.length
        ? `<div class="dyw-card" style="border-color:rgba(245,158,11,0.45)">
            <div class="dyw-between">
              <div><strong>检测到上次失败记录</strong>：共 ${pending.failures.length} 条未完成迁移</div>
              <div class="dyw-row">
                <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="load-retry">加载重试方案</button>
                <button type="button" class="dyw-btn dyw-btn-sm" data-act="clear-retry">清除</button>
              </div>
            </div>
          </div>`
        : ''
    }

    <div class="dyw-card">
      <div class="dyw-card-title">步骤 2：粘贴或拖入 AI 返回的 JSON 方案</div>
      <div class="dyw-dropzone" data-role="dropzone">点击选择 JSON 文件，或直接将文件拖放至此</div>
      <textarea class="dyw-textarea" style="margin-top:8px;min-height:110px" data-role="json-input" placeholder='{"version":2,"mode":"move","groups":[{"name":"摄影教程","awemeIds":["..."]}]}'></textarea>
      <div class="dyw-row" style="margin-top:8px">
        <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="preview">解析并预览执行计划</button>
      </div>
    </div>

    <div class="dyw-card" data-role="preview-box" hidden></div>
    <div class="dyw-card" data-role="progress-box" hidden></div>
  `;

  const jsonInput = wrap.querySelector('[data-role="json-input"]');
  const previewBox = wrap.querySelector('[data-role="preview-box"]');
  const progressBox = wrap.querySelector('[data-role="progress-box"]');
  const dropzone = wrap.querySelector('[data-role="dropzone"]');
  const batchSizeSel = wrap.querySelector('[data-role="batch-size"]');
  const batchIdxSel = wrap.querySelector('[data-role="batch-index"]');

  batchSizeSel?.addEventListener('change', () => {
    batchSize = Number(batchSizeSel.value) || 300;
    batchIndex = 0;
    batchIdxSel.innerHTML = buildBatchOptionsHtml();
  });
  batchIdxSel?.addEventListener('change', () => {
    batchIndex = Number(batchIdxSel.value) || 0;
  });

  bindJsonDropInput(dropzone, (text) => {
    jsonInput.value = text;
    renderPreview();
  });

  const renderPreview = (forcedPlan = null) => {
    try {
      parsedPlan = forcedPlan || parseAndValidateGroupingPlan(jsonInput.value, validationPool);
      const prep = prepareGroupingExecution(parsedPlan, folders);
      previewBox.hidden = false;
      previewBox.innerHTML = `
        <div class="dyw-card-title">
          <span>步骤 3：预览执行计划（${prep.tasks.length} 个分组 · ${prep.totalItems} 条作品 · 模式: ${prep.mode === 'copy' ? '复制' : '移动'}）</span>
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="execute">开始执行分组</button>
        </div>
        ${
          prep.foldersToCreate.length
            ? `<div class="dyw-muted" style="margin-bottom:8px">将自动新建收藏夹：${prep.foldersToCreate.map((n) => `<span class="dyw-badge dyw-badge-accent">${escapeHTML(n)}</span>`).join(' ')}</div>`
            : ''
        }
        ${
          parsedPlan.warnings?.length
            ? `<div class="dyw-muted" style="color:var(--dyw-warn);margin-bottom:8px">提示：${escapeHTML(parsedPlan.warnings.slice(0, 4).join('；'))}</div>`
            : ''
        }
        <table class="dyw-table">
          <thead><tr><th>目标收藏夹</th><th>状态</th><th>数量</th><th>归类说明</th></tr></thead>
          <tbody>
            ${prep.tasks
              .map(
                (t) => `
                <tr>
                  <td><strong>${escapeHTML(t.folderName)}</strong></td>
                  <td>${t.willCreate ? '<span class="dyw-badge dyw-badge-accent">新建</span>' : '<span class="dyw-badge dyw-badge-success">已有</span>'}</td>
                  <td>${t.awemeIds.length}</td>
                  <td class="dyw-muted">${escapeHTML(t.reason || '-')}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      `;
    } catch (err) {
      previewBox.hidden = false;
      previewBox.innerHTML = `<div style="color:var(--dyw-danger)">校验失败：${escapeHTML(err.message)}</div>`;
      parsedPlan = null;
    }
  };

  wrap.addEventListener('click', async (ev) => {
    const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
    if (!act) return;
    if (act === 'download-compact') {
      const compact = buildAiCompactExportJSON(items, { existingFolders: folders });
      const kb = (compact.length / 1024).toFixed(1);
      downloadTextFile(compact, `douyin-fav-ai-compact-${Date.now()}.json`, 'application/json;charset=utf-8');
      showToast(`已导出 AI 专用精简 JSON（${items.length} 条，约 ${kb} KB）`, 'success');
    } else if (act === 'copy-prompt') {
      const totalBatches = Math.max(1, Math.ceil(items.length / batchSize));
      const prompt = buildDouyinAiGroupingPrompt(items, {
        existingFolders: folders,
        startIndex: batchIndex * batchSize,
        maxItems: batchSize,
        totalBatches,
        batchIndex: batchIndex + 1,
      });
      await copyToClipboard(prompt);
      showToast(`第 ${batchIndex + 1}/${totalBatches} 批 AI Prompt 已复制`, 'success');
    } else if (act === 'download-prompt') {
      const totalBatches = Math.max(1, Math.ceil(items.length / batchSize));
      const prompt = buildDouyinAiGroupingPrompt(items, {
        existingFolders: folders,
        startIndex: batchIndex * batchSize,
        maxItems: batchSize,
        totalBatches,
        batchIndex: batchIndex + 1,
      });
      downloadTextFile(prompt, `douyin-fav-ai-prompt-part${batchIndex + 1}-${Date.now()}.txt`, 'text/plain;charset=utf-8');
      showToast('Prompt 文件已导出', 'success');
    } else if (act === 'load-retry') {
      const retryPlan = buildGroupingRetryPlan(pending);
      if (retryPlan) {
        jsonInput.value = JSON.stringify(retryPlan, null, 2);
        renderPreview(retryPlan);
      }
    } else if (act === 'clear-retry') {
      favAiPendingStore.clear(owner);
      showToast('已清除重试队列', 'info');
      dlg.close();
    } else if (act === 'preview') {
      renderPreview();
    } else if (act === 'execute' && parsedPlan) {
      if (executing) return;
      executing = true;
      const execBtn = ev.target.closest('button');
      if (execBtn) {
        execBtn.disabled = true;
        execBtn.textContent = '执行中...';
      }
      const controller = createPauseController();
      activeController = controller;
      progressBox.hidden = false;
      progressBox.innerHTML = `
        <div class="dyw-between" style="margin-bottom:8px">
          <span data-role="status">准备执行...</span>
          <div class="dyw-row">
            <button type="button" class="dyw-btn dyw-btn-sm" data-role="pause">暂停</button>
            <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-role="abort">中止</button>
          </div>
        </div>
        <div class="dyw-progress-bar"><div class="dyw-progress-fill" data-role="fill" style="width:0%"></div></div>
        <div data-role="live-err" style="display:none;margin-top:8px;padding:6px 10px;border-radius:6px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.35);font-size:12px;color:#fca5a5"></div>
      `;
      const statusEl = progressBox.querySelector('[data-role="status"]');
      const fillEl = progressBox.querySelector('[data-role="fill"]');
      const liveErrEl = progressBox.querySelector('[data-role="live-err"]');
      const pauseBtn = progressBox.querySelector('[data-role="pause"]');
      const abortBtn = progressBox.querySelector('[data-role="abort"]');

      pauseBtn.addEventListener('click', () => {
        if (controller.isPaused()) {
          controller.resume();
          pauseBtn.textContent = '暂停';
        } else {
          controller.pause();
          pauseBtn.textContent = '继续';
        }
      });
      abortBtn.addEventListener('click', () => controller.abort());

      try {
        let activeFolders = folders;
        if (!activeFolders?.length) {
          try {
            const latest = await fetchCollectFolders({ maxPages: 3 });
            if (latest?.length) activeFolders = latest;
          } catch {
            // proceed with current folders list
          }
        }
        if (!owner || owner !== getFavOwner()) throw new Error('无法确认原登录账号，请重新同步后分类');
        const res = await applyGroupingPlan({
          plan: parsedPlan,
          existingFolders: activeFolders,
          fromFolderId: isVirtualFavFolderId(currentFolderId) ? null : currentFolderId,
          controller,
          onProgress: ({ done, total, succeeded, failed, folderName, lastError }) => {
            const pct = total ? Math.round((done / total) * 100) : 100;
            fillEl.style.width = `${pct}%`;
            statusEl.textContent = `正在处理「${folderName}」(${done}/${total}) · 成功 ${succeeded} · 失败 ${failed}`;
            if (lastError && liveErrEl) {
              liveErrEl.style.display = 'block';
              liveErrEl.textContent = `最近错误：${lastError}`;
            }
          },
        });
        statusEl.textContent = `执行完成：成功 ${res.succeeded}/${res.total}，失败 ${res.failures.length}${res.createdFolders.length ? `，新建 ${res.createdFolders.length} 个收藏夹` : ''}`;
        fillEl.style.width = '100%';
        if (res.failures.length) {
          const reasonCounts = new Map();
          for (const f of res.failures) {
            const key = String(f.reason || '未知错误');
            reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
          }
          const summaryHtml = [...reasonCounts.entries()]
            .slice(0, 5)
            .map(([reason, cnt]) => `<li>${escapeHTML(reason)}（${cnt} 条）</li>`)
            .join('');
          const errBox = document.createElement('div');
          errBox.style.cssText = 'margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.35);font-size:12px;color:#fca5a5';
          errBox.innerHTML = `<div style="font-weight:600;margin-bottom:4px">失败原因汇总：</div><ul style="margin:0;padding-left:18px">${summaryHtml}</ul>`;
          progressBox.appendChild(errBox);
        }
        showToast(`AI 分组执行完成：成功 ${res.succeeded} 条`, res.failures.length ? 'warn' : 'success');
        onApplied?.(res);
      } catch (err) {
        statusEl.textContent = `已中止/失败：${err.message}`;
        showToast(err.message, 'warn');
      } finally {
        executing = false;
        activeController = null;
        if (execBtn) {
          execBtn.disabled = false;
          execBtn.textContent = '开始执行分组';
        }
      }
    }
  });

  const dlg = openModal({
    title: 'AI 智能整理收藏夹',
    content: wrap,
    width: 760,
    onClose: () => {
      activeController?.abort();
    },
  });
  return dlg;
}

export function openAutoRuleClassifierModal({ items, folders, currentFolderId, onApplied }) {
  const owner = getFavOwner();
  const wrap = document.createElement('div');
  wrap.className = 'dyw-stack';

  let currentPlan = null;
  let executing = false;
  let activeController = null;

  wrap.innerHTML = `
    <div class="dyw-card">
      <div class="dyw-row">
        <label>归类维度：
          <select class="dyw-select" data-role="strategy">
            <option value="hashtag">按热门 #话题标签 归类</option>
            <option value="author">按作者昵称归类</option>
            <option value="media_type">按类型（视频 / 图文）归类</option>
          </select>
        </label>
        <label>最小成组数：
          <input type="number" class="dyw-input" data-role="min-size" value="3" min="1" max="50" style="width:68px"/>
        </label>
        <label>最多分组数：
          <input type="number" class="dyw-input" data-role="max-groups" value="15" min="2" max="40" style="width:68px"/>
        </label>
        <label>操作模式：
          <select class="dyw-select" data-role="mode">
            <option value="move">移动到目标夹</option>
            <option value="copy">复制到目标夹</option>
          </select>
        </label>
        <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="generate">生成预分类方案</button>
      </div>
    </div>
    <div class="dyw-card" data-role="result-box">
      <div class="dyw-muted">选择归类维度后点击「生成预分类方案」预览结果，确认后再批量执行。</div>
    </div>
    <div class="dyw-card" data-role="rule-progress-box" hidden></div>
  `;

  const resultBox = wrap.querySelector('[data-role="result-box"]');
  const progressBox = wrap.querySelector('[data-role="rule-progress-box"]');

  const regenerate = () => {
    const strategy = wrap.querySelector('[data-role="strategy"]').value;
    const minGroupSize = Math.max(1, Number(wrap.querySelector('[data-role="min-size"]').value) || 3);
    const maxGroups = Math.max(2, Number(wrap.querySelector('[data-role="max-groups"]').value) || 15);
    const mode = wrap.querySelector('[data-role="mode"]').value;
    currentPlan = buildAutoRuleGroupingPlan(items, { strategy, minGroupSize, maxGroups, mode });
    const prep = prepareGroupingExecution(currentPlan, folders);

    resultBox.innerHTML = `
      <div class="dyw-card-title">
        <span>预分类结果（共 ${prep.tasks.length} 组 · ${prep.totalItems} 条）</span>
        <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="apply">执行自动归类</button>
      </div>
      <table class="dyw-table">
        <thead><tr><th>收藏夹名</th><th>状态</th><th>作品数</th></tr></thead>
        <tbody>
          ${prep.tasks
            .map(
              (t) => `
              <tr>
                <td>${escapeHTML(t.folderName)}</td>
                <td>${t.willCreate ? '<span class="dyw-badge dyw-badge-accent">新建</span>' : '<span class="dyw-badge dyw-badge-success">已有</span>'}</td>
                <td>${t.awemeIds.length}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    `;
  };

  wrap.addEventListener('click', async (ev) => {
    const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
    if (act === 'generate') {
      if (!executing) regenerate();
    } else if (act === 'apply' && currentPlan) {
      if (executing) return;
      executing = true;
      const btn = ev.target.closest('button');
      if (btn) {
        btn.disabled = true;
        btn.textContent = '执行中...';
      }
      const controller = createPauseController();
      activeController = controller;
      progressBox.hidden = false;
      progressBox.innerHTML = `
        <div class="dyw-between" style="margin-bottom:8px">
          <span data-role="r-status">准备执行...</span>
          <div class="dyw-row">
            <button type="button" class="dyw-btn dyw-btn-sm" data-role="r-pause">暂停</button>
            <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-role="r-abort">中止</button>
          </div>
        </div>
        <div class="dyw-progress-bar"><div class="dyw-progress-fill" data-role="r-fill" style="width:0%"></div></div>
      `;
      const statusEl = progressBox.querySelector('[data-role="r-status"]');
      const fillEl = progressBox.querySelector('[data-role="r-fill"]');
      const pauseBtn = progressBox.querySelector('[data-role="r-pause"]');
      const abortBtn = progressBox.querySelector('[data-role="r-abort"]');

      pauseBtn.addEventListener('click', () => {
        if (controller.isPaused()) {
          controller.resume();
          pauseBtn.textContent = '暂停';
        } else {
          controller.pause();
          pauseBtn.textContent = '继续';
        }
      });
      abortBtn.addEventListener('click', () => controller.abort());

      try {
        if (!owner || owner !== getFavOwner()) throw new Error('无法确认原登录账号，请重新同步后分类');
        const res = await applyGroupingPlan({
          plan: currentPlan,
          existingFolders: folders,
          fromFolderId: isVirtualFavFolderId(currentFolderId) ? null : currentFolderId,
          controller,
          onProgress: ({ done, total, succeeded, failed, folderName }) => {
            const pct = total ? Math.round((done / total) * 100) : 100;
            fillEl.style.width = `${pct}%`;
            statusEl.textContent = `正在归类「${folderName}」(${done}/${total}) · 成功 ${succeeded} · 失败 ${failed}`;
          },
        });
        fillEl.style.width = '100%';
        statusEl.textContent = `自动归类完成：成功 ${res.succeeded}/${res.total}，失败 ${res.failures.length}`;
        showToast(`自动归类完成：成功 ${res.succeeded}/${res.total}`, res.failures.length ? 'warn' : 'success');
        onApplied?.(res);
        if (!res.failures.length) dlg.close();
      } catch (err) {
        statusEl.textContent = `已中止/失败：${err.message}`;
        showToast(`执行失败: ${err.message}`, 'warn');
      } finally {
        executing = false;
        activeController = null;
        if (btn) {
          btn.disabled = false;
          btn.textContent = '执行自动归类';
        }
      }
    }
  });

  const dlg = openModal({
    title: '规则自动分类（话题 / 作者 / 类型）',
    content: wrap,
    width: 680,
    onClose: () => {
      activeController?.abort();
    },
  });
  regenerate();
  return dlg;
}
