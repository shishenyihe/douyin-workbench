import { isTopWindow } from './core/utils.js';
import { installNetworkHook } from './core/network-hook.js';
import { startRouterWatcher } from './core/router.js';
import { installQualityUnlock, initAutoQuality } from './modules/quality-unlock.js';
import { installVideoFilterHook } from './modules/video-filter.js';
import { installFavCaptureHook } from './modules/fav-api.js';
import { initLayoutClean } from './modules/layout-clean.js';
import { installPlaybackNetworkHooks, initPlaybackEnhancements } from './modules/playback.js';
import { initExtraMediaDownloaders } from './modules/downloader.js';
import { initChatAutoSpark } from './modules/chat-spark.js';
import { initLiveAssistant } from './modules/live-assistant.js';
import { mountWorkbenchUI } from './ui/shell.js';

function bootstrapEarlyHooks() {
  // Must run at document-start before Douyin boots its player & network stack
  installNetworkHook();
  installQualityUnlock();
  installPlaybackNetworkHooks();
  installVideoFilterHook();
  installFavCaptureHook();
}

function bootstrapDomReady() {
  startRouterWatcher();
  initLayoutClean();
  initAutoQuality();
  initPlaybackEnhancements();
  initExtraMediaDownloaders();
  initChatAutoSpark();
  initLiveAssistant();
  mountWorkbenchUI();
}

export function startDouyinWorkbench() {
  if (typeof window === 'undefined') return;
  if (!isTopWindow()) return;
  if (window.__DOUYIN_WORKBENCH_LOADED__) return;
  window.__DOUYIN_WORKBENCH_LOADED__ = true;

  bootstrapEarlyHooks();

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootstrapDomReady, { once: true });
    } else {
      bootstrapDomReady();
    }
  }
}

startDouyinWorkbench();
