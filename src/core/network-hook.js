import { fixHttpUrl, getUnsafeWindow } from './utils.js';

const dywRequestHooks = [];
const dywResponseHooks = [];
const dywBeaconHooks = [];
let dywNetworkHookInstalled = false;

export function registerRequestHook(handler) {
  dywRequestHooks.push(handler);
  return () => {
    const idx = dywRequestHooks.indexOf(handler);
    if (idx !== -1) dywRequestHooks.splice(idx, 1);
  };
}

export function registerResponseHook(handler) {
  dywResponseHooks.push(handler);
  return () => {
    const idx = dywResponseHooks.indexOf(handler);
    if (idx !== -1) dywResponseHooks.splice(idx, 1);
  };
}

export function registerBeaconHook(handler) {
  dywBeaconHooks.push(handler);
  return () => {
    const idx = dywBeaconHooks.indexOf(handler);
    if (idx !== -1) dywBeaconHooks.splice(idx, 1);
  };
}

function runRequestHooks(ctx) {
  for (const fn of [...dywRequestHooks]) {
    try {
      const res = fn(ctx);
      if (res && (res.abort || res.overrideResponsePromise)) {
        return res;
      }
    } catch (err) {
      console.error('[dyw] request hook error:', err);
    }
  }
  return null;
}

async function runResponseHooks(ctx) {
  let text = ctx.responseText;
  let mutated = false;
  for (const fn of [...dywResponseHooks]) {
    try {
      const res = await fn({ ...ctx, responseText: text });
      if (typeof res === 'string' && res !== text) {
        text = res;
        mutated = true;
      }
    } catch (err) {
      console.error('[dyw] response hook error:', err);
    }
  }
  return { text, mutated };
}

