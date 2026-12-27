import { gmStore, DYW_DOWNLOAD_HISTORY_KEY, settingsStore } from '../core/storage.js';
import {
  formatDate,
  formatDuration,
  normalizeBasename,
  normalizeFilename,
  renderTemplateString,
  toShortId,
  fixHttpUrl,
} from '../core/utils.js';
import {
  awemeCache,
  getDouyinPlayer,
  normalizeAwemeData,
  readActiveVideoElement,
  readAwemeInfoFromElement,
  readMusicInfoFromElement,
  readPlayerMedia,
} from '../core/fiber.js';
import { launchExternalDownloader } from './downloader-launchers.js';

const DOWNLOAD_HISTORY_MAX = 120;

const IMAGE_RESIZE_MAP = {
  '2k_max': 2048,
  '1k_max': 1024,
  '960_max': 960,
  '640_max': 640,
  '512_max': 512,
};

const AUDIO_CONTENT_TYPE_EXT = {
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/aac': 'aac',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
};

export const downloadHistoryStore = {
  getAll() {
    const list = gmStore.get(DYW_DOWNLOAD_HISTORY_KEY, []);
    return Array.isArray(list) ? list : [];
  },
  add(media, extra = {}) {
    if (!media) return null;
    const list = this.getAll();
    const record = {
      id: media.awemeId || `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      awemeId: media.awemeId || '',
      desc: media.desc || '(无文案)',
      author: media.author?.nickname || '',
      shareUrl: media.shareUrl || '',
      type: extra.type || (media.isPicture ? 'album' : 'video'),
      downloader: extra.downloader || '',
      downloadTime: Date.now(),
    };
    list.unshift(record);
    if (list.length > DOWNLOAD_HISTORY_MAX) list.length = DOWNLOAD_HISTORY_MAX;
    gmStore.set(DYW_DOWNLOAD_HISTORY_KEY, list);
    return record;
  },
  clear() {
    gmStore.set(DYW_DOWNLOAD_HISTORY_KEY, []);
  },
};

export function buildMediaFilename(media, options = {}) {
  const cfg = settingsStore.getAll();
  const template = options.template || cfg.filenameTemplate || '{nickname}_{short_id}_{tags}_{desc}';
  const maxLength = Number(options.maxLength || cfg.filenameMaxLength || 80);
  const now = new Date();
  const createDate = media?.createTime ? new Date(media.createTime) : now;
  const tags = Array.isArray(media?.tags) ? media.tags.map((t) => `#${t}`).join('_') : '';
  const ctx = {
    nickname: media?.author?.nickname || 'unknown',
    uid: media?.author?.uid || '',
    id: media?.awemeId || '',
    aweme_id: media?.awemeId || '',
    awemeId: media?.awemeId || '',
    short_id: toShortId(media?.awemeId || ''),
    tags,
    desc: media?.originDesc || media?.desc || '',
    raw_desc: media?.desc || '',
    music_name: media?.music?.title || '',
    now_YYYYMMDD: formatDate(now, 'YYYYMMDD'),
    now_YYYYMMDD_HHmmss: formatDate(now, 'YYYYMMDD_HHmmss'),
    create_time: formatDate(createDate, 'YYYYMMDD_HHmmss'),
    create_date_YYYYMMDD: formatDate(createDate, 'YYYYMMDD'),
    create_date_YYYYMMDD_HHmmss: formatDate(createDate, 'YYYYMMDD_HHmmss'),
    downloadTime: formatDate(now, 'YYYY-MM-DD_HH-mm-ss'),
  };
  const rendered = renderTemplateString(template, ctx, `${ctx.nickname}_${ctx.short_id}`);
  return normalizeBasename(rendered, { maxLength, fallback: `douyin_${ctx.short_id || Date.now()}` });
}

export function buildMusicFilename(music, ext = 'mp3') {
  const cfg = settingsStore.getAll();
  const template = cfg.musicFilenameTemplate || '{author}-{title}-{duration}';
  const ctx = {
    author: music?.author || '未知音乐人',
    title: music?.title || '未知音乐',
    album: music?.album || '',
    duration: formatDuration(music?.duration || 0).replace(/:/g, 'm') + 's',
    downloadTime: formatDate(new Date(), 'YYYY-MM-DD_HH-mm-ss'),
  };
  const base = normalizeBasename(renderTemplateString(template, ctx, `${ctx.author}-${ctx.title}`), {
    maxLength: Number(cfg.filenameMaxLength || 80),
    fallback: `douyin_music_${Date.now()}`,
  });
  return `${base}.${ext}`;
}

export function selectVideoUrls(media, { mode = null, codec = null } = {}) {
  if (!media) return [];
  const cfg = settingsStore.getAll();
  const targetMode = mode || cfg.downloadVideoMode || 'max';
  const codecPref = codec || cfg.videoDownloadCodec || 'default';
  const bitRates = Array.isArray(media.bitRates) ? [...media.bitRates] : [];

  let candidates = bitRates.filter((b) => b && b.format !== 'dash' && Array.isArray(b.urls) && b.urls.length);

  if (candidates.length && codecPref !== 'default') {
    const wantH265 = codecPref.includes('h265');
    const isPrefer = codecPref.endsWith('_prefer');
    const matched = candidates.filter((b) => Boolean(b.isH265) === wantH265);
    if (matched.length) candidates = matched;
    else if (!isPrefer) candidates = [];
  }

  if (candidates.length > 1 && targetMode !== 'default') {
    const area = (b) => (Number(b.width) || 0) * (Number(b.height) || 0);
    const size = (b) => Number(b.dataSize) || 0;
    if (targetMode === 'max') candidates.sort((a, b) => area(b) - area(a) || size(b) - size(a));
    else if (targetMode === 'min') candidates.sort((a, b) => area(a) - area(b) || size(a) - size(b));
    else if (targetMode === 'max_file') candidates.sort((a, b) => size(b) - size(a));
    else if (targetMode === 'min_file') candidates.sort((a, b) => size(a) - size(b));
    else {
      const kwMap = {
        '4K': ['4k', '4096', '2160'],
        '2K': ['2k', '2048', '1440'],
        '1080P': ['1080'],
        '720P': ['720'],
        '540P': ['540'],
        '360P': ['360'],
      };
      const kws = kwMap[targetMode] || [];
      if (kws.length) {
        const matched = candidates.filter((b) => {
          const gear = `${b.gearName} ${b.width}x${b.height}`.toLowerCase();
          return kws.some((kw) => gear.includes(kw));
        });
        if (matched.length) candidates = matched;
      }
    }
  }

  const urls = [];
  for (const b of candidates) urls.push(...b.urls);
  if (codecPref === 'default' || codecPref.includes('h264')) {
    if (media.playApi) urls.push(media.playApi);
  }
  if (codecPref === 'default' || codecPref.includes('h265')) {
    if (media.playApiH265) urls.push(media.playApiH265);
  }
  if (!urls.length) {
    for (const b of bitRates) urls.push(...(b.urls || []));
    if (media.playApi) urls.push(media.playApi);
    if (media.playApiH265) urls.push(media.playApiH265);
  }
  return [...new Set(urls.map(fixHttpUrl).filter(Boolean))];
}

export async function processImageBlob(blob, cfg = settingsStore.getAll()) {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    return { blob, ext: null };
  }
  const convertCodec = cfg.imageConvertCodec || 'default';
  const resizeCodec = cfg.imageResizeCodec || 'default';
  const maxEdge = IMAGE_RESIZE_MAP[resizeCodec] || Infinity;
  if (convertCodec === 'default' && !Number.isFinite(maxEdge)) {
    return { blob, ext: null };
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return { blob, ext: null };
  }
  const needFormat = convertCodec !== 'default';
  const needResize = bitmap.width > maxEdge || bitmap.height > maxEdge;
  if (!needFormat && !needResize) {
    bitmap.close?.();
    return { blob, ext: null };
  }

  const scale = Number.isFinite(maxEdge) ? Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height)) : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  let mime = blob.type || 'image/jpeg';
  if (convertCodec === 'png') mime = 'image/png';
  else if (convertCodec === 'jpg') mime = 'image/jpeg';
  else if (convertCodec === 'webp') mime = 'image/webp';

  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const quality = Math.min(1, Math.max(0.1, (Number(cfg.imageQuality) || 85) / 100));
  const outBlob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { blob: outBlob || blob, ext };
}

