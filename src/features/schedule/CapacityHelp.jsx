import { useMemo, useState } from 'react';
import { nearbyDates } from '../../utils/phase16';
import { fmtDayLabel } from '../../utils/dates';

export default function CapacityHelp({ bookings, days, today, warnings, synced, limit, editingId, clientId }) {
  const [date,select] = useState('');
  const choice = warnings.some(w=>w.date===date) && days.find(d=>d.date===date);
  const alternatives = useMemo(()=>choice && nearbyDates(bookings,choice,days,today,editingId,clientId,limit,synced),
    [bookings,choice,days,today,editingId,clientId,limit,synced]);
  return <div className="phase-capacity">
    {warnings.map(row=><details key={row.date} onToggle={e=>{if(e.currentTarget.open)select(row.date);}}>
      <summary>{fmtDayLabel(row.date)} · {row.reasons.join(', ')}</summary>
      <p>{row.confirmed} booked · {row.tentative} to confirm · {row.requested || '?'} requested · limit {limit}</p>
      {row.entries.map(({booking,count,tentative,times})=><p key={booking.id}>
        {booking.clientName || 'Client'} · {count || '?'} {count===1?'visit':'visits'}{tentative && ' · To confirm'} {times?.filter(Boolean).join(', ')}
      </p>)}
      {synced && (choice?.date===row.date
        ? <p>{alternatives.length ? 'Possible dates for this day only · '+alternatives.map(d=>fmtDayLabel(d)).join(', ') : 'No verified alternative within 7 days.'}</p>
        : <button type="button" className="btn btn-ghost" onClick={()=>select(row.date)}>Find nearby dates</button>)}
    </details>)}
  </div>;
}
