import { PawPrint } from 'lucide-react';
import { useReportDrafts } from '../utils/useReportDrafts';
import { reportBegun, reportProgress } from '../utils/phase16';
import { reportSlots } from '../utils/reportQueue';
import { reviewDay, visitsFirst } from '../utils/daySafety';
import { bookingHasVisitOnDate } from '../utils/scheduleLogic';
import { useEffect, useMemo, useState } from 'react';
import { useData } from '../store/DataContext';
import { reviewItems } from '../utils/dailyReview';
import { dailyVisits } from '../utils/visitProgress';
import { fmtShort } from '../utils/dates';

import FinishSheet from '../features/schedule/FinishSheet';
import { needsNoInvoice, useNoInvoiceVersion } from '../utils/useNotInvoiced';
import { bookingsToFinish } from '../utils/finishBooking';
import ReportReview from './ReportReview';
import MissedVisits from './MissedVisits';
import { offsetDate } from '../utils/visitPlanning';
import { STATUS_TEXT, shownStatus } from '../utils/bookingStatus';

function List({ title, rows, children, expanded = false, first = 6 }) {
  const [limit, setLimit] = useState(first);
  if (!rows.length) return null;
  return <details className="review-group" open={expanded}>
    <summary>{title} ({rows.length})</summary>
    {rows.slice(0, limit).map(children)}
    {limit < rows.length && <button className="btn btn-ghost" onClick={() => setLimit(n => n + 10)}>Show more</button>}
  </details>;
}