export function triggerBlobDownload(blob, filename) {
  if (typeof document === 'undefined') return false;
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.style.display = 'none';
  a.href = url;
  a.download = normalizeFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}

export function guessExtFromResponse(url, contentType = '', fallbackExt = 'mp4', mediaType = 'video') {
  const mime = String(contentType).split(';')[0].trim().toLowerCase();
  if (AUDIO_CONTENT_TYPE_EXT[mime]) return AUDIO_CONTENT_TYPE_EXT[mime];
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'video/mp4') return mediaType === 'audio' ? 'm4a' : 'mp4';
  try {
    const m = new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i);
    if (m && m[1].toLowerCase() !== 'image') return m[1].toLowerCase();
  } catch {
    // ignore
  }
  return fallbackExt;
}

const DYW_KNOWN_MEDIA_EXT_RE = /\.(mp4|mov|webm|m4v|jpg|jpeg|png|webp|gif|avif|mp3|m4a|aac|ogg|wav|flac)$/i;

function applyMediaExt(filenameBase, ext) {
  const base = String(filenameBase || 'douyin_file');
  if (base.toLowerCase().endsWith(`.${ext.toLowerCase()}`)) return base;
  return `${base.replace(DYW_KNOWN_MEDIA_EXT_RE, '')}.${ext}`;
}

