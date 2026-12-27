import { getUnsafeWindow, randomSleep } from './utils.js';

let dywCustomRequestImpl = null;

export function setRequestImplementation(fn) {
  dywCustomRequestImpl = fn;
}

export function createPauseController() {
  const makeAbort = () => (typeof AbortController === 'function' ? new AbortController() : null);
  return {
    paused: false,
    cancelled: false,
    waiters: [],
    _abortController: makeAbort(),
    getSignal() {
      return this._abortController?.signal || null;
    },
    pause() {
      this.paused = true;
    },
    isPaused() {
      return this.paused;
    },
    resume() {
      if (!this.paused) return;
      this.paused = false;
      const pending = this.waiters.splice(0, this.waiters.length);
      pending.forEach((resolve) => resolve());
    },
    cancel() {
      this.cancelled = true;
      try {
        this._abortController?.abort?.(new Error('TASK_CANCELLED'));
      } catch {
        // ignore
      }
      this.resume();
    },
    abort() {
      this.cancel();
    },
    reset() {
      this.paused = false;
      this.cancelled = false;
      this._abortController = makeAbort();
      const pending = this.waiters.splice(0, this.waiters.length);
      pending.forEach((resolve) => resolve());
    },
    async waitIfPaused() {
      if (this.cancelled) throw new Error('TASK_CANCELLED');
      if (!this.paused) return;
      await new Promise((resolve) => this.waiters.push(resolve));
      if (this.cancelled) throw new Error('TASK_CANCELLED');
    },
  };
}

export async function runWithConcurrency(items, limit, iterator, controller = null) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const results = new Array(items.length);
  const concurrency = Math.max(1, Math.min(Number(limit) || 1, items.length));
  let index = 0;
  let abortedError = null;

  async function worker() {
    while (true) {
      if (abortedError) return;
      if (controller) {
        try {
          await controller.waitIfPaused();
        } catch (err) {
          abortedError = err;
          return;
        }
      }
      const current = index++;
      if (current >= items.length) return;
      try {
        results[current] = await iterator(items[current], current);
      } catch (err) {
        if (err && err.message === 'TASK_CANCELLED') {
          abortedError = err;
          return;
        }
        throw err;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  if (abortedError) throw abortedError;
  return results;
}

export function isRateLimitError(err) {
  if (!err) return false;
  if (err.rateLimited || err.status === 412 || err.status === 429) return true;
  const msg = String(err.message || '');
  return /HTTP\s*(412|429)\b|风控|限流|频繁|verify|captcha/i.test(msg);
}

export async function retryOperation(
  fn,
  { retries = undefined, maxRetries = undefined, minDelay = undefined, maxDelay = undefined, baseDelay = undefined, shouldRetry = null } = {},
) {
  const effectiveRetries = retries ?? maxRetries ?? 2;
  const effectiveMin = minDelay ?? baseDelay ?? 300;
  const effectiveMax = maxDelay ?? (baseDelay ? Math.round(baseDelay * 1.8) : 900);
  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (err && err.message === 'TASK_CANCELLED') throw err;
      if (!shouldRetry && isRateLimitError(err)) throw err;
      attempt++;
      if (attempt > effectiveRetries || (shouldRetry && !shouldRetry(err, attempt))) {
        throw err;
      }
      await randomSleep(effectiveMin, effectiveMax);
    }
  }
}

export function gmRequest({ signal, ...options }) {
  const xhrFn = dywCustomRequestImpl || (
    typeof GM_xmlhttpRequest === 'function'
      ? GM_xmlhttpRequest
      : typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function'
        ? (details) => GM.xmlHttpRequest(details)
        : null
  );

  if (xhrFn) {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted?.();
      let req;
      const finish = (cb, value) => {
        signal?.removeEventListener?.('abort', abort);
        cb(value);
      };
      const abort = () => {
        finish(reject, signal?.reason || new Error('ABORTED'));
        req?.abort?.();
      };
      signal?.addEventListener?.('abort', abort, { once: true });
      try {
        req = xhrFn({
          timeout: 20000,
          withCredentials: !options.anonymous,
          ...options,
          onload: (res) => finish(resolve, res),
          onerror: (err) => finish(reject, err instanceof Error ? err : new Error(err?.error || '网络请求失败')),
          ontimeout: () => finish(reject, new Error('请求超时')),
          onabort: () => finish(reject, new Error('请求已取消')),
        });
      } catch (err) {
        finish(reject, err);
      }
    });
  }

  return (async () => {
    const resp = await fetch(options.url, {
      method: options.method || 'GET',
      headers: options.headers || {},
      body: options.data || undefined,
      credentials: options.anonymous ? 'omit' : 'include',
      signal,
    });
    const responseHeaders = resp.headers && typeof resp.headers.entries === 'function'
      ? [...resp.headers.entries()].map(([k, v]) => `${k}: ${v}`).join('\r\n')
      : '';
    if (options.responseType === 'blob') {
      return { status: resp.status, response: await resp.blob(), responseHeaders };
    }
    if (options.responseType === 'arraybuffer') {
      return { status: resp.status, response: await resp.arrayBuffer(), responseHeaders };
    }
    const text = await resp.text();
    let parsed = text;
    if (options.responseType === 'json') {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    return { status: resp.status, response: parsed, responseText: text, responseHeaders };
  })();
}

