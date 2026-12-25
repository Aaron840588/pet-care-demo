import { useEffect, useState } from 'react';

// When a payment reminder was last copied or shared, by invoice ID. A note on this
// phone only: it never changes the invoice.
const name = owner => JSON.stringify(['pc-reminded', owner]);
const CHANGED = 'pc-reminded';
const KEEP = 300;

export function loadReminded(owner, storage = localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(name(owner)));
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}

export function saveReminded(owner, id, date, storage = localStorage) {
  const { [id]: _old, ...rest } = loadReminded(owner, storage);
  const next = Object.fromEntries([...Object.entries(rest), [id, date]].slice(-KEEP));
  try { storage.setItem(name(owner), JSON.stringify(next)); } catch { return false; }
  return true;
}

export function markReminded(owner, id, date) {
  if (saveReminded(owner, id, date)) window.dispatchEvent(new Event(CHANGED));
}

export function useReminded(owner) {
  const [state, setState] = useState(() => ({ owner, rows: loadReminded(owner) }));
  if (state.owner !== owner) setState({ owner, rows: loadReminded(owner) });
  useEffect(() => {
    const update = () => setState({ owner, rows: loadReminded(owner) });
    window.addEventListener(CHANGED, update);
    return () => window.removeEventListener(CHANGED, update);
  }, [owner]);
  return state.rows;
}
