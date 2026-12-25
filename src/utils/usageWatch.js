// Connects the use report (usageCount.js) to the screen. While it is off there is
// no listener and nothing is stored. Nothing here may change a tap or stop the app.
import { createUsage } from './usageCount.js';
import { INSIDE, OTHER, PLACES, SKIP, nameFor } from './usageNames.js';

export const usage = createUsage();
const CONTROLS = 'button, summary, select, a[href], input[type=checkbox], input[type=radio]';
const quiet = run => (...args) => { try { return run(...args); } catch { return undefined; } };
let listening = false, checked = false, base = '', inner = '', settle = 0, saving = 0;

// The text is read only to look its name up. A list or box is never asked for
// its value, and a list's own text (its choices) is not read either.
export function controlName(el) {
  const place = PLACES.find(([where]) => el.matches(where));
  if (place) return place[1];
  const kind = el.tagName;
  const said = nameFor(el.getAttribute('aria-label'));
  if (kind === 'SELECT') return said || 'List to choose from';
  if (kind === 'INPUT') return said || 'Tick box';
  const words = el.classList.contains('tap-again') ? el.firstElementChild : el;
  const name = nameFor(words?.textContent) || said;
  if (name || kind === 'SUMMARY') return name || 'Open or close a section';
  return INSIDE[nameFor(el.closest('details')?.querySelector('summary')?.textContent)] || OTHER;
}

const save = quiet(() => { clearTimeout(saving); saving = 0; usage.save(); });
const later = () => { saving ||= setTimeout(save, 1500); };
const showNow = quiet(() => {
  clearTimeout(settle);
  settle = 0;
  usage.show(inner || base);
  if (usage.isOn()) later(); else unwatch();
});
const onTap = quiet(event => {
  if (!event.isTrusted) return; // the app's own click, like starting a download
  const el = event.target.closest?.(CONTROLS);
  if (!el || el.matches(SKIP)) return;
  if (settle) showNow();
  usage.tap(controlName(el), el);
  if (usage.isOn()) later(); else unwatch();
});
const watch = () => {
  if (listening) return;
  document.addEventListener('click', onTap, { capture: true, passive: true });
  listening = true;
};
function unwatch() {
  if (listening) document.removeEventListener('click', onTap, { capture: true });
  listening = false;
  clearTimeout(settle); clearTimeout(saving);
  settle = saving = 0;
}
const changed = quiet(() => {
  if (!checked) {
    checked = true;
    if (usage.resume()) watch();
  }
  // Passing through a screen on the way to another one is not a visit.
  if (listening) { clearTimeout(settle); settle = setTimeout(showNow, 300); }
});

export const usageScreen = id => { base = id; changed(); };
// A page inside a screen. Returns its own cleanup, for an effect.
export const usageInner = id => { inner = id; changed(); return () => { inner = ''; changed(); }; };
export const usageBack = quiet(() => {
  if (!listening) return;
  if (settle) showNow();
  usage.back();
  later();
});
export function startUsage() {
  const on = usage.start();
  if (on) { watch(); showNow(); save(); }
  return on;
}
export function stopUsage() { usage.stop(); unwatch(); }
export function removeUsage() { usage.remove(); unwatch(); }
