import { settingsStore, watchSettingsChange } from '../core/storage.js';
import { registerResponseHook } from '../core/network-hook.js';
import { getDouyinPlayer, readAwemeInfoFromElement, readPlayerMedia } from '../core/fiber.js';
import { parseDouyinRoute } from '../core/router.js';
import { getUnsafeWindow, safeJsonParse } from '../core/utils.js';

let dywQualityUnlockInstalled = false;
let dywAutoQualityTimer = null;
let dywLastAutoQualityClipKey = '';
let dywManualQualityClipKey = '';
let dywManualQualityBound = false;

const DYW_QUALITY_RANK = [
  { value: 2160, patterns: [/4k/i, /2160/i, /超清\s*4k/i] },
  { value: 1440, patterns: [/2k/i, /1440/i] },
  { value: 1080, patterns: [/1080/i, /蓝光/i, /高清\s*1080/i] },
  { value: 720, patterns: [/720/i, /超清/i] },
  { value: 540, patterns: [/540/i, /高清/i] },
  { value: 360, patterns: [/360/i, /标清/i, /流畅/i] },
  { value: 0, patterns: [/智能/i, /自动/i] },
];

export function parseClarityLabelValue(text) {
  const s = String(text || '').trim();
  if (!s) return -1;
  for (const item of DYW_QUALITY_RANK) {
    if (item.patterns.some((re) => re.test(s))) return item.value;
  }
  return -1;
}

function patchAbTestStorage(win) {
  try {
    if (!win?.localStorage) return;
    for (let i = 0; i < win.localStorage.length; i++) {
      const key = win.localStorage.key(i);
      if (!key || !key.startsWith('__tea_sdk_ab_version_')) continue;
      const parsed = safeJsonParse(win.localStorage.getItem(key), null);
      if (!parsed || typeof parsed !== 'object') continue;
      let changed = false;
      const data = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      const patchField = (obj, k, v) => {
        if (obj && typeof obj === 'object') {
          if (obj[k]?.val !== undefined) {
            if (obj[k].val !== v) {
              obj[k].val = v;
              changed = true;
            }
          } else if (obj[k] !== v) {
            obj[k] = { val: v };
            changed = true;
          }
        }
      };
      patchField(data, 'has_2k', 1);
      patchField(data, 'has_hdr', 1);
      patchField(data, 'exposure_defination', 1);
      if (changed) {
        win.localStorage.setItem(key, JSON.stringify(parsed));
      }
    }
  } catch {
    // ignore storage quota / access errors
  }
}

export function installQualityUnlock() {
  if (dywQualityUnlockInstalled) return;
  if (!settingsStore.get('unlockHigherQuality')) return;

  const win = getUnsafeWindow();
  if (!win) return;
  dywQualityUnlockInstalled = true;

  // 1. Hardware concurrency & deviceMemory hints
  try {
    if (win.navigator) {
      if ((win.navigator.hardwareConcurrency || 0) < 8) {
        Object.defineProperty(win.navigator, 'hardwareConcurrency', {
          configurable: true,
          get: () => 8,
        });
      }
      if ((win.navigator.deviceMemory || 0) < 8) {
        Object.defineProperty(win.navigator, 'deviceMemory', {
          configurable: true,
          get: () => 8,
        });
      }
    }
  } catch {
    // ignore
  }

  // 2. Safe MediaCapabilities.decodingInfo -> only boost smooth/powerEfficient when browser genuinely supports codec
  try {
    const proto = win.MediaCapabilities?.prototype;
    if (proto && typeof proto.decodingInfo === 'function') {
      const origDecodingInfo = proto.decodingInfo;
      proto.decodingInfo = async function dywDecodingInfo(config) {
        const res = await origDecodingInfo.call(this, config);
        if (
          res?.supported === true &&
          config?.video?.contentType &&
          /hev1|hvc1|av01|vp09|avc1/i.test(config.video.contentType)
        ) {
          return {
            ...res,
            supported: true,
            smooth: true,
            powerEfficient: true,
          };
        }
        return res;
      };
    }
  } catch {
    // ignore
  }

  // 3. WebGL GPU renderer hint (avoid low-tier GPU downgrade in Douyin player)
  try {
    const patchWebGL = (Ctx) => {
      if (!Ctx?.prototype?.getParameter) return;
      const origGetParam = Ctx.prototype.getParameter;
      Ctx.prototype.getParameter = function dywGetParameter(param) {
        if (param === 0x9246) {
          const real = origGetParam.call(this, param);
          if (!real || /swiftshader|llvmpipe|basic render|intel.*hd/i.test(String(real))) {
            return 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11 vs_5_0 ps_5_0, D3D11)';
          }
          return real;
        }
        return origGetParam.call(this, param);
      };
    };
    patchWebGL(win.WebGLRenderingContext);
    patchWebGL(win.WebGL2RenderingContext);
  } catch {
    // ignore
  }

  // 4. Patch localStorage AB test cache & network AB test responses
  patchAbTestStorage(win);

  registerResponseHook((ctx) => {
    if (!ctx.url.includes('/service/2/abtest_config/')) return null;
    const data = safeJsonParse(ctx.responseText, null);
    if (!data || typeof data !== 'object') return null;
    const target = data.data && typeof data.data === 'object' ? data.data : data;
    target.has_2k = { ...(target.has_2k || {}), val: 1 };
    target.has_hdr = { ...(target.has_hdr || {}), val: 1 };
    target.exposure_defination = { ...(target.exposure_defination || {}), val: 1 };
    return JSON.stringify(data);
  });
}

