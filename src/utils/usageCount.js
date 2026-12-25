// "Which screens and buttons does the sitter use most": counts for seven days, on this
// phone only. Off unless started in Settings. Never sent, synced or backed up.
import { KNOWN, OTHER, SCREENS, STEPS } from './usageNames.js';

export const USAGE_KEY = 'pc-usage-v1';
export const DAYS = 7;
const DAY = 86400000, IDLE = 60000, AWAY = 30 * 60000, QUICK = 10000, AGAIN = 2000, MAX_NAMES = 60;
const plus = (map, name, by = 1) => { map[name] = (map[name] || 0) + by; };
const valid = saved => saved?.v === 1 && saved.start > 0 && saved.days && typeof saved.days === 'object' ? saved : null;

export function createUsage({ storage = () => globalThis.localStorage, now = Date.now } = {}) {
  let data = null;      // only while counting
  let screen = '', seen = 0, trail = null, last = null;

  const read = () => { try { return valid(JSON.parse(storage().getItem(USAGE_KEY))); } catch { return null; } };
  const write = value => {
    try { storage().setItem(USAGE_KEY, JSON.stringify(value)); return true; } catch { return false; }
  };
  const running = saved => !!saved && !saved.end && now() < saved.start + DAYS * DAY && now() > saved.start - DAY;
  const reset = () => { screen = ''; seen = 0; trail = null; last = null; };
  const today = () => {
    const n = Math.min(DAYS, Math.max(1, Math.floor((now() - data.start) / DAY) + 1));
    return data.days[n] ||= { open: {}, secs: {}, taps: {}, quick: {}, again: {}, back: {}, hours: {} };
  };
  // Time without any tap counts for a minute at most: the phone was probably put down.
  const spend = () => {
    const t = now();
    if (screen && seen) plus(today().secs, screen, Math.round(Math.min(Math.max(0, t - seen), IDLE) / 1000));
    const away = seen && t - seen > AWAY;
    seen = t;
    return away;
  };

  const usage = {
    isOn: () => !!data,
    // Goes on after the app was closed. True while counting.
    resume() {
      const saved = read();
      data = running(saved) ? saved : null;
      reset();
      return !!data;
    },
    start() {
      data = { v: 1, start: now(), days: {} };
      reset();
      if (!write(data)) data = null;
      return !!data;
    },
    // Counts so far to the phone's storage. A report deleted or restarted in
    // another window is left alone, and a full storage ends the counting.
    save() {
      if (!data) return false;
      if (read()?.start !== data.start || !write(data)) { data = null; return false; }
      return true;
    },
    stop() {
      if (data) { data.end = Math.min(now(), data.start + DAYS * DAY); usage.save(); }
      data = null;
      if (usage.status().state === 'off') usage.remove(); // nothing was counted
    },
    remove() {
      data = null;
      try { storage().removeItem(USAGE_KEY); } catch { /* nothing was kept */ }
    },
    // False once the seven days are over.
    check() {
      if (data && !running(data)) usage.stop();
      return !!data;
    },
    show(id) {
      const name = SCREENS[id];
      if (!name || !usage.check()) return;
      const away = spend(), t = now();
      if (name === screen && !away) return;
      const day = today();
      if (trail && !away && name === trail.from && t - trail.at < QUICK) {
        plus(day.quick, `${name} > ${screen}`);
        trail = null;
      } else trail = screen && !away ? { from: screen, at: t } : null;
      screen = name;
      plus(day.open, name);
    },
    // `button` only tells two buttons with the same name apart. It is not stored.
    tap(name, button) {
      if (!screen || !usage.check()) return;
      const away = spend(), day = today(), t = now();
      if (away) plus(day.open, screen);
      const known = KNOWN.has(name) ? name : OTHER;
      const taps = day.taps[screen] ||= {};
      const label = known in taps || Object.keys(taps).length < MAX_NAMES ? known : OTHER;
      plus(taps, label);
      plus(day.hours, new Date(t).getHours());
      const again = !!button && last?.button === button && t - last.at < AGAIN;
      if (again && !last.told && !STEPS.has(label)) plus(day.again, `${screen}: ${label}`);
      last = { button, at: t, told: again };
    },
    back() {
      if (!screen || !usage.check()) return;
      spend();
      plus(today().back, screen);
    },
    status() {
      const saved = data || read();
      if (!saved) return { state: 'off' };
      const days = Object.values(saved.days);
      const some = days.some(day => Object.keys(day.taps || {}).length || Object.keys(day.open || {}).length > 1);
      const day = Math.min(DAYS, Math.max(1, Math.floor((now() - saved.start) / DAY) + 1));
      if (data || running(saved)) return { state: 'on', day, some };
      return some ? { state: 'done', some } : { state: 'off' };
    },
    text() { const saved = data || read(); return saved ? usageText(saved, now()) : ''; },
  };
  return usage;
}

