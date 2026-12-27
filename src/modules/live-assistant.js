import { DYW_LIVE_INFO_KEY, DYW_LIVE_PINS_KEY, gmStore, settingsStore, watchSettingsChange } from '../core/storage.js';
import { findReactFiber, walkFiberUp } from '../core/fiber.js';
import { onRouteChange, parseDouyinRoute } from '../core/router.js';
import { addStyleTag, createSimpleEmitter, getUnsafeWindow } from '../core/utils.js';

export const liveAssistantEvents = createSimpleEmitter();

const DYW_LIVE_THIRTY_DAYS_MS = 30 * 24 * 3600 * 1000;

let dywLiveInited = false;
let dywLiveTimer = null;
let dywLiveMsgHooked = false;
let dywLiveWheelBound = false;
let dywLiveLastQualityRoom = '';
let dywLiveLastFullscreenRoom = '';
let dywLiveChatClosedRoom = '';
let dywLiveCustomRegexRaw = null;
let dywLiveCustomRegexList = [];

function getCompiledLiveCustomRules(raw) {
  const str = String(raw || '').trim();
  if (str === dywLiveCustomRegexRaw) return dywLiveCustomRegexList;
  dywLiveCustomRegexRaw = str;
  dywLiveCustomRegexList = str
    ? str
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((pattern) => {
          try {
            return { regex: new RegExp(pattern, 'i'), literal: null };
          } catch {
            return { regex: null, literal: pattern.toLowerCase() };
          }
        })
    : [];
  return dywLiveCustomRegexList;
}

export function extractLiveRoomKey(urlOrId) {
  const s = String(urlOrId || '').trim();
  if (!s) return '';
  const m = s.match(/live\.douyin\.com\/([A-Za-z0-9_-]+)/i);
  if (m && m[1] && !['category', 'follow', 'channel'].includes(m[1].toLowerCase())) {
    return m[1];
  }
  if (/^[A-Za-z0-9_-]{4,}$/.test(s)) return s;
  return '';
}

export const livePinsStore = {
  getAll() {
    const raw = gmStore.get(DYW_LIVE_PINS_KEY, null);
    return {
      tier1: Array.isArray(raw?.tier1) ? [...new Set(raw.tier1.map(String))] : [],
      tier2: Array.isArray(raw?.tier2) ? [...new Set(raw.tier2.map(String))] : [],
    };
  },
  saveAll(pins) {
    const tier1 = [...new Set((pins?.tier1 || []).map((x) => extractLiveRoomKey(x)).filter(Boolean))];
    const tier1Set = new Set(tier1);
    const tier2 = [...new Set((pins?.tier2 || []).map((x) => extractLiveRoomKey(x)).filter((k) => k && !tier1Set.has(k)))];
    const next = { tier1, tier2 };
    gmStore.set(DYW_LIVE_PINS_KEY, next);
    liveAssistantEvents.emit('change', { type: 'pins', pins: next });
    return next;
  },
  getTier(key) {
    const k = extractLiveRoomKey(key);
    if (!k) return 0;
    const { tier1, tier2 } = this.getAll();
    if (tier1.includes(k)) return 1;
    if (tier2.includes(k)) return 2;
    return 0;
  },
  setTier(key, tier) {
    const k = extractLiveRoomKey(key);
    if (!k) return this.getAll();
    const { tier1, tier2 } = this.getAll();
    const next1 = tier1.filter((x) => x !== k);
    const next2 = tier2.filter((x) => x !== k);
    if (tier === 1) next1.push(k);
    else if (tier === 2) next2.push(k);
    return this.saveAll({ tier1: next1, tier2: next2 });
  },
};

