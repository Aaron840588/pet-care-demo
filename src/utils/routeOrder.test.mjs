import test from 'node:test';
import assert from 'node:assert/strict';
import { areaKey, loadAreaOrder, loadRouteMode, moveArea, routeLink, routeRows, saveAreaOrder, saveRouteMode, MAP_STOPS } from './routeOrder.js';

const row = (name, area, address, checks = [false], extra = {}) => ({
  name, booking: { id: 'b-' + name, clientId: 'c-' + name },
  client: { name, area, address }, checks: checks.map(checked => ({ checked })), uncertain: false, ...extra,
});
const rows = [row('Ana', 'Lakeview', 'Lot 1, Lakeview'), row('Ben', 'maple  hill', 'Blk 2, Maple Hill'),
  row('Cy', 'Maple Hill', 'Blk 3, Maple Hill'), row('Di', '', ''), row('Eve', 'Meadowside', 'Purok 4, Meadowside')];

test('without a saved order, areas sort alphabetically and same-name areas merge', () => {
  const groups = routeRows(rows, []);
  assert.deepEqual(groups.map(g => g.key), ['lakeview', 'maple hill', 'meadowside', 'no area']);
  assert.deepEqual(groups[1].rows.map(r => r.name), ['Ben', 'Cy']);
  assert.equal(groups[1].name, 'maple  hill'.trim());
});

test('saved areas come first in the sitter order, new areas follow alphabetically', () => {
  const groups = routeRows(rows, ['meadowside', 'faraway', 'maple hill']);
  assert.deepEqual(groups.map(g => g.key), ['meadowside', 'maple hill', 'lakeview', 'no area']);
});

test('moving an area swaps it with its neighbour on today and keeps other saved areas', () => {
  const today = ['meadowside', 'maple hill', 'lakeview'];
  const saved = ['meadowside', 'faraway', 'maple hill'];
  const moved = moveArea(saved, today, 'lakeview', -1);
  assert.deepEqual(moved, ['meadowside', 'faraway', 'lakeview', 'maple hill']);
  assert.deepEqual(routeRows(rows, moved).map(g => g.key), ['meadowside', 'lakeview', 'maple hill', 'no area']);
  assert.equal(moveArea(saved, today, 'meadowside', -1), saved, 'first area cannot move earlier');
  assert.equal(moveArea(saved, today, 'lakeview', 1), saved, 'last area cannot move later');
  assert.equal(moveArea(saved, today, 'missing', 1), saved);
  assert.deepEqual(moveArea([], ['a', 'b', 'c'], 'a', 1), ['b', 'a', 'c']);
});

test('every move keeps each area exactly once', () => {
  let order = [];
  const today = ['a', 'b', 'c', 'd'];
  for (const [key, step] of [['d', -1], ['d', -1], ['a', 1], ['c', -1], ['b', 1]]) {
    const current = routeRows(today.map(k => row(k, k, k)), order).map(g => g.key);
    order = moveArea(order, current, key, step);
    assert.equal(new Set(order).size, order.length);
    assert.deepEqual([...order].sort(), today);
  }
});

test('Maps link starts from current location and lists only unfinished stops in order', () => {
  const done = row('Zed', 'Lakeview', 'Lot 9, Lakeview', [true]);
  const custom = row('Unsure', 'Lakeview', 'Lot 8, Lakeview', [], { uncertain: true });
  const link = routeLink(routeRows([...rows, done, custom], ['meadowside', 'lakeview']));
  const url = new URL(link.url);
  assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/dir/');
  assert.equal(url.searchParams.get('origin'), null);
  assert.equal(url.searchParams.get('api'), '1');
  assert.deepEqual(url.searchParams.get('waypoints').split('|'), ['Purok 4, Meadowside', 'Lot 1, Lakeview', 'Lot 8, Lakeview']);
  assert.equal(url.searchParams.get('destination'), 'Blk 2, Maple Hill');
  assert.equal(link.count, MAP_STOPS);
  assert.equal(link.total, 5);
  assert.equal(link.missing, 1);
});

test('Maps link skips repeated addresses and handles single or no stops', () => {
  const twice = [row('Ana', 'Lakeview', 'Lot 1, Lakeview'), { ...row('Ana', 'Lakeview', ' lot 1, lakeview '), booking: { id: 'b2', clientId: 'c-Ana' } }];
  const one = routeLink(routeRows(twice, []));
  assert.equal(one.count, 1);
  assert.equal(new URL(one.url).searchParams.get('waypoints'), null);
  assert.deepEqual(routeLink(routeRows([row('Done', 'Lakeview', 'X', [true])], [])), { url: '', count: 0, total: 0, missing: 0 });
});

test('saved order and mode survive reloads, bad storage falls back safely', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  assert.deepEqual(loadAreaOrder('owner'), []);
  assert.equal(loadRouteMode('owner'), false);
  assert.equal(saveAreaOrder('owner', ['lakeview', 'meadowside']), true);
  saveRouteMode('owner', true);
  assert.deepEqual(loadAreaOrder('owner'), ['lakeview', 'meadowside']);
  assert.equal(loadRouteMode('owner'), true);
  assert.deepEqual(loadAreaOrder('demo'), [], 'orders are kept per account');
  store.set('pc-route-areas-owner', '{"oops":1}');
  assert.deepEqual(loadAreaOrder('owner'), []);
  store.set('pc-route-areas-owner', 'not json');
  assert.deepEqual(loadAreaOrder('owner'), []);
  store.set('pc-route-areas-owner', JSON.stringify([' Lakeview ', 'lakeview', 3, '']));
  assert.deepEqual(loadAreaOrder('owner'), ['lakeview']);
  globalThis.localStorage = { getItem() { throw new Error('off'); }, setItem() { throw new Error('off'); } };
  assert.deepEqual(loadAreaOrder('owner'), []);
  assert.equal(saveAreaOrder('owner', ['a']), false);
  assert.doesNotThrow(() => saveRouteMode('owner', true));
  delete globalThis.localStorage;
  assert.equal(areaKey('  Maple   Hill '), 'maple hill');
});
