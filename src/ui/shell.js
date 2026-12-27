import { settingsStore, uiPrefsStore, watchSettingsChange } from '../core/storage.js';
import { DYW_NAME, DYW_VERSION } from '../core/utils.js';
import { parseDouyinRoute } from '../core/router.js';
import { registerHotkey } from '../core/hotkey.js';
import { liveAssistantEvents } from '../modules/live-assistant.js';
import { playbackEvents } from '../modules/playback.js';
import { DYW_ICONS } from './icons.js';
import { ensureWorkbenchStyles } from './styles.js';
import { getWorkbenchRoot, isEditableKeyboardTarget, showToast } from './components.js';
import { mountFloatingDock } from './floating-dock.js';
import { initPlayerToolMenu, triggerQuickDownloadCurrent } from './player-menu.js';
import { renderFavManagerView } from './views/fav-manager-view.js';
import { renderBatchDownloadView } from './views/batch-download-view.js';
import { renderVideoFilterView } from './views/video-filter-view.js';
import { renderLiveAssistantView } from './views/live-assistant-view.js';
import { renderSettingsView } from './views/settings-view.js';

export const DYW_TABS = [
  { id: 'favorites', label: '收藏管理', icon: DYW_ICONS.fav },
  { id: 'download', label: '下载中心', icon: DYW_ICONS.download },
  { id: 'filter', label: '内容过滤', icon: DYW_ICONS.filter },
  { id: 'live', label: '直播助手', icon: DYW_ICONS.live },
  { id: 'settings', label: '设置', icon: DYW_ICONS.settings },
];

const THEME_CYCLE = ['dark', 'amoled', 'light', 'auto'];
const THEME_LABELS = { dark: '深色', amoled: 'AMOLED 纯黑', light: '浅色', auto: '跟随系统' };

let dywShellMounted = false;
let dywActiveTab = uiPrefsStore.get('lastTab', 'favorites');
if (!DYW_TABS.some(tab => tab.id === dywActiveTab)) dywActiveTab = 'favorites';
let dywLastTool = dywActiveTab === 'settings' ? 'favorites' : dywActiveTab;
let dywRenderId = 0;
let dywBackdropEl = null;
let dywContentEl = null;
let dywTopbarTitleEl = null;
let dywTopbarTabsEl = null;
let dywTopbarStatusEl = null;
let dywTopbarActionsEl = null;
let dywThemeBtnEl = null;
let dywCurrentViewHandle = null;

function resolveTheme(theme) {
  if (theme === 'auto') {
    return window.matchMedia?.('(prefers-color-scheme: light)')?.matches ? 'light' : 'dark';
  }
  return theme || 'dark';
}

function applyThemeToRoot() {
  const root = getWorkbenchRoot();
  if (!root) return;
  const rawTheme = settingsStore.get('theme') || 'dark';
  const resolved = resolveTheme(rawTheme);
  root.setAttribute('data-theme', resolved);
  if (dywThemeBtnEl) {
    dywThemeBtnEl.innerHTML = resolved === 'light' ? DYW_ICONS.sun : DYW_ICONS.moon;
    dywThemeBtnEl.title = `当前主题：${THEME_LABELS[rawTheme] || rawTheme}（点击切换）`;
  }
}

function clearTopbarSlots() {
  if (dywTopbarTabsEl) {
    dywTopbarTabsEl.replaceChildren();
    dywTopbarTabsEl.hidden = true;
  }
  if (dywTopbarStatusEl) {
    dywTopbarStatusEl.textContent = '';
    dywTopbarStatusEl.hidden = true;
  }
  if (dywTopbarActionsEl) {
    dywTopbarActionsEl.replaceChildren();
  }
}

function normalizeViewHandle(result) {
  if (!result) return null;
  if (typeof result === 'function') return { cleanup: result };
  return result;
}

