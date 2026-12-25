import { minutes } from './visitTimes.js';
import { tickTimes } from './daySafety.js';

const keyDate = (key) => {
  const match = /^d(\d{4})(\d{2})(\d{2})_v/.exec(String(key || ''));
  return match ? `${match[1]}-${match[2]}-${match[3]}` : '';
};

export const digits = value => String(value ?? '').replace(/\D/g,'');
export function donationIndex(records) {
  const receipts = new Set(), drafts = new Set();
  for (const row of records) {
    const ref=digits(row.referenceNumber);
    if (ref) receipts.add(ref);
    if (row.sourceDraftId) drafts.add(row.sourceDraftId);
  }
  return {receipts,drafts};
}

export function duplicateDonation(index,form,id) {
  return index.drafts.has(id) || index.receipts.has(digits(form.referenceNumber));
}

// Never replace manual input, including text the sitter changed while the scan ran.
export function applyScan(previous,original,parsed,rawText,filename) {
  const result = { ...previous };
  const suggested = { donorName:parsed.donorName, rawDate:parsed.rawDate,
    referenceNumber:parsed.referenceNumber, amount:parsed.amount ? String(parsed.amount) : '',
    rawText, screenshotName:filename };
  for (const [key,value] of Object.entries(suggested)) {
    if (value && !previous[key] && original[key] === previous[key]) result[key]=value;
  }
  return result;
}

// Sort a projection. Checklist, report and billing keys always use the original visit number.
export function dayQueue(rows, date) {
  const entries = [];
  for (const row of rows) {
    const checks = row.checks.length ? row.checks : [null];
    const rowDate = date || keyDate(row.checks[0]?.key || row.countKey);
    const explicit = row.booking && rowDate ? tickTimes(row.booking, rowDate, row.times) : [];
    const singleLegacy = !explicit.length && !row.uncertain && row.checks.length === 1 && row.times?.length === 1
      ? row.times
      : [];
    const labels = explicit.length ? explicit : singleLegacy;
    if (!row.checks.length && explicit.length) {
      const nonEmpty = explicit.filter(Boolean);
      const label = nonEmpty.join(' / ');
      const order = nonEmpty.length ? Math.min(...nonEmpty.map(l => minutes(l.split(' – ')[0]))) : 1440;
      entries.push({ row, check: null, index: 1, label, order });
      continue;
    }
    checks.forEach((check, i) => {
      const label = labels[i] || '';
      entries.push({ row, check, index: i + 1, label, order: minutes(label.split(' – ')[0]) });
    });
  }
  return entries.sort((a, b) => a.order - b.order);
}

// The next visit still open. Its card moves to the top, so the sitter never sees it twice.
// `pinned` is the visit the sitter chose to do next. It only counts until it is ticked.
export const nextVisit = (queue, pinned) => (pinned && queue.find(item => item.check?.key && !item.check.checked
  && !item.row.uncertain && pinKey(item.row.booking, item.check) === pinned))
  || queue.find(item => !item.check?.checked || item.row.uncertain);

// One choice on this phone, only for its own day (the date is part of the check key).
export const pinKey = (booking, check) => booking.id + '/' + check.key;
const pinName = owner => 'pc-up-next-' + owner;
export const loadPin = owner => { try { return localStorage.getItem(pinName(owner)); } catch { return null; } };
export const savePin = (owner, key) => { try { localStorage.setItem(pinName(owner), key); } catch { /* kept until the app closes */ } };

export function visitTemplates(name,pets,checks) {
  const names = pets.map(p=>typeof p==='string'?p:p?.name).filter(Boolean).join(', ');
  const greeting = 'Hi ' + name + '! ';
  const subject = names ? ' for ' + names : '';
  return [
    {label:'Arrival',text:greeting+'I’ve arrived'+subject+' 🐾'},
    ...checks.map((check,i)=>({label:'Visit '+(i+1),text:greeting+'Visit '+(i+1)+subject+
      (check.checked?' is complete. 🐾':' update — ')})),
    ...(checks.length && checks.every(c=>c.checked) ?
      [{label:'Finished',text:greeting+(checks.length===1?'I’ve finished the visit':'I’ve finished all '+checks.length+' visits')+subject+' for this booking today. 🐾'}] : [])
  ];
}
