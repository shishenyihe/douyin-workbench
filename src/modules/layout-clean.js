import { settingsStore, watchSettingsChange } from '../core/storage.js';
import { onRouteChange } from '../core/router.js';
import { addStyleTag, debounce } from '../core/utils.js';

let dywLayoutCleanInited = false;
let dywLayoutObserver = null;
let dywApplyingLayoutDom = false;

const DYW_HIDDEN_SLOT_ATTR = 'data-dyw-hidden-slot';
const DYW_HIDDEN_GROUP_ATTR = 'data-dyw-hidden-group';
const DYW_HIDDEN_DIVIDER_ATTR = 'data-dyw-hidden-divider';

const DYW_BASE_COLLAPSE_CSS = `
  [${DYW_HIDDEN_SLOT_ATTR}="1"],
  [${DYW_HIDDEN_GROUP_ATTR}="1"],
  [${DYW_HIDDEN_DIVIDER_ATTR}="1"] {
    display: none !important;
    height: 0 !important;
    min-height: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
    overflow: hidden !important;
  }
`;

const DYW_LAYOUT_CSS_RULES = {
  cleanClientTips: `
    [data-e2e="douyin-header-download-client"],
    [class*="downloadClient"],
    [class*="desktopAppTip"],
    [id*="client-download"],
    #douyin-header :is(div, li):has(> [data-e2e="douyin-header-download-client"]) {
      display: none !important;
    }
  `,
  cleanRechargeBtn: `
    [data-e2e="douyin-header-recharge"],
    a[href*="pay.douyin.com"],
    [class*="rechargeBtn"],
    #douyin-header :is(div, li):has(> [data-e2e="douyin-header-recharge"]),
    #douyin-header :is(div, li):has(> a[href*="pay.douyin.com"]) {
      display: none !important;
    }
  `,
  cleanLeftNav: `
    #douyin-navigation, [data-e2e="douyin-navigation"] {
      display: none !important;
      width: 0 !important;
      min-width: 0 !important;
      flex-basis: 0 !important;
    }
    :root {
      --navigation-width: 0px !important;
      --nav-width: 0px !important;
    }
    #douyin-right-container {
      margin-left: 0 !important;
      padding-left: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      flex: 1 1 100% !important;
    }
    #douyin-header, header[data-e2e="douyin-header"] {
      left: 0 !important;
      width: 100% !important;
    }
  `,
  cleanLeftNavLive: `
    #douyin-navigation a[href*="live.douyin.com"],
    [data-e2e="nav-live"],
    #douyin-navigation :is(div, li):has(> a[href*="live.douyin.com"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-live"]) {
      display: none !important;
    }
  `,
  cleanLeftNavGame: `
    #douyin-navigation a[href*="game"],
    [data-e2e="nav-game"],
    [data-e2e="nav-mini-game"],
    #douyin-navigation :is(div, li):has(> a[href*="game"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-game"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-mini-game"]) {
      display: none !important;
    }
  `,
  cleanLeftNavAiSearch: `
    #douyin-navigation a[href*="/aisearch"],
    #douyin-navigation a[href*="doubao"],
    [data-e2e="nav-ai-search"],
    #douyin-navigation :is(div, li):has(> a[href*="/aisearch"]),
    #douyin-navigation :is(div, li):has(> a[href*="doubao"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-ai-search"]) {
      display: none !important;
    }
  `,
  cleanLeftNavSeries: `
    #douyin-navigation a[href*="/series"],
    #douyin-navigation a[href*="/vs"],
    #douyin-navigation a[href*="/theater"],
    [data-e2e="nav-series"],
    [data-e2e="nav-vs"],
    #douyin-navigation :is(div, li):has(> a[href*="/series"]),
    #douyin-navigation :is(div, li):has(> a[href*="/vs"]),
    #douyin-navigation :is(div, li):has(> a[href*="/theater"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-series"]),
    #douyin-navigation :is(div, li):has(> [data-e2e="nav-vs"]) {
      display: none !important;
    }
  `,
  cleanTopNavRightMenu: `
    #douyin-header [data-e2e="douyin-header-right-menu"] > *:not([data-e2e="header-avatar"]) { display: none !important; }
  `,
  cleanTopNavWallpaper: `
    [data-e2e="header-wallpaper"],
    a[href*="wallpaper"],
    #douyin-header :is(div, li):has(> [data-e2e="header-wallpaper"]),
    #douyin-header :is(div, li):has(> a[href*="wallpaper"]) {
      display: none !important;
    }
  `,
  cleanTopNavAiSearch: `
    #douyin-header [data-e2e="ai-search-btn"],
    #douyin-header a[href*="aisearch"],
    #douyin-header :is(div, li):has(> [data-e2e="ai-search-btn"]),
    #douyin-header :is(div, li):has(> a[href*="aisearch"]) {
      display: none !important;
    }
  `,
  cleanSearchHotspot: `
    [data-e2e="search-hot-list"], [class*="hotSearchPanel"] { display: none !important; }
  `,
  cleanSearchAiAsk: `
    [data-e2e="search-ai-card"], [class*="aiSearchCard"] { display: none !important; }
  `,
  cleanSearchSidebar: `
    [data-e2e="search-right-sidebar"], [class*="searchRightSide"] { display: none !important; }
    :has(> [data-e2e="search-right-sidebar"]) > :not([data-e2e="search-right-sidebar"]),
    :has(> [class*="searchRightSide"]) > :not([class*="searchRightSide"]) {
      max-width: 100% !important;
      flex: 1 1 auto !important;
    }
  `,
  cleanVideoShopAnchor: `
    [data-e2e="video-shop-anchor"], [data-e2e="feed-anchor"],
    .video-anchor-shop, [class*="anchorContainer"] { display: none !important; }
  `,
  cleanVideoDanmaku: `
    xg-danmu, .xgplayer-danmu, .danmakuContainer { display: none !important; }
  `,
  cleanVideoTitleTags: `
    [data-e2e="video-desc"] a[href*="/hashtag/"],
    .video-info-detail a[href*="/hashtag/"] { display: none !important; }
  `,
  cleanVideoAiIdentify: `
    [data-e2e="video-ai-identify"], [class*="aiIdentify"] { display: none !important; }
  `,
  cleanVideoHoverTips: `
    xg-icon .xg-tips, .xgplayer-tip, [class*="hoverTip"] { display: none !important; }
  `,
  cleanRightExpandComment: `
    [data-e2e="feed-comment-expand-btn"] { display: none !important; }
  `,
  cleanCommentAiTab: `
    [data-e2e="comment-ai-tab"], [class*="commentAiSummary"] { display: none !important; }
  `,
  cleanCommentEveryoneSearch: `
    [data-e2e="comment-everyone-search"], [class*="everyoneSearch"] { display: none !important; }
  `,
  cleanHotRightList: `
    [data-e2e="hot-right-list"], [class*="hotBoardSidebar"] { display: none !important; }
    :has(> [data-e2e="hot-right-list"]) > :not([data-e2e="hot-right-list"]),
    :has(> [class*="hotBoardSidebar"]) > :not([class*="hotBoardSidebar"]) {
      max-width: 100% !important;
      flex: 1 1 auto !important;
    }
  `,
  cleanFollowFlashingAvatar: `
    [class*="liveAvatarRing"], [class*="breathingRing"] {
      animation: none !important;
      border-color: transparent !important;
    }
  `,
};

