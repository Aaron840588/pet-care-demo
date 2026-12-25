// The dashboard needs every invoice for unpaid balances and every booking
// for its calendar (including older records without a status or timestamp).
const startup = ['clients', 'bookings', 'invoices', 'reminders', 'pendingErrands'];

export function requiredFeeds(tab) {
  if (tab === 'pet-care') return ['ownPets'];
  if (tab === 'own-pets') return ['ownPets', 'donations'];
  if (tab === 'invoices' || tab === 'errands' || tab === 'records') return ['errands'];
  return [];
}

// Keep a single listener per query until sign-out. A full errands snapshot
// supersedes the dashboard query only once it is ready.
export function createLiveReads(subscribe, onRows, onStatus) {
  const feeds = new Map();

  function stop(name) {
    const feed = feeds.get(name);
    feeds.delete(name);
    feed?.unsubscribe?.();
  }

  function start(name, retainRows = false) {
    if (feeds.has(name)) return;
    const feed = { state: retainRows ? 'retrying' : 'pending' };
    feeds.set(name, feed);
    const key = name === 'pendingErrands' ? 'errands' : name;
    feed.unsubscribe = subscribe(name, snapshot => {
      if (feeds.get(name) !== feed) return;
      if (name === 'errands') stop('pendingErrands');
      if (['pending', 'retrying'].includes(feed.state) || snapshot.docChanges().length) {
        onRows(key, snapshot);
      }
      const { fromCache, hasPendingWrites } = snapshot.metadata;
      feed.state = hasPendingWrites ? 'saving' : fromCache ? 'cached' : 'live';
      publish();
    }, () => {
      if (feeds.get(name) !== feed) return;
      feed.state = feed.state === 'pending' ? 'error' : 'stale';
      publish();
    });
  }

  function publish() {
    onStatus(Object.fromEntries([...feeds].map(([name, feed]) => [name, feed.state])));
  }

  function retry(names = [...feeds.keys()]) {
    const failed = names.filter(name => !feeds.has(name) || ['error', 'stale'].includes(feeds.get(name).state));
    if (!failed.length) return;
    for (const name of failed) {
      const retainRows = feeds.get(name)?.state === 'stale';
      stop(name);
      start(name, retainRows);
    }
    publish();
  }

  startup.forEach(start);
  return {
    retry,
    open(tab) {
      retry(requiredFeeds(tab));
    },
    close() {
      for (const name of feeds.keys()) stop(name);
    },
  };
}

export function dashboardReady(status) {
  return startup.every(name => {
    const state = name === 'pendingErrands' ? status.errands || status.pendingErrands : status[name];
    return state && state !== 'pending';
  });
}

// 'saving' means the listener is current and only the sitter's own changes are still
// uploading, so the records on screen are complete. 'cached', 'stale' and
// 'error' feeds may be missing changes from the server. A pending write made
// while disconnected can still report 'saving', so any feed that is known to be
// behind marks every feed as not current.
const BEHIND = ['cached', 'stale', 'error'];
export function feedsCurrent(status, names) {
  if (Object.values(status).some(state => BEHIND.includes(state))) return false;
  return names.every(name => status[name] === 'live' || status[name] === 'saving');
}

const NAMES = { ownPets: 'own pets', pendingErrands: 'errands' };

// The one message about the connection: a short line at the top, and a banner when
// it lasts. `banner` is empty when there is nothing they need to know.
export function syncMessage({ status, online, feeds }) {
  const states = Object.values(feeds);
  const failed = states.some(state => state === 'error' || state === 'stale');
  if (failed) return { failed, line: 'Sync interrupted', banner: 'Some records may be missing or out of date.' };
  const saving = Object.keys(feeds).filter(name => feeds[name] === 'saving').map(name => NAMES[name] || name).join(', ');
  const signal = online ? 'Slow signal' : 'No signal';
  if (status === 'offline') return { failed, line: saving ? 'Saved here, waiting to sync'
    : !dashboardReady(feeds) ? 'Still loading your records…' : online ? 'Showing saved records · updating…' : 'No signal · showing saved records',
    banner: saving ? `${signal}. Your changes are saved here and sync by themselves.`
      : dashboardReady(feeds) ? `${signal}. Showing saved records. Newer changes may be missing.`
      : `${signal}. Some records are not loaded yet.` };
  if (status === 'connecting') return { failed, line: dashboardReady(feeds) ? 'Connecting…' : 'Still loading your records…', banner: '' };
  return { failed, line: saving ? 'Waiting to sync ' + saving : 'Synced', banner: '' };
}
