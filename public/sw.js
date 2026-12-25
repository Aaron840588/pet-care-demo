/* public/sw.js — Pet Sitting CRM Service Worker */
const CACHE_NAME = 'pet-care-demo-v1';
// Filled in at build time (vite.config.js) with every file in /assets/, so
// screens that were never opened still work offline. Each build changes this
// line, which is also what makes the browser install the new worker.
const BUILD_ASSETS = [/*__BUILD_ASSETS__*/];
// How long a launch waits for the network before showing the saved app.
const NAVIGATION_TIMEOUT = 1000;
const APP_SHELL = [
  ...(BUILD_ASSETS.length ? [] : ['/']),
  '/manifest.json',
  '/pwa-icon-192.png',
  '/pwa-icon-512.png',
  '/maskable-icon-512.png',
  '/invoice-bg.webp',
  '/logo-small.png',
];

// Fingerprinted files never change, so keep the ones already saved and only
// download what is new. Leave the previous worker active on a partial download.
async function precacheAssets(cache) {
  await Promise.all(BUILD_ASSETS.map(async (path) => {
    if (await cache.match(path)) return;
    const response = await fetch(path);
    // A host that answers a missing file with the app page must not be saved as code.
    if (response.ok && !response.redirected && !response.headers.get('content-type')?.includes('text/html')) {
      await cache.put(path, response);
    } else {
      throw new Error("Incomplete app download");
    }
  }));
}

const cacheShell = (cache) => cache.addAll(APP_SHELL).catch(() =>
  Promise.allSettled(APP_SHELL.map((path) => cache.addAll([path])))
);

// Only the installing worker can publish a built page. A navigation can
// already see the next release while this worker still knows the old files.
async function matchesBuild(page) {
  const paths = (await page.text()).match(/\/assets\/[^"'\s)]+/g) || [];
  return paths.some(path => path.endsWith('.js')) && paths.every(path => BUILD_ASSETS.includes(path));
}

async function installApp() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all([cacheShell(cache), precacheAssets(cache)]);
  if (BUILD_ASSETS.length) {
    const page = await fetch('/', { cache: 'no-cache', redirect: 'error' });
    if (!page.ok || !page.headers.get('content-type')?.includes('text/html') || !await matchesBuild(page.clone())) {
      throw new Error('Page does not match downloaded files');
    }
    await cache.put('/', page);
  }
  await self.skipWaiting();
}

self.addEventListener('install', (event) => {
  event.waitUntil(installApp());
});

// Remove files from earlier builds so the cache does not grow with every update.
// The previous build's files are kept too, so a page that is still open from
// the last version can lazy-load its screens; anything older is removed.
const ASSET_LIST_KEY = '/__sw-asset-list.json';
async function pruneAssets() {
  if (!BUILD_ASSETS.length) return;
  const cache = await caches.open(CACHE_NAME);
  const saved = await cache.match(ASSET_LIST_KEY);
  const previous = saved ? await saved.json().catch(() => ({})) : {};
  const prevList = Array.isArray(previous.current) && previous.current.join() !== BUILD_ASSETS.join()
    ? previous.current : (Array.isArray(previous.previous) ? previous.previous : []);
  await cache.put(ASSET_LIST_KEY, new Response(JSON.stringify({ current: BUILD_ASSETS, previous: prevList }),
    { headers: { 'content-type': 'application/json' } }));
  const keep = new Set([...BUILD_ASSETS, ...prevList]);
  // If the saved app page is still from an older build (its download failed),
  // keep that build's files so the app still opens offline.
  const shell = await cache.match('/');
  const used = shell ? (await shell.text()).match(/\/assets\/[^"'\s)]+/g) || [] : [];
  if (used.some((path) => !keep.has(path))) return;
  const requests = await cache.keys();
  await Promise.all(requests.map((request) => {
    const { pathname } = new URL(request.url);
    return pathname.startsWith('/assets/') && !keep.has(pathname) ? cache.delete(request) : undefined;
  }));
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => pruneAssets())
      .catch(() => undefined)
      .then(() => self.clients.claim())
  );
});