const DYW_PAGE_AMOLED_CSS = `
  html, body,
  #douyin-right-container,
  #douyin-navigation,
  #douyin-header,
  #slidelist,
  #sliderVideo,
  .basePlayerContainer,
  .douyin-player,
  [data-e2e="user-post-list"],
  [data-e2e="comment-list"] {
    background-color: #000000 !important;
  }
  :root {
    --color-bg-b0: #000000 !important;
    --color-bg-b1: #050505 !important;
    --color-bg-b2: #0a0a0a !important;
    --color-bg-b1-white: #000000 !important;
  }
`;

const LEFT_NAV_ITEM_RULES = [
  {
    key: 'cleanLeftNavLive',
    selectors: ['a[href*="live.douyin.com"]', '[data-e2e="nav-live"]'],
    exactTexts: new Set(['直播']),
  },
  {
    key: 'cleanLeftNavGame',
    selectors: ['a[href*="game"]', '[data-e2e="nav-game"]', '[data-e2e="nav-mini-game"]'],
    exactTexts: new Set(['小游戏', '游戏']),
  },
  {
    key: 'cleanLeftNavAiSearch',
    selectors: ['a[href*="/aisearch"]', 'a[href*="doubao"]', '[data-e2e="nav-ai-search"]'],
    exactTexts: new Set(['AI搜索', 'AI抖音']),
  },
  {
    key: 'cleanLeftNavSeries',
    selectors: ['a[href*="/series"]', 'a[href*="/vs"]', 'a[href*="/theater"]', '[data-e2e="nav-series"]', '[data-e2e="nav-vs"]'],
    exactTexts: new Set(['短剧', '放映厅']),
  },
];

