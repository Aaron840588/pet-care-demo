import { fmtShort, dateSortValue, generateDateRange, getDateParts } from './dates.js';
import { openDays } from './scheduleLogic.js';
import { calcDayDiscount, calcLine, applyDiscount, newLineItem, EXTRA_PET_RATE } from './calculations.js';

const roundCents = (n) => Math.round((Number(n) || 0) * 100) / 100;

const toYmd = (value) => {
  const parts = getDateParts(value);
  if (!parts) return '';
  return `${String(parts.y).padStart(4, '0')}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`;
};

const applyDiscountAcrossLines = (lines, discountAmount, discountLabel) => {
  let remaining = Math.max(0, Number(discountAmount || 0));

  return lines.map((line) => {
    if (remaining <= 0) return line;

    const lineAmount = Math.max(0, (Number(line.customRate || 0) || 0) * Math.max(1, Number(line.days) || 1));
    if (lineAmount <= 0) return line;

    const usedDiscount = Math.min(remaining, lineAmount);
    remaining -= usedDiscount;

    return {
      ...line,
      discountMode: 'total_flat',
      discountValue: usedDiscount,
      discountLabel: line.discountLabel || discountLabel || 'Discount',
    };
  });
};

const buildDateNote = (dates) => {
  const first = dates[0];
  const last = dates[dates.length - 1];

  if (!first) return '';
  if (dates.length <= 1 || first === last) return `(${fmtShort(first)})`;

  return `(${fmtShort(first)} - ${fmtShort(last)})`;
};

