import test from 'node:test';
import assert from 'node:assert/strict';
import { watchUpdates } from './appUpdates.js';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('worker keeps probes and failed navigation responses out of the last good offline shell', async () => {
  const handlers = {};
  const writes = [];
  const origin = 'https://crm.invalid';
  let status = 503;
  runInNewContext(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), {
    URL, setTimeout, clearTimeout,
    self: { location: { origin }, addEventListener: (key, fn) => { handlers[key] = fn; } },
    caches: { match: async () => 'offline shell', open: async () => ({ put: key => writes.push(key) }) },
    fetch: async () => new Response('new shell', { status, headers: { 'content-type': 'text/html' } }),
  });
  function navigate(cache) {
    let result;
    handlers.fetch({
      request: { url: origin + '/', method: 'GET', mode: 'navigate', cache },
      respondWith: promise => { result = promise; },
      waitUntil: () => {},
    });
    return result;
  }
  assert.equal(navigate('no-store'), undefined);
  assert.equal(await navigate(), 'offline shell');
  status = 403;
  assert.equal((await navigate()).status, 403);
  assert.deepEqual(writes, []);
  status = 200;
  assert.equal(await (await navigate()).text(), 'new shell');
  assert.deepEqual(writes, ['/']);
});

function worker({ cached = {}, stall = false, assets = [] } = {}) {
  const handlers = {};
  const origin = 'https://crm.invalid';
  const store = new Map(Object.entries(cached));
  const fetched = [];
  const waits = [];
  const fetch = async path => {
    path = path.url || path;
    fetched.push(path);
    if (stall) await new Promise(resolve => setTimeout(resolve, stall));
    if (path === '/' && assets.length) return new Response('<script src="' + assets[0] + '"></script>', { headers: { 'content-type': 'text/html' } });
    return new Response('fresh ' + path, { headers: { 'content-type': String(path).startsWith('/assets/') ? 'text/javascript' : 'text/html' } });
  };
  const cache = {
    match: async key => store.get(typeof key === 'string' ? key : new URL(key.url).pathname),
    put: async (key, value) => { store.set(typeof key === 'string' ? key : new URL(key.url).pathname, value); },
    addAll: async () => {},
    keys: async () => [...store.keys()].map(path => ({ url: origin + path })),
    delete: async request => store.delete(new URL(request.url).pathname),
  };
  const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8')
    .replace('[/*__BUILD_ASSETS__*/]', JSON.stringify(assets));
  runInNewContext(source, {
    URL, Response, setTimeout, clearTimeout, fetch,
    self: { location: { origin }, addEventListener: (key, fn) => { handlers[key] = fn; }, skipWaiting: () => {}, clients: { claim: async () => {} } },
    caches: { match: cache.match, open: async () => cache, keys: async () => ['pet-care-demo-v1'], delete: async () => {} },
  });
  const fire = (name, event = {}) => handlers[name]({ ...event, waitUntil: p => waits.push(p), respondWith: p => { event.result = p; } });
  return { handlers, store, fetched, waits, fire, origin };
}

test('a slow launch shows the saved app after 1 s and still saves the fresh copy', async () => {
  const sw = worker({ cached: { '/': 'offline shell' }, stall: 1600 });
  const event = { request: { url: sw.origin + '/', method: 'GET', mode: 'navigate' } };
  const started = Date.now();
  sw.fire('fetch', event);
  assert.equal(await event.result, 'offline shell');
  assert.ok(Date.now() - started >= 900 && Date.now() - started < 1500);
  await Promise.all(sw.waits);
  assert.equal(await sw.store.get('/').text(), 'fresh ' + sw.origin + '/');
});

test('a quick network answer wins over the saved app', async () => {
  const sw = worker({ cached: { '/': 'offline shell' }, stall: 50 });
  const event = { request: { url: sw.origin + '/', method: 'GET', mode: 'navigate' } };
  sw.fire('fetch', event);
  assert.equal(await (await event.result).text(), 'fresh ' + sw.origin + '/');
});

test('install saves every screen once and activate drops files from older builds', async () => {
  const sw = worker({
    cached: { '/': new Response('<script src="/assets/Keep-1.js"></script>'), '/assets/Old-1.js': 'old', '/assets/Keep-1.js': 'kept', '/logo.png': 'logo' },
    assets: ['/assets/Keep-1.js', '/assets/New-2.js', '/assets/New-2.css'],
  });
  sw.fire('install');
  await Promise.all(sw.waits);
  assert.deepEqual(sw.fetched.sort(), ['/', '/assets/New-2.css', '/assets/New-2.js']);
  sw.fire('activate');
  await Promise.all(sw.waits);
  assert.deepEqual([...sw.store.keys()].sort(), ['/', '/__sw-asset-list.json', '/assets/Keep-1.js', '/assets/New-2.css', '/assets/New-2.js', '/logo.png']);
});

