import { settingsStore, watchSettingsChange } from '../core/storage.js';
import { registerRequestHook, registerBeaconHook } from '../core/network-hook.js';
import { readActiveVideoElement, readAwemeInfoFromElement, normalizeAwemeData } from '../core/fiber.js';
import { dispatchSyntheticKeyEvent, registerHotkey, ensureHotkeyListener } from '../core/hotkey.js';
import { onRouteChange, parseDouyinRoute } from '../core/router.js';
import {
  addStyleTag,
  cleanShareText,
  copyToClipboard,
  createSimpleEmitter,
  debounce,
  isEditableTarget,
  safeJsonParse,
  sleep,
} from '../core/utils.js';

export const playbackEvents = createSimpleEmitter();

let dywPlaybackInited = false;
let dywPlaybackNetHooksInstalled = false;
let dywVideoMirrored = false;
let dywBottomHideTimer = null;
let dywRightHideTimer = null;
let dywPlaybackLoopTimer = null;
let dywHandledEndedVideo = new WeakSet();
let dywLastAutoFullscreenPath = '';

const DYW_REPORT_URL_PATTERNS = [
  /\/aweme\/v1\/web\/history\/write/i,
  /\/aweme\/v1\/web\/aweme\/stats/i,
  /\/play\/progress/i,
  /\/page\/turn\/offline/i,
  /mcs\.zijieapi\.com/i,
  /mon\.zijieapi\.com/i,
];

const DYW_PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 8, 16];

export function isVideoMirrored() {
  return dywVideoMirrored;
}

export function toggleVideoMirror(forceValue = null) {
  dywVideoMirrored = typeof forceValue === 'boolean' ? forceValue : !dywVideoMirrored;
  applyPlaybackDynamicCss();
  return dywVideoMirrored;
}

function applyPlaybackDynamicCss() {
  if (typeof document === 'undefined') return;
  const s = settingsStore.getAll();
  const lines = [];

  if (s.videoObjectFit && s.videoObjectFit !== 'default') {
    lines.push(`video { object-fit: ${s.videoObjectFit} !important; }`);
  }
  if (dywVideoMirrored) {
    lines.push(`video { transform: rotateY(180deg) !important; }`);
  }
  if (s.customVideoBgEnable && s.customVideoBgColor) {
    lines.push(`
      #sliderVideo, .basePlayerContainer, .douyin-player, .xgplayer,
      .slider-video, [data-e2e="feed-active-video"] {
        background-color: ${s.customVideoBgColor} !important;
      }
      .xgplayer-poster, .douyin-player-poster, .blur-background, [class*="videoBlur"] {
        opacity: 0 !important;
      }
    `);
  }
  if (s.allowSelectVideoDesc) {
    lines.push(`
      [data-e2e="video-desc"], [data-e2e="detail-video-info-wrap"],
      .video-info-detail, .title, [class*="videoDesc"] {
        user-select: text !important;
        -webkit-user-select: text !important;
      }
    `);
  }
  if (s.collectScrollBar) {
    lines.push(`
      [data-e2e="video-collect-popup"] ::-webkit-scrollbar,
      [class*="collect"] ::-webkit-scrollbar {
        width: 6px !important;
        height: 6px !important;
      }
      [data-e2e="video-collect-popup"] ::-webkit-scrollbar-thumb,
      [class*="collect"] ::-webkit-scrollbar-thumb {
        background: rgba(255, 255, 255, 0.28) !important;
        border-radius: 999px !important;
      }
    `);
  }

  // Immersion modes
  if (s.immersionMode === 'bottom-right' || s.immersionMode === 'all') {
    lines.push(`
      .video-info-wrap, [data-e2e="video-desc"], .positionBox,
      xg-right-grid, [data-e2e="feed-video-right-bar"] {
        opacity: 0 !important;
        pointer-events: none !important;
        transition: opacity 0.2s ease !important;
      }
    `);
  }
  if (s.immersionMode === 'all') {
    lines.push(`
      #douyin-navigation, #douyin-header, header[data-e2e="douyin-header"] {
        display: none !important;
      }
    `);
  }
  if (s.immersionMode === 'hover') {
    lines.push(`
      .video-info-wrap, [data-e2e="video-desc"], xg-right-grid,
      xg-controls, .xgplayer-controls, .douyin-player-controls {
        opacity: 0.02 !important;
        transition: opacity 0.2s ease !important;
      }
      .video-info-wrap:hover, [data-e2e="video-desc"]:hover, xg-right-grid:hover,
      xg-controls:hover, .xgplayer-controls:hover, .douyin-player-controls:hover {
        opacity: 1 !important;
      }
    `);
  }

  // Auto-hide via root attribute
  lines.push(`
    html[data-dyw-hide-bottom="info"] .video-info-wrap,
    html[data-dyw-hide-bottom="both"] .video-info-wrap {
      opacity: 0 !important;
      transition: opacity 0.25s ease !important;
    }
    html[data-dyw-hide-bottom="controls"] xg-controls,
    html[data-dyw-hide-bottom="controls"] .douyin-player-controls,
    html[data-dyw-hide-bottom="both"] xg-controls,
    html[data-dyw-hide-bottom="both"] .douyin-player-controls {
      opacity: 0 !important;
      transition: opacity 0.25s ease !important;
    }
    html[data-dyw-hide-right="1"] .positionBox,
    html[data-dyw-hide-right="1"] [data-e2e="feed-video-right-bar"] {
      opacity: 0 !important;
      transition: opacity 0.25s ease !important;
    }
    .dyw-ts-link {
      color: #25f4ee !important;
      cursor: pointer !important;
      text-decoration: underline dotted !important;
      font-variant-numeric: tabular-nums !important;
    }
    .dyw-uid-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-left: 8px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.86);
      background: rgba(254, 44, 85, 0.22);
      border: 1px solid rgba(254, 44, 85, 0.45);
      cursor: pointer;
    }
    .dyw-uid-pill:hover {
      background: rgba(254, 44, 85, 0.38);
    }
  `);

  addStyleTag('dyw-playback-style', lines.join('\n'));
}

