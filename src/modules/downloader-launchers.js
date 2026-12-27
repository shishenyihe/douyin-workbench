import { gmRequest } from '../core/http.js';
import { normalizeBasename, normalizeFilename, normalizePathSegment, renderTemplateString } from '../core/utils.js';

export function normalizeRequestHeaders(headers = {}, omitDefaults = false) {
  const out = {};
  if (typeof headers === 'string') {
    for (const line of headers.split(/[\r\n]+/)) {
      if (!line.trim() || !line.includes(':')) continue;
      const [k, ...rest] = line.split(':');
      out[k.trim().toLowerCase()] = rest.join(':').trim();
    }
  } else if (headers && typeof headers === 'object') {
    for (const [k, v] of Object.entries(headers)) {
      const normalizedKey = k
        .toLowerCase()
        .split('-')
        .map((seg) => (seg ? seg[0].toUpperCase() + seg.slice(1) : ''))
        .join('-');
      out[normalizedKey] = typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
  }
  if (omitDefaults) return out;
  const origin = typeof location !== 'undefined' ? location.origin : 'https://www.douyin.com';
  return {
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    Expires: '0',
    Cookie: typeof document !== 'undefined' ? document.cookie : '',
    'User-Agent': typeof navigator !== 'undefined' ? navigator.userAgent : '',
    Origin: origin,
    Referer: `${origin}/`,
    ...out,
  };
}

function escapeShellDoubleQuoted(value) {
  return String(value ?? '').replace(/[\\"$`]/g, '\\$&');
}

function encodeBasicAuthCredentials(username = '', password = '') {
  const raw = `${username}:${password}`;
  try {
    if (typeof TextEncoder === 'function' && typeof btoa === 'function') {
      const bytes = new TextEncoder().encode(raw);
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(raw, 'utf8').toString('base64');
    }
    if (typeof btoa === 'function') return btoa(raw);
  } catch {
    // ignore
  }
  return '';
}

export function commandSafeFilename(filename) {
  return normalizeFilename(filename).replace(/[!&|`'"$%]/g, '_');
}

export function buildCurlCommand(url, filename, headers = {}) {
  const safe = commandSafeFilename(filename);
  const headerArgs = Object.entries(headers)
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .map(([k, v]) => `-H "${escapeShellDoubleQuoted(k)}: ${escapeShellDoubleQuoted(v)}"`)
    .join(' ');
  return `curl -L -C - "${escapeShellDoubleQuoted(url)}" -o "${safe}" ${headerArgs}`.trim();
}

export function buildAria2Command(url, filename, headers = {}) {
  const safe = commandSafeFilename(filename);
  const headerArgs = Object.entries(headers)
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .map(([k, v]) => `--header "${escapeShellDoubleQuoted(k)}: ${escapeShellDoubleQuoted(v)}"`)
    .join(' ');
  return `aria2c "${escapeShellDoubleQuoted(url)}" --out "${safe}" ${headerArgs}`.trim();
}

export function resolveDownloadDir(dirTemplate, media, filename, mediaType = 'video') {
  const uid = media?.author?.uid || media?.authorUserId || media?.author?.secUid || 'unknown';
  const nickname = media?.author?.nickname || media?.authorInfo?.nickname || 'unknown';
  const userDir = normalizePathSegment(`${uid}_${nickname}`);
  const filenameBase = normalizeBasename(String(filename || 'file').replace(/\.[^.]+$/, ''));
  const defaultDir = mediaType === 'video'
    ? `./douyin/${userDir}/videos`
    : mediaType === 'image'
      ? `./douyin/${userDir}/images`
      : `./douyin/${userDir}/others`;
  const ctx = {
    user_dir: userDir,
    uid,
    nickname,
    aweme_id: media?.awemeId || '',
    desc: media?.originDesc || media?.desc || '',
    filename,
    filename_base: filenameBase,
  };
  const resolved = renderTemplateString(dirTemplate, ctx, defaultDir);
  return resolved.trim() || defaultDir;
}

let dywIdmSeq = 1;

export async function launchExternalDownloader({
  type,
  url,
  filename,
  media = null,
  mediaType = 'video',
  config = {},
  headers = {},
  signal = null,
}) {
  const safeName = normalizeFilename(filename || 'douyin_media');
  const normHeaders = normalizeRequestHeaders(headers);
  const resolvedDir = resolveDownloadDir(config?.dir?.[mediaType], media, safeName, mediaType);

  if (type === 'idm') {
    const clientId = config.id || '1';
    const seq = ++dywIdmSeq;
    const ext = safeName.split('.').pop()?.toUpperCase() || '';
    const headersText = Object.entries(normHeaders)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n') + '\n';
    const fmtField = (k, val) => {
      const str = String(val ?? '');
      const byteLen = typeof Blob !== 'undefined' ? new Blob([str]).size : Buffer.byteLength(str, 'utf8');
      return `${k}=${byteLen}:${str}`;
    };
    const origin = typeof location !== 'undefined' ? location.origin : 'https://www.douyin.com';
    const fields = [
      fmtField(4, ext),
      fmtField(6, url),
      fmtField(7, origin),
      fmtField(11, headersText),
      fmtField(100, safeName),
      fmtField(122, 4),
    ];
    const body = `MSG#${seq}#13#1#10241:${seq + 1000}:0:${Date.now()}:0:1:2:0:0,{${fields.join(',')}};`;
    const res = await gmRequest({
      method: 'POST',
      url: `http://127.0.0.1:1001/client/${clientId}?seq=${seq}`,
      headers: { 'Content-Type': 'text/plain' },
      data: body,
      anonymous: true,
      signal,
    });
    return String(res.responseText || res.response || '') === `${seq}:3;`;
  }

  if (type === 'aria2') {
    const domain = String(config.domain || 'http://localhost').replace(/\/+$/, '');
    const port = config.port || '6800';
    const path = config.path || '/jsonrpc';
    const rpcUrl = `${domain}:${port}${path.startsWith('/') ? path : '/' + path}`;
    const headerList = Object.entries(normHeaders).map(([k, v]) => `${k}: ${v}`);
    const params = [];
    if (config.token) params.push(`token:${config.token}`);
    params.push([url], {
      dir: resolvedDir || undefined,
      out: safeName,
      header: headerList,
    });
    const res = await gmRequest({
      method: 'POST',
      url: rpcUrl,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({ id: String(Date.now()), jsonrpc: '2.0', method: 'aria2.addUri', params }),
      responseType: 'json',
      anonymous: true,
      signal,
    });
    const data = typeof res.response === 'object' ? res.response : (() => { try { return JSON.parse(res.responseText); } catch { return null; } })();
    return Boolean(data?.result);
  }

  if (type === 'bc') {
    const domain = String(config.domain || 'http://localhost').replace(/\/+$/, '');
    const port = config.port || '8080';
    const path = config.path || '/panel/task_add_httpftp_result';
    const rpcUrl = `${domain}:${port}${path.startsWith('/') ? path : '/' + path}`;
    const form = new URLSearchParams();
    form.append('url', url);
    if (resolvedDir) form.append('save_path', resolvedDir);
    form.append('file_name', safeName);
    form.append('connection', '200');
    for (const [k, v] of Object.entries(normHeaders)) form.append(k, v);
    const auth = encodeBasicAuthCredentials(config.authName || '', config.authPass || '');
    const res = await gmRequest({
      method: 'POST',
      url: rpcUrl,
      headers: {
        ...(auth ? { Authorization: `Basic ${auth}` } : {}),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      data: form.toString(),
      anonymous: true,
      signal,
    });
    const statusOk = res.status >= 200 && res.status < 300;
    return statusOk && !String(res.responseText || '').includes('Add task failed');
  }

  if (type === 'abdm') {
    const domain = String(config.domain || 'http://localhost').replace(/\/+$/, '');
    const port = config.port || '15151';
    const rpcUrl = `${domain}:${port}/start-headless-download`;
    const payload = {
      downloadSource: {
        link: url,
        headers: normHeaders,
        downloadPage: normHeaders.Referer || (typeof location !== 'undefined' ? location.href : 'https://www.douyin.com/'),
      },
      name: safeName,
      ...(resolvedDir ? { folder: resolvedDir } : {}),
    };
    const res = await gmRequest({
      method: 'POST',
      url: rpcUrl,
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      data: JSON.stringify(payload),
      anonymous: true,
      signal,
    });
    return String(res.responseText || res.response || '').trim() === 'OK';
  }

  throw new Error(`未知外部下载器类型: ${type}`);
}