export const liveInfoStore = {
  getAll() {
    const raw = gmStore.get(DYW_LIVE_INFO_KEY, {});
    return raw && typeof raw === 'object' ? { ...raw } : {};
  },
  saveAll(map) {
    const clean = map && typeof map === 'object' ? map : {};
    gmStore.set(DYW_LIVE_INFO_KEY, clean);
    liveAssistantEvents.emit('change', { type: 'info', info: clean });
    return clean;
  },
  get(key) {
    const k = extractLiveRoomKey(key);
    if (!k) return null;
    return this.getAll()[k] || null;
  },
  upsert(key, patch = {}) {
    const k = extractLiveRoomKey(key);
    if (!k) return null;
    const all = this.getAll();
    const prev = all[k] || { realname: '', realname2: '', nickname: '', lastlive: 0 };
    const next = { ...prev };

    if (patch.realname && patch.realname !== prev.realname) {
      if (prev.realname && prev.realname !== patch.realname) {
        next.realname2 = prev.realname;
      }
      next.realname = String(patch.realname).trim();
    }
    if (patch.nickname !== undefined) {
      next.nickname = String(patch.nickname || '').trim();
    }
    if (patch.lastlive) {
      next.lastlive = Math.max(Number(prev.lastlive) || 0, Number(patch.lastlive) || 0);
    }
    all[k] = next;
    this.saveAll(all);
    return next;
  },
  remove(key) {
    const k = extractLiveRoomKey(key);
    const all = this.getAll();
    delete all[k];
    return this.saveAll(all);
  },
  exportRemarksText() {
    const all = this.getAll();
    return Object.entries(all)
      .filter(([, info]) => info?.nickname)
      .map(([k, info]) => `https://live.douyin.com/${k}|${info.nickname}`)
      .join('\n');
  },
  importRemarksText(text) {
    const lines = String(text || '').split(/\r?\n/);
    const all = this.getAll();
    let count = 0;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.includes('|')) continue;
      const [rawKey, ...rest] = trimmed.split('|');
      const k = extractLiveRoomKey(rawKey);
      const nickname = rest.join('|').trim();
      if (!k || !nickname) continue;
      const prev = all[k] || { realname: '', realname2: '', nickname: '', lastlive: 0 };
      all[k] = { ...prev, nickname };
      count++;
    }
    if (count > 0) this.saveAll(all);
    return count;
  },
};

/**
 * Pure sorting function for follow-page live cards:
 * Tier 1 -> Tier 2 -> Lucky Bag -> Red Packet -> Normal
 * Inside Tier 1 / Tier 2, Lucky Bag & Red Packet cards float to top of their tier.
 */
export function sortLiveFollowEntries(entries, pins = livePinsStore.getAll()) {
  const t1 = new Map((pins.tier1 || []).map((k, i) => [k, i]));
  const t2 = new Map((pins.tier2 || []).map((k, i) => [k, i]));

  const score = (entry) => {
    const key = extractLiveRoomKey(entry.key || entry.url);
    const hasBag = Boolean(entry.hasLuckyBag);
    const hasRed = Boolean(entry.hasRedPacket);
    const bonus = (hasBag ? 2 : 0) + (hasRed ? 1 : 0);

    if (t1.has(key)) return { group: 1, bonus, tie: t1.get(key) };
    if (t2.has(key)) return { group: 2, bonus, tie: t2.get(key) };
    if (hasBag) return { group: 3, bonus, tie: entry.index ?? 0 };
    if (hasRed) return { group: 4, bonus, tie: entry.index ?? 0 };
    return { group: 5, bonus: 0, tie: entry.index ?? 0 };
  };

  return [...entries].sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    if (sa.group !== sb.group) return sa.group - sb.group;
    if (sa.bonus !== sb.bonus) return sb.bonus - sa.bonus;
    return sa.tie - sb.tie;
  });
}

export function shouldFilterLiveMessage(msg, settings = settingsStore.getAll()) {
  if (!settings.liveMessageFilterEnable || !msg) return false;
  const method = String(msg.method || msg.type || '');
  const content = String(msg.content || msg.text || '');

  if (settings.liveMessageFilterGift && (/WebcastGiftMessage/i.test(method) || /送出了|送给主播/.test(content))) {
    return true;
  }
  if (settings.liveMessageFilterLuckyBag && (/LuckyBox|Lottery|RedPacket/i.test(method) || /福袋|红包/.test(content))) {
    return true;
  }
  if (settings.liveMessageFilterEmoji && (/EmojiChatMessage/i.test(method) || /^\[[^\]]+\]$/.test(content.trim()))) {
    return true;
  }
  if (settings.liveMessageFilterRoomMsg && /WebcastRoomMessage|WebcastMemberMessage|WebcastSocialMessage|WebcastLikeMessage/i.test(method)) {
    return true;
  }

  const customRules = getCompiledLiveCustomRules(settings.liveMessageCustomRules);
  if (customRules.length && content) {
    const lowerContent = content.toLowerCase();
    for (const rule of customRules) {
      if (rule.regex ? rule.regex.test(content) : lowerContent.includes(rule.literal)) {
        return true;
      }
    }
  }
  return false;
}