const HEADER_SLOT_RULES = [
  {
    key: 'cleanClientTips',
    selectors: ['[data-e2e="douyin-header-download-client"]', '[class*="downloadClient"]', '[class*="desktopAppTip"]', '[id*="client-download"]'],
  },
  {
    key: 'cleanRechargeBtn',
    selectors: ['[data-e2e="douyin-header-recharge"]', 'a[href*="pay.douyin.com"]', '[class*="rechargeBtn"]'],
  },
  {
    key: 'cleanTopNavWallpaper',
    selectors: ['[data-e2e="header-wallpaper"]', 'a[href*="wallpaper"]'],
  },
  {
    key: 'cleanTopNavAiSearch',
    selectors: ['[data-e2e="ai-search-btn"]', 'a[href*="aisearch"]'],
  },
];

const OVERLAY_SLOT_RULES = [
  {
    key: 'cleanCommentEveryoneSearch',
    selectors: ['[data-e2e="comment-everyone-search"]', '[class*="everyoneSearch"]'],
  },
  {
    key: 'cleanCommentAiTab',
    selectors: ['[data-e2e="comment-ai-tab"]', '[class*="commentAiSummary"]'],
  },
  {
    key: 'cleanVideoShopAnchor',
    selectors: ['[data-e2e="video-shop-anchor"]', '[data-e2e="feed-anchor"]', '.video-anchor-shop', '[class*="anchorContainer"]'],
  },
  {
    key: 'cleanVideoAiIdentify',
    selectors: ['[data-e2e="video-ai-identify"]', '[class*="aiIdentify"]'],
  },
];

const INTERACTIVE_SELECTOR = 'a, button, input, [role="button"], [role="menuitem"], [data-e2e^="nav-"]';
const MEDIA_OR_INTERACTIVE_SELECTOR = 'a, button, input, svg, img, canvas, video, [role="button"], [role="menuitem"]';

function normalizeCompactText(text) {
  return String(text || '').replace(/\s+/g, '').trim();
}

function isInsideOwnUi(el) {
  return Boolean(el && typeof el.closest === 'function' && el.closest('#dyw-root'));
}

function isProtectedContainer(el, boundaryRoot) {
  if (!el || el === boundaryRoot) return true;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'BODY' || tag === 'HTML' || tag === 'NAV' || tag === 'HEADER' || tag === 'MAIN') return true;
  if (el.id === 'douyin-navigation' || el.id === 'douyin-header' || el.id === 'douyin-right-container' || el.id === 'dyw-root') {
    return true;
  }
  const e2e = el.getAttribute?.('data-e2e') || '';
  if (e2e === 'douyin-navigation' || e2e === 'douyin-header' || e2e === 'douyin-header-right-menu') {
    return true;
  }
  return false;
}

function isMarkedHidden(el) {
  if (!el || typeof el.getAttribute !== 'function') return false;
  return (
    el.getAttribute(DYW_HIDDEN_SLOT_ATTR) === '1' ||
    el.getAttribute(DYW_HIDDEN_GROUP_ATTR) === '1' ||
    el.getAttribute(DYW_HIDDEN_DIVIDER_ATTR) === '1'
  );
}

function containsNode(parent, child) {
  if (!parent || !child) return false;
  if (parent === child) return true;
  if (typeof parent.contains === 'function') return parent.contains(child);
  let cur = child.parentElement;
  while (cur) {
    if (cur === parent) return true;
    cur = cur.parentElement;
  }
  return false;
}

function hasOtherInteractiveInParent(parent, slot) {
  if (!parent || typeof parent.querySelectorAll !== 'function') return false;
  const nodes = parent.querySelectorAll(INTERACTIVE_SELECTOR);
  for (const node of nodes) {
    if (!containsNode(slot, node)) return true;
  }
  return false;
}

/**
 * Walk up from a matched inner element to its outer single-item wrapper slot
 * without climbing into a multi-item group or protected container.
 */
export function findCollapsibleSlot(targetEl, boundaryRoot, maxDepth = 5) {
  if (!targetEl || isInsideOwnUi(targetEl)) return null;
  let slot = targetEl;
  let depth = 0;

  while (depth < maxDepth) {
    const parent = slot.parentElement;
    if (!parent || isProtectedContainer(parent, boundaryRoot)) break;

    const slotText = normalizeCompactText(slot.textContent);
    const parentText = normalizeCompactText(parent.textContent);
    if (parentText && parentText !== slotText) break;
    if (hasOtherInteractiveInParent(parent, slot)) break;

    // Do not merge with a sibling divider inside a flat list container
    const siblings = Array.from(parent.children || []).filter((child) => child !== slot);
    if (siblings.some((sib) => isDividerElement(sib))) break;

    slot = parent;
    depth++;
  }

  return slot;
}