test('older files stay while the saved app page still needs them', async () => {
  const sw = worker({
    cached: { '/': new Response('<script type="module" src="/assets/index-old.js"></script>'), '/assets/index-old.js': 'old' },
    assets: ['/assets/index-new.js'],
  });
  sw.fire('activate');
  await Promise.all(sw.waits);
  assert.deepEqual([...sw.store.keys()].sort(), ['/', '/__sw-asset-list.json', '/assets/index-old.js']);
});

test('an update keeps the previous build so a tab still open on it keeps working', async () => {
  const list = new Response(JSON.stringify({ current: ['/assets/Prev-1.js'], previous: ['/assets/Older-0.js'] }));
  const sw = worker({
    cached: { '/': new Response('<script src="/assets/New-2.js"></script>'), '/__sw-asset-list.json': list,
      '/assets/Prev-1.js': 'prev', '/assets/Older-0.js': 'older', '/assets/New-2.js': 'new' },
    assets: ['/assets/New-2.js'],
  });
  sw.fire('activate');
  await Promise.all(sw.waits);
  assert.deepEqual([...sw.store.keys()].sort(), ['/', '/__sw-asset-list.json', '/assets/New-2.js', '/assets/Prev-1.js']);
  assert.deepEqual(await sw.store.get('/__sw-asset-list.json').json(), { current: ['/assets/New-2.js'], previous: ['/assets/Prev-1.js'] });
});

function fixture({ ready = true, next = '/assets/index-new.js', dialog = false, broken = false } = {}) {
  const win = new EventTarget();
  const doc = new EventTarget();
  const script = path => ({ getAttribute: () => path });
  doc.visibilityState = 'visible';
  doc.querySelector = selector => selector.startsWith('script') ? script('/assets/index-old.js') : dialog;
  const calls = [];
  const storage = new Map();
  Object.assign(win, {
    document: doc,
    navigator: { onLine: true },
    location: { reload: () => calls.push('reload') },
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    DOMParser: class {
      parseFromString() { return { querySelector: () => script(next) }; }
    },
    fetch: async path => {
      calls.push(path);
      return new Response('data', { headers: { 'content-type': path === '/' || broken ? 'text/html' : 'text/javascript' } });
    },
  });
  const stop = watchUpdates(() => ready, () => calls.push('notify'), win);
  const resume = () => doc.dispatchEvent(new Event('visibilitychange'));
  return { win, doc, calls, stop, resume, storage };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('one automatic update on a pristine dashboard, even with duplicate resume events', async () => {
  const { calls, resume } = fixture();
  resume();
  resume();
  await settle();
  resume();
  assert.deepEqual(calls, ['/', '/assets/index-new.js', 'reload']);
});

test('pending sync, an open dialog or interaction while checking protect the current screen', async () => {
  for (const options of [{ ready: false }, { dialog: true }, { event: 'input' }, { event: 'pointerdown' }]) {
    const { win, calls, resume } = fixture(options);
    resume();
    if (options.event) win.dispatchEvent(new Event(options.event));
    await settle();
    assert.deepEqual(calls, ['/', '/assets/index-new.js', 'notify']);
  }
});

test('offline or hidden screens do not fetch, and unmount cancels an in-flight check', async () => {
  const { doc, win, calls, resume, stop } = fixture();
  win.navigator.onLine = false;
  resume();
  win.navigator.onLine = true;
  doc.visibilityState = 'hidden';
  resume();
  assert.deepEqual(calls, []);
  doc.visibilityState = 'visible';
  resume();
  stop();
  await settle();
  assert.deepEqual(calls, ['/']);
});

test('unchanged, invalid, failed and previously attempted releases never force reloads', async () => {
  for (const options of [{ next: '/assets/index-old.js' }, { next: 'https://bad.invalid/app.js' }, { broken: true }, { repeat: true }]) {
    const { calls, resume, storage } = fixture(options);
    if (options.repeat) storage.set('crm_update_attempt', '/assets/index-new.js');
    resume();
    await settle();
    assert.equal(calls.includes('reload') || calls.includes('notify'), false);
  }
});