export async function downloadResourceUrls(
  urls,
  filenameBase,
  { media = null, mediaType = 'video', fallbackExt = 'mp4', signal = null } = {},
) {
  const candidates = [...new Set((Array.isArray(urls) ? urls : [urls]).map(fixHttpUrl).filter(Boolean))];
  if (!candidates.length) return { ok: false, message: '未找到可用下载地址' };

  const cfg = settingsStore.getAll();
  const downloader = cfg.usingDownloader || 'browser';

  if (downloader !== 'browser') {
    const defaultExt = mediaType === 'image' ? 'jpg' : mediaType === 'audio' ? 'mp3' : fallbackExt;
    for (const url of candidates) {
      if (signal?.aborted) throw new Error('TASK_CANCELLED');
      const inferredExt = guessExtFromResponse(url, '', defaultExt);
      const filename = applyMediaExt(filenameBase, inferredExt);
      try {
        const ok = await launchExternalDownloader({
          type: downloader,
          url,
          filename,
          media,
          mediaType,
          config: cfg.downloaderConfig?.[downloader] || {},
          signal,
        });
        if (ok) return { ok: true, filename, downloader };
      } catch (err) {
        if (signal?.aborted || err?.message === 'TASK_CANCELLED') throw new Error('TASK_CANCELLED');
        console.warn('[dyw] external downloader attempt failed:', err);
      }
    }
    return { ok: false, message: `外部下载器(${downloader})调用失败，请检查端口与服务状态` };
  }

  let lastError = '下载失败';
  for (const url of candidates) {
    if (signal?.aborted) throw new Error('TASK_CANCELLED');
    try {
      const resp = await fetch(url, signal ? { signal } : undefined);
      if (!resp.ok) {
        lastError = `HTTP ${resp.status}`;
        continue;
      }
      const ct = resp.headers.get('content-type') || '';
      let blob = await resp.blob();
      let ext = guessExtFromResponse(url, ct, mediaType === 'image' ? 'jpg' : fallbackExt, mediaType);

      if (mediaType === 'image' || ct.startsWith('image/') || blob.type.startsWith('image/')) {
        const processed = await processImageBlob(blob, cfg);
        blob = processed.blob;
        if (processed.ext) ext = processed.ext;
      }
      const finalName = applyMediaExt(filenameBase, ext);
      triggerBlobDownload(blob, finalName);
      return { ok: true, filename: finalName, downloader: 'browser' };
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError' || err?.message === 'TASK_CANCELLED') {
        throw new Error('TASK_CANCELLED');
      }
      lastError = err?.message || '网络请求异常';
      // Fallback to GM_download if CORS blocks fetch
      if (typeof GM_download === 'function') {
        const ext = guessExtFromResponse(url, '', mediaType === 'image' ? 'jpg' : mediaType === 'audio' ? 'mp3' : fallbackExt);
        const finalName = normalizeFilename(applyMediaExt(filenameBase, ext));
        const gmOk = await new Promise((resolve) => {
          try {
            GM_download({
              url,
              name: finalName,
              headers: { Referer: typeof location !== 'undefined' ? location.href : 'https://www.douyin.com/' },
              onload: () => resolve(true),
              onerror: () => resolve(false),
              ontimeout: () => resolve(false),
            });
          } catch {
            resolve(false);
          }
        });
        if (gmOk) return { ok: true, filename: finalName, downloader: 'gm_download' };
      }
    }
  }
  return { ok: false, message: lastError };
}

