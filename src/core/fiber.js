import { getUnsafeWindow } from './utils.js';

const NEW_PLAYER_MEDIA_PLUGINS = ['WatchLaterPlugin', 'DanmakuPlugin', 'PlayClaritySettingPlugin', 'Pip'];

const ACTIVE_VIDEO_SELECTORS = [
  '#sliderVideo[data-e2e="feed-active-video"] video',
  '[data-e2e="feed-active-video"] video',
  '#sliderVideo video',
  '.slider-video video',
  '.douyin-player-video-container video',
  '.xg-video-container video',
];

export function getReactInstance(el) {
  if (!el || typeof el !== 'object') return { reactFiber: null, reactProps: null, reactContainer: null };
  let reactFiber = null;
  let reactProps = null;
  let reactContainer = null;
  for (const key of Object.keys(el)) {
    if (!reactFiber && (key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$'))) {
      reactFiber = el[key];
    } else if (!reactProps && key.startsWith('__reactProps$')) {
      reactProps = el[key];
    } else if (!reactContainer && key.startsWith('__reactContainer$')) {
      reactContainer = el[key];
    }
  }
  return { reactFiber, reactProps, reactContainer };
}

export function findReactFiber(node, maxUp = 6) {
  let cur = node;
  let depth = 0;
  while (cur && depth <= maxUp) {
    const { reactFiber } = getReactInstance(cur);
    if (reactFiber) return reactFiber;
    cur = cur.parentElement;
    depth++;
  }
  return null;
}

export function walkFiberUp(fiber, predicate, maxDepth = 25) {
  let cur = fiber;
  let depth = 0;
  while (cur && depth < maxDepth) {
    const hit = predicate(cur, depth);
    if (hit !== undefined && hit !== null && hit !== false) return hit;
    cur = cur.return;
    depth++;
  }
  return null;
}

export function hasMediaShape(media) {
  if (!media || typeof media !== 'object') return false;
  const id = media.awemeId ?? media.aweme_id;
  const hasId = (typeof id === 'string' && /^\d{6,}$/.test(id)) || (typeof id === 'number' && id > 100000);
  return (
    hasId &&
    (Boolean(media.video) ||
      Array.isArray(media.images) ||
      typeof media.desc === 'string' ||
      Boolean(media.authorInfo || media.author))
  );
}

export function getDouyinPlayer() {
  try {
    const win = getUnsafeWindow();
    return win.player || (typeof window !== 'undefined' ? window.player : null) || null;
  } catch {
    return null;
  }
}

export function isNewDouyinPlayer(player) {
  return Boolean(player?._config?._config?.pluginsConfig);
}

export function readPlayerMedia(player = getDouyinPlayer()) {
  if (!player) return null;
  try {
    const pluginsConfig = player?._config?._config?.pluginsConfig;
    if (pluginsConfig && typeof pluginsConfig === 'object') {
      for (const key of NEW_PLAYER_MEDIA_PLUGINS) {
        const awemeInfo = pluginsConfig[key]?.awemeInfo;
        if (hasMediaShape(awemeInfo)) return awemeInfo;
      }
    }
    if (hasMediaShape(player?.config?.awemeInfo)) return player.config.awemeInfo;
    if (hasMediaShape(player?.controls?.playerConfig?.awemeInfo)) return player.controls.playerConfig.awemeInfo;
  } catch {
    return null;
  }
  return null;
}

export function readAwemeInfoFromElement(el) {
  const fiber = findReactFiber(el);
  if (!fiber) return null;
  return walkFiberUp(fiber, (node) => {
    const props = node?.memoizedProps;
    if (!props || typeof props !== 'object') return null;
    const directCandidates = [
      props.awemeInfo,
      props.itemInfo?.awemeInfo,
      props.itemInfo,
      props.aweme,
      props.item,
      props.data,
      props.videoInfo,
      props.cardInfo,
      props.originData,
    ];
    for (const cand of directCandidates) {
      if (hasMediaShape(cand)) return cand;
    }
    for (const val of Object.values(props)) {
      if (val && typeof val === 'object' && hasMediaShape(val)) return val;
    }
    return null;
  }, 22);
}

export function readMusicInfoFromElement(el) {
  const fiber = findReactFiber(el);
  if (!fiber) return null;
  return walkFiberUp(fiber, (node) => {
    const props = node?.memoizedProps;
    if (!props || typeof props !== 'object') return null;
    const candidate = props.musicInfo || props.itemInfo;
    if (candidate && typeof candidate === 'object' && (candidate.playUrl || candidate.mid || candidate.title)) {
      return candidate;
    }
    return null;
  }, 18);
}

export function readActiveVideoElement(player = getDouyinPlayer()) {
  const isConnectedVideo = (el) => Boolean(el && (el.tagName === 'VIDEO' || el.localName === 'video') && el.isConnected !== false);
  try {
    for (const cand of [player?.video, player?.controls?.video, player?._video, player?._core?._media]) {
      if (isConnectedVideo(cand)) return cand;
    }
  } catch {
    // fallback to DOM
  }
  if (typeof document === 'undefined') return null;
  for (const sel of ACTIVE_VIDEO_SELECTORS) {
    const v = document.querySelector(sel);
    if (v && (v.src || v.currentSrc || v.srcObject || v.querySelector('source[src]'))) return v;
  }
  return getInViewVideos()[0]?.el || document.querySelector('video');
}

export function getInViewVideos() {
  if (typeof document === 'undefined') return [];
  const videos = [...document.querySelectorAll('video')].filter(
    (v) => Boolean(v.src || v.currentSrc || v.srcObject || v.querySelector('source[src]')),
  );
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = vw / 2;
  const cy = vh / 2;
  return videos
    .map((el) => {
      const r = el.getBoundingClientRect();
      const area = r.width * r.height;
      if (area <= 0) return null;
      const vl = Math.max(0, r.left);
      const vt = Math.max(0, r.top);
      const vr = Math.min(vw, r.right);
      const vb = Math.min(vh, r.bottom);
      const visArea = Math.max(0, vr - vl) * Math.max(0, vb - vt);
      if (visArea <= 0) return null;
      const nx = vl + (vr - vl) / 2;
      const ny = vt + (vb - vt) / 2;
      return {
        el,
        percentage: (visArea / area) * 100,
        toCenter: Math.hypot(nx - cx, ny - cy),
        nodeCenterX: nx,
        nodeCenterY: ny,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.toCenter - b.toCenter);
}

// Unified awemeInfo normalization across network JSON (snake_case) and DOM React Fiber (camelCase)
export function normalizeAwemeData(raw, source = 'auto') {
  if (!raw || typeof raw !== 'object') return null;
  const isNetwork = source === 'network' || (source === 'auto' && ('aweme_id' in raw || 'create_time' in raw));
  const author = isNetwork ? raw.author || {} : raw.authorInfo || raw.author || {};
  const stats = isNetwork ? raw.statistics || {} : raw.stats || raw.statistics || {};
  const video = raw.video || {};
  const music = raw.music || {};

  const awemeId = String(raw.aweme_id ?? raw.awemeId ?? '');
  if (!awemeId) return null;

  let createTime = Number(raw.create_time ?? raw.createTime ?? 0);
  if (createTime > 0 && createTime < 1e11) createTime = createTime * 1000;

  const desc = String(raw.desc ?? '');
  const textExtraRaw = raw.text_extra || raw.textExtra || [];
  const tags = Array.isArray(textExtraRaw)
    ? textExtraRaw
        .map((t) => String(t?.hashtag_name || t?.hashtagName || '').trim())
        .filter(Boolean)
    : [];

  let originDesc = desc;
  for (const tag of tags) {
    originDesc = originDesc.replace(new RegExp(`#${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'g'), '');
  }
  originDesc = originDesc.trim();

  const videoTagRaw = raw.video_tag || raw.videoTag || [];
  const videoTags = Array.isArray(videoTagRaw)
    ? videoTagRaw.map((t) => String(t?.tag_name || t?.tagName || '').trim()).filter(Boolean)
    : [];

  const imagesRaw = Array.isArray(raw.images) ? raw.images : [];
  const isPicture = raw.aweme_type === 68 || raw.awemeType === 68 || imagesRaw.length > 0;

  const bitRateRaw = video.bit_rate || video.bitRateList || [];
  const bitRates = Array.isArray(bitRateRaw)
    ? bitRateRaw
        .filter((b) => b && b.format !== 'dash')
        .map((b) => {
          const urls = [];
          if (b.playApi) urls.push(b.playApi);
          if (Array.isArray(b.play_addr?.url_list)) urls.push(...b.play_addr.url_list);
          if (Array.isArray(b.playAddr)) urls.push(...b.playAddr.map((x) => x?.src || x).filter(Boolean));
          const uniq = [...new Set(urls.filter((u) => typeof u === 'string' && u.length > 0))];
          return {
            gearName: String(b.gear_name || b.gearName || ''),
            width: Number(b.play_addr?.width || b.width || video.width || 0),
            height: Number(b.play_addr?.height || b.height || video.height || 0),
            fps: Number(b.FPS || b.fps || 0),
            bitRate: Number(b.bit_rate || b.bitRate || 0),
            dataSize: Number(b.play_addr?.data_size || b.dataSize || 0),
            isH265: Boolean(b.is_h265) || Boolean(b.isH265) || /h265|hevc/i.test(String(b.gear_name || b.gearName || b.format || '')),
            format: String(b.format || 'mp4'),
            urls: uniq,
          };
        })
        .filter((b) => b.urls.length > 0)
    : [];

  const images = imagesRaw.map((img) => {
    const urls = [...new Set([...(img.url_list || img.urlList || []), ...(img.download_url_list || img.downloadUrlList || [])].filter(Boolean))];
    const liveVideoUrls = [];
    if (img.video) {
      if (img.video.playApi) liveVideoUrls.push(img.video.playApi);
      if (Array.isArray(img.video.play_addr?.url_list)) liveVideoUrls.push(...img.video.play_addr.url_list);
      if (Array.isArray(img.video.playAddr)) liveVideoUrls.push(...img.video.playAddr.map((x) => x?.src || x).filter(Boolean));
    }
    return {
      width: Number(img.width || 0),
      height: Number(img.height || 0),
      urls,
      isLivePhoto: Boolean(img.video && liveVideoUrls.length),
      videoUrls: [...new Set(liveVideoUrls.filter(Boolean))],
      coverUrl: img.video?.originCoverUrlList?.[0] || img.video?.cover?.url_list?.[0] || urls[0] || '',
    };
  });

  const coverCandidates = [
    video.dynamicCover && String(video.dynamicCover).includes('_large') ? video.dynamicCover : '',
    video.rawCover || '',
    ...(video.origin_cover?.url_list || video.originCoverUrlList || []),
    ...(video.cover?.url_list || video.coverUrlList || []),
    video.originCover || '',
    video.cover && typeof video.cover === 'string' ? video.cover : '',
    images[0]?.coverUrl || '',
  ].filter((u) => typeof u === 'string' && u.length > 0);

  const cleanCover = coverCandidates.find((u) => !/cropcenter|sh=|360p|720p/i.test(u)) || coverCandidates[0] || '';

  const musicPlay = music.play_url || music.playUrl || {};
  const musicUrls = [...new Set([musicPlay.uri, ...(musicPlay.url_list || musicPlay.urlList || [])].filter((u) => typeof u === 'string' && /^https?:|^\/\//.test(u)))];

  // Ads / Live / Product detection
  let isAds = Boolean(raw.is_ads || raw.isAds || raw.raw_ad_data || raw.rawAdData);
  if (!isAds && raw.web_raw_data) {
    try {
      const wrd = typeof raw.web_raw_data === 'string' ? JSON.parse(raw.web_raw_data) : raw.web_raw_data;
      const brandAd = typeof wrd?.brand_ad === 'string' ? JSON.parse(wrd.brand_ad) : wrd?.brand_ad;
      if (brandAd?.is_ad || wrd?.insert_info?.is_ad) isAds = true;
    } catch {
      // ignore
    }
  }
  if (!isAds && raw.webRawData) {
    if (raw.webRawData?.brandAd?.is_ad || raw.webRawData?.insertInfo?.is_ad) isAds = true;
  }

  const isLive = Boolean(raw.cell_room || raw.cellRoom);
  const prodInfo = raw.entertainment_product_info || raw.entertainmentProductInfo || null;
  const isProduct = Boolean(
    raw.anchor_info?.type === 3 ||
    raw.anchors?.some?.((a) => a?.type === 3) ||
    prodInfo?.buy_schema ||
    prodInfo?.buy_panel_schema ||
    raw.is_product,
  );

  const durationRaw = Number(video.duration ?? raw.duration ?? 0);
  const durationMs = durationRaw > 0 && durationRaw < 1000 ? durationRaw * 1000 : durationRaw;

  return {
    awemeId,
    groupId: String(raw.group_id ?? raw.groupId ?? ''),
    desc,
    originDesc,
    tags,
    videoTags,
    createTime,
    durationMs,
    width: Number(video.width || bitRates[0]?.width || 0),
    height: Number(video.height || bitRates[0]?.height || 0),
    coverUrl: cleanCover,
    isPicture,
    isAds,
    isLive,
    isProduct,
    isFollow: Boolean(author.follow_status ?? author.followStatus),
    isPrivate: Boolean(raw.is_private ?? raw.isPrivate ?? raw.status?.private_status === 1),
    author: {
      uid: String(author.uid ?? raw.authorUserId ?? ''),
      secUid: String(author.sec_uid ?? author.secUid ?? ''),
      nickname: String(author.nickname ?? '未知作者'),
      avatarUrl: author.avatar_thumb?.url_list?.[0] || author.avatarThumb?.urlList?.[0] || '',
      followerCount: Number(author.follower_count ?? author.followerCount ?? 0),
      totalFavorited: Number(author.total_favorited ?? author.totalFavorited ?? 0),
      verify: String(author.custom_verify || author.customVerify || author.enterprise_verify_reason || author.enterpriseVerifyReason || ''),
    },
    stats: {
      diggCount: Number(stats.digg_count ?? stats.diggCount ?? 0),
      commentCount: Number(stats.comment_count ?? stats.commentCount ?? 0),
      collectCount: Number(stats.collect_count ?? stats.collectCount ?? 0),
      shareCount: Number(stats.share_count ?? stats.shareCount ?? 0),
    },
    shareUrl: String(raw.share_info?.share_url || raw.shareInfo?.shareUrl || `https://www.douyin.com/${isPicture ? 'note' : 'video'}/${awemeId}`),
    mixName: String(raw.mix_info?.mix_name || raw.mixInfo?.mixName || ''),
    bitRates,
    playApi: video.playApi || video.play_addr?.url_list?.[0] || bitRates[0]?.urls?.[0] || '',
    playApiH265: video.playApiH265 || video.play_addr_h265?.url_list?.[0] || '',
    images,
    music: music.title || musicUrls.length
      ? {
          id: String(music.id_str || music.id || music.mid || ''),
          title: String(music.title || music.musicName || ''),
          author: String(music.author || ''),
          album: String(music.album || ''),
          duration: Number(music.duration || 0),
          coverUrl: music.cover_thumb?.url_list?.[0] || music.coverThumb?.urlList?.[0] || '',
          urls: musicUrls,
        }
      : null,
    raw,
  };
}

// Shared in-memory aweme cache populated by network hook & DOM scans
export const awemeCache = new Map();
const AWEME_CACHE_MAX = 800;

export function cacheAwemeItem(raw, source = 'auto') {
  const norm = normalizeAwemeData(raw, source);
  if (!norm) return null;
  if (awemeCache.size >= AWEME_CACHE_MAX && !awemeCache.has(norm.awemeId)) {
    const oldestKey = awemeCache.keys().next().value;
    if (oldestKey) awemeCache.delete(oldestKey);
  }
  const existing = awemeCache.get(norm.awemeId);
  if (existing && source === 'dom' && existing._source === 'network') {
    return existing;
  }
  norm._source = source;
  awemeCache.set(norm.awemeId, norm);
  return norm;
}
