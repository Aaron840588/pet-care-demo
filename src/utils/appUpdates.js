// Vite fingerprints the entry module, including the names of lazy chunks.
function entry(doc) {
  const path = doc.querySelector('script[type="module"][src]')?.getAttribute('src');
  return /^\/assets\/index-[\w-]+\.js$/.test(path) ? path : null;
}

export function watchUpdates(isReady, notify, win = window) {
  const doc = win.document;
  const current = entry(doc);
  if (!current) return;
  const controller = new AbortController();
  const { signal } = controller;
  let busy = false;
  let interacted = false;
  // A closed form can still have a pending draft, upload, undo or transaction.
  // Never clear this latch just because an input lost focus or a sheet closed.
  const protect = () => { interacted = true; };
  for (const name of ['pointerdown', 'keydown', 'click', 'input', 'change', 'submit', 'drop']) {
    win.addEventListener(name, protect, { capture: true, signal });
  }

  const active = () => !signal.aborted && doc.visibilityState === 'visible' && win.navigator.onLine;
  async function check() {
    if (busy || !active()) return;
    busy = true;
    try {
      const page = await win.fetch('/', { cache: 'no-store', signal, redirect: 'error' });
      if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) return;
      const next = entry(new win.DOMParser().parseFromString(await page.text(), 'text/html'));
      if (!next || next === current || !active()) return;
      // Confirm that the new bundle is available before leaving a working page.
      const js = await win.fetch(next, { signal, redirect: 'error' });
      if (!js.ok || !js.headers.get('content-type')?.includes('javascript')) return;
      if (!(await js.arrayBuffer()).byteLength || !active()) return;
      if (interacted || !isReady() || doc.querySelector('dialog[open], [role="dialog"], [aria-busy="true"], input:focus, textarea:focus, select:focus, [contenteditable="true"]')) {
        notify();
        controller.abort();
        return;
      }
      // Prevent a stale proxy or a failed navigation from causing a reload loop.
      const key = 'crm_update_attempt';
      if (win.sessionStorage.getItem(key) === next) return;
      win.sessionStorage.setItem(key, next);
      controller.abort();
      win.location.reload();
    } catch {
      // Stay on the working screen when disconnected or storage is unavailable.
    } finally {
      busy = false;
    }
  }
  doc.addEventListener('visibilitychange', check, { signal });
  win.addEventListener('online', check, { signal });
  win.addEventListener('pageshow', event => { if (event.persisted) check(); }, { signal });
  return () => controller.abort();
}