export async function downloadMediaItem(rawMedia, { addHistory = true, onProgress = null, signal = null } = {}) {
  const media = rawMedia?.awemeId && rawMedia?.author ? rawMedia : normalizeAwemeData(rawMedia);
  if (!media) return { ok: false, reason: 'missing_media', message: '未找到当前媒体信息' };
  const baseName = buildMediaFilename(media);

  if (media.isPicture && !media.images?.length) {
    return { ok: false, reason: 'no_valid_media', message: '图集缺少资源，请在本页打开作品或重新同步收藏后重试' };
  }
  if (media.isPicture) {
    let okCount = 0;
    const engines = new Set();
    let lastMsg = '';
    for (let i = 0; i < media.images.length; i++) {
      if (signal?.aborted) throw new Error('TASK_CANCELLED');
      const img = media.images[i];
      onProgress?.(`下载图集 (${i + 1}/${media.images.length})`);
      const itemBase = `${baseName}_${i + 1}`;
      const res = img.isLivePhoto && img.videoUrls?.length
        ? await downloadResourceUrls(img.videoUrls, itemBase, { media, mediaType: 'video', fallbackExt: 'mp4', signal })
        : await downloadResourceUrls(img.urls, itemBase, { media, mediaType: 'image', fallbackExt: 'jpg', signal });
      if (res.ok) { okCount++; engines.add(res.downloader); }
      else lastMsg = res.message || lastMsg;
    }
    if (okCount === media.images.length) {
      if (addHistory) downloadHistoryStore.add(media, { type: 'album', downloader: [...engines].join(' / ') });
      return { ok: true, count: okCount };
    }
    return { ok: false, reason: 'no_valid_media', count: okCount, message: `图集成功 ${okCount}/${media.images.length}，${lastMsg || '部分资源不可用'}` };
  }

  const videoUrls = selectVideoUrls(media);
  if (!videoUrls.length) return { ok: false, reason: 'no_valid_media', message: '缺少视频地址，请在本页打开作品或重新同步收藏后重试' };
  onProgress?.('正在下载视频...');
  const res = await downloadResourceUrls(videoUrls, baseName, { media, mediaType: 'video', fallbackExt: 'mp4', signal });
  if (res.ok) {
    if (addHistory) downloadHistoryStore.add(media, { type: 'video', downloader: res.downloader });
    return { ok: true, filename: res.filename };
  }
  return { ok: false, reason: 'download_failed', message: (res.message || '视频下载失败') + '，若链接过期请重新同步收藏' };
}

export async function downloadMediaCover(rawMedia, { signal = null } = {}) {
  const media = rawMedia?.awemeId && rawMedia?.author ? rawMedia : normalizeAwemeData(rawMedia);
  if (!media || !media.coverUrl) return { ok: false, reason: 'no_cover', message: '未找到封面地址' };
  const baseName = `cover_${buildMediaFilename(media)}`;
  const res = await downloadResourceUrls([media.coverUrl], baseName, { media, mediaType: 'image', fallbackExt: 'jpg', signal });
  return res.ok ? { ok: true, filename: res.filename } : { ok: false, reason: 'cover_download_failed', message: res.message };
}