export function installPlaybackNetworkHooks() {
  if (dywPlaybackNetHooksInstalled) return;
  dywPlaybackNetHooksInstalled = true;

  registerRequestHook((ctx) => {
    const s = settingsStore.getAll();
    if (s.disableReportPlayRecord && DYW_REPORT_URL_PATTERNS.some((re) => re.test(ctx.url))) {
      return { abort: true, fakeText: '{"status_code":0}' };
    }
    if (s.randomRecommendProfile && /\/aweme\/v1\/web\/tab\/feed/i.test(ctx.url)) {
      // Use unhooked origFetch with credentials: 'omit' to avoid recursion, falling back seamlessly on empty/blocked payloads
      if (ctx.transport === 'fetch' && typeof ctx.origFetch === 'function') {
        return {
          overrideResponsePromise: ctx
            .origFetch(ctx.url, {
              method: 'GET',
              credentials: 'omit',
              mode: 'cors',
            })
            .then(async (r) => {
              if (!r.ok) return '';
              const txt = await r.text();
              const parsed = safeJsonParse(txt, null);
              if (parsed && parsed.status_code === 0 && Array.isArray(parsed.aweme_list) && parsed.aweme_list.length > 0) {
                return txt;
              }
              return '';
            })
            .catch(() => ''),
        };
      }
    }
    return null;
  });

  registerBeaconHook((url) => {
    if (!settingsStore.get('disableReportPlayRecord')) return false;
    return DYW_REPORT_URL_PATTERNS.some((re) => re.test(url));
  });
}

function disableSatisfactionSurvey() {
  if (!settingsStore.get('disableSatisfactionSurvey')) return;
  try {
    localStorage.setItem('questionV1', JSON.stringify({ show: false, timestamp: Date.now() + 86400000 * 365 }));
  } catch {
    // ignore
  }
}

function triggerWebFullscreen() {
  const btn = document.querySelector(
    'xg-icon.xgplayer-page-full-screen, dy-icon.douyin-player-page-full-screen, [data-e2e="video-player-page-fullscreen"]',
  );
  if (btn) {
    btn.click();
    return true;
  }
  dispatchSyntheticKeyEvent(document, { key: 'y', code: 'KeyY', keyCode: 89 });
  return true;
}

function triggerNativeFullscreen() {
  const btn = document.querySelector(
    'xg-icon.xgplayer-fullscreen, dy-icon.douyin-player-fullscreen, [data-e2e="video-player-fullscreen"]',
  );
  if (btn) {
    btn.click();
    return true;
  }
  const video = readActiveVideoElement();
  if (video?.requestFullscreen) {
    video.requestFullscreen().catch(() => {});
    return true;
  }
  return false;
}

function applyPlaybackRate(video, rate) {
  if (!video || !Number.isFinite(rate) || rate <= 0) return;
  if (Math.abs(video.playbackRate - rate) > 0.01) {
    try {
      video.playbackRate = rate;
    } catch {
      // ignore
    }
  }
}