export function isDividerElement(el) {
  if (!el || isInsideOwnUi(el)) return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'HR') return true;
  if (el.getAttribute?.('role') === 'separator') return true;

  if (normalizeCompactText(el.textContent)) return false;
  if (typeof el.querySelector === 'function' && el.querySelector(MEDIA_OR_INTERACTIVE_SELECTOR)) {
    return false;
  }

  const cls = String(el.className || '');
  if (/(divider|separator|split|line|border)/i.test(cls)) return true;

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    try {
      const style = window.getComputedStyle(el);
      const height = parseFloat(style.height) || 0;
      const borderTop = parseFloat(style.borderTopWidth) || 0;
      const borderBottom = parseFloat(style.borderBottomWidth) || 0;
      const hasBg = style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent';
      if (height <= 24 && (borderTop > 0 || borderBottom > 0 || (height > 0 && height <= 4 && hasBg))) {
        return true;
      }
    } catch {
      // ignore computed style failures in detached/mock nodes
    }
  }

  return false;
}

function isEffectivelyEmptyGroup(el) {
  if (!el || isMarkedHidden(el) || isDividerElement(el)) return false;
  const children = Array.from(el.children || []);
  if (!children.length) return false;

  let hadHiddenChild = false;
  for (const child of children) {
    if (isMarkedHidden(child)) {
      hadHiddenChild = true;
      continue;
    }
    if (isDividerElement(child)) continue;
    // Still has at least one visible non-divider child
    return false;
  }
  return hadHiddenChild;
}

function collapseEmptyGroupsAndDividers(navRoot) {
  if (!navRoot || typeof navRoot.querySelectorAll !== 'function') return;

  // 1. Bottom-up pass: collapse any group container whose item children are all hidden
  const candidates = Array.from(navRoot.querySelectorAll('div, ul, section'));
  for (let i = candidates.length - 1; i >= 0; i--) {
    const el = candidates[i];
    if (isProtectedContainer(el, navRoot) || isInsideOwnUi(el)) continue;
    if (isEffectivelyEmptyGroup(el)) {
      el.setAttribute(DYW_HIDDEN_GROUP_ATTR, '1');
    }
  }

  // 2. Collapse leading, trailing, and consecutive duplicate dividers in every container inside navRoot
  const containers = [navRoot, ...candidates];
  for (const container of containers) {
    if (isMarkedHidden(container) || isInsideOwnUi(container)) continue;
    const children = Array.from(container.children || []);
    if (children.length < 2) continue;

    const visibleChildren = children.filter((child) => !isMarkedHidden(child));
    const hasDivider = visibleChildren.some((child) => isDividerElement(child));
    if (!hasDivider) continue;

    let seenContent = false;
    let lastVisibleDivider = null;

    for (const child of visibleChildren) {
      if (isDividerElement(child)) {
        if (!seenContent || lastVisibleDivider) {
          // Leading divider or consecutive duplicate divider
          child.setAttribute(DYW_HIDDEN_DIVIDER_ATTR, '1');
        } else {
          lastVisibleDivider = child;
        }
      } else {
        seenContent = true;
        lastVisibleDivider = null;
      }
    }

    // Trailing divider after all visible content
    if (lastVisibleDivider) {
      lastVisibleDivider.setAttribute(DYW_HIDDEN_DIVIDER_ATTR, '1');
    }
  }
}

function collectLeftNavTargets(navRoot, rule) {
  const matched = new Set();

  for (const sel of rule.selectors) {
    for (const el of navRoot.querySelectorAll(sel)) {
      if (!isInsideOwnUi(el)) matched.add(el);
    }
  }

  if (rule.exactTexts && rule.exactTexts.size > 0) {
    const candidates = navRoot.querySelectorAll('a, [role="menuitem"], [role="button"], [data-e2e]');
    for (const el of candidates) {
      if (isInsideOwnUi(el)) continue;
      const text = normalizeCompactText(el.textContent);
      if (text && rule.exactTexts.has(text)) {
        matched.add(el);
      }
    }
  }

  return Array.from(matched);
}

function clearLayoutCleanDomMarkers(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return;
  const selector = `[${DYW_HIDDEN_SLOT_ATTR}], [${DYW_HIDDEN_GROUP_ATTR}], [${DYW_HIDDEN_DIVIDER_ATTR}]`;
  for (const el of doc.querySelectorAll(selector)) {
    el.removeAttribute(DYW_HIDDEN_SLOT_ATTR);
    el.removeAttribute(DYW_HIDDEN_GROUP_ATTR);
    el.removeAttribute(DYW_HIDDEN_DIVIDER_ATTR);
  }
}

