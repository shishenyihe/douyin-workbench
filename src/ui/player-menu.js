import { settingsStore, watchSettingsChange } from '../core/storage.js';
import { getDouyinPlayer } from '../core/fiber.js';
import {
  captureVideoFrame,
  downloadMediaCover,
  downloadMediaItem,
  exportCurrentDanmakuAss,
  getCurrentActiveMedia,
} from '../modules/downloader.js';
import { isVideoMirrored, toggleVideoMirror } from '../modules/playback.js';
import { videoFilterRuleStore } from '../modules/video-filter.js';
import { copyToClipboard, escapeHTML, formatCount, formatDate, formatDuration, formatFileSize, generateUUID } from '../core/utils.js';
import { DYW_ICONS } from './icons.js';
import { openModal, showToast } from './components.js';

let dywPlayerMenuTimer = null;
let dywPlayerMenuWatchUnsub = null;

export function openMediaDetailModal(media) {
  if (!media) {
    showToast('未识别到当前播放作品', 'warn');
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'dyw-stack';

  const bitRatesHtml = (media.bitRates || [])
    .map(
      (b, idx) => `
      <tr>
        <td>${escapeHTML(b.gearName || `流 #${idx + 1}`)}</td>
        <td>${b.width}×${b.height}</td>
        <td>${b.isH265 ? 'H.265' : 'H.264'}</td>
        <td>${b.fps || '-'} fps</td>
        <td>${formatFileSize(b.dataSize || 0)}</td>
        <td><button type="button" class="dyw-btn dyw-btn-sm" data-copy-url="${escapeHTML(b.urls[0] || '')}">复制链接</button></td>
      </tr>`,
    )
    .join('');

  wrap.innerHTML = `
    <div class="dyw-card">
      <div class="dyw-row" style="align-items:flex-start;flex-wrap:nowrap">
        ${media.coverUrl ? `<img src="${escapeHTML(media.coverUrl)}" style="width:96px;height:128px;object-fit:cover;border-radius:8px;flex-shrink:0" referrerpolicy="no-referrer"/>` : ''}
        <div class="dyw-stack" style="gap:6px;min-width:0;flex:1">
          <div style="font-weight:700;font-size:13.5px">${escapeHTML(media.desc || '无标题')}</div>
          <div class="dyw-muted">作者：${escapeHTML(media.author?.nickname || '-')} · UID: ${escapeHTML(media.author?.uid || '-')}</div>
          <div class="dyw-muted">ID: ${escapeHTML(media.awemeId)} · 发布: ${media.createTime ? formatDate(media.createTime, 'YYYY-MM-DD HH:mm') : '-'} · 时长: ${formatDuration(media.durationMs || 0)}</div>
          <div class="dyw-row">
            <span class="dyw-badge">赞 ${formatCount(media.stats?.diggCount)}</span>
            <span class="dyw-badge">评 ${formatCount(media.stats?.commentCount)}</span>
            <span class="dyw-badge">藏 ${formatCount(media.stats?.collectCount)}</span>
            <span class="dyw-badge">转 ${formatCount(media.stats?.shareCount)}</span>
            ${media.isPicture ? `<span class="dyw-badge dyw-badge-cyan">图文 (${media.images?.length || 0}P)</span>` : '<span class="dyw-badge dyw-badge-accent">视频</span>'}
          </div>
          <div class="dyw-row" style="margin-top:4px">
            <button type="button" class="dyw-btn dyw-btn-primary dyw-btn-sm" data-act="download">立即下载</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="cover">下载封面</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="danmaku">导出 ASS 弹幕</button>
            <button type="button" class="dyw-btn dyw-btn-sm" data-act="copy-json">复制原始 JSON</button>
          </div>
        </div>
      </div>
    </div>
    ${
      bitRatesHtml
        ? `<div class="dyw-card">
            <div class="dyw-card-title">可用码率流 (${media.bitRates.length})</div>
            <table class="dyw-table">
              <thead><tr><th>档位</th><th>分辨率</th><th>编码</th><th>帧率</th><th>大小</th><th>操作</th></tr></thead>
              <tbody>${bitRatesHtml}</tbody>
            </table>
          </div>`
        : ''
    }
    ${
      media.music
        ? `<div class="dyw-card">
            <div class="dyw-card-title">背景音乐</div>
            <div class="dyw-between">
              <div>${escapeHTML(media.music.title)} - ${escapeHTML(media.music.author || '未知')}</div>
              ${media.music.urls?.[0] ? `<button type="button" class="dyw-btn dyw-btn-sm" data-copy-url="${escapeHTML(media.music.urls[0])}">复制音频链接</button>` : ''}
            </div>
          </div>`
        : ''
    }
  `;

  wrap.addEventListener('click', async (ev) => {
    const copyUrl = ev.target?.closest?.('[data-copy-url]')?.dataset?.copyUrl;
    if (copyUrl) {
      await copyToClipboard(copyUrl);
      showToast('链接已复制到剪贴板', 'success');
      return;
    }
    const act = ev.target?.closest?.('[data-act]')?.dataset?.act;
    if (act === 'download') {
      showToast('正在下载媒体...', 'info');
      const res = await downloadMediaItem(media);
      showToast(res.ok ? `下载已触发 (${res.count || 1} 项)` : `下载失败: ${res.message || '未知错误'}`, res.ok ? 'success' : 'error');
    } else if (act === 'cover') {
      const res = await downloadMediaCover(media);
      showToast(res.ok ? '已提交封面下载' : `封面下载失败: ${res.message || '未知错误'}`, res.ok ? 'success' : 'error');
    } else if (act === 'danmaku') {
      const res = exportCurrentDanmakuAss(getDouyinPlayer(), media);
      showToast(res.ok ? `已导出 ${res.count} 条弹幕` : res.message || '暂无弹幕', res.ok ? 'success' : 'warn');
    } else if (act === 'copy-json') {
      await copyToClipboard(JSON.stringify(media.raw || media, null, 2));
      showToast('已复制作品 JSON', 'success');
    }
  });

  openModal({ title: '作品媒体详情', content: wrap, width: 720 });
}

export async function triggerQuickDownloadCurrent(fallbackEl = null) {
  const media = getCurrentActiveMedia(fallbackEl);
  if (!media) {
    showToast('未检测到当前播放的视频/图文', 'warn');
    return;
  }
  showToast(`开始下载：${(media.desc || media.awemeId).slice(0, 24)}...`, 'info');
  const res = await downloadMediaItem(media);
  showToast(
    res.ok ? `已提交下载（${media.isPicture ? `${res.count || 1} 张图文` : '视频'}）` : `下载失败: ${res.message || '未知错误'}`,
    res.ok ? 'success' : 'error',
  );
}

function createPlayerMenuElement(onOpenWorkbench) {
  const wrap = document.createElement('div');
  wrap.className = 'dyw-player-btn-wrap';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dyw-player-btn';
  btn.innerHTML = `${DYW_ICONS.tools}<span>工具</span>`;

  let popover = null;
  let activeDocClick = null;

  const closePopover = () => {
    popover?.remove();
    popover = null;
    if (activeDocClick) {
      document.removeEventListener('click', activeDocClick, true);
      activeDocClick = null;
    }
  };

  btn.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (popover) {
      closePopover();
      return;
    }
    popover = document.createElement('div');
    popover.className = 'dyw-player-popover';

    const actions = [
      { label: '下载当前视频 / 图集', hint: 'M', run: () => triggerQuickDownloadCurrent(wrap) },
      {
        label: '下载原始封面',
        run: async () => {
          const m = getCurrentActiveMedia(wrap);
          if (!m) return showToast('未识别作品', 'warn');
          const res = await downloadMediaCover(m);
          showToast(res.ok ? '已提交封面下载' : res.message || '封面下载失败', res.ok ? 'success' : 'error');
        },
      },
      {
        label: '导出 ASS 弹幕',
        run: () => {
          const r = exportCurrentDanmakuAss(getDouyinPlayer(), getCurrentActiveMedia(wrap));
          showToast(r.ok ? `导出 ${r.count} 条弹幕` : r.message || '暂无弹幕', r.ok ? 'success' : 'warn');
        },
      },
      {
        label: '截取当前视频帧 (PNG)',
        run: async () => {
          const r = await captureVideoFrame({ copy: false });
          showToast(r.message || (r.ok ? '视频帧已保存' : '截帧失败'), r.ok ? 'success' : 'warn');
        },
      },
      {
        label: '复制当前帧到剪贴板',
        run: async () => {
          const r = await captureVideoFrame({ copy: true });
          showToast(r.message || (r.ok ? '当前帧已复制' : '截帧失败'), r.ok ? 'success' : 'warn');
        },
      },
      { divider: true },
      {
        label: isVideoMirrored() ? '关闭画面水平镜像' : '开启画面水平镜像',
        hint: '/',
        run: () => {
          const on = toggleVideoMirror();
          showToast(on ? '已开启画面镜像' : '已关闭画面镜像', 'info');
        },
      },
      {
        label: '屏蔽当前作者',
        run: () => {
          const m = getCurrentActiveMedia(wrap);
          if (!m) return showToast('未识别当前作品', 'warn');
          const uid = String(m.author?.uid || '').trim();
          const name = String(m.author?.nickname || '').trim() || uid;
          if (!uid && !name) return showToast('无法获取作者信息', 'warn');
          const ruleId = generateUUID();
          if (!settingsStore.get('videoFilterEnable')) settingsStore.set('videoFilterEnable', true);
          videoFilterRuleStore.upsert({
            id: ruleId,
            name: `屏蔽作者: ${name}`,
            field: uid ? 'author.uid' : 'author.nickname',
            value: uid ? `^${uid}$` : name,
            scopes: ['all'],
          });
          showToast(`已屏蔽作者「${name}」`, 'success', 4800, {
            actionLabel: '撤销',
            onAction: () => {
              videoFilterRuleStore.remove(ruleId);
              showToast(`已撤销屏蔽「${name}」`, 'info');
            },
          });
        },
      },
      {
        label: '屏蔽当前作品标题关键词',
        run: () => {
          const m = getCurrentActiveMedia(wrap);
          if (!m) return showToast('未识别当前作品', 'warn');
          const kw = String(m.desc || '').trim().slice(0, 18);
          if (!kw) return showToast('当前作品无可用标题文案', 'warn');
          const ruleId = generateUUID();
          if (!settingsStore.get('videoFilterEnable')) settingsStore.set('videoFilterEnable', true);
          videoFilterRuleStore.upsert({
            id: ruleId,
            name: `屏蔽文案: ${kw}`,
            field: 'desc',
            value: kw,
            scopes: ['all'],
          });
          showToast(`已添加屏蔽规则「${kw}」`, 'success', 4800, {
            actionLabel: '撤销',
            onAction: () => {
              videoFilterRuleStore.remove(ruleId);
              showToast('已撤销该屏蔽规则', 'info');
            },
          });
        },
      },
      { divider: true },
      {
        label: '查看作品媒体详情',
        run: () => openMediaDetailModal(getCurrentActiveMedia(wrap)),
      },
      {
        label: '打开抖音工作台',
        hint: 'Alt+M',
        run: () => onOpenWorkbench?.(),
      },
    ];

    for (const item of actions) {
      if (item.divider) {
        popover.appendChild(document.createElement('hr'));
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `<span>${escapeHTML(item.label)}</span>${item.hint ? `<span style="opacity:.55;font-size:11px">${escapeHTML(item.hint)}</span>` : ''}`;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closePopover();
        Promise.resolve(item.run()).catch((err) => showToast(err.message, 'error'));
      });
      popover.appendChild(b);
    }

    wrap.appendChild(popover);
    activeDocClick = (e) => {
      if (!wrap.contains(e.target)) {
        closePopover();
      }
    };
    setTimeout(() => {
      if (activeDocClick) document.addEventListener('click', activeDocClick, true);
    }, 0);
  });

  wrap.appendChild(btn);
  return wrap;
}

export function initPlayerToolMenu({ onOpenWorkbench } = {}) {
  if (typeof document === 'undefined') return;
  if (dywPlayerMenuTimer) clearInterval(dywPlayerMenuTimer);
  dywPlayerMenuWatchUnsub?.();

  const removeAllInjected = () => {
    document.querySelectorAll('.dyw-player-btn-wrap').forEach((el) => el.remove());
  };

  const inject = () => {
    if (document.hidden) return;
    if (!settingsStore.get('enablePlayerMenu')) {
      removeAllInjected();
      return;
    }
    const grids = document.querySelectorAll('xg-right-grid, .douyin-player-controls-right');
    for (const grid of grids) {
      if (grid.querySelector('.dyw-player-btn-wrap')) continue;
      if (grid.offsetParent === null) continue;
      grid.prepend(createPlayerMenuElement(onOpenWorkbench));
    }
  };

  dywPlayerMenuWatchUnsub = watchSettingsChange((curr, prev) => {
    if (curr.enablePlayerMenu !== prev.enablePlayerMenu) {
      if (!curr.enablePlayerMenu) removeAllInjected();
      else inject();
    }
  });

  dywPlayerMenuTimer = setInterval(inject, 1400);
  setTimeout(inject, 700);
}