function renderActiveTab(extra = {}) {
  if (!dywContentEl || !dywBackdropEl) return;
  dywCurrentViewHandle?.cleanup?.();
  dywCurrentViewHandle = null;
  clearTopbarSlots();
  dywContentEl.classList.remove('is-flush');

  for (const btn of dywBackdropEl.querySelectorAll('.dyw-nav-item')) {
    const active = btn.dataset.tab === dywActiveTab;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  const tabMeta = DYW_TABS.find((t) => t.id === dywActiveTab) || DYW_TABS[0];
  if (dywTopbarTitleEl) {
    dywTopbarTitleEl.innerHTML = `${tabMeta.icon}<span>${tabMeta.label}</span>`;
  }

  const renderId = ++dywRenderId;
  dywBackdropEl.querySelector('[data-hints]').textContent =
    dywActiveTab === 'favorites' ? '/ 搜索 · Ctrl/⌘+A 全选' : 'Esc 返回';
  const ctx = {
    onNavigate: (tabId, opts) => openWorkbench(tabId, opts),
    onMinimize: (hidden) => {
      if (dywBackdropEl) dywBackdropEl.hidden = Boolean(hidden);
    },
    setHeaderTabs: (node) => {
      if (!dywTopbarTabsEl || renderId !== dywRenderId) return;
      dywTopbarTabsEl.replaceChildren(...(node ? [node] : []));
      dywTopbarTabsEl.hidden = !node;
    },
    setHeaderStatus: (text) => {
      if (!dywTopbarStatusEl || renderId !== dywRenderId) return;
      const str = String(text || '');
      dywTopbarStatusEl.textContent = str;
      dywTopbarStatusEl.hidden = !str;
    },
    setHeaderActions: (...nodes) => {
      if (!dywTopbarActionsEl) return;
      dywTopbarActionsEl.replaceChildren(...nodes.filter(Boolean));
    },
    ...extra,
  };

  if (dywActiveTab === 'favorites') {
    dywCurrentViewHandle = normalizeViewHandle(renderFavManagerView(dywContentEl, ctx));
  } else if (dywActiveTab === 'download') {
    dywCurrentViewHandle = normalizeViewHandle(renderBatchDownloadView(dywContentEl, ctx));
  } else if (dywActiveTab === 'filter') {
    dywCurrentViewHandle = normalizeViewHandle(renderVideoFilterView(dywContentEl, ctx));
  } else if (dywActiveTab === 'live') {
    dywCurrentViewHandle = normalizeViewHandle(renderLiveAssistantView(dywContentEl, ctx));
  } else {
    dywCurrentViewHandle = normalizeViewHandle(renderSettingsView(dywContentEl, ctx));
  }
}

export function openWorkbench(tabId = null, extra = {}) {
  if (!dywShellMounted || !dywBackdropEl || !document.body?.contains(dywBackdropEl) || !dywBackdropEl.contains(dywContentEl)) {
    dywShellMounted = false;
    mountWorkbenchUI();
  }
  ensureWorkbenchStyles();
  if (!tabId) {
    const route = parseDouyinRoute();
    if (route.isLive) tabId = 'live';
    else if (route.isSelfUser && route.showTab === 'favorite_collection') tabId = 'favorites';
    else if (route.isVideo || route.isNote || new URL(route.href).searchParams.has('modal_id')) {
      tabId = 'download';
      extra = { ...extra, tab: 'current' };
    } else tabId = dywLastTool;
  }
  if (tabId && DYW_TABS.some((t) => t.id === tabId)) {
    dywActiveTab = tabId;
    if (tabId !== 'settings') { dywLastTool = tabId; uiPrefsStore.set('lastTab', tabId); }
  }
  if (dywBackdropEl) {
    dywBackdropEl.hidden = false;
    renderActiveTab(extra);
  }
}

export function closeWorkbench() {
  dywCurrentViewHandle?.cleanup?.();
  dywCurrentViewHandle = null;
  if (dywBackdropEl) dywBackdropEl.hidden = true;
}

export function toggleWorkbench(tabId = null) {
  if (!dywBackdropEl || dywBackdropEl.hidden) openWorkbench(tabId);
  else closeWorkbench();
}

let dywMenuRegistered = false;
let dywShellGlobalBound = false;

export function mountWorkbenchUI() {
  if (typeof document === 'undefined' || !document.body) return;
  if (dywShellMounted && dywBackdropEl && document.body.contains(dywBackdropEl)) return;
  dywShellMounted = true;

  ensureWorkbenchStyles();
  const root = getWorkbenchRoot();
  root.querySelector('.dyw-backdrop')?.remove();

  const backdrop = document.createElement('div');
  backdrop.className = 'dyw-backdrop';
  backdrop.hidden = true;
  backdrop.innerHTML = `
    <div class="dyw-shell" role="dialog" aria-label="${DYW_NAME}">
      <aside class="dyw-sidebar">
        <div class="dyw-brand">
          <div class="dyw-brand-icon">${DYW_ICONS.logo}</div>
          <div>
            <div class="dyw-brand-title">${DYW_NAME}</div>
            <div class="dyw-brand-sub">v${DYW_VERSION}</div>
          </div>
        </div>
        <nav class="dyw-nav">
          ${DYW_TABS.map(
            (t) => `<button type="button" class="dyw-nav-item" data-tab="${t.id}">${t.icon}<span>${t.label}</span></button>`,
          ).join('')}
        </nav>
        <div class="dyw-sidebar-footer">
          <div>Alt+M 开关面板</div>
          <div data-hints></div>
        </div>
      </aside>
      <main class="dyw-main">
        <header class="dyw-topbar">
          <div class="dyw-topbar-left">
            <div class="dyw-topbar-title" data-role="title"></div>
            <div class="dyw-topbar-tabs" data-role="topbar-tabs" hidden></div>
            <div class="dyw-topbar-status" data-role="topbar-status" hidden></div>
          </div>
          <div class="dyw-topbar-right">
            <div class="dyw-topbar-actions" data-role="topbar-actions"></div>
            <button type="button" class="dyw-btn dyw-btn-ghost dyw-btn-icon" data-act="cycle-theme" aria-label="切换主题">${DYW_ICONS.moon}</button>
            <button type="button" class="dyw-btn dyw-btn-ghost dyw-btn-icon" data-act="close" title="关闭 (Esc)" aria-label="关闭">${DYW_ICONS.close}</button>
          </div>
        </header>
        <div class="dyw-content" data-role="content"></div>
      </main>
    </div>
  `;

  dywBackdropEl = backdrop;
  dywContentEl = backdrop.querySelector('[data-role="content"]');
  dywTopbarTitleEl = backdrop.querySelector('[data-role="title"]');
  dywTopbarTabsEl = backdrop.querySelector('[data-role="topbar-tabs"]');
  dywTopbarStatusEl = backdrop.querySelector('[data-role="topbar-status"]');
  dywTopbarActionsEl = backdrop.querySelector('[data-role="topbar-actions"]');
  dywThemeBtnEl = backdrop.querySelector('[data-act="cycle-theme"]');
  applyThemeToRoot();

  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop || ev.target?.closest?.('[data-act="close"]')) {
      closeWorkbench();
      return;
    }
    if (ev.target?.closest?.('[data-act="cycle-theme"]')) {
      const curr = settingsStore.get('theme') || 'dark';
      const next = THEME_CYCLE[(THEME_CYCLE.indexOf(curr) + 1) % THEME_CYCLE.length];
      settingsStore.set('theme', next);
      showToast(`主题已切换为：${THEME_LABELS[next]}`, 'info', 1800);
      return;
    }
    const navBtn = ev.target?.closest?.('.dyw-nav-item');
    if (navBtn?.dataset?.tab) {
      if (dywActiveTab !== navBtn.dataset.tab) openWorkbench(navBtn.dataset.tab);
    }
  });

  root.appendChild(backdrop);

  mountFloatingDock({
    onOpenTab: (tab) => openWorkbench(tab),
    onQuickDownload: () => triggerQuickDownloadCurrent(),
  });
  initPlayerToolMenu({ onOpenWorkbench: () => openWorkbench() });

  if (!dywShellGlobalBound) {
    dywShellGlobalBound = true;

    document.addEventListener('keydown', (ev) => {
      if (ev.isComposing || ev.defaultPrevented || !dywBackdropEl || dywBackdropEl.hidden) return;
      if (document.querySelector('#dyw-root .dyw-modal-backdrop')) return;

      if (ev.key === 'Escape') {
        if (dywCurrentViewHandle?.clearSelection?.()) {
          ev.preventDefault();
          return;
        }
        ev.preventDefault();
        closeWorkbench();
        return;
      }

      if (isEditableKeyboardTarget(ev.target)) return;

      if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (dywCurrentViewHandle?.focusSearch?.()) {
          ev.preventDefault();
          ev.stopPropagation();
        }
        return;
      }

      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'a') {
        if (dywCurrentViewHandle?.selectAll?.()) {
          ev.preventDefault();
        }
      }
    });

    registerHotkey('open-workbench', 'alt+m', () => toggleWorkbench());
    registerHotkey(
      'quick-download',
      () => (settingsStore.get('enableDownloadShortcut') ? settingsStore.get('downloadShortcut') || 'm' : ''),
      () => {
        triggerQuickDownloadCurrent();
      },
    );

    liveAssistantEvents.on('locate-streamer', ({ key }) => {
      openWorkbench('live', { focusStreamerKey: key });
    });

    playbackEvents.on('toast', ({ message, type }) => {
      if (message) showToast(message, type || 'info', 2200);
    });

    watchSettingsChange(() => applyThemeToRoot());
    window.matchMedia?.('(prefers-color-scheme: light)')?.addEventListener?.('change', () => applyThemeToRoot());
  }

  if (!dywMenuRegistered && typeof GM_registerMenuCommand === 'function') {
    dywMenuRegistered = true;
    GM_registerMenuCommand('打开抖音工作台 (Alt+M)', () => openWorkbench());
    GM_registerMenuCommand('收藏管理', () => openWorkbench('favorites'));
    GM_registerMenuCommand('下载中心', () => openWorkbench('download'));
    GM_registerMenuCommand('内容过滤', () => openWorkbench('filter'));
    GM_registerMenuCommand('直播助手', () => openWorkbench('live'));
    GM_registerMenuCommand('下载当前作品', () => triggerQuickDownloadCurrent());
    GM_registerMenuCommand('设置', () => openWorkbench('settings'));
  }

  setTimeout(() => {
    if (document.body && (!document.getElementById('dyw-root') || !document.body.contains(dywBackdropEl))) {
      dywShellMounted = false;
      mountWorkbenchUI();
    }
  }, 2000);
}
