// The app keeps drafts, ticks and choices on the device. The public demo starts
// clean on every load, so it removes its own. Only looks and read notes stay.
const KEEP = ['pc-motion', 'pc-whats-new'];
const MINE = /^(\["pc-|pc[-_]|crm_)/;

function clearDrafts() {
  return new Promise(resolve => {
    try {
      const request = indexedDB.deleteDatabase('pc-local-drafts');
      // Another open tab can hold the drafts. The demo then starts with them.
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    } catch { resolve(); }
  });
}

export async function forgetSample() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (MINE.test(key) && !KEEP.includes(key)) localStorage.removeItem(key);
    }
  } catch { /* Storage can be turned off. Nothing was kept then. */ }
  await clearDrafts();
}