export function msToAssTime(ms) {
  const totalSec = Math.max(0, Number(ms) || 0) / 1000;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

export function convertDanmakuToAss(list, { title = 'Douyin Danmaku', playResX = 1920, playResY = 1080 } = {}) {
  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    `Title: ${title}`,
    'Collisions: Normal',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Default,Arial,24,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,10,0',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ].join('\n');

  const events = (Array.isArray(list) ? list : []).map((d) => {
    const startMs = Number(d.time ?? d.start ?? d.offsetTime ?? 0);
    const text = String(d.content ?? d.text ?? '').replace(/[\r\n]+/g, ' ');
    return `Dialogue: 0,${msToAssTime(startMs)},${msToAssTime(startMs + 3000)},Default,,0,0,0,,${text}`;
  });
  return `${header}\n${events.join('\n')}\n`;
}

export function exportCurrentDanmakuAss(player = getDouyinPlayer(), media = null) {
  const list = player?.danmaku?.main?.data || [];
  if (!list.length) return { ok: false, message: '当前视频暂无已加载弹幕' };
  const norm = media || getCurrentActiveMedia();
  const ass = convertDanmakuToAss(list, {
    title: norm?.desc?.slice(0, 40) || 'Douyin Danmaku',
    playResX: norm?.width || 1920,
    playResY: norm?.height || 1080,
  });
  const base = norm ? buildMediaFilename(norm) : `danmaku_${Date.now()}`;
  triggerBlobDownload(new Blob([ass], { type: 'text/plain;charset=utf-8' }), `${base}.ass`);
  return { ok: true, count: list.length };
}

export async function captureVideoFrame({ copy = false } = {}) {
  const video = readActiveVideoElement();
  if (!video || !video.videoWidth || !video.videoHeight) {
    return { ok: false, message: '未找到正在播放的视频帧' };
  }
  let blob = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    blob = await new Promise((resolve, reject) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/png');
      } catch (err) {
        reject(err);
      }
    });
  } catch (err) {
    const isTainted = /security|tainted/i.test(String(err?.name || err?.message || ''));
    return {
      ok: false,
      message: isTainted ? '当前视频流受跨域限制，无法直接截取视频帧' : `视频帧截取失败: ${err?.message || err}`,
    };
  }
  if (!blob) return { ok: false, message: '视频帧截取失败' };
  if (copy) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return { ok: true, message: '已复制当前视频帧到剪贴板' };
    } catch {
      triggerBlobDownload(blob, `frame_${Date.now()}.png`);
      return { ok: true, message: '剪贴板写入受限，已改为下载 PNG' };
    }
  }
  triggerBlobDownload(blob, `frame_${Date.now()}.png`);
  return { ok: true, message: '已下载当前视频帧' };
}

export function getCurrentActiveMedia(fallbackEl = null) {
  let raw = readPlayerMedia(getDouyinPlayer());
  if (!raw && fallbackEl) {
    raw = readAwemeInfoFromElement(fallbackEl);
  }
  if (!raw && typeof document !== 'undefined') {
    const activeContainer =
      document.querySelector('#sliderVideo[data-e2e="feed-active-video"]') ||
      document.querySelector('[data-e2e="feed-active-video"]');
    if (activeContainer) raw = readAwemeInfoFromElement(activeContainer);
  }
  if (!raw) return null;
  const id = String(raw.awemeId ?? raw.aweme_id ?? '');
  if (id && awemeCache.has(id)) return awemeCache.get(id);
  return normalizeAwemeData(raw, 'dom');
}