// A precache fetch and a module request can differ in their Origin header.
// Only the exact public files in this build can reuse an Origin-only variant.
async function matchAsset(request, url) {
  const cached = await caches.match(request);
  if (cached || url.search || !BUILD_ASSETS.includes(url.pathname)) return cached;
  const variant = await caches.match(request, { cacheName: CACHE_NAME, ignoreVary: true });
  return variant?.headers.get('vary')?.trim().toLowerCase() === 'origin' ? variant : undefined;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // A version probe must never read or replace the offline shell.
  if (request.cache === 'no-store') return;

  if (request.mode === 'navigate') {
    // Network first, but don't leave a blank screen on weak data: after a
    // second show the saved app. A newer build waits for its own worker.
    const network = fetch(request, { cache: 'no-cache' })
      .then((response) => {
        if (!response.ok || response.redirected || !response.headers.get('content-type')?.includes('text/html')) return response;
        if (BUILD_ASSETS.length) {
          return matchesBuild(response.clone()).then(async matches =>
            matches ? response : (await caches.match('/')) || response);
        }
        const copy = response.clone();
        return caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => undefined).then(() => response);
      });
    event.waitUntil(network.catch(() => undefined));
    const fallback = () => caches.match('/');
    event.respondWith(new Promise((resolve) => {
      let done = false;
      const finish = (response) => { if (!done && response) { done = true; resolve(response); } };
      const timer = setTimeout(() => fallback().then(finish, () => undefined), NAVIGATION_TIMEOUT);
      network
        .then((response) => {
          if (response.status >= 500) return fallback().then((cached) => cached || response);
          return response;
        })
        .catch(() => fallback().then((cached) => cached || Response.error()))
        .then((response) => { clearTimeout(timer); finish(response); });
    }));
    return;
  }

  // Fingerprinted build files never change: serve them from the cache without
  // downloading them again in the background (saves mobile data).
  const hashed = url.pathname.startsWith('/assets/');
  let resolveBackground;
  const background = new Promise((resolve) => { resolveBackground = resolve; });
  event.waitUntil(background);
  event.respondWith(
    matchAsset(request, url).then((cached) => {
      if (cached && hashed) {
        resolveBackground();
        return cached;
      }
      const fetched = fetch(request)
        .then((response) => {
          // Never save the app page under a non-navigation asset's name or cache redirects.
          const html = response.headers.get('content-type')?.includes('text/html');
          if (response.ok && !response.redirected && !html) {
            const copy = response.clone();
            return caches.open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined)
              .then(() => response);
          }
          return response;
        })
        .catch(() => cached || (typeof Response !== 'undefined' && Response.error ? Response.error() : undefined));
      fetched.then(resolveBackground, resolveBackground);
      return cached || fetched;
    }).catch((err) => {
      resolveBackground();
      throw err;
    })
  );
});

/* ── Push notification handler ─────────────────────────────── */
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || '🐾 Pet Care Demo';
  const options = {
    body:    data.body  || 'You have a visit today!',
    icon:    data.icon  || '/pwa-icon-192.png',
    badge:   '/pwa-icon-192.png',
    tag:     data.tag   || 'petsitting-reminder',
    renotify: true,
    data:    { url: data.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

/* ── Notification click — open/focus app ───────────────────── */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(event.notification.data?.url || '/');
      }
    })
  );
});

/* ── Message from app — show a local notification ──────────── */
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SHOW_NOTIFICATION') {
    const { title, body, tag } = event.data;
    self.registration.showNotification(title || '🐾 Pet Care Demo', {
      body:  body  || 'Reminder: you have a visit today!',
      icon:  '/pwa-icon-192.png',
      badge: '/pwa-icon-192.png',
      tag:   tag   || 'petsitting-local',
      renotify: true,
    });
  }
});