export function installNetworkHook(targetWin = null) {
  const isDefaultTarget = !targetWin;
  if (isDefaultTarget && dywNetworkHookInstalled) return;
  const win = targetWin || getUnsafeWindow();
  if (!win) return;
  if (isDefaultTarget) dywNetworkHookInstalled = true;

  // 1. Hook Fetch
  if (typeof win.fetch === 'function') {
    const origFetch = win.fetch.bind(win);
    win.fetch = async function dywFetch(input, init) {
      const rawUrl = typeof input === 'string' ? input : input?.url || '';
      const method = (init?.method || (typeof input === 'object' ? input?.method : '') || 'GET').toUpperCase();
      const url = fixHttpUrl(rawUrl);

      const reqCtx = { url, rawUrl, method, transport: 'fetch', init, origFetch };
      const intercept = runRequestHooks(reqCtx);
      if (intercept?.abort) {
        return new Response(intercept.fakeText ?? '{"status_code":0}', {
          status: 200,
          headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        });
      }

      if (intercept?.overrideResponsePromise) {
        try {
          const overrideText = await intercept.overrideResponsePromise;
          if (typeof overrideText === 'string' && overrideText) {
            return new Response(overrideText, {
              status: 200,
              headers: { 'Content-Type': 'application/json;charset=UTF-8' },
            });
          }
        } catch {
          // fallback to original fetch
        }
      }

      const response = await origFetch(input, init);
      if (!dywResponseHooks.length) return response;

      const contentType = response.headers?.get?.('content-type') || '';
      const shouldInspect = /json/i.test(contentType) || /\/aweme\/|\/service\/2\/abtest_config|\/webcast\//i.test(url);
      if (!shouldInspect) return response;

      try {
        const cloned = response.clone();
        const rawText = await cloned.text();
        if (!rawText) return response;
        const { text, mutated } = await runResponseHooks({
          url,
          method,
          status: response.status,
          transport: 'fetch',
          requestBody: init?.body ?? null,
          responseText: rawText,
        });
        if (!mutated) return response;
        const headers = new Headers(response.headers);
        headers.delete('content-length');
        return new Response(text, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      } catch {
        return response;
      }
    };
  }

  // 2. Hook XMLHttpRequest
  if (typeof win.XMLHttpRequest === 'function') {
    const XHR = win.XMLHttpRequest;
    const origOpen = XHR.prototype.open;
    const origSend = XHR.prototype.send;
    const origResponseTextDesc = Object.getOwnPropertyDescriptor(XHR.prototype, 'responseText');
    const origResponseDesc = Object.getOwnPropertyDescriptor(XHR.prototype, 'response');

    const attachXhrStateInterceptor = (xhr) => {
      if (xhr.__dywStateBound || typeof xhr.addEventListener !== 'function') return;
      xhr.__dywStateBound = true;
      xhr.addEventListener('readystatechange', function onDywXhrState() {
        const meta = xhr.__dywMeta;
        if (!meta || meta.aborted || meta.processed || xhr.readyState !== 4) return;
        meta.processed = true;
        if (!dywResponseHooks.length) return;
        if (xhr.responseType && xhr.responseType !== 'text' && xhr.responseType !== 'json') return;

        try {
          const rawText = xhr.responseType === 'json'
            ? JSON.stringify(origResponseDesc?.get ? origResponseDesc.get.call(xhr) : xhr.response ?? null)
            : String(origResponseTextDesc?.get ? origResponseTextDesc.get.call(xhr) : xhr.responseText ?? '');
          if (!rawText) return;

          let currentText = rawText;
          let mutated = false;
          for (const fn of [...dywResponseHooks]) {
            try {
              const res = fn({
                url: meta.url,
                method: meta.method,
                status: xhr.status,
                transport: 'xhr',
                requestBody: meta.requestBody ?? null,
                responseText: currentText,
              });
              if (typeof res === 'string' && res !== currentText) {
                currentText = res;
                mutated = true;
              }
            } catch (err) {
              console.error('[dyw] xhr response hook error:', err);
            }
          }
          if (mutated) {
            meta.modifiedText = currentText;
            meta.modifiedJsonParsed = false;
            meta.modifiedJson = null;
            Object.defineProperty(xhr, 'responseText', {
              configurable: true,
              get: () => meta.modifiedText,
            });
            Object.defineProperty(xhr, 'response', {
              configurable: true,
              get: () => {
                if (xhr.responseType === 'json') {
                  if (!meta.modifiedJsonParsed) {
                    meta.modifiedJsonParsed = true;
                    try {
                      meta.modifiedJson = JSON.parse(meta.modifiedText);
                    } catch {
                      meta.modifiedJson = null;
                    }
                  }
                  return meta.modifiedJson;
                }
                return meta.modifiedText;
              },
            });
          }
        } catch {
          // ignore unreadable response types
        }
      });
    };

    XHR.prototype.open = function dywXhrOpen(method, url, ...rest) {
      // Clear any per-instance overrides from previous open() on reused XHR instances
      try {
        delete this.readyState;
        delete this.status;
        delete this.responseText;
        delete this.response;
      } catch {
        // ignore
      }
      this.__dywMeta = {
        method: String(method || 'GET').toUpperCase(),
        rawUrl: String(url || ''),
        url: fixHttpUrl(url),
        aborted: false,
        processed: false,
        requestBody: null,
        fakeText: null,
        modifiedText: null,
        modifiedJsonParsed: false,
        modifiedJson: null,
      };
      // Register readystatechange listener in open() so it runs BEFORE caller's onreadystatechange/onload
      attachXhrStateInterceptor(this);
      return origOpen.call(this, method, url, ...rest);
    };

    XHR.prototype.send = function dywXhrSend(body) {
      const meta = this.__dywMeta;
      if (meta) {
        meta.requestBody = body ?? null;
        const intercept = runRequestHooks({
          url: meta.url,
          rawUrl: meta.rawUrl,
          method: meta.method,
          transport: 'xhr',
          body,
        });
        if (intercept?.abort) {
          meta.aborted = true;
          meta.fakeText = intercept.fakeText ?? '{"status_code":0}';
          Object.defineProperty(this, 'readyState', { configurable: true, get: () => 4 });
          Object.defineProperty(this, 'status', { configurable: true, get: () => 200 });
          Object.defineProperty(this, 'responseText', { configurable: true, get: () => meta.fakeText });
          Object.defineProperty(this, 'response', {
            configurable: true,
            get: () => {
              if (this.responseType === 'json') {
                try {
                  return JSON.parse(meta.fakeText);
                } catch {
                  return null;
                }
              }
              return meta.fakeText;
            },
          });
          setTimeout(() => {
            try {
              if (typeof this.dispatchEvent === 'function' && typeof Event === 'function') {
                this.dispatchEvent(new Event('readystatechange'));
                this.dispatchEvent(new Event('load'));
                this.dispatchEvent(new Event('loadend'));
              } else {
                this.onreadystatechange?.();
                this.onload?.();
                this.onloadend?.();
              }
            } catch {
              // ignore
            }
          }, 0);
          return;
        }
      }
      return origSend.call(this, body);
    };
  }

  // 3. Hook navigator.sendBeacon
  if (win.navigator && typeof win.navigator.sendBeacon === 'function') {
    const origBeacon = win.navigator.sendBeacon.bind(win.navigator);
    win.navigator.sendBeacon = function dywSendBeacon(url, data) {
      const fixed = fixHttpUrl(url);
      for (const fn of [...dywBeaconHooks]) {
        try {
          if (fn(fixed, data) === true) return true;
        } catch {
          // ignore
        }
      }
      return origBeacon(url, data);
    };
  }
}
