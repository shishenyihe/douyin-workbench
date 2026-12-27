import { DYW_UI_PREFS_KEY, gmStore, uiPrefsStore } from '../core/storage.js';
import { DYW_ICONS } from './icons.js';
import { getWorkbenchRoot } from './components.js';

let dywDockCleanup = null;
const DYW_DOCK_COLLAPSE_DELAY_MS = 320;
const DYW_DOCK_DEFAULT = { side: 'left', x: 0, y: 0.54 };
const dockListeners = new EventTarget();

export function resetFloatingDock() {
  uiPrefsStore.set('floatingDockPlacement', { ...DYW_DOCK_DEFAULT });
  dockListeners.dispatchEvent(new Event('change'));
}

export function mountFloatingDock({ onOpenTab, onQuickDownload }) {
  const root = getWorkbenchRoot();
  if (!root) return null;

  dywDockCleanup?.();
  dywDockCleanup = null;

  const existing = root.querySelector('.dyw-dock');
  if (existing) existing.remove();

  const dock = document.createElement('div');
  dock.className = 'dyw-dock';

  const edgeTab = document.createElement('div');
  edgeTab.className = 'dyw-dock-tab';
  edgeTab.setAttribute('aria-hidden', 'true');

  const handle = document.createElement('div');
  handle.className = 'dyw-dock-handle';
  handle.title = '拖动停靠位置';

  const makeBtn = (icon, title, onClick, isPrimary = false) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `dyw-dock-btn${isPrimary ? ' primary' : ''}`;
    btn.title = title;
    btn.innerHTML = icon;
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onClick?.();
    });
    return btn;
  };

  dock.append(
    edgeTab,
    handle,
    makeBtn(DYW_ICONS.logo, '打开抖音工作台 (Alt+M)', () => onOpenTab?.(), true),
    makeBtn(DYW_ICONS.fav, '收藏管理', () => onOpenTab?.('favorites')),
    makeBtn(DYW_ICONS.download, '下载中心', () => onOpenTab?.('download')),
    makeBtn(DYW_ICONS.filter, '内容过滤', () => onOpenTab?.('filter')),
    makeBtn(DYW_ICONS.live, '直播助手', () => onOpenTab?.('live')),
  );

  let collapseTimer = null;
  let dragging = false;
  let pointerInside = false;
  let offsetX = 0;
  let offsetY = 0;

  const cancelCollapse = () => {
    if (collapseTimer) {
      clearTimeout(collapseTimer);
      collapseTimer = null;
    }
  };

  const expandDock = () => {
    cancelCollapse();
    dock.classList.add('is-expanded');
  };

  const scheduleCollapse = (delay = DYW_DOCK_COLLAPSE_DELAY_MS) => {
    cancelCollapse();
    if (dragging) return;
    collapseTimer = setTimeout(() => {
      collapseTimer = null;
      if (!dragging && !pointerInside) {
        dock.classList.remove('is-expanded');
      }
    }, delay);
  };

  const applyPlacement = (placement) => {
    const side = placement?.side === 'right' ? 'right' : 'left';
    const dockHeight = dock.offsetHeight || 228;
    const maxTop = Math.max(12, window.innerHeight - dockHeight - 12);
    const ratioY = Math.max(0.06, Math.min(0.88, Number(placement?.y ?? DYW_DOCK_DEFAULT.y)));
    const clampedTop = Math.max(12, Math.min(maxTop, Math.round(window.innerHeight * ratioY)));
    dock.classList.toggle('is-left', side === 'left');
    dock.classList.toggle('is-right', side === 'right');
    dock.style.top = `${clampedTop}px`;
    if (side === 'left') {
      dock.style.left = '0px';
      dock.style.right = 'auto';
    } else {
      dock.style.right = '0px';
      dock.style.left = 'auto';
    }
  };

  dock.addEventListener('pointerenter', () => {
    pointerInside = true;
    expandDock();
  });

  dock.addEventListener('pointerleave', () => {
    pointerInside = false;
    scheduleCollapse();
  });

  dock.addEventListener('focusin', () => {
    expandDock();
  });

  dock.addEventListener('focusout', (ev) => {
    if (!dock.contains(ev.relatedTarget)) {
      pointerInside = false;
      scheduleCollapse();
    }
  });

  handle.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    dragging = true;
    cancelCollapse();
    const rect = dock.getBoundingClientRect();
    offsetX = ev.clientX - rect.left;
    offsetY = ev.clientY - rect.top;
    dock.classList.add('is-expanded', 'is-dragging');
    dock.style.left = `${Math.round(rect.left)}px`;
    dock.style.right = 'auto';
    dock.style.top = `${Math.round(rect.top)}px`;
    handle.setPointerCapture?.(ev.pointerId);
  });

  const onPointerMove = (ev) => {
    if (!dragging) return;
    const dockWidth = dock.offsetWidth || 48;
    const dockHeight = dock.offsetHeight || 228;
    const x = Math.max(0, Math.min(window.innerWidth - dockWidth, ev.clientX - offsetX));
    const y = Math.max(12, Math.min(Math.max(12, window.innerHeight - dockHeight - 12), ev.clientY - offsetY));
    dock.style.left = `${Math.round(x)}px`;
    dock.style.right = 'auto';
    dock.style.top = `${Math.round(y)}px`;
  };

  const onPointerUp = (ev) => {
    if (!dragging) return;
    dragging = false;
    const rect = dock.getBoundingClientRect();
    const side = rect.left + rect.width / 2 > window.innerWidth / 2 ? 'right' : 'left';
    const y = Math.max(0.06, Math.min(0.88, rect.top / Math.max(1, window.innerHeight)));
    const next = { side, x: side === 'right' ? 1 : 0, y };
    dock.classList.remove('is-dragging');
    uiPrefsStore.set('floatingDockPlacement', next);
    applyPlacement(next);

    const insideNow =
      ev &&
      typeof ev.clientX === 'number' &&
      typeof ev.clientY === 'number' &&
      ev.clientX >= rect.left &&
      ev.clientX <= rect.right &&
      ev.clientY >= rect.top &&
      ev.clientY <= rect.bottom;
    pointerInside = Boolean(insideNow);
    if (!pointerInside) {
      scheduleCollapse();
    }
  };

  const onResize = () => applyPlacement(uiPrefsStore.get('floatingDockPlacement'));
  const onLocalChange = () => applyPlacement(uiPrefsStore.get('floatingDockPlacement'));
  const unwatchRemote = gmStore.watch(DYW_UI_PREFS_KEY, ({ remote, newValue }) => {
    if (remote && newValue?.floatingDockPlacement) {
      applyPlacement(newValue.floatingDockPlacement);
    }
  });

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('resize', onResize);
  dockListeners.addEventListener('change', onLocalChange);

  dywDockCleanup = () => {
    cancelCollapse();
    unwatchRemote();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('resize', onResize);
    dockListeners.removeEventListener('change', onLocalChange);
  };

  root.appendChild(dock);
  applyPlacement(uiPrefsStore.get('floatingDockPlacement'));
  return dock;
}