const times = n => n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
const hour = h => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
const spent = secs => secs < 60 ? 'under a minute' : secs < 5400 ? `about ${Math.round(secs / 60)} min` : `about ${Math.round(secs / 3600)} hours`;

// The summary to share: short, in plain words.
export function usageText(saved, now = Date.now()) {
  const total = part => {
    const sum = {};
    for (const day of Object.values(saved.days)) for (const [name, n] of Object.entries(day?.[part] || {})) plus(sum, name, Number(n) || 0);
    return sum;
  };
  const top = (map, limit = Infinity) => Object.entries(map).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, limit);
  const open = total('open'), secs = total('secs'), buttons = {}, other = {};
  for (const day of Object.values(saved.days)) for (const [screen, taps] of Object.entries(day?.taps || {}))
    for (const [name, n] of Object.entries(taps)) name === OTHER ? plus(other, screen, n) : plus(buttons, `${name} (${screen})`, n);
  const end = saved.end || Math.min(now, saved.start + DAYS * DAY);
  const days = Math.min(DAYS, Math.max(1, Math.ceil((end - saved.start) / DAY)));
  const list = (title, rows) => rows.length ? ['', title, ...rows] : [];
  const rare = Object.values(SCREENS).filter(name => open[name] > 0 && open[name] < 3);
  const never = Object.values(SCREENS).filter(name => !open[name]);
  const backs = top(total('back')), others = top(other);
  const sum = rows => rows.reduce((all, [, n]) => all + n, 0);
  const seen = top(open), pressed = top(buttons, 12);
  return [
    `How the app was used: ${days} ${days === 1 ? 'day' : 'days'} from ${new Date(saved.start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
    ...list('MOST USED SCREENS', seen.slice(0, 6).map(([name, n], i) => `${i + 1}. ${name}: opened ${times(n)}, ${spent(secs[name] || 0)}`)),
    ...list('MOST USED BUTTONS', pressed.map(([name, n], i) => `${i + 1}. ${name}: ${times(n)}`)),
    ...list('HARDLY OR NEVER USED SCREENS', [
      rare.length && `Opened once or twice: ${rare.join(', ')}`, never.length && `Never opened: ${never.join(', ')}`].filter(Boolean)),
    ...list('WENT BACK WITHIN 10 SECONDS', top(total('quick'), 6).map(([pair, n]) => {
      const [from, to] = pair.split(' > ');
      return `${from} to ${to} and back: ${times(n)}`;
    })),
    ...list('SAME BUTTON TAPPED AGAIN RIGHT AWAY', top(total('again'), 6).map(([name, n]) => `${name}: ${times(n)}`)),
    ...list('ALSO', [
      backs.length && `Phone's Back button: ${times(sum(backs))}, most on ${backs[0][0]}`,
      pressed.length && `Busiest hours: ${top(total('hours'), 3).map(([h]) => hour(Number(h))).join(', ')}`,
      others.length && `Buttons with no name here: ${times(sum(others))} (${others.slice(0, 3).map(([name, n]) => `${name} ${n}`).join(', ')})`,
    ].filter(Boolean)),
    '',
    'Counted on this phone only. No client names, amounts or typed words are in this report.',
  ].join('\n');
}
