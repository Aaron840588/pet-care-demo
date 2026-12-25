import { useState } from 'react';
import { fmtDate } from '../utils/dates';
import { peso } from '../utils/peso';
import { getServiceLabel } from '../utils/scheduleLogic';
import { STATUS_TEXT, shownStatus } from '../utils/bookingStatus';
import { useBilled } from '../utils/useNotInvoiced';
import { useToday } from '../utils/useToday';

const money = value => '₱' + peso(value);

function Bookings({ label, rows, onRepeat }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(5);
  const today = useToday();
  const billed = useBilled();
  if (!rows.length) return null;
  return <details className="client-history" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{label} ({rows.length}) · {fmtDate(rows[0].date)}</summary>
    {open && rows.slice(0, count).map(({ booking, date }) => <div key={booking.id} className="review-row">
      <span>{fmtDate(date)} · {getServiceLabel(booking)}<br />{STATUS_TEXT[shownStatus(booking, today, billed)] || booking.status}</span>
      {onRepeat && <button type="button" className="btn btn-ghost" onClick={() => onRepeat(booking.id)}>Repeat</button>}
    </div>)}
    {open && count < rows.length && <button className="btn btn-ghost" onClick={() => setCount(n => n + 10)}>Show more</button>}
  </details>;
}

// The profile shows money and visits in separate places, so it asks for one part.
// Unpaid money is always shown outside this block, where no tap is needed.
export default function ClientHistory({ card, ready, onRepeat, part }) {
  const { history, upcoming, balance, total } = card;
  return <div className={"client-stats" + (part ? " plain" : "")}>
    {part !== 'visits' && ready && <div className="client-amounts">
      <span>Booked<b>{money(total)}</b></span>
      <span>Collected<b>{money(balance.collected)}</b></span>
    </div>}
    {part !== 'visits' && balance.ambiguous && <small>Shared name. Unlinked invoices count in Earnings only.</small>}
    {part !== 'money' && <Bookings label="Next visits" rows={upcoming} />}
    {part !== 'money' && <Bookings label="Previous visits" rows={history} onRepeat={onRepeat} />}
  </div>;
}