function replaceTextPreservingImages(el, newText) {
  if (!el) return;
  const imgs = [...el.querySelectorAll('img')].map((img) => img.cloneNode(true));
  el.textContent = newText;
  for (const img of imgs) el.appendChild(img);
}

function findLiveCardNameElement(card) {
  const skipBadgeRe = /^(直播中|LIVE|福袋|红包|未开播|离线|\d+(?:\.\d+)?[万wW]?人?)$/i;
  const preferred = card.querySelectorAll('[class*="nickname"], [class*="anchorName"], [class*="userName"], [class*="name"], [class*="title"]');
  for (const el of preferred) {
    if (el.closest('.dyw-live-dot')) continue;
    const t = (el.dataset.dywRealname || el.textContent || '').trim();
    if (t && !skipBadgeRe.test(t)) return el;
  }
  for (const el of card.querySelectorAll('span, p')) {
    if (el.closest('.dyw-live-dot')) continue;
    if (el.children.length > 0 && !el.querySelector('img')) continue;
    const t = (el.dataset.dywRealname || el.textContent || '').trim();
    if (t && !skipBadgeRe.test(t)) return el;
  }
  return null;
}

function isContainerFlexOrGrid(container) {
  try {
    const display = getComputedStyle(container).display || '';
    return display.includes('flex') || display.includes('grid');
  } catch {
    return false;
  }
}