export function initExtraMediaDownloaders({ onNotify } = {}) {
  if (typeof document === 'undefined') return () => {};
  let lastHoveredEmoticonSrc = '';
  const onPointerOver = (ev) => {
    const img = ev.target?.closest?.('[data-e2e="comment-item"] img, [data-e2e="comment-list"] img, [class*="comment"] img');
    if (img?.src && !img.closest('[class*="avatar"]')) {
      lastHoveredEmoticonSrc = img.currentSrc || img.src;
    }
  };
  document.addEventListener('pointerover', onPointerOver, { passive: true, capture: true });

  const observer = new MutationObserver((mutations) => {
    const cfg = settingsStore.getAll();
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        // 1. 评论区表情包 Tooltip 注入下载按钮
        if (cfg.userMusicDownload && node.classList?.contains('semi-portal')) {
          const tc = node.querySelector('.semi-tooltip-wrapper .semi-tooltip-content');
          if (tc && tc.textContent?.includes('添加到表情') && !tc.querySelector('.dyw-emoticon-dl')) {
            const portalImg = node.querySelector('img');
            const imgSrc = portalImg?.currentSrc || portalImg?.src || lastHoveredEmoticonSrc;
            if (imgSrc) {
              const btn = document.createElement('div');
              btn.className = 'dyw-emoticon-dl';
              btn.textContent = '下载表情包';
              btn.style.cssText = 'cursor:pointer;padding-top:4px;color:#fe2c55;font-weight:600;';
              btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                downloadResourceUrls([imgSrc], `douyin_emoticon_${Date.now()}`, { mediaType: 'image', fallbackExt: 'png' });
                onNotify?.('开始下载表情包', 'info');
              });
              tc.appendChild(btn);
            }
          }
        }

        // 2. 全屏查看图片模态框注入下载按钮
        if (node.parentElement === document.body && node.classList?.length === 0) {
          setTimeout(() => {
            if (!node.isConnected) return;
            const closeIcon = node.querySelector('#svg_icon_ic_close');
            const img = node.querySelector('img');
            const container = img?.closest('div[style*="transform: scale(1)"] > div') || img?.parentElement;
            if (!closeIcon || !img?.src || !container || container.querySelector('.dyw-modal-img-dl')) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'dyw-modal-img-dl';
            btn.textContent = '下载图片';
            btn.style.cssText = 'position:absolute;bottom:32px;right:32px;z-index:99999;padding:6px 14px;border:0;border-radius:999px;background:rgba(254,44,85,0.9);color:#fff;font-size:13px;cursor:pointer;';
            btn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              downloadResourceUrls([img.src], `douyin_image_${Date.now()}`, { mediaType: 'image', fallbackExt: 'jpg' });
              onNotify?.('开始下载图片', 'info');
            });
            container.appendChild(btn);
          }, 60);
        }

        // 3. 用户主页「收藏-音乐」卡片下载按钮
        if (cfg.userMusicDownload && location.pathname.startsWith('/user/')) {
          const cards = node.matches?.('.collect-music-player')
            ? [node]
            : [...(node.querySelectorAll?.('.collect-music-player') || [])];
          for (const card of cards) {
            injectUserMusicButton(card, onNotify);
          }
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Initial scan for music cards
  if (settingsStore.get('userMusicDownload') && location.pathname.startsWith('/user/')) {
    document.querySelectorAll('.collect-music-player').forEach((card) => injectUserMusicButton(card, onNotify));
  }
  return () => {
    observer.disconnect();
    document.removeEventListener('pointerover', onPointerOver, { capture: true });
  };
}

function injectUserMusicButton(card, onNotify) {
  if (!card || card.querySelector('.dyw-user-music-dl')) return;
  if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dyw-user-music-dl';
  btn.title = '下载收藏音乐';
  btn.textContent = '↓';
  btn.style.cssText = 'position:absolute;top:10px;right:44px;width:24px;height:24px;border:1px solid rgba(255,255,255,0.2);border-radius:6px;background:rgba(24,25,28,0.85);color:#fff;cursor:pointer;z-index:5;font-size:13px;line-height:1;';
  btn.addEventListener('click', async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const info = readMusicInfoFromElement(card);
    if (!info) {
      onNotify?.('未读取到音乐信息', 'error');
      return;
    }
    const playUrl = info.playUrl || info.play_url || {};
    const urls = [...new Set([...(playUrl.urlList || []), ...(playUrl.url_list || []), playUrl.uri].filter((u) => typeof u === 'string' && /^https?:|^\/\//.test(u)))];
    if (!urls.length) {
      onNotify?.('该音乐暂无可用下载地址', 'error');
      return;
    }
    const musicObj = {
      author: info.author || info.ownerNickname || '未知作者',
      title: info.title || info.musicName || '未知音乐',
      album: info.album || '',
      duration: Number(info.duration || 0),
    };
    btn.disabled = true;
    onNotify?.(`正在下载音频：${musicObj.title}`, 'info');
    const res = await downloadResourceUrls(urls, buildMusicFilename(musicObj, 'mp3'), { mediaType: 'audio', fallbackExt: 'mp3' });
    btn.disabled = false;
    onNotify?.(res.ok ? `已下载：${res.filename}` : `音频下载失败：${res.message}`, res.ok ? 'success' : 'error');
  });
  card.appendChild(btn);
}
