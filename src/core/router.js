import { createSimpleEmitter, getUnsafeWindow } from './utils.js';

export function parseDouyinRoute(href = typeof location !== 'undefined' ? location.href : 'https://www.douyin.com/') {
  let u;
  try {
    u = new URL(href);
  } catch {
    u = new URL('https://www.douyin.com/');
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname;
  const searchParams = u.searchParams;

  const isMainHost = host === 'www.douyin.com' || host === 'douyin.com';
  const isLiveHost = host === 'live.douyin.com';
  const isFollowLive = isMainHost && path.startsWith('/follow/live/');
  const isRootLive = isMainHost && path.startsWith('/root/live/');
  const isLiveHome = isLiveHost && path.replace(/\/+$/, '') === '';
  const isLiveRoom = (isLiveHost && !isLiveHome && !path.startsWith('/ucenter')) || isFollowLive || isRootLive;
  const isLive = isLiveHost || isFollowLive || isRootLive;

  const isUser = isMainHost && path.startsWith('/user/');
  const isSelfUser = isUser && (path === '/user/self' || path.startsWith('/user/self/'));
  const isSearch = isMainHost && (path.startsWith('/search/') || path.startsWith('/root/search/') || (isUser && path.includes('/search/')));
  const isVideo = isMainHost && path.startsWith('/video/');
  const isNote = isMainHost && path.startsWith('/note/');
  const isFollow = isMainHost && (path === '/follow' || path.startsWith('/follow/')) && !isFollowLive;
  const isFriend = isMainHost && path.startsWith('/friend');
  const isDiscover = isMainHost && (path.startsWith('/discover') || path.startsWith('/jingxuan'));
  const isHot = isMainHost && path.startsWith('/hot');
  const isChat = isMainHost && path.startsWith('/chat');
  const isRecommend = isMainHost && (path === '/' || path === '/home' || searchParams.has('recommend'));

  let pageType = 'other';
  if (isLiveHome) pageType = 'live_home';
  else if (isLiveRoom) pageType = 'live_room';
  else if (isSearch) pageType = 'search';
  else if (isUser) pageType = 'user';
  else if (isVideo) pageType = 'video';
  else if (isNote) pageType = 'note';
  else if (isFollow) pageType = 'follow';
  else if (isChat) pageType = 'chat';
  else if (isHot) pageType = 'hot';
  else if (isDiscover) pageType = 'discover';
  else if (isFriend) pageType = 'friend';
  else if (isRecommend) pageType = 'recommend';

  const userSegs = isUser ? path.split('/').filter(Boolean) : [];
  const secUid = userSegs[1] && userSegs[1] !== 'self' ? userSegs[1] : '';

  return {
    href: u.href,
    host,
    pathname: path,
    search: u.search,
    showTab: searchParams.get('showTab') || '',
    pageType,
    page: pageType.replace(/_/g, '-'),
    secUid,
    isMainHost,
    isLiveHost,
    isLive,
    isLiveHome,
    isLiveRoom,
    isUser,
    isSelfUser,
    isSearch,
    isVideo,
    isNote,
    isFollow,
    isFriend,
    isDiscover,
    isHot,
    isChat,
    isRecommend,
  };
}

const dywRouteEmitter = createSimpleEmitter();
let dywRouterStarted = false;
let dywLastHref = '';

export function startRouterWatcher() {
  if (dywRouterStarted || typeof location === 'undefined') return;
  dywRouterStarted = true;
  dywLastHref = location.href;

  const notify = () => {
    const nextHref = location.href;
    if (nextHref === dywLastHref) return;
    const prev = parseDouyinRoute(dywLastHref);
    const next = parseDouyinRoute(nextHref);
    dywLastHref = nextHref;
    dywRouteEmitter.emit('change', next, prev);
  };

  const win = getUnsafeWindow();
  for (const method of ['pushState', 'replaceState']) {
    const orig = win.history?.[method];
    if (typeof orig === 'function') {
      win.history[method] = function dywHistoryWrapped(...args) {
        const res = orig.apply(this, args);
        setTimeout(notify, 0);
        return res;
      };
    }
  }
  win.addEventListener('popstate', () => setTimeout(notify, 0));
  win.addEventListener('hashchange', () => setTimeout(notify, 0));
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) notify();
    });
  }
  setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    notify();
  }, 800);
}

export function onRouteChange(handler) {
  return dywRouteEmitter.on('change', handler);
}