function processFollowLiveList() {
  const s = settingsStore.getAll();
  const route = parseDouyinRoute();
  if (route.page !== 'follow' && !location.pathname.includes('/follow')) return;

  if (!s.liveFollowPinEnable) {
    // Restore any CSS order / hidden cards if disabled
    document.querySelectorAll('[data-dyw-live-order="1"]').forEach((el) => {
      el.style.order = '';
      delete el.dataset.dywLiveOrder;
    });
    document.querySelectorAll('[data-dyw-hidden-nonlive="1"]').forEach((el) => {
      el.style.display = '';
      delete el.dataset.dywHiddenNonlive;
    });
    return;
  }

  const links = [...document.querySelectorAll('a[href*="live.douyin.com/"]')];
  if (!links.length) return;

  const parentGroups = new Map();
  const infoMap = liveInfoStore.getAll();
  const pins = livePinsStore.getAll();
  const now = Date.now();
  let infoDirty = false;

  for (const link of links) {
    if (link.closest('#dyw-root')) continue;
    const key = extractLiveRoomKey(link.href);
    if (!key) continue;
    const card = link.closest('li, [data-e2e="follow-live-item"], [class*="liveItem"], [class*="followItem"]') || link.parentElement;
    if (!card || !card.parentElement) continue;

    const text = card.textContent || '';
    const hasLuckyBag = /福袋/.test(text) || Boolean(card.querySelector('[class*="lucky"], img[alt*="福袋"]'));
    const hasRedPacket = /红包/.test(text) || Boolean(card.querySelector('[class*="redpacket"], img[alt*="红包"]'));
    const isExplicitOffline =
      /未开播|暂未开播|离线|已下播|回放/.test(text) ||
      Boolean(card.querySelector('[class*="offline"], [class*="notLive"], [class*="not-live"]'));
    const isLive = !isExplicitOffline;

    if (s.liveFollowHideNonLive && !isLive) {
      card.style.display = 'none';
      card.dataset.dywHiddenNonlive = '1';
      continue;
    } else if (card.dataset.dywHiddenNonlive === '1') {
      card.style.display = '';
      delete card.dataset.dywHiddenNonlive;
    }

    const nameEl = findLiveCardNameElement(card);
    const rawName = (nameEl?.dataset.dywRealname || nameEl?.textContent || '').trim();
    if (nameEl && !nameEl.dataset.dywRealname && rawName) {
      nameEl.dataset.dywRealname = rawName;
    }

    const existing = infoMap[key] || { realname: '', realname2: '', nickname: '', lastlive: 0 };
    if (rawName && existing.realname !== rawName) {
      if (existing.realname) existing.realname2 = existing.realname;
      existing.realname = rawName;
      infoDirty = true;
    }
    if (!existing.lastlive || now - existing.lastlive > 600000) {
      existing.lastlive = now;
      infoDirty = true;
    }
    infoMap[key] = existing;

    if (nameEl) {
      if (existing.nickname) {
        if (nameEl.textContent.trim() !== existing.nickname) {
          replaceTextPreservingImages(nameEl, existing.nickname);
        }
        nameEl.title = `原名: ${existing.realname || rawName}`;
      } else if (nameEl.dataset.dywRealname && nameEl.textContent.trim() !== nameEl.dataset.dywRealname) {
        replaceTextPreservingImages(nameEl, nameEl.dataset.dywRealname);
        nameEl.removeAttribute('title');
      }
    }

    // Add or update pin/locate dot
    const tier = pins.tier1.includes(key) ? 1 : pins.tier2.includes(key) ? 2 : 0;
    let dot = card.querySelector('.dyw-live-dot');
    if (!dot) {
      card.style.position = card.style.position || 'relative';
      dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'dyw-live-dot';
      dot.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const curInfo = liveInfoStore.get(key);
        liveAssistantEvents.emit('locate-streamer', { key, realname: curInfo?.realname || rawName });
      });
      card.appendChild(dot);
    }
    const nextDotText = tier ? `P${tier}` : '•';
    const nextDotTitle = tier ? `已置顶 (优先级 ${tier})，点击管理备注/置顶` : '点击在直播助手中置顶或备注';
    if (dot.textContent !== nextDotText) dot.textContent = nextDotText;
    if (dot.title !== nextDotTitle) dot.title = nextDotTitle;

    const container = card.parentElement;
    if (!parentGroups.has(container)) parentGroups.set(container, []);
    parentGroups.get(container).push({
      key,
      url: link.href,
      card,
      hasLuckyBag,
      hasRedPacket,
      index: parentGroups.get(container).length,
    });
  }

  if (infoDirty) {
    liveInfoStore.saveAll(infoMap);
  }

  for (const [container, items] of parentGroups.entries()) {
    if (items.length < 2) continue;
    const sorted = sortLiveFollowEntries(items, pins);
    if (isContainerFlexOrGrid(container)) {
      // Zero DOM mutation on Flex/Grid containers so React reconciliation is never disrupted
      sorted.forEach((item, idx) => {
        const orderVal = String(idx + 1);
        if (item.card.style.order !== orderVal) item.card.style.order = orderVal;
        item.card.dataset.dywLiveOrder = '1';
      });
    } else {
      const alreadyOrdered = sorted.every((item, idx) => item.card === items[idx].card);
      if (!alreadyOrdered) {
        for (const item of sorted) {
          container.appendChild(item.card);
        }
      }
    }
  }
}

function processLiveHomepageCards() {
  const route = parseDouyinRoute();
  if (!route.isLive || route.page !== 'live-home') return;
  const s = settingsStore.getAll();
  const infoMap = liveInfoStore.getAll();
  const now = Date.now();

  const cards = document.querySelectorAll('a[href*="live.douyin.com/"], [data-e2e="live-card"]');
  for (const el of cards) {
    if (el.closest('#dyw-root')) continue;
    const link = el.tagName === 'A' ? el : el.querySelector('a[href*="live.douyin.com/"]');
    const card = el.closest('[data-e2e="live-card"], li, [class*="card"]') || el;
    const text = card.textContent || '';

    const shouldHighlight = Boolean(s.liveHomeHighlightFollowBadge && text.includes('你的关注'));
    card.classList.toggle('dyw-live-followed-highlight', shouldHighlight);

    let shouldDim = false;
    if (s.liveHomeHideFollowed && link) {
      const key = extractLiveRoomKey(link.href);
      const rec = key ? infoMap[key] : null;
      const livedRecently = Boolean(rec?.lastlive && now - rec.lastlive < DYW_LIVE_THIRTY_DAYS_MS);
      shouldDim = (livedRecently || text.includes('已关注')) && !text.includes('你的关注');
    }
    card.classList.toggle('dyw-live-dimmed', shouldDim);
  }
}

