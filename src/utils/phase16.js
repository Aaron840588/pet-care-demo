import { reportSlots, reportState } from './reportQueue.js';
import { calendarDate } from './dates.js';
import { visitBounds } from './dailyReview.js';
import { offsetDate } from './visitPlanning.js';
import { workload, assess } from './workload.js';
import { explicitDays, plannedCount, visitDate } from './visitDays.js';
import { overlapWarnings } from './overlaps.js';
import { planWeek } from './planner.js';

export function differentBookingTotal(booking, invoiceTotal) {
  if (!Number.isFinite(invoiceTotal)) return null;
  const raw = booking?.total ?? booking?.finalTotal;
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && Math.round(amount * 100) !== Math.round(invoiceTotal * 100)
    ? amount : null;
}
import { summarizePeriod } from './periodSummary.js';

const norm = s => String(s || '').trim().toLowerCase();
const inactive = b => ['tentative','cancelled','canceled'].includes(norm(b?.status));

export function linkedSlot(owner, form, bookings) {
  const date = calendarDate(form.visitDate);
  const origin = calendarDate(form.originDate);
  if (!date || !origin || !owner || !form.visitBookingId || date !== origin) return null;
  const b = bookings.find(row => row.id === form.visitBookingId);
  if (!b || inactive(b) || (b.clientId || '') !== (form.clientId || '')) return null;
  return reportSlots(owner,b,date).find(slot => slot.index === (form.visitIndex ?? 1)) || null;
}

export function exportCurrent(snapshot, key, form, photos) {
  return !!key && snapshot?.key === key && snapshot.form === form && snapshot.photos === photos;
}

const marker = key => 'pc-report-progress:' + key;
export function recordStage(key, id, stage, revision) {
  if (!key) return;
  try { localStorage.setItem(marker(key), JSON.stringify({id,stage,...(revision ? {revision} : {})})); }
  catch { /* Optional progress hints never replace actual drafts or sent marks. */ }
}

export function readStage(key, storage) {
  try { return JSON.parse((storage ?? globalThis.localStorage).getItem(marker(key)) || 'null'); }
  catch { return null; }
}

// True when this saved draft is exactly what was last saved or shared as a
// picture. Hints from older versions have no revision; an edit cleared those.
export function wasExported(hint, entry) {
  return !!entry && hint?.stage === 'exported' && hint.id === entry.id
    && (!hint.revision || hint.revision === entry.revision);
}

export function reportProgress(slot, drafts, storage) {
  try {
    storage ??= globalThis.localStorage;
    const state = reportState(slot,storage);
    if (state === 'sent') return {label:'Sent', sent:true};
    if (state === 'day-marked') return {label:'Check messages'};
    const hint = JSON.parse(storage.getItem(marker(slot.key)) || 'null');
    const draftId = hint && drafts.has(hint.id) ? hint.id : undefined;
    return {draftId, label:hint?.stage === 'exported' ? 'Picture ready · tick after sending' : draftId ? 'Draft' : 'Not ticked'};
  } catch { return {label:'Check messages'}; }
}

// The sitter mostly sends photos and videos straight to Messenger, so no report is not something left undone.
// Only a report they began themselves and did not send is.
export const reportBegun = progress => !!progress && !progress.sent && (!!progress.draftId || /^Picture ready/.test(progress.label));

// Suggestions are per date, never move a booking or assume a visit duration.
export function nearbyDates(bookings, day, schedule, today, editingId, clientId, limit, synced) {
  const dayDate = calendarDate(day?.date);
  if (!synced || !dayDate || day.conflictingCount) return [];
  const rows = Array.isArray(schedule) ? schedule : [];
  const original = editingId && bookings.find(row=>row.id===editingId);
  const normalized = explicitDays({ ...(original || {}), daySchedule: rows });
  const currentDay = normalized.get(dayDate);
  if (currentDay?.conflictingCount) return [];
  const taken = new Set(rows.map(d => visitDate(d?.date)).filter(Boolean));
  const dates = [1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7]
    .map(n=>offsetDate(dayDate,n)).filter(d=>d>=today && !taken.has(d));
  const candidates = dates.map(date=>({...day,date}));
  const loads = workload(bookings, dates, today, editingId);
  const requested = plannedCount(day, original || {}, dayDate).length;
  if (!requested) return [];
  // Check each candidate individually so adjacent overnight candidates never
  // self-clash. Never assume a duration for a date-only request or a single clock reading.
  const others = rows.filter(d => d && visitDate(d.date) !== dayDate);
  const { id: _id, daySchedule: _ds, ...meta } = original || {};
  const proposed = others.length
    ? [...bookings, { ...meta, status: 'active', daySchedule: others, clientName: 'Other requested day' }]
    : bookings;
  const results = [];
  for (const candidate of candidates) {
    if (plannedCount(candidate,original || {},candidate.date).length !== requested) continue;
    const clashes = overlapWarnings(proposed,[candidate],editingId);
    if (clashes.has(candidate.date) || !assess(loads.get(candidate.date),limit,requested,clientId,true).fits) continue;
    results.push(candidate.date);
    if (results.length===3) break;
  }
  return results;
}

export function visitEdge(booking,date) {
  const {last} = visitBounds(booking,date);
  const first = visitBounds(booking,'0001-01-01').next;
  if (first===date && last===date) return 'One day';
  return first===date ? 'First day' : last===date ? 'Last day' : '';
}

export function businessWeek(bookings, clients, invoices, today) {
  const last = offsetDate(today,6);
  const past = summarizePeriod({bookings,invoices},offsetDate(today,-6),today);
  const valid = bookings.filter(b=>!inactive(b));
  const {days} = planWeek(valid.filter(b=>norm(b?.status)!=='done'),clients,today,0);
  const linked = new Set(invoices.map(i=>i.bookingId).filter(Boolean));
  const unlinked = [], returning = [], history = new Set();
  const bounds = valid.map(b=>visitBounds(b,today));
  valid.forEach((b,i)=>{
    const done = norm(b?.status)==='done';
    if (done && !linked.has(b.id)) unlinked.push(b);
    if (b.clientId && (done || (bounds[i].last && bounds[i].last<today))) history.add(b.clientId);
  });
  valid.forEach((b,i)=>{
    const {next} = bounds[i];
    if (norm(b?.status)!=='done' && history.has(b.clientId) && next && next<=last) returning.push({b,next});
  });
  returning.sort((a,b)=>a.next.localeCompare(b.next));
  return {past,unlinked,returning,estimate:days.reduce((n,d)=>n+d.estimate,0)/100,
    unpriced:days.some(d=>d.unpriced>0)};
}

export function shouldCelebrateAllVisits({ synced, uncertainCount, total, completed, checking }) {
  return Boolean(synced && !uncertainCount && checking && total > 0 && completed === total - 1);
}