export function stepPlaybackRate(delta) {
  const video = readActiveVideoElement();
  const current = video?.playbackRate || Number(settingsStore.get('fixedPlaybackRate')) || 1;
  let idx = DYW_PLAYBACK_RATES.findIndex((r) => r >= current - 0.01);
  if (idx === -1) idx = DYW_PLAYBACK_RATES.indexOf(1);
  const nextIdx = Math.max(0, Math.min(DYW_PLAYBACK_RATES.length - 1, idx + delta));
  const nextRate = DYW_PLAYBACK_RATES[nextIdx];
  settingsStore.patch({ fixedPlaybackRateEnable: true, fixedPlaybackRate: nextRate });
  if (video) applyPlaybackRate(video, nextRate);
  return nextRate;
}

function checkAutoContinuousPlay(video) {
  const mode = settingsStore.get('autoContinuousPlay');
  if (mode === 'off' || !video) return;
  if (dywHandledEndedVideo.has(video)) return;
  dywHandledEndedVideo.add(video);

  video.addEventListener('ended', () => {
    const curMode = settingsStore.get('autoContinuousPlay');
    if (curMode === 'off') return;
    if (curMode === 'sequence-collection') {
      const nextEpBtn = document.querySelector('[data-e2e="mix-next-episode"], .mix-next-btn');
      if (nextEpBtn && !nextEpBtn.disabled) {
        nextEpBtn.click();
        return;
      }
    }
    const nextBtn = document.querySelector('.xgplayer-playswitch-next, [data-e2e="video-switch-next-arrow"]');
    if (nextBtn) {
      nextBtn.click();
    } else {
      dispatchSyntheticKeyEvent(window, { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 });
    }
  });
}

function dismissDialogsAndMasks() {
  const s = settingsStore.getAll();
  if (s.removePauseDialog) {
    const dialogs = document.querySelectorAll('[role="dialog"], .semi-modal, [class*="modal"]');
    for (const dlg of dialogs) {
      if (dlg.closest('#dyw-root')) continue;
      const text = (dlg.textContent || '').trim();
      if (!text || text.length > 300) continue;
      if (/长时间无操作|已暂停播放|继续观看/.test(text)) {
        const resumeBtn = [...dlg.querySelectorAll('button, [role="button"]')].find((b) => /继续|确认|知道了/.test(b.textContent || ''));
        if (resumeBtn) resumeBtn.click();
        else dlg.remove();
      }
    }
  }
  if (s.closeLoginDialog) {
    const closeBtns = document.querySelectorAll(
      '#login-pannel .dy-account-close, [id*="login-full-panel"] [class*="close"], .login-mask-enter-done [class*="close"]',
    );
    for (const btn of closeBtns) {
      if (btn.closest('#dyw-root')) continue;
      if (btn.offsetParent !== null) btn.click();
    }
  }
}