function applyLiveRoomCss() {
  if (typeof document === 'undefined') return;
  const s = settingsStore.getAll();
  const route = parseDouyinRoute();
  const chunks = [
    `
    .dyw-live-dot {
      position: absolute;
      top: 4px;
      right: 4px;
      z-index: 12;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      border-radius: 999px;
      border: 1px solid rgba(254, 44, 85, 0.6);
      background: rgba(18, 19, 26, 0.85);
      color: #fe2c55;
      font-size: 10px;
      font-weight: 700;
      cursor: pointer;
      opacity: 0.72;
      transition: opacity 0.15s ease, transform 0.15s ease;
    }
    .dyw-live-dot:hover { opacity: 1; transform: scale(1.08); }
    .dyw-live-followed-highlight {
      outline: 2px solid #f5b942 !important;
      box-shadow: 0 0 14px rgba(245, 185, 66, 0.32) !important;
      border-radius: 10px !important;
    }
    .dyw-live-dimmed { opacity: 0.18 !important; transition: opacity 0.2s ease; }
    .dyw-live-dimmed:hover { opacity: 0.92 !important; }
    `,
  ];

  if (route.isLive) {
    if (s.customLiveBgEnable && s.customLiveBgColor) {
      chunks.push(`
        body, #_douyin_live_scroll_container_, [class*="liveRoom"], .xgplayer {
          background-color: ${s.customLiveBgColor} !important;
        }
      `);
    }
    if (s.liveCleanGiftBar) {
      chunks.push(`[data-e2e="gift-panel"], [class*="giftBar"], [class*="bottomGift"] { display: none !important; }`);
    }
    if (s.liveCleanGiftEffects) {
      chunks.push(`[class*="giftEffect"], [class*="giftTray"], canvas[class*="gift"] { display: none !important; }`);
    }
    if (s.liveCleanYellowCar) {
      chunks.push(`[data-e2e="live-shop-card"], [class*="ecommerceCard"], [class*="yellowCar"] { display: none !important; }`);
    }
    if (s.liveCleanLuckyBag) {
      chunks.push(`[class*="luckyBox"], [class*="redPacketIcon"], [data-e2e="lucky-bag"] { display: none !important; }`);
    }
    if (s.liveCleanDanmaku) {
      chunks.push(`xg-danmu, .xgplayer-danmu, [class*="danmaku"] { display: none !important; }`);
    }
    if (s.liveCleanChatVipSeats) {
      chunks.push(`[class*="vipSeat"], [class*="audienceRank"] { display: none !important; }`);
    }
    if (s.liveCleanChatLevelIcons) {
      chunks.push(`[class*="chatroom"] img[src*="grade"], [class*="badgeIcon"], [class*="levelIcon"] { display: none !important; }`);
    }
    if (s.liveCleanChatBroadcast) {
      chunks.push(`[class*="broadcastBanner"], [class*="roomNotice"], [class*="systemBroadcast"] { display: none !important; }`);
    }
  }

  addStyleTag('dyw-live-assistant-style', chunks.join('\n'));
}

function hookLiveRoomMessageDecoder() {
  if (dywLiveMsgHooked) return;
  const win = getUnsafeWindow();
  const decoder = win?.__MESSAGE_INSTANCE__?.decoder;
  if (!decoder || typeof decoder.decode !== 'function') return;
  dywLiveMsgHooked = true;
  const origDecode = decoder.decode.bind(decoder);
  decoder.decode = function dywDecodeLiveMsg(...args) {
    const res = origDecode(...args);
    try {
      if (Array.isArray(res?.messagesList)) {
        res.messagesList = res.messagesList.filter((m) => !shouldFilterLiveMessage(m, settingsStore.getAll()));
      } else if (res && shouldFilterLiveMessage(res, settingsStore.getAll())) {
        return null;
      }
    } catch {
      // ignore
    }
    return res;
  };
}