// Made once and reused: making a date format is slow, and Today checks every
// saved invoice. Built and read in UTC, so the phone's time zone never matters.
const monthDay = new Intl.DateTimeFormat('en-PH', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const monthOnly = new Intl.DateTimeFormat('en-PH', { month: 'long', timeZone: 'UTC' });

const buildMergedDateNote = (dates) => {
  const sortedDates = [...new Set((dates || []).map(toYmd).filter(Boolean))]
    .sort((a, b) => dateSortValue(a) - dateSortValue(b));

  if (sortedDates.length === 0) return '';
  if (sortedDates.length === 1) {
    // Full month name single date: "April 9"
    const parts = getDateParts(sortedDates[0]);
    const label = monthDay.format(Date.UTC(parts.y, parts.m - 1, parts.d));
    return `(${label})`;
  }

  // Group dates by year-month
  const byMonth = {};
  for (const ds of sortedDates) {
    const parts = getDateParts(ds);
    const mk = `${String(parts.y).padStart(4, '0')}-${String(parts.m).padStart(2, '0')}`;
    if (!byMonth[mk]) byMonth[mk] = [];
    byMonth[mk].push(parts.d);
  }

  const monthKeys = Object.keys(byMonth).sort();
  const segments = monthKeys.map((mk) => {
    const [y, m] = mk.split('-').map(Number);
    const days = byMonth[mk].sort((a, b) => a - b);
    const monthName = monthOnly.format(Date.UTC(y, m - 1, 1));
    // Build compact ranges: 1,2,3,4,5 → "1-5", gaps stay individual
    const ranges = [];
    let rs = days[0], re = days[0];
    for (let i = 1; i < days.length; i++) {
      if (days[i] === re + 1) { re = days[i]; }
      else { ranges.push(rs === re ? String(rs) : `${rs}-${re}`); rs = days[i]; re = days[i]; }
    }
    ranges.push(rs === re ? String(rs) : `${rs}-${re}`);
    return `${monthName} ${ranges.join(', ')}`;
  });

  return `(${segments.join(' / ')})`;
};

const groupImportedLineItems = (lines) => {
  // Key = customName + subtitle + rate + itemType + EXACT DISCOUNT VALUE computed per-day
  // We MUST separate days that have different discount amounts per day, so they don't merge into a weird average rate.
  const grouped = new Map();

  lines.forEach((line) => {
    // Determine the exact discount PER DAY so we group identically-discounted days together
    const discountMode  = line.discountMode  || 'none';
    let discountPerDay = 0;
    
    if (discountMode === 'total_flat') {
      discountPerDay = Number(line.discountValue || 0) / Math.max(1, Number(line.days) || 1);
    } else if (discountMode === 'rate_flat') {
      discountPerDay = Number(line.discountValue || 0);
    }

    const key = [
      line.customName || '',
      line.subtitle || '',
      String(line.customRate ?? ''),
      line._itemType || '',
      String(discountPerDay),
      line.discountLabel || ''
    ].join('||');

    const lineDays = Math.max(1, Number(line.days) || 1);
    const discAmt = discountPerDay * lineDays;

    if (!grouped.has(key)) {
      grouped.set(key, {
        ...line,
        discountMode:  discAmt > 0 ? 'total_flat' : 'none',
        discountValue: roundCents(discAmt),
        discountLabel: line.discountLabel || '',
        days: lineDays,
        _sourceDates: [...new Set((line._sourceDates || []).filter(Boolean))],
      });
      return;
    }

    const existing = grouped.get(key);
    existing.days += lineDays;
    existing._sourceDates = [...new Set([...(existing._sourceDates || []), ...(line._sourceDates || [])])]
      .sort((a, b) => dateSortValue(a) - dateSortValue(b));
    
    existing.discountValue = roundCents(Number(existing.discountValue || 0) + discAmt);
    if (discAmt > 0) existing.discountMode = 'total_flat';
    if (!existing.discountLabel && line.discountLabel) existing.discountLabel = line.discountLabel;
    if (!existing.subtitle && line.subtitle) existing.subtitle = line.subtitle;
  });

  return [...grouped.values()].map((line) => {
    const { _sourceDates, ...rest } = line;
    return {
      ...rest,
      discountValue: roundCents(rest.discountValue),
      note: buildMergedDateNote(_sourceDates),
    };
  });
};

// The booking caps a day's discounts at the whole day's charge, not at each
// charge. When one discount is larger than its own charge (e.g. ₱300 off a
// ₱200 visit on a day with an extra pet), carry the rest onto the same day's
// other charges so the invoice matches the booking total.
const capDayDiscounts = (lines, carried = 0) => {
  let excess = Math.max(0, Number(carried) || 0);
  const capped = lines.map((line) => {
    const amount = Math.max(0, Number(line.customRate || 0) || 0);
    const value = Math.max(0, Number(line.discountValue || 0));
    if (value <= amount) return line;
    excess += value - amount;
    return { ...line, discountValue: amount, discountMode: amount > 0 ? 'total_flat' : 'none' };
  });
  if (excess <= 0) return lines;
  return capped.map((line) => {
    if (excess <= 0) return line;
    const amount = Math.max(0, Number(line.customRate || 0) || 0);
    const room = amount - Math.max(0, Number(line.discountValue || 0));
    if (room <= 0) return line;
    const used = Math.min(room, excess);
    excess -= used;
    const label = line.discountLabel || lines.find(l => Number(l.discountValue) > 0)?.discountLabel || 'Discount';
    return { ...line, discountMode: 'total_flat', discountValue: Number(line.discountValue || 0) + used, discountLabel: label };
  });
};

const lineSum = (lines, key) => lines.reduce((s, l) => s + calcLine(l)[key], 0);
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.01;

// Put a booking-wide discount on the invoice lines. The usual way puts it on
// the matching charge's line. The booking itself takes it off the whole booking
// (applyDiscount on the gross, "₱ off per day" × visit days), so with several
// services, or more off than that line costs, the invoice came out higher than
// the booking. Then, and only when the booking's stored total is exactly what
// that rule gives, spread the booking's discount over the lines instead: the
// matching charge first, then the rest. Bookings without a stored total, or
// saved under older rules, keep the usual lines.
const placeBookingDiscount = (lines, disc, dropIfMissing) => {
  const targetType = disc.appliesTo || 'service';
  let targetIdx = lines.findIndex(l => l._itemType === targetType);
  if (targetIdx === -1) {
    if (dropIfMissing) return lines;
    targetIdx = 0; // fallback to first line if target not found
  }
  return lines.map((line, i) => i !== targetIdx ? line : {
    ...line, discountMode: disc.mode, discountValue: disc.value, discountLabel: disc.label || 'Discount',
  });
};

const applyBookingDiscount = (lines, booking, numDays, dropIfMissing = false) => {
  const disc = booking?.discount;
  if (!disc?.mode || disc.mode === 'none' || !(Number(disc.value) > 0) || lines.length === 0) return lines;
  const placed = placeBookingDiscount(lines, disc, dropIfMissing);
  const stored = booking.total ?? booking.finalTotal;
  if (stored == null || stored === '' || !Number.isFinite(Number(stored))) return placed;
  if (near(lineSum(placed, 'finalAmount'), stored)) return placed;
  const gross = lineSum(lines, 'baseAmount');
  const expected = applyDiscount(gross, numDays, disc);
  if (!near(expected, stored)) return placed;
  const targetType = disc.appliesTo || 'service';
  const order = [...lines.keys()].sort((a, b) =>
    Number(lines[b]._itemType === targetType) - Number(lines[a]._itemType === targetType) || a - b);
  const out = lines.map(line => ({ ...line, discountMode: 'none', discountValue: 0, discountLabel: '' }));
  let remaining = gross - expected;
  for (const i of order) {
    if (remaining <= 0.001) break;
    const used = Math.min(remaining, calcLine(lines[i]).baseAmount);
    if (used <= 0) continue;
    remaining -= used;
    out[i] = { ...out[i], discountMode: 'total_flat', discountValue: Math.round(used * 100) / 100,
      discountLabel: disc.label || 'Discount' };
  }
  return out;
};

// An older booking keeps its extra visit, distance, special needs and day discount on the booking
// itself. Its days are only written out when the lines then come to exactly the booking's price.
const withOwnCharges = (b) => {
  const own = ['extraVisit', 'specialNeeds', 'distance', 'dayDiscount'].some(key => Number(b[key]) > 0) || b.discounts;
  if (!own || b.daySchedule?.length) return b;
  const days = openDays(b);
  if (!days.length || (Number(b.days) || days.length) !== days.length) return b;
  const full = { ...b, daySchedule: days };
  return near(lineSum(importBookingLines(full), 'finalAmount'), b.total ?? b.finalTotal) ? full : b;
};

// Invoice lines for a booking (Invoice > Find a booking).
const importBookingLines = (booking) => {
  const b = withOwnCharges(booking || {});
  if (b.daySchedule?.length > 0) {
    const days = b.daySchedule;
    const grouped = groupImportedLineItems(days.flatMap(buildSingleDayInvoiceLines));
    if (days.some(day => calcDayDiscount(day) > 0)) return grouped;
    return applyBookingDiscount(grouped.map(line => ({ ...line })), b, days.length);
  }
  // Legacy single-service booking
  const svcName  = b.service?.split('|')[0] || '';
  const svcPrice = Number(b.service?.split('|')[1] || 0);
  const firstDate = b.startDate || b.date;
  const dateNote = firstDate ? buildDateNote([firstDate, b.endDate || firstDate]) : '';
  const days = Number(b.days) || (firstDate ? generateDateRange(firstDate, b.endDate || firstDate).length : 0) || 1;
  const lines = [{
    ...newLineItem(),
    customName: svcName,
    subtitle:   '(up to 2 pets)',
    days,
    note:       dateNote,
    customRate: String(svcPrice),
    _itemType:  'service',
  }];
  if (Number(b.extraPets) > 0) {
    const epRate = Number(b.extraPets) * EXTRA_PET_RATE;
    lines.push({
      ...newLineItem(),
      customName: `Additional +${b.extraPets} Pet${Number(b.extraPets) !== 1 ? 's' : ''}`,
      subtitle:   `(₱${EXTRA_PET_RATE}/add'l pet = ₱${epRate})`,
      days,
      note:       dateNote,
      customRate: String(epRate),
      _itemType:  'extraPets',
    });
  }
  // Legacy imports dropped a discount aimed at a charge the booking doesn't have.
  return applyBookingDiscount(lines, b, days, true);
};

// "(up to 3 pets)" as written for this service in Settings. Empty when two services share the name
// and neither has this price.
const coveredText = (name, rate, services) => {
  const named = services.filter(s => s.name === name);
  const row = named.find(s => Number(s.price) === Number(rate)) || named[0];
  if (!row) return '(up to 2 pets)';
  if (named.length > 1 && Number(row.price) !== Number(rate)) return '';
  const text = String(row.defaultSub || '').trim();
  return !text || text.startsWith('(') ? text : `(${text})`;
};

// An older booking can have a service saved without its price. Then the lines come to ₱0 while the
// booking has a price: put that on its days, when it divides evenly. `bookingMark` does not use this.
const invoiceLines = (booking, services = []) => {
  const lines = importBookingLines(booking).map(line => (line._itemType === 'service'
    ? { ...line, subtitle: coveredText(line.customName, line.customRate, services) } : line));
  const total = Number(booking?.total ?? booking?.finalTotal);
  if (!(total > 0) || lineSum(lines, 'baseAmount') > 0 || new Set(lines.map(line => line.customName)).size !== 1) return lines;
  const rate = roundCents(total / lines.reduce((sum, line) => sum + line.days, 0));
  const priced = lines.map(line => ({ ...line, customRate: String(rate), discountMode: 'none', discountValue: 0 }));
  return near(lineSum(priced, 'finalAmount'), total) ? priced : lines;
};

const buildSingleDayInvoiceLines = (day) => {
  const note = buildDateNote([day.date]);
  const sourceDates = day.date ? [day.date] : [];
  const disc = day.discounts; // new per-component discounts object
  const lines = [];
  const svcName = day.service?.split('|')[0] || '';
  const svcPrice = Number(day.service?.split('|')[1] || 0);
  const svcDisc = disc ? Number(disc.service?.amount || 0) : 0;

  lines.push({
    ...newLineItem(),
    customName: svcName,
    subtitle: '(up to 2 pets)',
    days: 1,
    note,
    customRate: String(svcPrice),
    discountMode:  svcDisc > 0 ? 'total_flat' : 'none',
    discountValue: svcDisc,
    discountLabel: disc?.service?.label || '',
    _itemType: 'service',
  });

  if (Number(day.extraPets || 0) > 0) {
    const extraPets = Number(day.extraPets || 0);
    const epRate = extraPets * EXTRA_PET_RATE;
    const epDisc = disc ? Number(disc.extraPets?.amount || 0) : 0;
    lines.push({
      ...newLineItem(),
      customName: `Additional +${extraPets} Pet${extraPets !== 1 ? 's' : ''}`,
      subtitle: `(₱${EXTRA_PET_RATE}/add'l pet = ₱${epRate})`,
      days: 1,
      note,
      customRate: String(epRate),
      discountMode:  epDisc > 0 ? 'total_flat' : 'none',
      discountValue: epDisc,
      discountLabel: disc?.extraPets?.label || '',
      _itemType: 'extraPets',
    });
  }

  if (Number(day.specialNeeds || 0) > 0) {
    const snDisc = disc ? Number(disc.specialNeeds?.amount || 0) : 0;
    lines.push({
      ...newLineItem(),
      customName: 'Special Needs',
      subtitle: day.specialNeedsNote ? `(${day.specialNeedsNote})` : '',
      days: 1,
      note,
      customRate: String(Number(day.specialNeeds || 0)),
      discountMode:  snDisc > 0 ? 'total_flat' : 'none',
      discountValue: snDisc,
      discountLabel: disc?.specialNeeds?.label || '',
      _itemType: 'specialNeeds',
    });
  }

  if (Number(day.distance || 0) > 0) {
    const distDisc = disc ? Number(disc.distance?.amount || 0) : 0;
    lines.push({
      ...newLineItem(),
      customName: 'Distance Charge',
      days: 1,
      note,
      customRate: String(Number(day.distance || 0)),
      discountMode:  distDisc > 0 ? 'total_flat' : 'none',
      discountValue: distDisc,
      discountLabel: disc?.distance?.label || '',
      _itemType: 'distance',
    });
  }

  if (Number(day.extraVisit || 0) > 0) {
    const evDisc = disc ? Number(disc.extraVisit?.amount || 0) : 0;
    lines.push({
      ...newLineItem(),
      customName: 'Extra Visit',
      days: 1,
      note,
      customRate: String(Number(day.extraVisit || 0)),
      discountMode:  evDisc > 0 ? 'total_flat' : 'none',
      discountValue: evDisc,
      discountLabel: disc?.extraVisit?.label || '',
      _itemType: 'extraVisit',
    });
  }

  // For legacy days (no discounts object), fall back to applyDiscountAcrossLines
  // A discount stored for a charge this day doesn't have (e.g. "→all" copied an
  // extra-pet discount onto a day with no extra pets) still lowers the booking
  // total, so carry it onto the day's other charges as well.
  const present = new Set(lines.map(l => l._itemType));
  const orphan = disc ? Object.entries(disc)
    .filter(([type]) => !present.has(type))
    .reduce((s, [, d]) => s + Math.max(0, Number(d?.amount || 0)), 0) : 0;
  const processedLines = disc
    ? capDayDiscounts(lines, orphan)
    : applyDiscountAcrossLines(lines, calcDayDiscount(day), day.dayDiscountNote);

  return processedLines.map((line) => ({
    ...line,
    note: buildMergedDateNote(sourceDates),
    _sourceDates: sourceDates,
  }));
};

// Errand lines that can't be billed by this save: the errand was deleted, or it
// was already billed on another invoice (a resumed draft can be out of date).
// Saving this same draft again may keep the errands it billed the first time.
const staleErrandLines = (lineItems = [], errands = [], invoices = [], draftId = '') => {
  const byId = new Map(errands.map(e => [e.id, e]));
  const ownSaved = draftId ? invoices.filter(i => i.sourceDraftId === draftId || i.id === 'draft-' + draftId) : [];
  const billedHere = new Set(ownSaved.flatMap(i => (i.lineItems || []).map(li => li._errandId)).filter(Boolean));
  return lineItems.filter(li => {
    if (!li._errandId) return false;
    const errand = byId.get(li._errandId);
    if (!errand) return true;
    return !!errand.isBilled && !billedHere.has(li._errandId);
  });
};

// Errands that were given another client or amount after they were added to this invoice. The
// amount on the line can be typed over by the sitter, so what counts is the errand's own amount when
// it was added (`_errandAmount`). A draft from before that was kept only has the line's amount.
const changedErrandLines = (lineItems = [], errands = [], clientId = '') => {
  const byId = new Map(errands.map(e => [e.id, e]));
  return lineItems.flatMap(line => {
    const errand = line._errandId && byId.get(line._errandId);
    if (!errand || errand.isBilled) return [];
    if ((errand.clientId || '') !== (clientId || '')) return [{ line, errand, kind: 'client' }];
    return Math.abs((Number(errand.amount) || 0) - (Number(line._errandAmount ?? line.amount) || 0)) >= 0.01
      ? [{ line, errand, kind: 'amount' }] : [];
  });
};

const PREVIEW_CARD_WIDTH = 460;
export { coveredText, applyDiscountAcrossLines, importBookingLines, invoiceLines, staleErrandLines, changedErrandLines, buildDateNote, buildMergedDateNote, groupImportedLineItems, buildSingleDayInvoiceLines };