export function syncLayoutCleanDom(doc = typeof document !== 'undefined' ? document : null, settings = settingsStore.getAll()) {
  if (!doc || typeof doc.querySelector !== 'function') return { hiddenSlots: 0, hiddenGroups: 0, hiddenDividers: 0 };

  dywApplyingLayoutDom = true;
  try {
    clearLayoutCleanDomMarkers(doc);

    // 1. Left navigation slot & group/divider collapse
    const navRoot = doc.querySelector('#douyin-navigation, [data-e2e="douyin-navigation"]');
    if (navRoot && !settings.cleanLeftNav) {
      const activeNavRules = LEFT_NAV_ITEM_RULES.filter((r) => Boolean(settings[r.key]));
      if (activeNavRules.length > 0) {
        for (const rule of activeNavRules) {
          for (const target of collectLeftNavTargets(navRoot, rule)) {
            const slot = findCollapsibleSlot(target, navRoot, 5);
            if (slot) slot.setAttribute(DYW_HIDDEN_SLOT_ATTR, '1');
          }
        }
        collapseEmptyGroupsAndDividers(navRoot);
      }
    }

    // 2. Top header button slot collapse
    const headerRoot = doc.querySelector('#douyin-header, header[data-e2e="douyin-header"]');
    if (headerRoot) {
      for (const rule of HEADER_SLOT_RULES) {
        if (!settings[rule.key]) continue;
        for (const sel of rule.selectors) {
          for (const target of headerRoot.querySelectorAll(sel)) {
            const slot = findCollapsibleSlot(target, headerRoot, 3);
            if (slot) slot.setAttribute(DYW_HIDDEN_SLOT_ATTR, '1');
          }
        }
      }
    }

    // 3. Video & comment overlay single-item wrapper collapse
    for (const rule of OVERLAY_SLOT_RULES) {
      if (!settings[rule.key]) continue;
      for (const sel of rule.selectors) {
        for (const target of doc.querySelectorAll(sel)) {
          if (isInsideOwnUi(target)) continue;
          const slot = findCollapsibleSlot(target, doc.body || doc.documentElement, 2);
          if (slot) slot.setAttribute(DYW_HIDDEN_SLOT_ATTR, '1');
        }
      }
    }

    return {
      hiddenSlots: doc.querySelectorAll(`[${DYW_HIDDEN_SLOT_ATTR}="1"]`).length,
      hiddenGroups: doc.querySelectorAll(`[${DYW_HIDDEN_GROUP_ATTR}="1"]`).length,
      hiddenDividers: doc.querySelectorAll(`[${DYW_HIDDEN_DIVIDER_ATTR}="1"]`).length,
    };
  } finally {
    dywApplyingLayoutDom = false;
  }
}

export function buildLayoutCleanCss(settings) {
  const chunks = [DYW_BASE_COLLAPSE_CSS];
  for (const [key, css] of Object.entries(DYW_LAYOUT_CSS_RULES)) {
    if (settings[key]) chunks.push(css);
  }
  if (settings.pageAmoledTheme) {
    chunks.push(DYW_PAGE_AMOLED_CSS);
  }
  return chunks.join('\n');
}

export function applyLayoutCleanCss() {
  if (typeof document === 'undefined') return;
  const settings = settingsStore.getAll();
  const css = buildLayoutCleanCss(settings);
  addStyleTag('dyw-layout-clean-style', css);
  syncLayoutCleanDom(document, settings);
}

function startLayoutCleanObserver() {
  if (dywLayoutObserver || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;

  const scheduleSync = debounce(() => {
    if (dywApplyingLayoutDom || document.hidden) return;
    syncLayoutCleanDom(document, settingsStore.getAll());
  }, 120);

  dywLayoutObserver = new MutationObserver((mutations) => {
    if (dywApplyingLayoutDom) return;
    for (const m of mutations) {
      if (m.type !== 'childList') continue;
      if (isInsideOwnUi(m.target)) continue;
      if (m.addedNodes?.length || m.removedNodes?.length) {
        scheduleSync();
        return;
      }
    }
  });

  const target = document.body || document.documentElement;
  if (target) {
    dywLayoutObserver.observe(target, { childList: true, subtree: true });
  }
}

export function initLayoutClean() {
  if (dywLayoutCleanInited || typeof document === 'undefined') return;
  dywLayoutCleanInited = true;
  applyLayoutCleanCss();
  startLayoutCleanObserver();
  watchSettingsChange(() => applyLayoutCleanCss());
  onRouteChange(() => {
    setTimeout(() => syncLayoutCleanDom(document, settingsStore.getAll()), 150);
  });
}