export default function DayReview({ today, visits, open, locateVisit, setActiveTab, setPlanTab, unpaid, balance, queue, synced, onBalance }) {
  const { bookings, invoices, clients, draftOwner, invoicesCurrent } = useData();
  const [finishing, setFinishing] = useState(null);
  const noInvoiceVersion = useNoInvoiceVersion();
  const finish = useMemo(() => bookingsToFinish({ bookings, invoices, clients, today,
    noInvoice: id => noInvoiceVersion >= 0 && needsNoInvoice(draftOwner, id) }), [bookings, invoices, clients, today, draftOwner, noInvoiceVersion]);
  const { keys, tomorrow } = useMemo(() => reviewItems(bookings, invoices, clients, today),
    [bookings, invoices, clients, today]);
  const tomorrowRows = useMemo(() => dailyVisits(bookings, clients, tomorrow), [bookings, clients, tomorrow]);
  const reports = bookings.filter(b => b.status === 'done' && bookingHasVisitOnDate(b, today));
  const drafts = useReportDrafts(draftOwner);
  const [,refresh] = useState(0);
  const reportRows = [...visits.map(v => v.booking), ...reports];
  useEffect(() => {
    const update = () => refresh(v => v + 1);
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  // Stays open when the signal drops for a moment.
  const finishSheet = finishing && <FinishSheet booking={finishing} today={today} go={setActiveTab} close={() => setFinishing(null)} />;
  if (!synced || !invoicesCurrent) return <>{finishSheet}<div className="day-warning" role="status">
    Reconnect to verify visits, balances and keys before finishing the day.
  </div></>;
  const checks = visits.flatMap(v => v.checks);
  const done = checks.filter(c => c.checked).length;
  const uncertain = visits.some(v => v.uncertain);
  const slots = reportRows.flatMap(b=>reportSlots(draftOwner,b,today));
  const progress = new Map(slots.map(slot=>[slot.key,reportProgress(slot,drafts)]));
  const openReport = slot => open(slot.booking,'report',slot.index,progress.get(slot.key)?.draftId);
  // A report counts only once they began it.
  let remaining;
  try {
    remaining = visitsFirst(reviewDay(draftOwner, reportRows, today, localStorage)
      .map(slot => ({ ...slot, report: reportBegun(progress.get(slot.key)) })).filter(slot => slot.visit || slot.report));
  } catch { remaining = null; }
  const sent = slots.filter(slot => progress.get(slot.key).sent).length;
  const totalReports = sent + slots.filter(slot => reportBegun(progress.get(slot.key))).length;
  const others = [keys.length && keys.length + (keys.length === 1 ? ' key' : ' keys') + ' to return'].filter(Boolean).join(' · ');
  const next = remaining?.find(slot=>slot.visit) || remaining?.[0];
  // Requests whose dates passed without an answer. Everything else is under finish.
  const unanswered = queue.overdue.filter(b => b.status === 'tentative');
  const overdue = unanswered[0];
  const action = next ? [next.visit?'Visit':'Report',next.booking.clientName,
    ()=>next.visit?locateVisit(next):openReport(next)]
    : finish.length ? ['Finish booking',finish[0].booking.clientName,()=>setFinishing(finish[0].booking)]
    : keys.length ? ['Return key',keys[0].name,()=>setActiveTab('keys',{clientId:keys[0].id})]
    : overdue ? ['Check old request',overdue.clientName,()=>setActiveTab('schedule',{viewId:overdue.id,filter:overdue.status})]
    : unpaid.length ? ['Unpaid invoices',balance,onBalance] : null;
  return <section className="day-review card">
    {finishSheet}
    <h2>Finish the day</h2>
    <div className="close-progress">
      <label>Visits · {done}/{checks.length}{uncertain && ' + ?'}
        <progress value={done} max={checks.length || 1}/></label>
      {totalReports > 0 && <label>Reports · {sent}/{totalReports}
        <progress value={sent} max={totalReports}/></label>}
    </div>
    {action && remaining && <button className="btn btn-lime continue-day" onClick={action[2]}>
      Next: {action[0]} · {action[1] || 'Client'}{next?.index ? ' · Visit '+next.index : ''}
    </button>}
    {!!checks.length && !uncertain && done===checks.length && remaining && sent===totalReports &&
      <p className="paws-done" role="status"><PawPrint size={20}/> {totalReports ? 'Visits & reports done!' : 'All visits done!'}</p>}
    {remaining ? <List expanded first={3} title="Left to do today" rows={remaining}>{slot =>
      <div className="review-row" key={slot.key}>
        <span>{slot.booking.clientName || 'Client'} · {slot.index ? 'Visit ' + slot.index : 'Check count'}
          {slot.time && ' · ' + slot.time}
          <br /><small>{[slot.visit && 'Visit not ticked', slot.report && 'Report not sent yet'].filter(Boolean).join(' · ')}</small>
        </span>
        {slot.visit
          ? <button className="btn btn-ghost" onClick={() => locateVisit(slot)}>Go to visit</button>
          : <button className="btn btn-ghost" onClick={() => openReport(slot)}>Report</button>}
      </div>
    }</List> : <p role="alert">Report checks unavailable. Review the checklist and your messages.</p>}
    <MissedVisits key={today} date={offsetDate(today, -1)} />
    <List expanded first={3} title="Bookings to finish" rows={finish}>{row =>
      <div className="review-row" key={row.booking.id}>
        <span>{row.booking.clientName || 'Client'} · {row.last === today ? 'Last day today' : 'Ended ' + fmtShort(row.last)}
          <br /><small>{[!row.billed && 'No invoice', row.keyHeld && 'Key with you'].filter(Boolean).join(' · ')}</small>
        </span>
        <button className="btn btn-ghost" onClick={() => setFinishing(row.booking)}>Finish</button>
      </div>
    }</List>
    <List expanded first={3} title="Old requests to answer" rows={unanswered}>{b =>
      <div className="review-row" key={b.id}><span>{b.clientName} · {fmtShort(b.last)} · {STATUS_TEXT[shownStatus(b, today)] || b.status}</span>
        <button className="btn btn-ghost" onClick={() => setActiveTab('schedule', { viewId: b.id, filter: b.status })}>Review</button>
      </div>
    }</List>
    {!!unpaid.length && <button className="review-link" onClick={onBalance}>Unpaid invoices ({unpaid.length}) · {balance}</button>}
    <details className="review-group review-more">
    <summary>Reports &amp; keys to return{others && <small>{others}</small>}</summary>
    <ReportReview progress={progress} onChange={() => refresh(v => v+1)} bookings={bookings} today={today} current={reportRows} owner={draftOwner} go={setActiveTab} />
    <List title="Keys to review for return" rows={keys}>{c =>
      <div className="review-row" key={c.id}><span>{c.name}</span>
        <button className="btn btn-ghost" onClick={() => setActiveTab('keys', { clientId: c.id })}>Review key</button>
      </div>
    }</List>
    </details>
    <button className="btn btn-ghost continue-day" onClick={() => setPlanTab('Tomorrow')}>Prepare for tomorrow · {tomorrowRows.length} {tomorrowRows.length === 1 ? 'booking' : 'bookings'}</button>
  </section>;
}
