// Pure history stack and serialized unwind queue for Android Back handling.
// Separated from the React hook so nested unmount/race scenarios are unit-tested.
export function createBackStack(win = globalThis.window) {
  const stack = [];
  const pendingPops = new Set();
  let drainPromise = null;
  let popping = false;
  let listening = false;

  const popOne = () => new Promise(resolve => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      win.removeEventListener('popstate', done);
      clearTimeout(fallback);
      popping = false;
      resolve();
    };
    const fallback = setTimeout(done, 400);
    popping = true;
    win.addEventListener('popstate', done);
    win.history.back();
  });

  const scheduleDrain = () => {
    if (drainPromise) return drainPromise;
    drainPromise = Promise.resolve().then(async () => {
      try {
        while (pendingPops.size > 0) {
          const current = win.history.state?.appSheet;
          if (pendingPops.has(current)) {
            pendingPops.delete(current);
            await popOne();
          } else {
            break;
          }
        }
      } finally {
        if (stack.length === 0 && !pendingPops.has(win.history.state?.appSheet)) {
          pendingPops.clear();
        }
        drainPromise = null;
      }
    });
    return drainPromise;
  };

  const onPop = () => {
    if (popping) return; // our own popOne step, not a Back press
    const top = stack[stack.length - 1];
    if (!top || !top.pushed || win.history.state?.appSheet === top.token) return;
    top.pushed = false;
    top.back();
    if (!top.pushed && pendingPops.has(win.history.state?.appSheet)) {
      scheduleDrain();
    }
  };

  // Android can close the page while a sheet is open and bring its history back
  // later. Those steps belong to no sheet: drop them, or Back seems to do nothing.
  if (win.history.state?.appSheet) {
    drainPromise = (async () => {
      let last;
      while (win.history.state?.appSheet && win.history.state.appSheet !== last) {
        last = win.history.state.appSheet;
        await popOne();
      }
      drainPromise = null;
    })();
  }

  const register = (getClose) => {
    const entry = { token: Math.random().toString(36), pushed: false, active: true };
    entry.back = () => {
      if (getClose() === false && entry.active) {
        win.history.pushState({ ...win.history.state, appSheet: entry.token }, '');
        entry.pushed = true;
      }
    };
    if (!listening) {
      win.addEventListener('popstate', onPop);
      listening = true;
    }
    queueMicrotask(async () => {
      while (drainPromise) await drainPromise;
      if (!entry.active) return;
      win.history.pushState({ ...win.history.state, appSheet: entry.token }, '');
      entry.pushed = true;
      stack.push(entry);
    });
    return () => {
      entry.active = false;
      const at = stack.indexOf(entry);
      if (at >= 0) stack.splice(at, 1);
      if (!entry.pushed) return;
      pendingPops.add(entry.token);
      scheduleDrain();
    };
  };

  return {
    register,
    _stack: stack,
    _pending: pendingPops,
    _drain: () => drainPromise,
  };
}
