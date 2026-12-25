import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createBackStack } from './backStack.js';
import { peso } from './peso.js';
import { fmtDate } from './dates.js';

const SW_SOURCE = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8')
  .replace('[/*__BUILD_ASSETS__*/]', '[]');
const flush = () => new Promise(resolve => setTimeout(resolve, 10));

function makeWorker({ fetchImpl, addAllImpl, assets = [], matchImpl } = {}) {
  const handlers = {};
  const origin = 'https://crm.invalid';
  const stored = new Map();
  const waits = [];
  const cache = {
    match: async key => stored.get(typeof key === 'string' ? key : new URL(key.url).pathname),
    put: async (key, value) => { stored.set(typeof key === 'string' ? key : new URL(key.url).pathname, value); },
    addAll: addAllImpl ? addAllImpl(stored) : async paths => {
      for (const p of paths) stored.set(p, new Response('ok ' + p));
    },
    keys: async () => [...stored.keys()].map(p => ({ url: origin + p })),
    delete: async req => stored.delete(new URL(req.url).pathname),
  };
  runInNewContext(SW_SOURCE.replace('const BUILD_ASSETS = [];', 'const BUILD_ASSETS = ' + JSON.stringify(assets) + ';'), {
    URL, Response, setTimeout, clearTimeout,
    fetch: fetchImpl || (async () => { throw new Error('offline'); }),
    self: {
      location: { origin },
      addEventListener: (name, fn) => { handlers[name] = fn; },
      skipWaiting: () => {},
      clients: { claim: async () => {} },
    },
    caches: {
      match: matchImpl || cache.match,
      open: async () => cache,
      keys: async () => ['pet-care-demo-v1'],
      delete: async () => {},
    },
  });
  const fire = (name, event = {}) => {
    handlers[name]({
      ...event,
      waitUntil: p => waits.push(p),
      respondWith: p => { event.result = p; },
    });
  };
  return { fire, stored, waits, origin };
}

