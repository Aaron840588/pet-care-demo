/**
 * Shared business logic calculations
 * Fixes: CQ1 (dedup), CQ6 (named constant), B16 (negative displayRate), BL6 (step)
 */

// ── Rate constants (BL1: single source of truth) ──────────────────────────────
export const EXTRA_PET_RATE = 50; // ₱50 per additional pet

// How many pets are above what the day's service covers ("up to 2 pets" unless Settings says otherwise).
export function petsAbove(service, count, services = []) {
  const [name, price] = String(service || '').split('|');
  const named = services.filter(s => s.name === name);
  const row = named.find(s => Number(s.price) === Number(price)) || named[0];
  // Two services with this name and neither has this price: no telling what it covers.
  if (named.length > 1 && Number(row.price) !== Number(price)) return 0;
  const covered = Number(/up to (\d+)/i.exec(row?.defaultSub || '')?.[1]) || 2;
  return Math.max(0, count - covered);
}

// After the service changed: the extra pets they added with the button go down with what the new
// service covers. They never go up by themselves: then all are taken off and offered `again`.
// `typed` are the dates where they typed a number themselves. Those stay.
export function fitExtraPets(days, typed, count, services) {
  const own = day => typed.includes(day.date);
  const again = days.some(day => !own(day) && petsAbove(day.service, count, services) > Number(day.extraPets || 0));
  return { again, days: days.map(day => (own(day) ? day : { ...day, extraPets: again ? 0 : petsAbove(day.service, count, services) })) };
}

// ── Discount mode options (shared across Schedule + Invoice) ──────────────────
export const DISC_MODES = [
  { value: 'none',       label: 'No Discount' },
  { value: 'rate_flat',  label: '₱ off per day (rate)' },
  { value: 'total_flat', label: '₱ off total' },
];

// ── Per-day booking total helpers ─────────────────────────────────────────────
export const calcDaySubtotal = (day) => {
  const svcPrice = Number(day.service?.split('|')[1] || 0);
  return (
    svcPrice +
    (Number(day.extraPets  || 0) * EXTRA_PET_RATE) +
    Number(day.specialNeeds || 0) +
    Number(day.distance     || 0) +
    Number(day.extraVisit   || 0)
  );
};

export const calcDayDiscount = (day) => {
  // New per-component discounts object
  if (day.discounts) {
    const total = Object.values(day.discounts).reduce((s, d) => s + Number(d?.amount || 0), 0);
    return Math.min(calcDaySubtotal(day), Math.max(0, total));
  }
  // Legacy single flat discount
  return Math.min(calcDaySubtotal(day), Math.max(0, Number(day.dayDiscount || 0)));
};

export const calcDayTotal = (day) => Math.max(0, calcDaySubtotal(day) - calcDayDiscount(day));

// ── Invoice line item calculation ─────────────────────────────────────────────
// An errand line is one imported from the Errands list (it carries isErrand
// and/or _errandId and bills its stored amount). A manual line that merely has
// "errand" in its name ("Errand run") is a normal rate × days line.
export const isErrandLine = (item) => !!(item?.isErrand || item?._errandId
  // Older saved errand lines had no flag: a name with "errand", a fixed amount
  // and no rate. A typed line like "Pet food errand" with a rate is a normal line.
  || (item?.isErrand === undefined && item?.amount != null && (item?.customRate === '' || item?.customRate == null)
    && String(item?.customName || '').toLowerCase().includes('errand')));

// Saved invoices from before this rule treated any line named "...errand..."
// as an errand line (amount only). Newly saved lines store isErrand true/false,
// so only lines without that flag keep the old reading, and the line amounts of
// old records still add up to their stored total.
export const isSavedErrandLine = (item) => isErrandLine(item)
  || (item?.isErrand === undefined && String(item?.customName || '').toLowerCase().includes('errand'));