function enhanceCommentTimestamps() {
  if (!settingsStore.get('commentTimeJump')) return;
  const commentNodes = document.querySelectorAll(
    '[data-e2e="comment-item"] span, [data-e2e="comment-list"] p, .comment-item-text',
  );
  const timeRe = /\b(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)\b/g;

  for (const el of commentNodes) {
    if (el.closest('#dyw-root')) continue;
    if (el.dataset.dywTsParsed === '1' || el.children.length > 0) continue;
    const text = el.textContent || '';
    if (!timeRe.test(text)) continue;
    timeRe.lastIndex = 0;
    el.dataset.dywTsParsed = '1';

    const frag = document.createDocumentFragment();
    let lastIndex = 0;
    let match;
    while ((match = timeRe.exec(text)) !== null) {
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const hours = match[1] ? Number(match[1]) : 0;
      const mins = Number(match[2]);
      const secs = Number(match[3]);
      const totalSec = hours * 3600 + mins * 60 + secs;
      const span = document.createElement('span');
      span.className = 'dyw-ts-link';
      span.textContent = match[0];
      span.title = `点击跳转到 ${match[0]}`;
      span.dataset.dywSeekSec = String(totalSec);
      frag.appendChild(span);
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      frag.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    el.textContent = '';
    el.appendChild(frag);
  }
}

function applyExactCounts() {
  if (!settingsStore.get('showExactCounts')) return;
  const activeRoot =
    document.querySelector('#sliderVideo[data-e2e="feed-active-video"]') ||
    document.querySelector('[data-e2e="feed-active-video"]');
  if (!activeRoot) return;
  const raw = readAwemeInfoFromElement(activeRoot);
  if (!raw) return;
  const norm = normalizeAwemeData(raw, 'dom');
  if (!norm) return;

  const map = [
    ['[data-e2e="video-player-digg"] span, [data-e2e="video-player-digg"] div:last-child', norm.stats.diggCount],
    ['[data-e2e="feed-comment-icon"] span, [data-e2e="feed-comment-icon"] div:last-child', norm.stats.commentCount],
    ['[data-e2e="video-player-collect"] span, [data-e2e="video-player-collect"] div:last-child', norm.stats.collectCount],
    ['[data-e2e="video-player-share"] span, [data-e2e="video-player-share"] div:last-child', norm.stats.shareCount],
  ];
  for (const [sel, num] of map) {
    if (!num) continue;
    const node = activeRoot.querySelector(sel);
    if (node && /[万wW]/.test(node.textContent || '')) {
      node.textContent = num.toLocaleString('zh-CN');
    }
  }
}

function injectProfileUidPill() {
  const route = parseDouyinRoute();
  const existingPill = document.querySelector('.dyw-uid-pill');
  if (!settingsStore.get('showUserUid') || route.page !== 'user' || !route.secUid) {
    existingPill?.remove();
    return;
  }

  const headerEl = document.querySelector('[data-e2e="user-info"] h1, [data-e2e="user-detail"] h1');
  if (!headerEl) return;

  const secUid = route.secUid;
  const shortSec = secUid.length > 18 ? `${secUid.slice(0, 10)}...${secUid.slice(-6)}` : secUid;
  if (existingPill) {
    if (existingPill.dataset.secUid === secUid) return;
    existingPill.dataset.secUid = secUid;
    existingPill.dataset.shortSec = shortSec;
    existingPill.textContent = `sec_uid: ${shortSec}`;
    existingPill.title = `点击复制完整 sec_uid: ${secUid}`;
    return;
  }

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'dyw-uid-pill';
  pill.dataset.secUid = secUid;
  pill.dataset.shortSec = shortSec;
  pill.textContent = `sec_uid: ${shortSec}`;
  pill.title = `点击复制完整 sec_uid: ${secUid}`;
  pill.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const curSecUid = pill.dataset.secUid || '';
    const curShort = pill.dataset.shortSec || curSecUid;
    copyToClipboard(curSecUid).then((ok) => {
      pill.textContent = ok ? '已复制 sec_uid' : '复制失败';
      setTimeout(() => {
        if (pill.dataset.secUid === curSecUid) {
          pill.textContent = `sec_uid: ${curShort}`;
        }
      }, 1600);
    });
  });
  headerEl.parentElement?.appendChild(pill);
}

function collapseLeftNavIfNeeded() {
  if (!settingsStore.get('collapseLeftNav')) return;
  const btn = document.querySelector('#douyin-navigation [class*="collapse"], [data-e2e="douyin-nav-collapse"]');
  if (btn && btn.getAttribute('aria-expanded') !== 'false' && !btn.dataset.dywCollapsed) {
    btn.dataset.dywCollapsed = '1';
    btn.click();
  }
}

function setupAutoHideWatchers() {
  const onMove = debounce(() => {
    const s = settingsStore.getAll();
    document.documentElement.removeAttribute('data-dyw-hide-bottom');
    document.documentElement.removeAttribute('data-dyw-hide-right');

    if (dywBottomHideTimer) clearTimeout(dywBottomHideTimer);
    if (dywRightHideTimer) clearTimeout(dywRightHideTimer);

    if (s.autoHideBottomMode && s.autoHideBottomMode !== 'off') {
      dywBottomHideTimer = setTimeout(() => {
        document.documentElement.setAttribute('data-dyw-hide-bottom', s.autoHideBottomMode);
      }, Math.max(500, Number(s.autoHideBottomDelay) || 3000));
    }
    if (s.autoHideRightToolbar) {
      dywRightHideTimer = setTimeout(() => {
        document.documentElement.setAttribute('data-dyw-hide-right', '1');
      }, Math.max(500, Number(s.autoHideRightDelay) || 3000));
    }
  }, 120);

  document.addEventListener('mousemove', onMove, { passive: true });
}

