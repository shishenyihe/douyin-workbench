import { settingsStore } from '../../core/storage.js';
import { downloadTextFile, escapeHTML } from '../../core/utils.js';
import {
  FILTER_RULE_FIELDS,
  FILTER_SCOPES,
  getFilteredSessionCount,
  videoFilterEvents,
  videoFilterRuleStore,
} from '../../modules/video-filter.js';
import { confirmDialog, bindJsonDropInput, createSettingRow, createSwitchControl, openModal, showToast } from '../components.js';

export function renderVideoFilterView(container) {
  const root = document.createElement('div');
  root.className = 'dyw-stack';
  container.innerHTML = '';
  container.appendChild(root);

  function openRuleEditor(existingRule = null) {
    const rule = existingRule || {
      name: '',
      enable: true,
      scopes: ['all'],
      field: 'desc',
      value: '',
      flags: 'i',
      mode: 'match',
    };

    const form = document.createElement('div');
    form.className = 'dyw-stack';
    form.innerHTML = `
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">规则名称</span>
        <input type="text" class="dyw-input" data-f="name" value="${escapeHTML(rule.name)}" placeholder="例如：屏蔽低赞广告或指定关键词"/>
      </label>
      <div class="dyw-grid-2">
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">匹配模式</span>
          <select class="dyw-select" data-f="mode">
            <option value="match" ${rule.mode !== 'custom_fn' ? 'selected' : ''}>字段正则 / 数值 / 布尔匹配</option>
            <option value="custom_fn" ${rule.mode === 'custom_fn' ? 'selected' : ''}>自定义 JS 条件函数</option>
          </select>
        </label>
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">匹配字段</span>
          <select class="dyw-select" data-f="field">
            ${FILTER_RULE_FIELDS.map((f) => `<option value="${escapeHTML(f.key)}" ${rule.field === f.key ? 'selected' : ''}>${escapeHTML(f.label)}</option>`).join('')}
          </select>
        </label>
      </div>
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">匹配表达式（文本支持正则，数值支持 &lt;1000 / &gt;=5000，布尔填 true/false；自定义函数可使用 video/raw 参数并 return true）</span>
        <textarea class="dyw-textarea" data-f="value" placeholder="例如：带货|推广|剧本  或  <500  或  return video.stats.diggCount < 100 && video.durationMs > 60000;">${escapeHTML(rule.value)}</textarea>
      </label>
      <div>
        <div class="dyw-setting-label" style="margin-bottom:6px">生效范围</div>
        <div class="dyw-row">
          ${FILTER_SCOPES.map(
            (sc) => `
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px">
                <input type="checkbox" data-scope="${escapeHTML(sc.id)}" ${(rule.scopes || ['all']).includes(sc.id) ? 'checked' : ''}/> ${escapeHTML(sc.label)}
              </label>`,
          ).join('')}
        </div>
      </div>
    `;

    const foot = document.createElement('div');
    foot.className = 'dyw-row';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'dyw-btn';
    cancelBtn.textContent = '取消';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'dyw-btn dyw-btn-primary';
    saveBtn.textContent = '保存规则';
    foot.append(cancelBtn, saveBtn);

    const dlg = openModal({
      title: existingRule ? '编辑过滤规则' : '新增过滤规则',
      content: form,
      footer: foot,
      width: 620,
    });

    cancelBtn.addEventListener('click', () => dlg.close());

    // Mutual exclusivity between 'all' scope and specific scopes
    form.addEventListener('change', (ev) => {
      const scopeId = ev.target?.dataset?.scope;
      if (!scopeId) return;
      const allCb = form.querySelector('[data-scope="all"]');
      if (scopeId === 'all' && ev.target.checked) {
        form.querySelectorAll('[data-scope]').forEach((cb) => {
          if (cb.dataset.scope !== 'all') cb.checked = false;
        });
      } else if (scopeId !== 'all' && ev.target.checked && allCb) {
        allCb.checked = false;
      }
    });

    saveBtn.addEventListener('click', () => {
      const mode = form.querySelector('[data-f="mode"]').value;
      const field = form.querySelector('[data-f="field"]').value;
      const value = form.querySelector('[data-f="value"]').value.trim();
      if (!value) {
        showToast('匹配表达式或条件函数不能为空', 'warn');
        return;
      }
      if (mode === 'custom_fn') {
        try {
          // Validate syntax before persisting
          new Function('video', 'raw', `return Boolean((function(video, raw){ ${value} })(video, raw));`);
        } catch (err) {
          showToast(`自定义 JS 语法错误：${err.message}`, 'error');
          return;
        }
      } else {
        const fieldMeta = FILTER_RULE_FIELDS.find((f) => f.key === field);
        if (fieldMeta && (fieldMeta.type === 'string' || fieldMeta.type === 'array')) {
          try {
            new RegExp(value, rule.flags || 'i');
          } catch (err) {
            showToast(`正则表达式语法错误：${err.message}`, 'error');
            return;
          }
        }
      }
      const scopes = [...form.querySelectorAll('[data-scope]:checked')].map((c) => c.dataset.scope);
      videoFilterRuleStore.upsert({
        ...rule,
        name: form.querySelector('[data-f="name"]').value.trim() || '自定义规则',
        mode,
        field,
        value,
        scopes: scopes.length ? scopes : ['all'],
      });
      showToast('规则已保存，将在下次刷流时生效', 'success');
      dlg.close();
      render();
    });
  }

  function render() {
    const s = settingsStore.getAll();
    const rules = videoFilterRuleStore.getAll();
    root.innerHTML = '';

    // Quick Presets Card
    const presetCard = document.createElement('div');
    presetCard.className = 'dyw-card';
    presetCard.innerHTML = `
      <div class="dyw-card-title">
        <span>快捷视频流过滤器</span>
        <span class="dyw-badge dyw-badge-cyan" data-role="filter-session-count">本次会话已拦截 ${getFilteredSessionCount()} 条</span>
      </div>
    `;

    const toggleItems = [
      ['videoFilterEnable', '启用视频过滤总开关', '通过网络层 XHR/Fetch 拦截过滤推荐流、关注流、搜索与相关推荐中的目标作品'],
      ['videoFilterBlockAds', '屏蔽广告与商业推广', '自动过滤 is_ads、brand_ad 等推广视频'],
      ['videoFilterBlockLive', '屏蔽推荐流中的直播卡片', '过滤刷视频时穿插的直播间引流卡片'],
      ['videoFilterBlockShop', '屏蔽购物 / 挂车带货视频', '过滤带商品锚点或小黄车推广的作品'],
      ['videoFilterBlockPicture', '屏蔽图文笔记作品', '仅保留短视频，过滤图文模式'],
      ['videoFilterOnlyShowMatched', '反向调试模式（仅显示命中的视频）', '开启后仅保留被规则命中的作品，用于验证自定义规则'],
    ];

    let debugRow;
    for (const [key, label, desc] of toggleItems) {
      const sw = createSwitchControl({
        checked: s[key],
        onChange: (val) => {
          settingsStore.set(key, val);
          showToast('过滤设置已更新', 'success');
        },
      });
      const row = createSettingRow({ label, desc, control: sw.el });
      if (key === 'videoFilterOnlyShowMatched') debugRow = row;
      else presetCard.appendChild(row);
    }

    const minLikesInput = document.createElement('input');
    minLikesInput.type = 'number';
    minLikesInput.className = 'dyw-input';
    minLikesInput.style.width = '110px';
    minLikesInput.min = '0';
    minLikesInput.value = String(s.videoFilterMinLikes || 0);
    minLikesInput.addEventListener('change', () => {
      settingsStore.set('videoFilterMinLikes', Math.max(0, Number(minLikesInput.value) || 0));
      showToast('最低点赞阈值已保存', 'success');
    });
    presetCard.appendChild(
      createSettingRow({
        label: '最低点赞数门槛（0 表示不限制）',
        desc: '自动过滤低于此点赞数的推荐视频',
        control: minLikesInput,
      }),
    );
    root.appendChild(presetCard);

    // Custom Rules Card
    const rulesCard = document.createElement('div');
    rulesCard.className = 'dyw-card';
    rulesCard.innerHTML = `
      <div class="dyw-card-title">
        <span>自定义过滤规则 (${rules.length})</span>
        <div class="dyw-row">
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="add">+ 新增规则</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="export">导出 JSON</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="import">导入 JSON</button>
        </div>
      </div>
      ${
        rules.length
          ? `<table class="dyw-table">
              <thead><tr><th>启用</th><th>规则名称</th><th>字段 / 模式</th><th>条件</th><th>范围</th><th>操作</th></tr></thead>
              <tbody>
                ${rules
                  .map(
                    (r) => `
                    <tr>
                      <td><input type="checkbox" data-toggle="${escapeHTML(r.id)}" ${r.enable ? 'checked' : ''}/></td>
                      <td><strong>${escapeHTML(r.name)}</strong></td>
                      <td class="dyw-muted">${r.mode === 'custom_fn' ? '自定义 JS' : escapeHTML(r.field)}</td>
                      <td style="font-family:monospace;font-size:11.5px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHTML(r.value)}</td>
                      <td>${(r.scopes || ['all']).map((sc) => `<span class="dyw-badge">${escapeHTML(sc)}</span>`).join(' ')}</td>
                      <td>
                        <div class="dyw-row">
                          <button type="button" class="dyw-btn dyw-btn-sm" data-edit="${escapeHTML(r.id)}">编辑</button>
                          <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-del="${escapeHTML(r.id)}">删除</button>
                        </div>
                      </td>
                    </tr>`,
                  )
                  .join('')}
              </tbody>
            </table>`
          : '<div class="dyw-muted" style="padding:14px;text-align:center">暂无自定义规则，点击「+ 新增规则」创建正则、数值或自定义 JS 过滤条件。</div>'
      }
    `;

    rulesCard.addEventListener('change', async (ev) => {
      const id = ev.target?.dataset?.toggle;
      if (id) {
        const rule = rules.find(r => r.id === id);
        if (ev.target.checked && rule?.mode === 'custom_fn' && !await confirmDialog({
          title: '启用自定义脚本', message: '请仅运行已核对的规则。将执行以下内容：\n' + rule.value, confirmText: '启用脚本', danger: true,
        })) { ev.target.checked = false; return; }
        videoFilterRuleStore.toggle(id, ev.target.checked);
        showToast('规则状态已更新', 'info');
      }
    });

    rulesCard.addEventListener('click', (ev) => {
      const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
      if (act === 'add') return openRuleEditor(null);
      if (act === 'export') {
        downloadTextFile(videoFilterRuleStore.exportJSON(), `douyin-filter-rules-${Date.now()}.json`);
        showToast('过滤规则已导出', 'success');
        return;
      }
      if (act === 'import') {
        const drop = document.createElement('div');
        drop.className = 'dyw-dropzone';
        drop.textContent = '导入规则 JSON，脚本规则默认关闭，请审核后手动开启';
        const dlg = openModal({ title: '导入过滤规则 JSON', content: drop, width: 460 });
        bindJsonDropInput(drop, (text) => {
          try {
            const cnt = videoFilterRuleStore.importJSON(text);
            showToast(`已导入 ${cnt} 条规则`, 'success');
            dlg.close();
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        return;
      }

      const editId = ev.target?.closest?.('[data-edit]')?.dataset?.edit;
      if (editId) {
        const found = rules.find((r) => r.id === editId);
        if (found) openRuleEditor(found);
        return;
      }
      const delId = ev.target?.closest?.('[data-del]')?.dataset?.del;
      if (delId) {
        videoFilterRuleStore.remove(delId);
        showToast('规则已删除', 'info');
        render();
      }
    });

    rulesCard.appendChild(debugRow);
    root.appendChild(rulesCard);
  }

  const unsubFilter = videoFilterEvents.on('filtered', ({ count }) => {
    const badge = root.querySelector('[data-role="filter-session-count"]');
    if (badge) badge.textContent = `本次会话已拦截 ${count} 条`;
  });

  render();
  return () => unsubFilter();
}