const errandCalc = (item) => {
  const amt = Number(item.amount || 0);
  return { rate: '', baseAmount: amt, discountAmount: 0, finalAmount: amt, displayRate: '' };
};

export const calcSavedLine = (item) => isSavedErrandLine(item) ? errandCalc(item) : calcLine(item);

// The sitter can type a higher total on a saved invoice. What its lines do not explain.
export const otherCharges = (total, lineItems) => {
  const sum = lineItems.reduce((s, line) => s + (Number(calcSavedLine(line).finalAmount) || 0), 0);
  const extra = Math.round(((Number(total) || 0) - sum) * 100) / 100;
  return lineItems.length > 0 && extra >= 0.01 ? extra : 0;
};

const roundCents = (n) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : n);

export const calcLine = (item) => {
  if (isErrandLine(item)) return errandCalc(item);

  const rate       = item.customRate !== '' && item.customRate !== null ? Number(item.customRate) : 0;
  const days       = Math.max(1, Number(item.days) || 1);
  const baseAmount = roundCents(rate * days);
  const val        = Number(item.discountValue || 0);

  let discountAmount = 0;
  if (item.discountMode === 'rate_flat')     discountAmount = Math.min(val * days, baseAmount);
  if (item.discountMode === 'rate_percent')  discountAmount = baseAmount * (Math.min(val, 100) / 100);
  if (item.discountMode === 'total_flat')    discountAmount = Math.min(val, baseAmount);
  if (item.discountMode === 'total_percent') discountAmount = baseAmount * (Math.min(val, 100) / 100);
  discountAmount = roundCents(discountAmount);

  const finalAmount = roundCents(Math.max(0, baseAmount - discountAmount));

  // Compute exact effective display rate per day
  const displayRate = finalAmount / days;

  return { rate, baseAmount, discountAmount, finalAmount, displayRate };
};

// ── Payment above the invoice total ──────────────────────────────────────────
// Money received beyond the total is a tip, not a payment. Amounts keep centavos.
export const splitOverpayment = (total, paid, tip = 0) => {
  const t = Math.round(Math.max(0, Number(total) || 0) * 100) / 100;
  const p = Math.round(Math.max(0, Number(paid) || 0) * 100) / 100;
  const extra = Math.round(Math.max(0, p - t) * 100) / 100;
  const base = Math.round(Math.max(0, Number(tip) || 0) * 100) / 100;
  return { paid: extra > 0 ? t : p, tip: Math.round((base + extra) * 100) / 100, extra };
};

// ── Booking-level discount applied to gross total ─────────────────────────────
export const applyDiscount = (gross, numDays, discount) => {
  const mode = discount?.mode || 'none';
  const val  = Number(discount?.value || 0);
  const days = Math.max(1, numDays);
  if (mode === 'rate_flat')     return Math.max(0, gross - val * days);
  if (mode === 'rate_percent')  return Math.max(0, gross * (1 - Math.min(val, 100) / 100));
  if (mode === 'total_flat')    return Math.max(0, gross - val);
  if (mode === 'total_percent') return Math.max(0, gross * (1 - Math.min(val, 100) / 100));
  return gross;
};

// ── New line item factory (CQ4: more unique ID) ───────────────────────────────
export const newLineItem = () => ({
  id:            `li_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`,
  customName:    '',
  subtitle:      '',
  days:          1,
  note:          '',
  customRate:    '',
  discountMode:  'none',
  discountValue: 0,
  discountLabel: '',
});

// ── Empty discount object ─────────────────────────────────────────────────────
export const emptyDiscount = { mode: 'none', value: 0, label: '', appliesTo: 'service' };

// ── Empty booking form (CQ5: defined outside component) ──────────────────────
export const defaultBookingForm = {
  clientId:  '',
  startDate: '',
  endDate:   '',
  status:    'pending',
  timeText:  '',
  notes:     '',
  discount:  { mode: 'none', value: 0, label: '', appliesTo: 'service' },
};