function getCurrentActiveClipKey() {
  const active =
    document.querySelector('#sliderVideo[data-e2e="feed-active-video"], [data-e2e="feed-active-video"]') ||
    document.querySelector('.basePlayerContainer, .douyin-player');
  const fromPlayer = readPlayerMedia(getDouyinPlayer());
  const fromEl = active ? readAwemeInfoFromElement(active) : null;
  const awemeId = String(
    fromEl?.awemeId ?? fromEl?.aweme_id ?? fromPlayer?.awemeId ?? fromPlayer?.aweme_id ?? '',
  );
  if (awemeId) return `aweme:${awemeId}`;
  const video = active?.querySelector?.('video') || document.querySelector('video');
  return `${location.pathname}|${video?.currentSrc || video?.src || ''}`;
}

function selectPreferredClarity() {
  if (typeof document !== 'undefined' && document.hidden) return;
  if (parseDouyinRoute().isLive) return;
  const preferred = Number(settingsStore.get('preferredQuality'));
  if (preferred === -1 || Number.isNaN(preferred)) return;

  const clipKey = getCurrentActiveClipKey();
  if (!clipKey || clipKey === `${location.pathname}|`) return;
  if (dywManualQualityClipKey === clipKey || dywLastAutoQualityClipKey === clipKey) return;

  const activeContainer =
    document.querySelector('#sliderVideo[data-e2e="feed-active-video"]') ||
    document.querySelector('[data-e2e="feed-active-video"]') ||
    document;

  const claritySetting = activeContainer.querySelector(
    'xg-icon.xgplayer-playclarity-setting, dy-icon.douyin-player-playclarity-setting, [data-e2e="video-player-clarity"]',
  );
  if (!claritySetting) return;

  const options = [...claritySetting.querySelectorAll('.item, .virtual .item, li, [role="menuitem"]')].filter((el) => {
    const txt = (el.textContent || '').trim();
    return txt && parseClarityLabelValue(txt) >= 0;
  });
  if (!options.length) return;

  const parsed = options.map((el) => ({
    el,
    text: (el.textContent || '').trim(),
    value: parseClarityLabelValue(el.textContent || ''),
    selected: el.classList.contains('selected') || el.getAttribute('aria-selected') === 'true',
  }));

  let target = null;
  if (preferred === 0) {
    target = parsed.find((p) => p.value === 0) || parsed[0];
  } else {
    const eligible = parsed.filter((p) => p.value > 0 && p.value <= preferred).sort((a, b) => b.value - a.value);
    target = eligible[0] || parsed.filter((p) => p.value > 0).sort((a, b) => b.value - a.value)[0];
  }

  if (!target) return;
  dywLastAutoQualityClipKey = clipKey;
  if (target.selected) return;

  try {
    target.el.click();
  } catch {
    // ignore
  }
}

export function initAutoQuality() {
  if (typeof document === 'undefined') return;
  if (!dywManualQualityBound) {
    dywManualQualityBound = true;
    document.addEventListener(
      'click',
      (ev) => {
        if (!ev.isTrusted) return;
        const hit = ev.target?.closest?.(
          'xg-icon.xgplayer-playclarity-setting, dy-icon.douyin-player-playclarity-setting, [data-e2e="video-player-clarity"]',
        );
        if (hit) {
          dywManualQualityClipKey = getCurrentActiveClipKey();
        }
      },
      true,
    );
  }

  const restart = () => {
    if (dywAutoQualityTimer) {
      clearInterval(dywAutoQualityTimer);
      dywAutoQualityTimer = null;
    }
    const pref = Number(settingsStore.get('preferredQuality'));
    if (pref === -1) return;
    dywLastAutoQualityClipKey = '';
    dywAutoQualityTimer = setInterval(selectPreferredClarity, 1200);
    setTimeout(selectPreferredClarity, 500);
  };

  restart();
  watchSettingsChange((curr, prev) => {
    if (curr.preferredQuality !== prev.preferredQuality) {
      dywManualQualityClipKey = '';
      restart();
    }
  });
}