function setupCleanCopyAndClicks() {
  // Clean copy share link
  document.addEventListener('copy', (ev) => {
    if (!settingsStore.get('cleanCopyShareLink')) return;
    try {
      const sel = window.getSelection?.()?.toString() || '';
      if (!sel || !/douyin\.com/i.test(sel)) return;
      const cleaned = cleanShareText(sel);
      if (cleaned !== sel && ev.clipboardData) {
        ev.clipboardData.setData('text/plain', cleaned);
        ev.preventDefault();
      }
    } catch {
      // ignore
    }
  });

  // Comment timestamp seek click + search new tab
  document.addEventListener(
    'click',
    (ev) => {
      const ts = ev.target?.closest?.('.dyw-ts-link');
      if (ts) {
        const sec = Number(ts.dataset.dywSeekSec);
        const video = readActiveVideoElement();
        if (video && Number.isFinite(sec)) {
          video.currentTime = Math.max(0, Math.min(video.duration || sec, sec));
          video.play?.().catch?.(() => {});
        }
        return;
      }

      if (settingsStore.get('searchOpenInNewTab')) {
        const cardLink = ev.target?.closest?.('[data-e2e="search-result"] a[href*="/video/"], [data-e2e="search-result"] a[href*="/note/"]');
        if (cardLink && cardLink.href) {
          ev.preventDefault();
          ev.stopPropagation();
          window.open(cardLink.href, '_blank', 'noopener');
        }
      }
    },
    true,
  );

  // Double click action on video
  document.addEventListener(
    'dblclick',
    (ev) => {
      const action = settingsStore.get('doubleClickAction');
      if (action === 'default' || isEditableTarget(ev.target)) return;
      if (!ev.target?.closest?.('video, .xgplayer, .douyin-player, #sliderVideo')) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (action === 'web-fullscreen') triggerWebFullscreen();
      else if (action === 'fullscreen') triggerNativeFullscreen();
    },
    true,
  );
}

function playbackTick() {
  if (typeof document !== 'undefined' && document.hidden) return;
  const s = settingsStore.getAll();
  const route = parseDouyinRoute();
  if (route.isLive) return;

  const video = readActiveVideoElement();
  if (video) {
    if (s.fixedPlaybackRateEnable) {
      applyPlaybackRate(video, Number(s.fixedPlaybackRate) || 1);
    }
    const videoKey = String(video.currentSrc || video.src || location.pathname);
    if (s.disableAutoPlay && route.page === 'recommend' && !video.paused && video.currentTime < 0.8 && video.dataset.dywAutoPaused !== videoKey) {
      video.dataset.dywAutoPaused = videoKey;
      video.pause();
    }
    if (s.autoContinuousPlay !== 'off') {
      checkAutoContinuousPlay(video);
    }
  }

  if (s.autoWebFullscreen && dywLastAutoFullscreenPath !== location.pathname && ['recommend', 'video', 'follow'].includes(route.page)) {
    dywLastAutoFullscreenPath = location.pathname;
    sleep(600).then(() => {
      const isAlready = Boolean(document.querySelector('.xgplayer-is-cssfullscreen, .douyin-player-page-fullscreen'));
      if (!isAlready) triggerWebFullscreen();
    });
  }

  dismissDialogsAndMasks();
  enhanceCommentTimestamps();
  applyExactCounts();
  injectProfileUidPill();
  collapseLeftNavIfNeeded();
}

export function initPlaybackEnhancements() {
  if (dywPlaybackInited || typeof document === 'undefined') return;
  dywPlaybackInited = true;

  installPlaybackNetworkHooks();
  disableSatisfactionSurvey();
  applyPlaybackDynamicCss();
  setupAutoHideWatchers();
  setupCleanCopyAndClicks();
  ensureHotkeyListener();

  // Mirror shortcut (/) and speed shortcuts (Shift+< / Shift+>)
  registerHotkey('video-mirror', '/', () => {
    const on = toggleVideoMirror();
    playbackEvents.emit('toast', { message: on ? '已开启画面水平镜像' : '已关闭画面水平镜像', type: 'info' });
  });
  registerHotkey('speed-down', 'shift+<', () => {
    const rate = stepPlaybackRate(-1);
    playbackEvents.emit('toast', { message: `播放倍速已锁定为 ${rate}x`, type: 'info' });
  });
  registerHotkey('speed-up', 'shift+>', () => {
    const rate = stepPlaybackRate(1);
    playbackEvents.emit('toast', { message: `播放倍速已锁定为 ${rate}x`, type: 'info' });
  });

  dywPlaybackLoopTimer = setInterval(playbackTick, 1200);
  setTimeout(playbackTick, 600);

  onRouteChange(() => {
    dywLastAutoFullscreenPath = '';
    setTimeout(playbackTick, 500);
  });

  watchSettingsChange(() => {
    applyPlaybackDynamicCss();
    disableSatisfactionSurvey();
  });
}
