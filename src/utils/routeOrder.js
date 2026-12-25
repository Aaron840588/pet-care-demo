import { areaOf } from './dailyReview.js';

// The sitter's saved driving order is a list of area keys kept on this device only.
// It never touches Firestore, so client records and backups are unchanged.
const MAX_AREAS = 200;
export const MAP_STOPS = 4; // Google Maps mobile links accept 3 waypoints + 1 destination.

export function areaKey(name) {
  return String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

const orderKey = owner => 'pc-route-areas-' + owner;
const modeKey = owner => 'pc-route-mode-' + owner;

export function loadAreaOrder(owner) {
  try {
    const saved = JSON.parse(localStorage.getItem(orderKey(owner)) || '[]');
    if (!Array.isArray(saved)) return [];
    return [...new Set(saved.filter(k => typeof k === 'string').map(areaKey).filter(Boolean))].slice(0, MAX_AREAS);
  } catch { return []; }
}

export function saveAreaOrder(owner, order) {
  try { localStorage.setItem(orderKey(owner), JSON.stringify(order.slice(0, MAX_AREAS))); return true; }
  catch { return false; }
}

export function loadRouteMode(owner) {
  try { return localStorage.getItem(modeKey(owner)) === 'area'; } catch { return false; }
}

export function saveRouteMode(owner, byArea) {
  try { localStorage.setItem(modeKey(owner), byArea ? 'area' : 'name'); } catch { /* Storage can be disabled. */ }
}

// Areas in the saved order come first; new areas follow alphabetically.
// Rows inside one area keep their incoming (name) order.
export function routeRows(rows, order) {
  const rank = new Map(order.map((key, i) => [key, i]));
  const groups = new Map();
  for (const row of rows) {
    const name = areaOf(row.client);
    const key = areaKey(name);
    if (!groups.has(key)) groups.set(key, { key, name, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].sort((a, b) => {
    const ra = rank.has(a.key) ? rank.get(a.key) : Infinity;
    const rb = rank.has(b.key) ? rank.get(b.key) : Infinity;
    return ra !== rb ? ra - rb : a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });
}

// Swap one of today's areas with its neighbour in today's list, and keep the
// relative order of saved areas that are not on today's list.
export function moveArea(order, todayKeys, key, step) {
  const from = todayKeys.indexOf(key);
  const to = from + step;
  if (from < 0 || to < 0 || to >= todayKeys.length) return order;
  const full = [...order, ...todayKeys.filter(k => !order.includes(k))];
  const a = full.indexOf(key), b = full.indexOf(todayKeys[to]);
  [full[a], full[b]] = [full[b], full[a]];
  if (full.length <= MAX_AREAS) return full;
  const keep = new Set(todayKeys);
  for (let i = full.length - 1; i >= 0 && full.length > MAX_AREAS; i--) {
    if (!keep.has(full[i])) full.splice(i, 1);
  }
  return full.slice(0, MAX_AREAS);
}

// Opens Google Maps directions from the sitter's current location through the next
// stops that still have visits left, in their saved order. No API key is used.
export function routeLink(groups) {
  const seen = new Set(), stops = [], missing = new Set();
  for (const row of groups.flatMap(group => group.rows)) {
    const done = !row.uncertain && row.checks.every(check => check.checked);
    if (done) continue;
    const address = String(row.client?.address || '').trim();
    if (!address) {
      missing.add(row.booking?.clientId ? 'client/' + row.booking.clientId : 'booking/' + (row.booking?.id ?? row.name));
      continue;
    }
    if (seen.has(address.toLowerCase())) continue;
    seen.add(address.toLowerCase());
    stops.push(address);
  }
  const next = stops.slice(0, MAP_STOPS);
  if (!next.length) return { url: '', count: 0, total: 0, missing: missing.size };
  const params = new URLSearchParams({ api: '1', destination: next.at(-1) });
  if (next.length > 1) params.set('waypoints', next.slice(0, -1).join('|'));
  return { url: 'https://www.google.com/maps/dir/?' + params, count: next.length, total: stops.length, missing: missing.size };
}
