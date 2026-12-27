import { gmStore, settingsStore, portableConfig } from '../../core/storage.js';
import { NATIVE_HOTKEY_DEFINITIONS } from '../../core/hotkey.js';
import { downloadTextFile, escapeHTML, formatDate, safeJsonParse } from '../../core/utils.js';
import { collectSparkDiagnostics, getLastSparkRunLogs, previewSparkTargets, resetSparkLastRun, runAutoKeepSpark } from '../../modules/chat-spark.js';
import { bindJsonDropInput, confirmDialog, createSegmentedTabs, createSettingRow, createSwitchControl, openModal, showToast } from '../components.js';
import { resetFloatingDock } from '../floating-dock.js';

export function renderSettingsView(container, { onMinimize, setHeaderTabs } = {}) {
  let subTab = 'playback'; // 'playback' | 'clean' | 'hotkeys' | 'spark' | 'backup'
  let sparkPreview = null;

  const root = document.createElement('div');
  root.className = 'dyw-stack';
  container.innerHTML = '';
  container.appendChild(root);

  function render() {
    const s = settingsStore.getAll();
    root.innerHTML = '';

    const seg = createSegmentedTabs({
      active: subTab,
      options: [
        { value: 'playback', label: '播放与外观' },
        { value: 'clean', label: '界面净化' },
        { value: 'hotkeys', label: '快捷键' },
        { value: 'spark', label: '消息与续火花' },
        { value: 'backup', label: '备份恢复' },
      ],
      onChange: (val) => {
        subTab = val;
        render();
      },
    });
    if (setHeaderTabs) setHeaderTabs(seg);
    else root.appendChild(seg);

    if (subTab === 'playback') {
      const card = document.createElement('div');
      card.className = 'dyw-card';
      card.innerHTML = '<div class="dyw-card-title">画质解锁、播放增强与主题</div>';

      const makeSelect = (key, options) => {
        const sel = document.createElement('select');
        sel.className = 'dyw-select';
        sel.innerHTML = options
          .map(([v, l]) => `<option value="${escapeHTML(String(v))}" ${String(s[key]) === String(v) ? 'selected' : ''}>${escapeHTML(l)}</option>`)
          .join('');
        sel.addEventListener('change', () => {
          const val = key === 'preferredQuality' || key === 'fixedPlaybackRate' ? Number(sel.value) : sel.value;
          settingsStore.set(key, val);
          showToast('设置已保存', 'success');
        });
        return sel;
      };

      const makeNumberInput = (key, { min = 0, max = 60000, step = 100, width = '96px' } = {}) => {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.className = 'dyw-input';
        inp.style.width = width;
        inp.min = String(min);
        inp.max = String(max);
        inp.step = String(step);
        inp.value = String(s[key] ?? min);
        inp.addEventListener('change', () => {
          const val = Math.min(max, Math.max(min, Number(inp.value) || min));
          inp.value = String(val);
          settingsStore.set(key, val);
          showToast('设置已保存', 'success');
        });
        return inp;
      };

      card.appendChild(
        createSettingRow({
          label: '工作台主题外观',
          control: makeSelect('theme', [
            ['dark', '深邃暗色（默认）'],
            ['amoled', 'AMOLED 纯黑'],
            ['light', '浅色模式'],
            ['auto', '跟随系统'],
          ]),
        }),
      );
      const resetDockBtn = document.createElement('button');
      resetDockBtn.type = 'button';
      resetDockBtn.className = 'dyw-btn dyw-btn-sm';
      resetDockBtn.textContent = '恢复默认位置';
      resetDockBtn.addEventListener('click', () => {
        resetFloatingDock();
        showToast('已恢复悬浮条到默认位置', 'success');
      });
      card.appendChild(
        createSettingRow({
          label: '悬浮入口位置',
          desc: '拖动悬浮条顶部的横条可自由贴合屏幕左/右侧边缘',
          control: resetDockBtn,
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '自动选择播放清晰度',
          desc: '默认优先最高清晰度；手动点击切换清晰度时自动尊重你的选择',
          control: makeSelect('preferredQuality', [
            [2160, '最高优先 4K (2160P)'],
            [1440, '最高优先 2K (1440P)'],
            [1080, '最高优先 1080P'],
            [720, '最高优先 720P'],
            [0, '智能'],
            [-1, '不自动切换'],
          ]),
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '沉浸模式',
          desc: '隐藏视频叠层信息获得纯净观看体验',
          control: makeSelect('immersionMode', [
            ['off', '关闭'],
            ['bottom-right', '隐藏底部文案与右侧栏'],
            ['all', '全界面隐藏（含导航栏）'],
            ['hover', '悬停显示（平时淡出）'],
          ]),
        }),
      );

      const bottomHideCtrl = document.createElement('div');
      bottomHideCtrl.className = 'dyw-row';
      bottomHideCtrl.append(
        makeSelect('autoHideBottomMode', [
          ['off', '关闭'],
          ['info', '隐藏底部文案'],
          ['controls', '隐藏底部进度条/控件'],
          ['both', '同时隐藏文案与控件'],
        ]),
        makeNumberInput('autoHideBottomDelay', { min: 500, max: 30000, step: 500, width: '84px' }),
      );
      card.appendChild(
        createSettingRow({
          label: '鼠标静止自动隐藏底栏（毫秒）',
          desc: '移动鼠标时立即恢复显示',
          control: bottomHideCtrl,
        }),
      );

      const rightHideCtrl = document.createElement('div');
      rightHideCtrl.className = 'dyw-row';
      const rightHideSw = createSwitchControl({
        checked: s.autoHideRightToolbar,
        onChange: (val) => {
          settingsStore.set('autoHideRightToolbar', val);
          showToast('设置已保存', 'success');
        },
      });
      rightHideCtrl.append(
        makeNumberInput('autoHideRightDelay', { min: 500, max: 30000, step: 500, width: '84px' }),
        rightHideSw.el,
      );
      card.appendChild(
        createSettingRow({
          label: '鼠标静止自动隐藏右侧交互栏（毫秒）',
          desc: '包含点赞/评论/收藏/转发侧栏',
          control: rightHideCtrl,
        }),
      );

      const videoBgCtrl = document.createElement('div');
      videoBgCtrl.className = 'dyw-row';
      const videoBgColor = document.createElement('input');
      videoBgColor.type = 'color';
      videoBgColor.value = s.customVideoBgColor || '#000000';
      videoBgColor.style.cssText = 'width:32px;height:26px;border:none;background:transparent;cursor:pointer;';
      videoBgColor.addEventListener('change', () => {
        settingsStore.set('customVideoBgColor', videoBgColor.value);
      });
      const videoBgSw = createSwitchControl({
        checked: s.customVideoBgEnable,
        onChange: (val) => {
          settingsStore.set('customVideoBgEnable', val);
          showToast('设置已保存', 'success');
        },
      });
      videoBgCtrl.append(videoBgColor, videoBgSw.el);
      card.appendChild(
        createSettingRow({
          label: '自定义视频播放器背景色',
          desc: '开启后隐藏毛玻璃模糊底图并替换为指定颜色',
          control: videoBgCtrl,
        }),
      );

      card.appendChild(
        createSettingRow({
          label: '自动连播策略',
          control: makeSelect('autoContinuousPlay', [
            ['off', '关闭（默认循环）'],
            ['sequence', '播完自动切下一个视频'],
            ['sequence-collection', '合集优先连播，播完切推荐'],
          ]),
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '双击视频画面动作',
          control: makeSelect('doubleClickAction', [
            ['default', '保持原生（点赞）'],
            ['web-fullscreen', '切换网页全屏'],
            ['fullscreen', '切换全屏'],
          ]),
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '视频画面填充方式 (object-fit)',
          control: makeSelect('videoObjectFit', [
            ['default', '默认'],
            ['contain', '完整包含 (contain)'],
            ['cover', '铺满裁剪 (cover)'],
            ['fill', '拉伸填满 (fill)'],
          ]),
        }),
      );
      card.appendChild(
        createSettingRow({
          label: '锁定固定倍速',
          desc: '也可使用快捷键 Shift+< / Shift+> 调节倍速，/ 键水平镜像',
          control: makeSelect('fixedPlaybackRate', [
            [0.5, '0.5x'],
            [0.75, '0.75x'],
            [1, '1.0x'],
            [1.25, '1.25x'],
            [1.5, '1.5x'],
            [1.75, '1.75x'],
            [2, '2.0x'],
            [2.5, '2.5x'],
            [3, '3.0x'],
            [4, '4.0x'],
          ]),
        }),
      );

      const toggles = [
        ['unlockHigherQuality', '解锁 2K / 4K / HDR 画质选项（安全模式，刷新生效）', '在浏览器真实支持编码时补齐解码评估、硬件提示与 AB 实验标志'],
        ['pageAmoledTheme', '抖音网页全局 AMOLED 纯黑主题', '将整个抖音网页背景改为纯黑 #000000，适合 OLED 屏幕'],
        ['enablePlayerMenu', '播放器控制栏注入「工具」快捷菜单', '关闭后立即隐藏播放器右下角工作台工具按钮'],
        ['favSnapshotAutoSave', '收藏作品自动写入本地防失效快照', '浏览或捕获收藏时自动保存到本地 IndexedDB'],
        ['fixedPlaybackRateEnable', '启用锁定倍速', '切换视频时自动保持上方选择的倍速'],
        ['autoWebFullscreen', '进入视频自动网页全屏', ''],
        ['disableAutoPlay', '推荐页禁止自动播放', ''],
        ['removePauseDialog', '自动关闭「长时间无操作已暂停」弹窗', ''],
        ['allowSelectVideoDesc', '允许自由选中与复制视频标题文案', ''],
        ['cleanCopyShareLink', '净化复制的抖音分享链接', '自动剔除分享文案中链接的追踪查询参数，保留正文'],
        ['commentTimeJump', '评论区时间戳自动转可点击跳转链接', '点击评论里的 01:23 可直接跳到对应进度'],
        ['showExactCounts', '显示精确赞/评/藏/转数字', '将「1.5万」替换为完整精确数字'],
        ['collectScrollBar', '优化收藏弹窗滚动条样式', ''],
        ['closeLoginDialog', '自动关闭干扰登录弹窗', '仅关闭弹窗，不伪装登录态'],
        ['disableReportPlayRecord', '禁止上报播放进度与埋点统计', '从 document-start 拦截 history/write、stats 与日志上报请求'],
        ['disableSatisfactionSurvey', '屏蔽满意度调查问卷', ''],
        ['searchOpenInNewTab', '搜索结果卡片在新标签页打开', ''],
        ['collapseLeftNav', '自动折叠左侧导航栏', ''],
        ['showUserUid', '用户主页显示可一键复制的 sec_uid 标签', ''],
        ['userMusicDownload', '我的收藏音乐与评论表情下载按钮', ''],
        ['randomRecommendProfile', '匿名随机推荐流（实验性）', '通过无 Cookie 请求刷新随机推荐流，失败自动无缝回退原请求'],
      ];

      for (const [key, label, desc] of toggles) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (val) => {
            settingsStore.set(key, val);
            showToast('设置已保存', 'success');
          },
        });
        card.appendChild(createSettingRow({ label, desc, control: sw.el }));
      }
      root.appendChild(card);
    } else if (subTab === 'clean') {
      const card = document.createElement('div');
      card.className = 'dyw-card';
      card.innerHTML = '<div class="dyw-card-title">页面元素净化（实时生效）</div>';
      const cleanItems = [
        ['cleanClientTips', '隐藏顶部「下载客户端」提示'],
        ['cleanRechargeBtn', '隐藏「充钻石」入口'],
        ['cleanVideoShopAnchor', '隐藏视频左下角商品 / 小黄车锚点'],
        ['cleanLeftNavGame', '隐藏左侧导航「小游戏」'],
        ['cleanLeftNavLive', '隐藏左侧导航「直播」'],
        ['cleanLeftNavAiSearch', '隐藏左侧导航「AI 搜索」'],
        ['cleanLeftNavSeries', '隐藏左侧导航「短剧/放映厅」'],
        ['cleanLeftNav', '完全隐藏整个左侧导航栏'],
        ['cleanTopNavWallpaper', '隐藏顶部壁纸按钮'],
        ['cleanTopNavAiSearch', '隐藏顶部 AI 搜索入口'],
        ['cleanTopNavRightMenu', '精简顶部右侧菜单（仅保留头像）'],
        ['cleanSearchHotspot', '隐藏搜索框热榜下拉'],
        ['cleanSearchAiAsk', '隐藏搜索页 AI 回答卡片'],
        ['cleanSearchSidebar', '隐藏搜索页右侧栏'],
        ['cleanVideoDanmaku', '隐藏视频弹幕层'],
        ['cleanVideoTitleTags', '隐藏视频文案中的 #话题 标签'],
        ['cleanVideoAiIdentify', '隐藏视频 AI 识图按钮'],
        ['cleanVideoHoverTips', '隐藏播放器图标悬停气泡'],
        ['cleanRightExpandComment', '隐藏右侧展开评论按钮'],
        ['cleanCommentAiTab', '隐藏评论区 AI 摘要'],
        ['cleanCommentEveryoneSearch', '隐藏评论区「大家都在搜」'],
        ['cleanHotRightList', '隐藏热点页右侧榜单'],
        ['cleanFollowFlashingAvatar', '关闭关注头像直播呼吸闪烁动画'],
      ];

      for (const [key, label] of cleanItems) {
        const sw = createSwitchControl({
          checked: s[key],
          onChange: (val) => {
            settingsStore.set(key, val);
          },
        });
        card.appendChild(createSettingRow({ label, control: sw.el }));
      }
      root.appendChild(card);
    } else if (subTab === 'hotkeys') {
      const card = document.createElement('div');
      card.className = 'dyw-card';
      card.innerHTML = '<div class="dyw-card-title">屏蔽抖音原生单键快捷键（防止误触）</div>';

      const dlShortcutCtrl = document.createElement('div');
      dlShortcutCtrl.className = 'dyw-row';
      const dlKeyInput = document.createElement('input');
      dlKeyInput.type = 'text';
      dlKeyInput.className = 'dyw-input';
      dlKeyInput.style.width = '88px';
      dlKeyInput.value = s.downloadShortcut || 'm';
      dlKeyInput.placeholder = '例如 m';
      dlKeyInput.addEventListener('change', () => {
        const clean = dlKeyInput.value.trim().toLowerCase() || 'm';
        dlKeyInput.value = clean;
        settingsStore.set('downloadShortcut', clean);
        showToast(`下载快捷键已更新为 ${clean.toUpperCase()}`, 'success');
      });
      const dlKeySw = createSwitchControl({
        checked: s.enableDownloadShortcut,
        onChange: (val) => {
          settingsStore.set('enableDownloadShortcut', val);
          showToast('设置已保存', 'success');
        },
      });
      dlShortcutCtrl.append(dlKeyInput, dlKeySw.el);
      card.appendChild(
        createSettingRow({
          label: '一键下载当前作品快捷键',
          desc: '默认按 M 键下载当前播放的视频或图集（支持组合键如 alt+d）',
          control: dlShortcutCtrl,
        }),
      );

      const master = createSwitchControl({
        checked: s.disableNativeHotkeysEnable,
        onChange: (val) => {
          settingsStore.set('disableNativeHotkeysEnable', val);
          showToast(val ? '已开启原生快捷键屏蔽' : '已关闭原生快捷键屏蔽', 'info');
          render();
        },
      });
      card.appendChild(createSettingRow({ label: '启用原生快捷键屏蔽总开关', desc: '仅屏蔽下方勾选的按键', control: master.el }));

      const grid = document.createElement('div');
      grid.className = 'dyw-grid-3';
      grid.style.marginTop = '12px';
      for (const def of NATIVE_HOTKEY_DEFINITIONS) {
        const checked = Boolean(s.disabledNativeHotkeys?.[def.id]);
        const item = document.createElement('label');
        item.style.cssText = 'display:flex;align-items:center;gap:6px;padding:7px 9px;border:1px solid var(--dyw-border);border-radius:8px;cursor:pointer';
        item.innerHTML = `<input type="checkbox" data-hk-id="${escapeHTML(def.id)}" ${checked ? 'checked' : ''}/> <span>${escapeHTML(def.label)} <span class="dyw-muted">(${escapeHTML(def.hint)})</span></span>`;
        grid.appendChild(item);
      }
      grid.addEventListener('change', (ev) => {
        const hkId = ev.target?.dataset?.hkId;
        if (!hkId) return;
        const nextMap = { ...(settingsStore.get('disabledNativeHotkeys') || {}), [hkId]: ev.target.checked };
        settingsStore.set('disabledNativeHotkeys', nextMap);
      });
      card.appendChild(grid);
      root.appendChild(card);
    } else if (subTab === 'spark') {
      const card = document.createElement('div');
      card.className = 'dyw-card dyw-stack';
      card.innerHTML = '<div class="dyw-card-title">聊天自动续火花（支持首页右侧「消息」抽屉与 /chat，每日自动执行一次）</div>';

      const sw = createSwitchControl({
        checked: s.chatAutoSparkEnable,
        onChange: (val) => {
          settingsStore.set('chatAutoSparkEnable', val);
          showToast(val ? '已开启聊天自动续火花' : '已关闭聊天自动续火花', 'info');
        },
      });
      card.appendChild(
        createSettingRow({
          label: '启用自动续火花',
          desc: `开启后每日进入抖音自动检测并发送一次；上次运行：${s.chatAutoSparkLastRun ? formatDate(s.chatAutoSparkLastRun, 'YYYY-MM-DD HH:mm:ss') : '从未运行'}`,
          control: sw.el,
        }),
      );

      const sparkMode = s.chatAutoSparkMode || 'auto_spark';
      const modeSel = document.createElement('select');
      modeSel.className = 'dyw-select';
      modeSel.innerHTML = `
        <option value="auto_spark" ${sparkMode === 'auto_spark' ? 'selected' : ''}>自动检测火花好友（推荐）</option>
        <option value="manual_list" ${sparkMode === 'manual_list' ? 'selected' : ''}>仅指定好友列表</option>
      `;
      modeSel.addEventListener('change', () => {
        settingsStore.set('chatAutoSparkMode', modeSel.value);
        sparkPreview = null;
        showToast('续火花模式已切换', 'success');
        render();
      });
      card.appendChild(
        createSettingRow({
          label: '好友筛选模式',
          desc:
            sparkMode === 'auto_spark'
              ? '自动识别消息列表中所有带火花标识的好友（含橙色与灰色火花），自动跳过今日我方已发过消息的会话'
              : '仅向下方手动配置的目标好友发送续火花消息',
          control: modeSel,
        }),
      );

      const form = document.createElement('div');
      form.className = 'dyw-stack';
      const listFieldHtml =
        sparkMode === 'auto_spark'
          ? `
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">排除名单（不给这些人续火花，每行一个或逗号分隔，支持昵称 / UID / sec_uid）</span>
          <textarea class="dyw-textarea" data-spark="exclude" placeholder="可选：每行填一个不想自动续火花的好友昵称、UID 或 sec_uid">${escapeHTML(s.chatAutoSparkExcludeIds || '')}</textarea>
        </label>`
          : `
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">目标好友 UID / sec_uid / 昵称关键词（每行一个或逗号分隔）</span>
          <textarea class="dyw-textarea" data-spark="uids" placeholder="每行填一个好友 UID、sec_uid 或准确昵称">${escapeHTML(s.chatAutoSparkUserIds || '')}</textarea>
        </label>`;

      form.innerHTML = `
        <label class="dyw-stack" style="gap:4px">
          <span class="dyw-setting-label">自动发送文案</span>
          <input type="text" class="dyw-input" data-spark="text" value="${escapeHTML(s.chatAutoSparkText || '续火花')}"/>
        </label>
        ${listFieldHtml}
        <div class="dyw-row" style="flex-wrap:wrap">
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="run-spark">核对并发送</button>
          <button type="button" class="dyw-btn dyw-btn-cyan dyw-btn-sm" data-act="preview-spark">检测当前火花好友</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="open-chat">前往抖音私信页 ↗</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="reset-spark">重置今日运行记录</button>
          <button type="button" class="dyw-btn dyw-btn-sm" data-act="diag-spark">复制页面诊断信息</button>
        </div>
      `;
      form.addEventListener('change', (ev) => {
        const k = ev.target?.dataset?.spark;
        if (k === 'text') settingsStore.set('chatAutoSparkText', ev.target.value.trim() || '续火花');
        if (k === 'uids') settingsStore.set('chatAutoSparkUserIds', ev.target.value);
        if (k === 'exclude') settingsStore.set('chatAutoSparkExcludeIds', ev.target.value);
        showToast('续火花配置已保存', 'success');
      });
      form.addEventListener('click', async (ev) => {
        const btn = ev.target?.closest?.('[data-act]');
        const act = btn?.dataset?.act;
        if (!act) return;
        if (act === 'open-chat') {
          window.open('https://www.douyin.com/chat', '_blank', 'noopener');
        } else if (act === 'reset-spark') {
          if (!await confirmDialog({title:'重置今日记录', message:'重置后可能重复发送，确定继续？', danger:true})) return;
          resetSparkLastRun();
          sparkPreview = null;
          showToast('已重置今日运行记录与当日已发缓存', 'info');
          render();
        } else if (act === 'diag-spark') {
          onMinimize?.(true);
          try {
            await new Promise((r) => setTimeout(r, 150));
            const diag = collectSparkDiagnostics();
            const text = JSON.stringify(diag, null, 2);
            await navigator.clipboard?.writeText?.(text);
            showToast(`已复制诊断信息（会话 ${diag.conversationCount} 条，输入框${diag.editor ? '已找到' : '未找到'}）`, 'success');
          } catch {
            showToast('复制诊断信息失败，请允许剪贴板权限', 'warn');
          } finally {
            onMinimize?.(false);
          }
        } else if (act === 'preview-spark') {
          btn.disabled = true;
          onMinimize?.(true);
          try {
            const res = await previewSparkTargets({
              onLog: (msg) => showToast(msg, 'info'),
            });
            sparkPreview = res;
            if (res.status === 'ok') {
              showToast(`扫描完成：共扫描 ${res.totalScanned} 条会话，检测到 ${res.targets.length} 位目标好友`, 'success');
            } else if (res.status === 'not_on_douyin') {
              showToast('请在抖音网页版 (www.douyin.com) 执行检测', 'warn');
            } else {
              showToast('未能打开消息列表，请先点击右上角「消息」图标后再试', 'warn');
            }
          } finally {
            onMinimize?.(false);
            render();
          }
        } else if (act === 'run-spark') {
          btn.disabled = true;
          onMinimize?.(true);
          try {
            const res = await runAutoKeepSpark({
              force: true,
              confirmTargets: (targets, message) => confirmDialog({
                title: '确认发送私信',
                message: `将为以下 ${targets.length} 位好友检查并发送「${message}」。今日已发送的会跳过。\n${targets.join('、')}`,
                confirmText: '确认发送', danger: true,
              }),
              onLog: (msg) => showToast(msg, 'info'),
            });
            if (res.status === 'done') {
              showToast(`续火花完成：检测 ${res.detected} 位，发送 ${res.sent}，跳过 ${res.skipped}，失败 ${res.failed}`, res.failed ? 'warn' : 'success');
            }
          } finally {
            btn.disabled = false;
            onMinimize?.(false);
            render();
          }
        }
      });
      card.appendChild(form);

      if (sparkPreview?.status === 'ok') {
        const previewBox = document.createElement('div');
        previewBox.className = 'dyw-stack';
        previewBox.style.cssText = 'margin-top:4px;padding-top:10px;border-top:1px solid var(--dyw-border);gap:8px;';
        if (!sparkPreview.targets.length) {
          previewBox.innerHTML = `<div class="dyw-muted">本次扫描 ${sparkPreview.totalScanned} 条会话，未检测到匹配的火花好友。</div>`;
        } else {
          const rows = sparkPreview.targets
            .map((t) => {
              const sparkBadge =
                t.sparkState === 'lit'
                  ? `<span class="dyw-badge dyw-badge-warn">🔥 ${t.sparkDays || ''} 已点亮</span>`
                  : t.sparkState === 'unlit'
                    ? `<span class="dyw-badge">🩶 ${t.sparkDays || ''} 待续</span>`
                    : `<span class="dyw-badge dyw-badge-cyan">🔥 ${t.sparkDays || '火花'}</span>`;
              const statusBadge = t.excluded
                ? '<span class="dyw-badge dyw-badge-danger">已排除</span>'
                : sparkMode === 'auto_spark' && t.sparkState === 'lit'
                  ? '<span class="dyw-badge dyw-badge-success">今日已点亮（跳过）</span>'
                  : t.sentToday
                    ? '<span class="dyw-badge dyw-badge-success">今日已续</span>'
                    : '<span class="dyw-badge dyw-badge-accent">待检查发送</span>';
              return `<tr><td>${escapeHTML(t.nickname)}</td><td>${sparkBadge}</td><td>${statusBadge}</td></tr>`;
            })
            .join('');
          previewBox.innerHTML = `
            <div class="dyw-between">
              <span class="dyw-setting-label">本次检测结果（${sparkPreview.targets.length} / ${sparkPreview.totalScanned}）</span>
            </div>
            <table class="dyw-table">
              <thead><tr><th>好友</th><th>火花状态</th><th>计划动作</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          `;
        }
        card.appendChild(previewBox);
      }

      const recentLogs = getLastSparkRunLogs();
      if (recentLogs.length) {
        const logBox = document.createElement('div');
        logBox.className = 'dyw-stack';
        logBox.style.cssText = 'margin-top:4px;padding-top:10px;border-top:1px solid var(--dyw-border);gap:6px;';
        logBox.innerHTML = `
          <span class="dyw-setting-label">最近一次运行日志</span>
          <pre style="margin:0;padding:8px 10px;max-height:140px;overflow:auto;font-size:12px;line-height:1.5;border-radius:8px;background:rgba(0,0,0,0.22);border:1px solid var(--dyw-border);white-space:pre-wrap;">${escapeHTML(recentLogs.join('\n'))}</pre>
        `;
        card.appendChild(logBox);
      }

      root.appendChild(card);
    } else {
      const card = document.createElement('div');
      card.className = 'dyw-card dyw-stack';
      card.innerHTML = `
        <div class="dyw-card-title">全局配置导入 / 导出与重置</div>
        <div class="dyw-muted">包含通用偏好和过滤规则。排除下载器连接及凭据、主播备注、消息设置和历史。请检查规则内容后再分享。</div>
        <div class="dyw-row">
          <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="export-all">导出脱敏配置 JSON</button>
          <button type="button" class="dyw-btn dyw-btn-danger dyw-btn-sm" data-act="reset-all">恢复默认设置</button>
        </div>
        <div class="dyw-dropzone" data-role="cfg-drop">点击选择或拖入配置 JSON 文件进行恢复</div>
      `;

      bindJsonDropInput(card.querySelector('[data-role="cfg-drop"]'), async (text) => {
        try {
          const parsed = safeJsonParse(text, null);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('无效的 JSON 配置文件');
          }
          const allowed = portableConfig(parsed);
          const keys = Object.keys(allowed);
          if (!keys.length) throw new Error('没有可恢复的设置');
          if (!await confirmDialog({ title: '预览配置恢复', message:
            '将更新 ' + keys.join('、') + '。如含规则将替换现有列表，导入的 JS 规则保持关闭。下载器连接与消息设置保持原样。',
            confirmText: '确认恢复' })) return;
          const count = gmStore.importAll(allowed);
          if (!count) {
            throw new Error('文件中未找到有效的抖音工作台配置项 (dyw:*)');
          }
          showToast(`已导入 ${count} 项存储配置并立即生效`, 'success');
          render();
        } catch (err) {
          showToast(`导入失败: ${err.message}`, 'error');
        }
      });

      card.addEventListener('click', async (ev) => {
        const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
        if (act === 'export-all') {
          downloadTextFile(JSON.stringify(gmStore.exportAll(), null, 2), `douyin-workbench-config-${Date.now()}.json`);
          showToast('全局配置已导出', 'success');
        } else if (act === 'reset-all') {
          const ok = await confirmDialog({
            title: '确认恢复默认设置',
            message: '将重置所有外观、播放、净化与下载配置为默认值（不会删除收藏快照与主播备注）。',
            confirmText: '确认重置',
            danger: true,
          });
          if (ok) {
            settingsStore.reset();
            showToast('已恢复默认设置', 'success');
            render();
          }
        }
      });
      root.appendChild(card);
    }
  }

  render();
  return () => {};
}
