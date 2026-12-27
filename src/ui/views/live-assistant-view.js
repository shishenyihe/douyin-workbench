import { parseDouyinRoute } from '../../core/router.js';
import { settingsStore } from '../../core/storage.js';
import { copyToClipboard, escapeHTML, formatDate } from '../../core/utils.js';
import {
  extractCurrentLiveStreamUrls,
  extractLiveRoomKey,
  liveAssistantEvents,
  liveInfoStore,
  livePinsStore,
} from '../../modules/live-assistant.js';
import { createSegmentedTabs, createSettingRow, createSwitchControl, openModal, showToast } from '../components.js';

export function renderLiveAssistantView(container, { focusStreamerKey = '' } = {}) {
  let subTab = !focusStreamerKey && parseDouyinRoute().isLiveRoom ? 'room' : 'follow'; // 'follow' | 'room' | 'streams'
  let keyword = focusStreamerKey || '';
  let isComposing = false;
  let followRefs = null;

  const root = document.createElement('div');
  root.className = 'dyw-stack';
  container.innerHTML = '';
  container.appendChild(root);

  function openAddStreamerModal() {
    const form = document.createElement('div');
    form.className = 'dyw-stack';
    form.innerHTML = `
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">主播直播间 URL 或房间号</span>
        <input type="text" class="dyw-input" data-f="url" placeholder="例如 https://live.douyin.com/123456 或 123456"/>
      </label>
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">自定义备注名（可选）</span>
        <input type="text" class="dyw-input" data-f="nick" placeholder="留空则保留原名"/>
      </label>
      <label class="dyw-stack" style="gap:4px">
        <span class="dyw-setting-label">置顶优先级</span>
        <select class="dyw-select" data-f="tier">
          <option value="1" selected>优先级 1 (最高)</option>
          <option value="2">优先级 2</option>
          <option value="0">普通</option>
        </select>
      </label>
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
    saveBtn.textContent = '添加主播';
    foot.append(cancelBtn, saveBtn);

    const dlg = openModal({ title: '添加置顶 / 备注主播', content: form, footer: foot, width: 460 });
    cancelBtn.addEventListener('click', () => dlg.close());
    saveBtn.addEventListener('click', () => {
      const rawUrl = form.querySelector('[data-f="url"]').value;
      const key = extractLiveRoomKey(rawUrl);
      if (!key) {
        showToast('未识别到有效房间号', 'warn');
        return;
      }
      const nick = form.querySelector('[data-f="nick"]').value.trim();
      const tier = Number(form.querySelector('[data-f="tier"]').value) || 0;
      liveInfoStore.upsert(key, { nickname: nick });
      livePinsStore.setTier(key, tier);
      showToast(`已添加主播 ${key}`, 'success');
      dlg.close();
    });
    setTimeout(() => form.querySelector('[data-f="url"]')?.focus(), 0);
  }

  function renderFollowTableOnly() {
    if (!followRefs) return;
    const pins = livePinsStore.getAll();
    const infoMap = liveInfoStore.getAll();
    if (followRefs.countTitle) {
      followRefs.countTitle.textContent = `关注页直播置顶与备注管理（已记录 ${Object.keys(infoMap).length} 位主播）`;
    }

    const keys = [...new Set([...pins.tier1, ...pins.tier2, ...Object.keys(infoMap)])].filter((k) => {
      if (!keyword.trim()) return true;
      const kw = keyword.toLowerCase();
      const rec = infoMap[k] || {};
      return (
        k.toLowerCase().includes(kw) ||
        String(rec.realname || '').toLowerCase().includes(kw) ||
        String(rec.nickname || '').toLowerCase().includes(kw)
      );
    });

    followRefs.tableWrap.innerHTML = keys.length
      ? `<div style="max-height:330px;overflow:auto">
          <table class="dyw-table">
            <thead><tr><th>房间号</th><th>原名（曾用名）</th><th>自定义备注</th><th>置顶优先级</th><th>最近开播</th><th>操作</th></tr></thead>
            <tbody>
              ${keys
                .map((k) => {
                  const rec = infoMap[k] || {};
                  const tier = pins.tier1.includes(k) ? 1 : pins.tier2.includes(k) ? 2 : 0;
                  return `
                    <tr>
                      <td><a href="https://live.douyin.com/${escapeHTML(k)}" target="_blank" rel="noopener" style="color:var(--dyw-cyan);text-decoration:none">${escapeHTML(k)}</a></td>
                      <td>${escapeHTML(rec.realname || '-')}${rec.realname2 ? `<div class="dyw-muted" style="font-size:10.5px">曾: ${escapeHTML(rec.realname2)}</div>` : ''}</td>
                      <td><input type="text" class="dyw-input" style="width:130px;padding:3px 7px" data-nick="${escapeHTML(k)}" value="${escapeHTML(rec.nickname || '')}" placeholder="输入备注"/></td>
                      <td>
                        <select class="dyw-select" style="padding:3px 7px" data-tier="${escapeHTML(k)}">
                          <option value="0" ${tier === 0 ? 'selected' : ''}>普通</option>
                          <option value="1" ${tier === 1 ? 'selected' : ''}>优先级 1 (最高)</option>
                          <option value="2" ${tier === 2 ? 'selected' : ''}>优先级 2</option>
                        </select>
                      </td>
                      <td class="dyw-muted">${rec.lastlive ? formatDate(rec.lastlive, 'MM-DD HH:mm') : '-'}</td>
                      <td><button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-del="${escapeHTML(k)}">删除</button></td>
                    </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`
      : '<div class="dyw-muted" style="padding:18px;text-align:center">暂无匹配主播记录。浏览抖音关注页直播列表时会自动记录主播名与开播时间，也可点击「+ 添加主播」。</div>';
  }

  function render() {
    const s = settingsStore.getAll();
    followRefs = null;
    root.innerHTML = '';

    root.appendChild(
      createSegmentedTabs({
        active: subTab,
        options: [
          { value: 'room', label: '当前直播间' },
          { value: 'follow', label: '关注与备注' },
          { value: 'streams', label: '直播流地址解析' },
        ],
        onChange: (val) => {
          subTab = val;
          render();
        },
      }),
    );

    if (subTab === 'follow') {
      const card = document.createElement('div');
      card.className = 'dyw-stack';

      const mainCard = document.createElement('div');
      mainCard.className = 'dyw-card';
      mainCard.innerHTML = `
        <div class="dyw-card-title">
          <span data-role="count-title"></span>
          <div class="dyw-row">
            <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="add-streamer">+ 添加主播</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="batch-io">批量导入 / 导出备注</button>
          </div>
        </div>
        <div class="dyw-row" style="margin-bottom:10px">
          <input type="search" class="dyw-input" style="flex:1" data-role="search" value="${escapeHTML(keyword)}" placeholder="按房间号、原名或备注搜索主播..."/>
          <span class="dyw-muted">排序规则：优先级1 → 优先级2 → 福袋 → 红包 → 其他</span>
        </div>
        <div data-role="table-wrap"></div>
      `;
      card.appendChild(mainCard);

      followRefs = {
        countTitle: mainCard.querySelector('[data-role="count-title"]'),
        tableWrap: mainCard.querySelector('[data-role="table-wrap"]'),
      };

      const toggleBox = document.createElement('div');
      toggleBox.className = 'dyw-card';
      toggleBox.innerHTML = '<div class="dyw-card-title">关注页与直播广场行为</div>';
      for (const [key, label, desc] of [
        ['liveFollowPinEnable', '启用关注页直播排序与备注替换', '自动按优先级/福袋/红包排序（Flex/Grid 优先零侵入 CSS order），并替换主播备注名'],
        ['liveFollowHideNonLive', '关注页隐藏非直播中条目', '隐藏未开播 / 离线 / 回放条目'],
        ['liveHomeHideFollowed', '直播首页淡化 30 天内已关注/开播过的主播', '方便在直播广场发现新主播（悬停可恢复清晰）'],
        ['liveHomeHighlightFollowBadge', '直播首页金色高亮「你的关注」卡片', '快速识别首页推荐流里的已关注主播'],
      ]) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (v) => {
            settingsStore.set(key, v);
            showToast('设置已保存', 'success');
          },
        });
        toggleBox.appendChild(createSettingRow({ label, desc, control: sw.el }));
      }
      card.appendChild(toggleBox);

      const searchInput = mainCard.querySelector('[data-role="search"]');
      searchInput.addEventListener('compositionstart', () => {
        isComposing = true;
      });
      searchInput.addEventListener('compositionend', (e) => {
        isComposing = false;
        keyword = e.target.value;
        renderFollowTableOnly();
      });
      searchInput.addEventListener('input', (e) => {
        keyword = e.target.value;
        if (!isComposing) renderFollowTableOnly();
      });

      mainCard.addEventListener('change', (ev) => {
        const nickKey = ev.target?.dataset?.nick;
        if (nickKey) {
          liveInfoStore.upsert(nickKey, { nickname: ev.target.value });
          showToast('主播备注已保存（多标签页同步）', 'success');
          return;
        }
        const tierKey = ev.target?.dataset?.tier;
        if (tierKey) {
          livePinsStore.setTier(tierKey, Number(ev.target.value));
          showToast('置顶优先级已更新', 'success');
        }
      });

      mainCard.addEventListener('click', (ev) => {
        const delKey = ev.target?.closest?.('[data-del]')?.dataset?.del;
        if (delKey) {
          livePinsStore.setTier(delKey, 0);
          liveInfoStore.remove(delKey);
          showToast('已移除主播记录', 'info');
          return;
        }
        const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
        if (act === 'add-streamer') {
          openAddStreamerModal();
        } else if (act === 'batch-io') {
          const wrap = document.createElement('div');
          wrap.className = 'dyw-stack';
          wrap.innerHTML = `
            <div class="dyw-muted">每行格式：<code>https://live.douyin.com/房间号|备注名</code></div>
            <textarea class="dyw-textarea" style="min-height:180px">${escapeHTML(liveInfoStore.exportRemarksText())}</textarea>
          `;
          const foot = document.createElement('div');
          foot.className = 'dyw-row';
          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'dyw-btn';
          copyBtn.textContent = '复制全部';
          const impBtn = document.createElement('button');
          impBtn.type = 'button';
          impBtn.className = 'dyw-btn dyw-btn-primary';
          impBtn.textContent = '保存导入';
          foot.append(copyBtn, impBtn);
          const dlg = openModal({ title: '批量导入 / 导出主播备注', content: wrap, footer: foot, width: 560 });
          copyBtn.addEventListener('click', async () => {
            await copyToClipboard(wrap.querySelector('textarea').value);
            showToast('已复制到剪贴板', 'success');
          });
          impBtn.addEventListener('click', () => {
            const cnt = liveInfoStore.importRemarksText(wrap.querySelector('textarea').value);
            showToast(`已导入 ${cnt} 条主播备注`, 'success');
            dlg.close();
          });
        }
      });

      root.appendChild(card);
      renderFollowTableOnly();
    } else if (subTab === 'room') {
      const wrap = document.createElement('div');
      wrap.className = 'dyw-stack';

      const mainCard = document.createElement('div');
      mainCard.className = 'dyw-card';
      mainCard.innerHTML = '<div class="dyw-card-title">直播间画质与交互增强</div>';

      const qualSel = document.createElement('select');
      qualSel.className = 'dyw-select';
      qualSel.innerHTML = [
        ['origin', '原画（默认）'],
        ['uhd', '蓝光'],
        ['hd', '超清'],
        ['sd', '高清'],
        ['ld', '标清'],
        ['auto', '不自动切换'],
      ]
        .map(([v, l]) => `<option value="${v}" ${s.livePreferredQuality === v ? 'selected' : ''}>${l}</option>`)
        .join('');
      qualSel.addEventListener('change', () => {
        settingsStore.set('livePreferredQuality', qualSel.value);
        showToast('直播间画质偏好已保存', 'success');
      });
      mainCard.appendChild(createSettingRow({ label: '自动切换直播间清晰度', control: qualSel }));

      const liveBgCtrl = document.createElement('div');
      liveBgCtrl.className = 'dyw-row';
      const liveBgColor = document.createElement('input');
      liveBgColor.type = 'color';
      liveBgColor.value = s.customLiveBgColor || '#000000';
      liveBgColor.style.cssText = 'width:32px;height:26px;border:none;background:transparent;cursor:pointer;';
      liveBgColor.addEventListener('change', () => {
        settingsStore.set('customLiveBgColor', liveBgColor.value);
      });
      const liveBgSw = createSwitchControl({
        checked: s.customLiveBgEnable,
        onChange: (v) => {
          settingsStore.set('customLiveBgEnable', v);
          showToast('直播间背景设置已生效', 'success');
        },
      });
      liveBgCtrl.append(liveBgColor, liveBgSw.el);
      mainCard.appendChild(
        createSettingRow({
          label: '自定义直播间背景色',
          desc: '替换直播间默认底色',
          control: liveBgCtrl,
        }),
      );

      const roomToggles = [
        ['liveAutoWebFullscreen', '进入直播间自动网页全屏', '自动点击直播间网页全屏按钮'],
        ['liveDisableAutoPlay', '禁止进入直播间自动播放', '适合静默打开多个直播间'],
        ['livePreventWheelSwitch', '禁止鼠标滚轮上下切换直播间', '仅在直播间内生效，防止误触滚轮切走当前直播'],
        ['liveAutoCloseChatroom', '自动折叠右侧聊天室', '获得更宽敞的直播画面'],
        ['liveShowExactAudience', '显示真实在线观众人数', '将「1.2万」替换为精确数字'],
        ['liveRemovePauseDialog', '自动关闭长时间未操作暂停弹窗', '保持直播连续播放'],
        ['liveCleanGiftBar', '隐藏底部礼物栏', ''],
        ['liveCleanGiftEffects', '屏蔽礼物全屏特效动画', ''],
        ['liveCleanYellowCar', '隐藏直播间小黄车 / 商品卡', ''],
        ['liveCleanLuckyBag', '隐藏福袋 / 红包悬浮图标', '（注：已彻底移除自动抢福袋/红包功能）'],
        ['liveCleanDanmaku', '隐藏直播间弹幕层', ''],
        ['liveCleanChatVipSeats', '隐藏聊天室 VIP 贵宾席 / 贡献榜', ''],
        ['liveCleanChatLevelIcons', '隐藏聊天室用户等级徽章图标', ''],
        ['liveCleanChatBroadcast', '隐藏聊天室系统广播横幅', ''],
      ];
      for (const [key, label, desc] of roomToggles) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (v) => {
            settingsStore.set(key, v);
            showToast('直播间设置已生效', 'success');
          },
        });
        mainCard.appendChild(createSettingRow({ label, desc, control: sw.el }));
      }
      wrap.appendChild(mainCard);

      const filterCard = document.createElement('div');
      filterCard.className = 'dyw-card';
      filterCard.innerHTML = '<div class="dyw-card-title">直播间聊天室消息过滤（协议层 + DOM 双重过滤）</div>';
      for (const [key, label] of [
        ['liveMessageFilterEnable', '启用聊天室消息过滤'],
        ['liveMessageFilterGift', '屏蔽送礼消息'],
        ['liveMessageFilterLuckyBag', '屏蔽福袋 / 红包口令消息'],
        ['liveMessageFilterEmoji', '屏蔽纯表情消息'],
        ['liveMessageFilterRoomMsg', '屏蔽进入直播间 / 点赞 / 关注提示'],
      ]) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (v) => settingsStore.set(key, v),
        });
        filterCard.appendChild(createSettingRow({ label, control: sw.el }));
      }

      const customArea = document.createElement('textarea');
      customArea.className = 'dyw-textarea';
      customArea.style.marginTop = '8px';
      customArea.placeholder = '自定义屏蔽词 / 正则表达式（每行一条）';
      customArea.value = s.liveMessageCustomRules || '';
      customArea.addEventListener('change', () => {
        settingsStore.set('liveMessageCustomRules', customArea.value);
        showToast('自定义屏蔽词已保存', 'success');
      });
      filterCard.appendChild(customArea);
      wrap.appendChild(filterCard);
      root.appendChild(wrap);
    } else {
      const urls = extractCurrentLiveStreamUrls();
      const card = document.createElement('div');
      card.className = 'dyw-card';
      card.innerHTML = `
        <div class="dyw-card-title">
          <span>当前直播间拉流地址（可用于 PotPlayer / VLC / FFmpeg）</span>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="refresh-streams">重新解析</button>
        </div>
        ${
          urls.length
            ? `<table class="dyw-table"><thead><tr><th>流类型</th><th>地址</th><th>操作</th></tr></thead><tbody>
                ${urls
                  .map(
                    (u) => `
                    <tr>
                      <td><strong>${escapeHTML(u.label)}</strong></td>
                      <td style="font-family:monospace;font-size:11px;word-break:break-all">${escapeHTML(u.url)}</td>
                      <td><button type="button" class="dyw-btn dyw-btn-sm" data-copy="${escapeHTML(u.url)}">复制</button></td>
                    </tr>`,
                  )
                  .join('')}
              </tbody></table>`
            : '<div class="dyw-muted" style="padding:18px;text-align:center">未检测到直播拉流地址。请确保当前标签页已打开正在开播的 <code>live.douyin.com</code> 直播间。</div>'
        }
      `;
      card.addEventListener('click', async (ev) => {
        if (ev.target?.closest?.('[data-act="refresh-streams"]')) return render();
        const url = ev.target?.closest?.('[data-copy]')?.dataset?.copy;
        if (url) {
          await copyToClipboard(url);
          showToast('直播流地址已复制', 'success');
        }
      });
      root.appendChild(card);
    }
  }

  const unsub = liveAssistantEvents.on('change', () => {
    if (subTab === 'follow') {
      // Avoid ripping focus out of an inline remark input if the user is still editing inside the table
      const activeEl = document.activeElement;
      if (activeEl?.dataset?.nick && followRefs?.tableWrap?.contains(activeEl)) return;
      renderFollowTableOnly();
    }
  });
  render();
  return () => unsub();
}
