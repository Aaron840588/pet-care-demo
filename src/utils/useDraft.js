import { syncedCreation, afterAcknowledgement, sameDraft, readSession, captureRevision, needsCreateCheck } from './draftCleanup';
import { useCallback, useEffect, useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { useData } from '../store/DataContext';

let database;
function openDrafts() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-local-drafts', 2);
      request.onupgradeneeded = event => {
        const store = event.oldVersion === 0
          ? request.result.createObjectStore('drafts', { keyPath: 'id' })
          : request.transaction.objectStore('drafts');
        store.createIndex('summary', ['scope', 'updated', 'id', 'label']);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        database = null;
        reject(request.error);
      };
    });
  }
  return database;
}

async function access(mode, work) {
  const db = await openDrafts();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', mode);
    const request = work(tx.objectStore('drafts'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

// A draft is device-local, scoped to the signed-in user. Each new form has its
// own ID so a dashboard shortcut cannot overwrite another client's work.
export function useDraft(kind, value, label, enabled = true, options = {}) {
  const debounceMs = Math.max(0, Number(options?.debounceMs) || 0);
  const { draftOwner } = useData();
  const scope = draftOwner + '/' + kind;
  const [id, setId] = useState(uuid);
  // A recovery copy gets a separate local key, but always retains the
  // submission identity used by create-once checks in the save handlers.
  const [source, setSource] = useState(null);
  const session = useRef({ key: id, expected: null });
  const [resumed, setResumed] = useState(false);
  const [saved, setSaved] = useState([]);
  const [status, setStatus] = useState('');
  const load = useCallback(async target => {
    try {
      const markShared = kind === 'request' || kind === 'errand' || kind === 'booking' || kind === 'invoice' || kind === 'ownPet' || kind === 'donation';
      const entry = await access(markShared ? 'readwrite' : 'readonly', store => {
        const request = store.get(target);
        if (markShared) request.onsuccess = () => {
          const row = request.result;
          if (row?.scope === scope && !row.shared) store.put({ ...row, shared: true });
        };
        return request;
      });
      if (entry?.scope === scope) return entry;
    } catch {
      // Keep the current form untouched.
    }
    setStatus('Draft unavailable. Reopen this section to refresh.');
    return null;
  }, [kind, scope]);

  const version = useRef(null);
  const requiresCheck = useCallback(async () => {
    const revision = version.current;
    if (resumed) return true;
    if (!revision) return false;
    try {
      const row = await access('readonly', store => store.get(id));
      return needsCreateCheck(row, scope, revision);
    } catch {
      // Never assume that a previously saved draft is unclaimed.
      return true;
    }
  }, [id, resumed, scope]);

  // Default saves start immediately because Android can terminate a hidden page
  // before a timer fires. Heavy editors may opt into debounceMs and flush on
  // hidden, pagehide, unmount, and save.
  const previous = useRef(value);
  const active = useRef(enabled);
  const generation = useRef(0);
  const stored = useRef(null);
  const labelRef = useRef(label);
  const debounceTimerRef = useRef(null);
  const pendingWriteRef = useRef(null);
  const clearPending = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingWriteRef.current = null;
  }, []);
  const flushPending = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const write = pendingWriteRef.current;
    pendingWriteRef.current = null;
    write?.();
  }, []);
  useEffect(() => { labelRef.current = label; }, [label]);
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    const onPageHide = () => flushPending();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      flushPending();
    };
  }, [flushPending]);
  useEffect(() => {
    let alive = true;
    // Read only the index so older report photos do not fill phone memory.
    const summaries = [];
    access('readonly', store => {
      const range = IDBKeyRange.bound([scope], [scope, []]);
      const cursor = store.index('summary').openKeyCursor(range, 'prev');
      cursor.onsuccess = () => {
        if (!cursor.result) return;
        const [, updated, id, label] = cursor.result.key;
        summaries.push({ id, updated, label });
        cursor.result.continue();
      };
      return cursor;
    }).then(() => {
      if (alive) setSaved(summaries);
    }).catch(() => setStatus('Draft storage unavailable on this device'));
    return () => { alive = false; };
  }, [scope]);

  useEffect(() => {
    const removed = event => setSaved(list => list.filter(item => !event.detail.includes(item.id)));
    window.addEventListener('drafts-synced', removed);
    return () => window.removeEventListener('drafts-synced', removed);
  }, []);

  useEffect(() => {
    const changed = Object.keys(value).some(key => value[key] !== previous.current[key]);
    previous.current = value;
    const wasActive = active.current;
    active.current = enabled;
    if (!enabled || !wasActive || !changed) {
      if (wasActive && !enabled) flushPending();
      return;
    }
    clearPending();
    const revision = ++generation.current;
    const entryId = id;
    const entrySource = source || id;
    const entry = { id: entryId, scope, label, value, updated: Date.now(), revision: uuid() };
    version.current = entry.revision;
    const editing = session.current;
    const persist = () => {
      let before, other;
      access('readwrite', store =>
        readSession(store, editing, row => {
          before = { ...editing };
          store.transaction.addEventListener('abort', () => {
            if (!before.conflict) delete editing.conflict;
            Object.assign(editing, before);
          });
          if (row ? !sameDraft(row, scope, editing.expected) : editing.expected != null) {
            if (row?.scope === scope) other = { id: row.id, label: row.label, updated: row.updated };
            editing.key = uuid();
            editing.conflict = true;
          }
          entry.id = editing.key;
          entry.source = entrySource;
          if (row?.shared || editing.conflict) entry.shared = true;
          if (editing.conflict) entry.label = 'Recovery copy · ' + label;
          entry.updated = Math.max(entry.updated, (Number(row?.updated) || 0) + 1);
          editing.expected = entry.revision;
          if (before.key !== entry.id) store.add(entry);
          else store.put(entry);
        })
      ).then(() => {
        if (editing === session.current && editing.key !== entryId) {
          setSource(entry.source);
          setId(editing.key);
          setResumed(true);
        }
        if (revision === generation.current) {
          stored.current = entry.revision;
          setStatus(editing.conflict ? 'Draft changed elsewhere. Your recovery copy is saved separately.' : 'Draft saved on this device');
        }
        const summaries = [{ id: entry.id, label: entry.label, updated: entry.updated }];
        if (other) summaries.push(other);
        setSaved(list => [...summaries, ...list.filter(row => !summaries.some(item => item.id === row.id))]);
      }).catch(() => {
        if (revision === generation.current) setStatus('Could not save draft. Check device storage.');
      });
    };
    if (debounceMs > 0) {
      pendingWriteRef.current = persist;
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const write = pendingWriteRef.current;
        pendingWriteRef.current = null;
        write?.();
      }, debounceMs);
    } else {
      persist();
    }
  });

  const discard = useCallback(async entry => {
    try {
      let changed = false;
      await access('readwrite', store => {
        const request = store.get(entry.id);
        request.onsuccess = () => {
          const row = request.result;
          if (!row) return;
          if (row.scope !== scope || row.updated !== entry.updated || row.label !== entry.label) changed = true;
          else store.delete(entry.id);
        };
        return request;
      });
      if (changed) return setStatus('Draft changed. Reopen this section to review it.');
      setSaved(list => list.filter(row => row.id !== entry.id));
      if (session.current.key === entry.id) setStatus('');
    } catch {
      setStatus('Could not clear the local draft');
    }
  }, [scope]);

  const begin = useCallback((entry, saveInitial = false) => {
    clearPending();
    version.current = entry?.revision ?? entry?.updated ?? null;
    stored.current = version.current;
    generation.current++;
    active.current = saveInitial;
    const nextId = entry?.id || uuid();
    session.current = { key: nextId, expected: version.current, conflict: !!entry?.source && entry.source !== nextId };
    setSource(entry?.source || null);
    setId(nextId);
    setResumed(!!entry);
    setStatus(entry ? 'Draft resumed' : '');
  }, [clearPending]);

  // Capture before awaiting Firestore. A later edit, switch or resume belongs
  // to a different revision, even if the visible form still has the same ID.
  const startSave = useCallback(() => {
    const submitted = generation.current;
    const editing = session.current;
    const expected = version.current;
    const clean = (pendingWrite, revision) => {
      if (pendingWrite && revision) {
        access('readwrite', store => readSession(store, editing, row => {
          if (sameDraft(row, scope, revision)) store.put({ ...row, queuedRevision: revision });
        })).catch(() => {}); // If marking fails, keep the recovery copy.
      }
      afterAcknowledgement(pendingWrite, async () => {
        const { key, row } = await access('readwrite', store =>
          readSession(store, editing, (current, localId) => {
            if (sameDraft(current, scope, revision)) store.delete(localId);
          })
        );
        if (row && !sameDraft(row, scope, revision)) {
          setStatus('Another copy changed. The newer draft was kept.');
          return;
        }
        setSaved(list => list.filter(item => item.id !== key));
      }).catch(() => setStatus('Could not clear the local draft'));
    };
    return pendingWrite => {
      flushPending();
      if (generation.current !== submitted) {
        // Only rotate if the sitter is still editing the same draft; if they switched to
        // another draft while saving, do not duplicate the newly resumed draft.
        if (session.current === editing) {
          // Rotate to a fresh draft ID so later edits can be saved without
          // colliding with (or being blocked by) the document just submitted.
          const laterRevision = version.current;
          const nextId = uuid();
          const nextRev = uuid();
          const currentLabel = labelRef.current;
          const entry = { id: nextId, scope, label: currentLabel, value: previous.current, updated: Date.now(), revision: nextRev };
          const rotatedGen = ++generation.current;
          version.current = nextRev;
          stored.current = null;
          session.current = { key: nextId, expected: nextRev };
          setSource(null);
          setId(nextId);
          setResumed(false);
          access('readwrite', store => store.add(entry)).then(() => {
            clean(pendingWrite, laterRevision);
            if (rotatedGen === generation.current) {
              stored.current = nextRev;
              setStatus('Draft saved on this device');
            }
            setSaved(list => [{ id: nextId, label: currentLabel, updated: entry.updated }, ...list.filter(item => item.id !== nextId)]);
          }).catch(() => {
            if (rotatedGen === generation.current) setStatus('Could not save draft. Check device storage.');
          });
        } else {
          clean(pendingWrite, expected);
        }
        return false;
      }
      begin();
      clean(pendingWrite, expected);
      return true;
    };
  }, [begin, flushPending, scope]);

  const complete = useCallback(() => startSave()(), [startSave]);

  const capture = useCallback(batch => captureRevision(generation, batch), []);
  const safeToLeave = () => !pendingWriteRef.current && stored.current === version.current;
  const revision = useCallback(() => version.current, []);
  return { id: source || id, localId:id, revision, resumed, requiresCheck, capture, safeToLeave, begin, complete, startSave, discard, load, status, entries: saved.filter(row => !enabled || row.id !== id) };
}