function filterLiveChatDomMessages() {
  const s = settingsStore.getAll();
  if (!s.liveMessageFilterEnable) return;
  const items = document.querySelectorAll('.webcast-chatroom___item, [data-e2e="chat-message"]');
  for (const item of items) {
    if (item.dataset.dywChecked === '1') continue;
    item.dataset.dywChecked = '1';
    const text = item.textContent || '';
    if (shouldFilterLiveMessage({ content: text }, s)) {
      item.style.display = 'none';
    }
  }
}

function updateExactLiveAudienceCount() {
  if (!settingsStore.get('liveShowExactAudience')) return;
  const el = document.querySelector('[data-e2e="live-room-audience"], [class*="onlineAudience"], [class*="viewerCount"]');
  if (!el) return;
  const fiber = findReactFiber(el);
  if (!fiber) return;
  const exact = walkFiberUp(
    fiber,
    (node) => {
      const p = node?.memoizedProps;
      const stats = p?.roomInfo?.room_view_stats || p?.room?.room_view_stats || p?.roomViewStats;
      const val = stats?.display_value || stats?.displayValue || p?.roomInfo?.user_count;
      return val ? Number(val) : null;
    },
    20,
  );
  if (exact && Number.isFinite(exact) && /[万wW+]/.test(el.textContent || '')) {
    el.textContent = exact.toLocaleString('zh-CN');
  }
}

function selectLivePreferredQuality() {
  const pref = settingsStore.get('livePreferredQuality');
  if (!pref || pref === 'auto') return;
  const roomKey = location.pathname;
  if (dywLiveLastQualityRoom === roomKey) return;

  const qualityMap = {
    origin: [/原画/i, /蓝光/i, /origin/i],
    uhd: [/蓝光/i, /超清/i, /uhd/i],
    hd: [/超清/i, /高清/i, /hd/i],
    sd: [/高清/i, /标清/i, /sd/i],
    ld: [/标清/i, /流畅/i, /ld/i],
  };
  const patterns = qualityMap[pref];
  if (!patterns) return;

  const items = [...document.querySelectorAll('[data-e2e="quality-item"], .xgplayer-definition li, [class*="qualityItem"]')];
  if (!items.length) return;
  for (const re of patterns) {
    const hit = items.find((el) => re.test(el.textContent || ''));
    if (hit) {
      dywLiveLastQualityRoom = roomKey;
      if (!hit.classList.contains('selected') && !hit.classList.contains('active')) {
        hit.click();
      }
      return;
    }
  }
}

export function extractCurrentLiveStreamUrls() {
  const win = getUnsafeWindow();
  const urls = [];
  const pushUrl = (label, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url) && !urls.some((u) => u.url === url)) {
      urls.push({ label, url });
    }
  };

  try {
    const inst = win?.PlayerInstance || win?.player;
    const rawUrl = inst?.config?.url || inst?._config?.url || inst?.src;
    if (typeof rawUrl === 'string') pushUrl('当前播放流', rawUrl);
    else if (Array.isArray(rawUrl)) {
      rawUrl.forEach((u, i) => pushUrl(`流 #${i + 1}`, typeof u === 'string' ? u : u?.src));
    }
    const streamData = inst?.config?.streamData || inst?.roomInfo?.stream_url;
    if (streamData?.flv_pull_url) {
      for (const [k, v] of Object.entries(streamData.flv_pull_url)) pushUrl(`FLV (${k})`, v);
    }
    if (streamData?.hls_pull_url_map) {
      for (const [k, v] of Object.entries(streamData.hls_pull_url_map)) pushUrl(`HLS (${k})`, v);
    }
  } catch {
    // ignore
  }

  const video = document.querySelector('video');
  if (video) {
    const fiber = findReactFiber(video);
    const streamUrl = fiber
      ? walkFiberUp(
          fiber,
          (node) => node?.memoizedProps?.roomInfo?.stream_url || node?.memoizedProps?.stream_url || null,
          22,
        )
      : null;
    if (streamUrl?.flv_pull_url) {
      for (const [k, v] of Object.entries(streamUrl.flv_pull_url)) pushUrl(`FLV (${k})`, v);
    }
    if (streamUrl?.hls_pull_url_map) {
      for (const [k, v] of Object.entries(streamUrl.hls_pull_url_map)) pushUrl(`HLS (${k})`, v);
    }
    if (video.currentSrc && !video.currentSrc.startsWith('blob:')) {
      pushUrl('Video Src', video.currentSrc);
    }
  }

  return urls;
}

