import { useMemo } from 'react';
import { useToday } from '../../utils/useToday';
import { useData } from '../../store/DataContext';
import { needsNoInvoice, useNoInvoiceVersion } from '../../utils/useNotInvoiced';
import { businessWeek } from '../../utils/phase16';
import { fmtDayLabel, fmtShort } from '../../utils/dates';
import { peso } from '../../utils/peso';
import InvoiceList from '../../components/InvoiceList';

export default function BusinessWeek({bookings,clients,invoices,go}) {
  const today = useToday();
  const { draftOwner } = useData();
  const version = useNoInvoiceVersion();
  const {past,estimate,unpriced,returning,unlinked:uninvoiced} = useMemo(
    ()=>businessWeek(bookings,clients,invoices,today),[bookings,clients,invoices,today]);
  // "Not needed" in Finish booking counts here too.
  const unlinked = useMemo(() => uninvoiced.filter(b => version >= 0 && !needsNoInvoice(draftOwner, b.id)), [uninvoiced, draftOwner, version]);
  const clientNames = useMemo(() => new Map(clients.map(c => [c.id, c.name])), [clients]);
  const nameOf = b => clientNames.get(b.clientId) || b.clientName || 'Client';
  const returningItems = useMemo(() => returning.map(row => ({
    ...row,
    searchText: [
      clientNames.get(row.b.clientId) || row.b.clientName || 'Client',
      fmtShort(row.next),
      fmtDayLabel(row.next),
      row.b.service,
      row.b.pets,
    ].filter(Boolean).join(' '),
  })), [returning, clientNames]);
  const unlinkedItems = useMemo(() => unlinked.map(b => {
    const labelDate = b.endDate || b.startDate || b.date;
    return {
      ...b,
      searchText: [
        clientNames.get(b.clientId) || b.clientName || 'Client',
        fmtShort(labelDate),
        fmtDayLabel(labelDate),
        fmtShort(b.startDate),
        fmtDayLabel(b.startDate),
        fmtShort(b.endDate),
        fmtDayLabel(b.endDate),
        b.service,
        b.pets,
      ].filter(Boolean).join(' '),
    };
  }), [unlinked, clientNames]);
  const open = b => go('schedule',{filter:b.status || 'all',viewId:b.id});
  return <details className="card money-card phase-week">
    <summary>Last and next 7 days{unlinked.length > 0 && <em>{unlinked.length} done {unlinked.length === 1 ? 'booking' : 'bookings'} to check for an invoice</em>}</summary>
    <p>Last 7 days · {past.visits}{past.uncounted ? ' + unknown' : ''} scheduled visits · {past.clients} clients</p>
    <small>Invoices dated in those 7 days · includes tips in collected</small>
    <div className="phase-amounts">
      <span>Collected <b>₱{peso(past.collected)}</b></span>
      <span>Still to collect <b>₱{peso(past.outstanding)}</b></span>
    </div>
    <p>Next 7 days including today · ₱{peso(estimate)} estimated service value{unpriced && ' + unpriced days'}</p>
    <small>Confirmed booking totals spread across visit dates. May already be invoiced or paid.</small>
    <h3>Returning clients · next 7 days</h3>
    {!returning.length && <small>No matching bookings.</small>}
    <InvoiceList items={returningItems} size={4} label="return visits">{page=>page.map(({b,next})=>
      <button className="review-link" key={b.id} onClick={()=>open(b)}>{nameOf(b)} · {fmtShort(next)}</button>)}</InvoiceList>
    {!!unlinked.length && <>
      <h3>Done · check invoice history first</h3>
      <small>Unlinked invoices may already exist. No charges are created here.</small>
      <InvoiceList items={unlinkedItems} size={4} label="completed bookings">{page=>page.map(b=>
        <button className="review-link" key={b.id} onClick={()=>open(b)}>{nameOf(b)} · {fmtShort(b.endDate || b.startDate || b.date) || 'Review'}</button>)}</InvoiceList>
    </>}
  </details>;
}