export async function localDrafts(owner) {
  const rows = [];
  const prefix = owner + '/';
  await access('readonly', store => {
    const range = IDBKeyRange.bound([prefix], [prefix + '\uffff']);
    const cursor = store.index('summary').openKeyCursor(range);
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      const [scope, updated, id, label] = cursor.result.key;
      const kind = scope.slice(prefix.length);
      if (scope.startsWith(prefix) && !kind.includes('/')) rows.push({ kind, id, updated, label });
      cursor.result.continue();
    };
    return cursor;
  });
  return rows.sort((a,b) => b.updated - a.updated);
}

const collections = { booking:'bookings', invoice:'invoices', errand:'errands', ownPet:'ownPets', donation:'donations' };

// Read the index once at startup. Only open the extra pet feed when there is
// an unfinished pet or donation to check. Never scan report photos.
export function useQueuedDrafts() {
  const { draftOwner, feeds, openTab, isDemo, bookings, invoices, errands, ownPets, donations } = useData();
  const [pending, setPending] = useState([]);
  const open = useRef(openTab);
  useEffect(() => { open.current = openTab; }, [openTab]);
  useEffect(() => {
    if (isDemo) return;
    let active = true;
    localDrafts(draftOwner).then(rows => {
      if (!active) return;
      const possible = rows.filter(row => Object.hasOwn(collections, row.kind));
      if (possible.some(row => ['ownPet','donation'].includes(row.kind))) open.current('own-pets');
      setPending(possible);
    }).catch(() => {});
    return () => { active = false; };
  }, [draftOwner, isDemo]);
  useEffect(() => {
    if (!pending.length || isDemo) return;
    const records = { bookings, invoices, errands, ownPets, donations };
    const ids = new Map();
    const removed = [];
    const ready = pending.filter(({kind}) => {
      const key = collections[kind];
      const state = feeds[key] || (key === 'errands' && feeds.pendingErrands);
      if (state !== 'live') return false;
      if (!ids.has(key)) ids.set(key, new Set(records[key].map(r => r.sourceDraftId)));
      return true;
    });
    if (!ready.length) return;
    access('readwrite', store => {
      for (const {kind, id} of ready) {
        const request = store.get(id);
        request.onsuccess = () => {
          if (syncedCreation(request.result, draftOwner + '/' + kind, 'live', ids.get(collections[kind]))) {
            store.delete(id);
            removed.push(id);
          }
        };
      }
      return {};
    }).then(() => {
      setPending(list => list.filter(item => !ready.includes(item)));
      if (removed.length) window.dispatchEvent(new CustomEvent('drafts-synced', { detail: removed }));
    }).catch(() => {}); // Storage unavailable: leave every draft in place.
  }, [pending, isDemo, draftOwner, feeds, bookings, invoices, errands, ownPets, donations]);
}
