// Cleanup runs only after a server acknowledgement. A rejected or interrupted
// queue keeps its recovery copy, even after the editor has been closed.
export async function afterAcknowledgement(pendingWrite, cleanup) {
  if (pendingWrite) {
    try { await pendingWrite; }
    catch { return false; }
  }
  await cleanup();
  return true;
}

export function sameDraft(row, scope, expected) {
  return !!row && row.scope === scope && (row.revision ?? row.updated) === expected;
}

// IndexedDB starts a queued transaction later than store.get() is called.
// An earlier writer may have moved this session onto a recovery key meanwhile.
// Re-read the current key inside the same transaction, including for cleanup.
export function readSession(store, session, accept) {
  const result = {};
  function read() {
    const key = session.key;
    const request = store.get(key);
    request.onsuccess = () => {
      if (key !== session.key) return read();
      result.result = { key, row: request.result };
      accept(request.result, key);
    };
  }
  read();
  return result;
}

// A delayed image export belongs only to the form revision it captured.
export function captureRevision(generation, batch) {
  const revision = generation.current;
  const photos = batch.current;
  return () => revision === generation.current && photos === batch.current;
}

// The editor that originally created a draft can still be open when a
// second tab resumes it. Both must use create-once after that point.
export function needsCreateCheck(row, scope, revision) {
  return !!row?.shared || !sameDraft(row, scope, revision);
}

// A source ID alone also matches a later edit, recovery copy or second tab.
// Only the submitted revision of a new record is disposable after a restart.
export function syncedCreation(row, scope, state, confirmed) {
  return state === 'live' && !!row?.queuedRevision && sameDraft(row, scope, row.queuedRevision)
    && !row.shared && (!row.source || row.source === row.id) && confirmed.has(row.id)
    && !!row.value && !row.value.editingId && !row.value.editingPetId && !row.value.editingDonationId;
}