function liveTick() {
  if (typeof document !== 'undefined' && document.hidden) return;
  const route = parseDouyinRoute();
  const s = settingsStore.getAll();

  if (route.page === 'follow' || location.pathname.includes('/follow')) {
    processFollowLiveList();
  }
  if (!route.isLive) return;

  if (route.page === 'live-home') {
    processLiveHomepageCards();
    return;
  }

  // Live room enhancements
  hookLiveRoomMessageDecoder();
  filterLiveChatDomMessages();
  updateExactLiveAudienceCount();
  selectLivePreferredQuality();

  const roomKey = location.pathname;
  if (s.liveAutoWebFullscreen && dywLiveLastFullscreenRoom !== roomKey) {
    const fsBtn = document.querySelector('[data-e2e="live-page-fullscreen"], .xgplayer-page-full-screen');
    if (fsBtn) {
      dywLiveLastFullscreenRoom = roomKey;
      fsBtn.click();
    }
  }

  if (s.liveAutoCloseChatroom && dywLiveChatClosedRoom !== roomKey) {
    const closeBtn = document.querySelector('[data-e2e="close-chatroom-btn"], [class*="chatroomCollapse"]');
    if (closeBtn) {
      dywLiveChatClosedRoom = roomKey;
      closeBtn.click();
    }
  }

  if (s.liveDisableAutoPlay) {
    const video = document.querySelector('video');
    if (video && !video.paused && video.dataset.dywLivePaused !== roomKey) {
      video.dataset.dywLivePaused = roomKey;
      video.pause();
    }
  }

  if (s.liveRemovePauseDialog) {
    const dialogs = document.querySelectorAll('[role="dialog"], .semi-modal');
    for (const dlg of dialogs) {
      if (dlg.closest('#dyw-root')) continue;
      const text = (dlg.textContent || '').trim();
      if (!text || text.length > 300) continue;
      if (/长时间未操作|已暂停播放|继续观看/.test(text)) {
        const btn = [...dlg.querySelectorAll('button')].find((b) => /继续|恢复/.test(b.textContent || ''));
        if (btn) btn.click();
        else dlg.remove();
      }
    }
  }
}

export function initLiveAssistant() {
  if (dywLiveInited || typeof document === 'undefined') return;
  dywLiveInited = true;

  applyLiveRoomCss();

  if (!dywLiveWheelBound) {
    dywLiveWheelBound = true;
    window.addEventListener(
      'wheel',
      (ev) => {
        if (!settingsStore.get('livePreventWheelSwitch')) return;
        if (!parseDouyinRoute().isLiveRoom) return;
        if (ev.target?.closest?.('.webcast-chatroom___list, [class*="chatroom"], #dyw-root')) return;
        ev.stopImmediatePropagation();
      },
      { capture: true, passive: true },
    );
  }

  // Multi-tab sync for pins & remarks (remote tab changes only to avoid double-emit locally)
  gmStore.watch(DYW_LIVE_PINS_KEY, (ev) => {
    if (!ev.remote) return;
    liveAssistantEvents.emit('change', { type: 'pins', pins: livePinsStore.getAll() });
    processFollowLiveList();
  });
  gmStore.watch(DYW_LIVE_INFO_KEY, (ev) => {
    if (!ev.remote) return;
    liveAssistantEvents.emit('change', { type: 'info', info: liveInfoStore.getAll() });
    processFollowLiveList();
  });

  dywLiveTimer = setInterval(liveTick, 1500);
  setTimeout(liveTick, 600);

  onRouteChange(() => {
    applyLiveRoomCss();
    dywLiveLastQualityRoom = '';
    dywLiveLastFullscreenRoom = '';
    dywLiveChatClosedRoom = '';
    setTimeout(liveTick, 600);
  });

  watchSettingsChange(() => {
    applyLiveRoomCss();
  });
}