test('sw.js non-navigation fetch never caches HTML fallbacks or redirects and returns Response.error offline', async () => {
  const mode = { kind: 'html' };
  const sw = makeWorker({
    fetchImpl: async () => {
      if (mode.kind === 'html') {
        return new Response('<html>spa</html>', { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (mode.kind === 'redirect') {
        return {
          ok: true,
          redirected: true,
          headers: { get: () => 'image/png' },
          clone() { return this; },
        };
      }
      throw new Error('network down');
    },
  });

  // 1. HTML fallback under /logo-128.png must NOT be cached
  const e1 = { request: { url: sw.origin + '/logo-128.png', method: 'GET', mode: 'cors' } };
  sw.fire('fetch', e1);
  await e1.result;
  await Promise.all(sw.waits);
  assert.equal(sw.stored.has('/logo-128.png'), false);

  // 2. Redirected response under /manifest.json must NOT be cached
  mode.kind = 'redirect';
  const e2 = { request: { url: sw.origin + '/manifest.json', method: 'GET', mode: 'cors' } };
  sw.fire('fetch', e2);
  await e2.result;
  await Promise.all(sw.waits);
  assert.equal(sw.stored.has('/manifest.json'), false);

  // 3. Offline & uncached resolves to an error Response, never undefined
  mode.kind = 'offline';
  const e3 = { request: { url: sw.origin + '/logo-128.png', method: 'GET', mode: 'cors' } };
  sw.fire('fetch', e3);
  const res = await e3.result;
  await Promise.all(sw.waits);
  assert.ok(res && res.type === 'error');
});

test('sw.js install falls back to per-item APP_SHELL caching if batch addAll rejects', async () => {
  const sw = makeWorker({
    addAllImpl: (stored) => async (paths) => {
      if (paths.length > 1) throw new Error('one file failed');
      const [single] = paths;
      if (single === '/logo-128.png') throw new Error('404 logo');
      stored.set(single, new Response('cached ' + single));
    },
  });
  sw.fire('install');
  await Promise.all(sw.waits);
  assert.equal(sw.stored.has('/'), true);
  assert.equal(sw.stored.has('/manifest.json'), true);
  assert.equal(sw.stored.has('/logo-128.png'), false);
});

function makeFakeWindow() {
  const listeners = new Map();
  const entries = [{ base: true }];
  let idx = 0;
  const emitPop = () => {
    for (const fn of [...(listeners.get('popstate') || [])]) fn({ state: entries[idx] });
  };
  return {
    history: {
      get state() { return entries[idx]; },
      pushState(state) { entries.splice(idx + 1); entries.push(state); idx = entries.length - 1; },
      back() {
        if (idx === 0) return;
        setTimeout(() => { if (idx > 0) { idx -= 1; emitPop(); } }, 0);
      },
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    userBack() {
      if (idx === 0) return false;
      idx -= 1;
      emitPop();
      return true;
    },
    get depth() { return idx; },
  };
}

test('createBackStack supports Workspace returning false to step back to ClientPage without breaking history', async () => {
  const win = makeFakeWindow();
  const stack = createBackStack(win);
  let tab = 'clients';
  let returnToClient = null;
  let closeClientPage;

  // Workspace non-dashboard Back handler
  const closeWorkspace = stack.register(() => {
    if (returnToClient) {
      tab = 'clients';
      returnToClient = null;
      // Re-mount ClientPage after returning to clients tab
      closeClientPage = stack.register(() => {
        tab = 'clients-list';
        closeClientPage();
      });
      return false;
    }
    tab = 'dashboard';
    closeWorkspace();
  });
  await flush();

  // ClientPage mounts inside Clients tab
  closeClientPage = stack.register(() => {
    tab = 'clients-list';
    closeClientPage();
  });
  await flush();
  assert.equal(win.depth, 2);

  // Opening Keys unmounts ClientPage and stores returnToClient
  tab = 'keys';
  returnToClient = 'c1';
  closeClientPage();
  await flush();
  assert.equal(win.depth, 1);

  // First Back from Keys steps back to ClientPage (re-pushes Workspace + mounts ClientPage)
  win.userBack();
  await flush();
  assert.equal(tab, 'clients');
  assert.equal(returnToClient, null);
  assert.equal(win.depth, 2);

  // Second Back closes ClientPage to clients list
  win.userBack();
  await flush();
  assert.equal(tab, 'clients-list');
  assert.equal(win.depth, 1);

  // Third Back exits non-dashboard tab back to dashboard at depth 0
  win.userBack();
  await flush();
  assert.equal(tab, 'dashboard');
  assert.equal(win.depth, 0);
});

test('peso and fmtDate format currency and dates consistently', () => {
  assert.equal(peso(0), '0');
  assert.equal(peso(1250), '1,250');
  assert.equal(peso(1250.5), '1,250.50');
  assert.equal(peso(3500), '3,500');
  assert.match(fmtDate('2026-12-21'), /December 21, 2026/);
  assert.equal(fmtDate(''), '—');
  assert.equal(fmtDate('not-a-date'), '—');
});

test('offline module reload accepts only Origin variants of listed build assets', async () => {
  const path = '/assets/index-test.js';
  for (const [url, vary, allowed] of [
    [path, 'Origin', true], [path, 'origin', true], [path, 'Cookie', false],
    [path, 'Origin, Authorization', false], [path + '?custom', 'Origin', false],
    ['/assets/unlisted.js', 'Origin', false], ['/private', 'Origin', false],
  ]) {
    const sw = makeWorker({
      assets: [path],
      matchImpl: async (_, options) => options?.ignoreVary && options.cacheName === 'pet-care-demo-v1'
        ? new Response('cached', { headers: { Vary: vary } }) : undefined,
    });
    const event = { request: { url: sw.origin + url, method: 'GET', mode: 'cors' } };
    sw.fire('fetch', event);
    assert.equal((await event.result).ok, allowed, url + ' ' + vary);
    await Promise.all(sw.waits);
  }
});

test('Back works after Android closed the page with a sheet open and brought its history back', async () => {
  const win = makeFakeWindow();
  win.history.pushState({ appSheet: 'old-1' });
  win.history.pushState({ appSheet: 'old-2' });
  const stack = createBackStack(win);
  let open = true;
  const close = stack.register(() => { open = false; close(); });
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(win.depth, 1, 'only the new sheet has a step');
  win.userBack();
  await flush();
  assert.equal(open, false, 'one Back closes the sheet');
  assert.equal(win.depth, 0, 'the next Back leaves the app');
});

test('a fresh start steps back nowhere', async () => {
  const win = makeFakeWindow();
  win.history.pushState({ other: true });
  createBackStack(win);
  await flush();
  assert.equal(win.depth, 1);
});
