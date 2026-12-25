// Firestore resolves a write only after the server confirms it. With offline
// persistence the change is already saved on the phone and will sync later, so
// a form must not sit on "Saving…" forever. settleWrite waits a short while
// for the server; if the phone is offline or the server is slow it reports
// 'queued' instead. A rejection that arrives in time is still thrown.
export async function settleWrite(write, { wait = 4000, isOnline = () => globalThis.navigator?.onLine !== false, onLateError } = {}) {
  const promise = Promise.resolve(write);
  let timer;
  let outcome = null;
  const late = new Promise(resolve => {
    timer = setTimeout(() => resolve('queued'), isOnline() ? wait : 0);
  });
  try {
    outcome = await Promise.race([promise.then(() => 'synced'), late]);
    return outcome;
  } finally {
    clearTimeout(timer);
    // Keep late failures visible in the console and notify caller only if queued already won.
    promise.catch(error => {
      console.error('Queued write failed later', error);
      if (outcome === 'queued' && typeof onLateError === 'function') onLateError(error);
    });
  }
}

export const QUEUED_MESSAGE = 'Saved on this phone. It will sync when the connection is back.';