function pageXhrRequest(url, { method = 'GET', body = null, headers = {}, signal = null } = {}) {
  const win = getUnsafeWindow();
  const XHR = win && typeof win.XMLHttpRequest === 'function' ? win.XMLHttpRequest : null;
  if (!XHR) return null;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || new Error('ABORTED'));
      return;
    }
    const xhr = new XHR();
    const cleanup = () => {
      signal?.removeEventListener?.('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      try {
        xhr.abort();
      } catch {
        // ignore
      }
      reject(signal?.reason || new Error('ABORTED'));
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });

    xhr.open(method, url, true);
    xhr.withCredentials = true;
    xhr.timeout = 20000;
    for (const [k, v] of Object.entries(headers || {})) {
      if (v !== undefined && v !== null) {
        try {
          xhr.setRequestHeader(k, String(v));
        } catch {
          // ignore forbidden headers
        }
      }
    }
    xhr.onload = () => {
      cleanup();
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        text: typeof xhr.responseText === 'string' ? xhr.responseText : '',
      });
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error('页面 XHR 网络请求失败'));
    };
    xhr.ontimeout = () => {
      cleanup();
      reject(new Error('页面 XHR 请求超时'));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new Error('请求已取消'));
    };
    try {
      xhr.send(method === 'GET' || method === 'HEAD' ? null : (body ?? null));
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}

export async function dyFetchJson(url, { method = 'GET', body = null, headers = {}, signal = null } = {}) {
  const reqHeaders = {
    Accept: 'application/json, text/plain, */*',
    ...headers,
  };
  let reqBody = null;
  if (body != null && method !== 'GET' && method !== 'HEAD') {
    if (typeof body === 'string' || body instanceof URLSearchParams || body instanceof FormData) {
      reqBody = body;
    } else {
      reqBody = JSON.stringify(body);
      if (!reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json;charset=UTF-8';
      }
    }
  }

  let ok = false;
  let status = 0;
  let text = '';

  // Prefer page-world XMLHttpRequest so Douyin's bdms/a_bogus signing interceptor signs the request automatically.
  const xhrPromise = pageXhrRequest(url, { method, body: reqBody, headers: reqHeaders, signal });
  if (xhrPromise) {
    const res = await xhrPromise;
    ok = res.ok;
    status = res.status;
    text = res.text;
  } else {
    const win = getUnsafeWindow();
    const fetchFn = win && typeof win.fetch === 'function' ? win.fetch.bind(win) : fetch;
    const opts = {
      method,
      credentials: 'include',
      headers: reqHeaders,
      signal: signal || undefined,
    };
    if (reqBody != null) opts.body = reqBody;
    const resp = await fetchFn(url, opts);
    ok = resp.ok;
    status = resp.status;
    text = await resp.text();
  }

  if (!ok) {
    const err = new Error(`HTTP ${status}`);
    err.status = status;
    err.body = text;
    throw err;
  }
  if (!text || !text.trim()) {
    const err = new Error('接口返回空响应（可能触发风控签名校验）');
    err.emptyBody = true;
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('接口返回非 JSON 内容');
  }
  if (
    parsed &&
    typeof parsed === 'object' &&
    typeof parsed.status_code === 'number' &&
    parsed.status_code !== 0
  ) {
    const msg = parsed.status_msg || parsed.message || `接口返回错误 (status_code=${parsed.status_code})`;
    const err = new Error(`${msg} (code=${parsed.status_code})`);
    err.statusCode = parsed.status_code;
    err.response = parsed;
    if (/频繁|限流|风控|verify|captcha/i.test(msg)) {
      err.rateLimited = true;
    }
    throw err;
  }
  return parsed;
}
