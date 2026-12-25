import { useState } from 'react';
import { useToast } from '../../components/Toast';
import { fmtShort } from '../../utils/dates';
import { peso } from '../../utils/peso';
import { useData } from '../../store/DataContext';
import { typedInvoice } from '../../utils/finishBooking';
import { useToday } from '../../utils/useToday';
import { useNotInvoiced } from '../../utils/useNotInvoiced';

// Finished stays with no invoice, at the start of Invoice Builder. Older ones are one line.
export default function NotInvoiced({ onPick }) {
  const toast = useToast();
  const { invoices } = useData();
  const today = useToday();
  const { rows, older, dismiss } = useNotInvoiced();
  const [all, setAll] = useState(false);
  const [old, setOld] = useState(0); // how many older ones are shown
  if (!rows.length && !older.length) return null;
  const hide = booking => {
    if (!dismiss(booking.id)) return toast('This phone could not save that.', 'warning');
    toast('Taken off this list. The booking stays in Schedule.');
  };
  const line = ({ booking, last }) => {
    const typed = typedInvoice(booking, invoices, today);
    return <div className="review-row" key={booking.id}>
      <span>{booking.clientName || 'Client'}<small>Ended {fmtShort(last)}{Number(booking.total) > 0 && ` · ₱${peso(booking.total)}`}</small>
        {typed && <small className="maybe-billed">Already billed? Invoice saved {fmtShort(typed.dateSaved)}</small>}</span>
      <button type="button" className="btn btn-ghost" onClick={() => hide(booking)}>Not needed</button>
      <button type="button" className="btn btn-dark" onClick={() => onPick(booking.id)}>Invoice</button>
    </div>;
  };
  return <div className="not-invoiced">
    {rows.length > 0 && <h3>Not invoiced yet</h3>}
    {(all ? rows : rows.slice(0, 3)).map(line)}
    {!all && rows.length > 3 && <button type="button" className="btn btn-ghost" onClick={() => setAll(true)}>Show all {rows.length}</button>}
    {older.length > 0 && <details onToggle={event => setOld(event.currentTarget.open ? 10 : 0)}>
      <summary>Older stays with no invoice · {older.length}</summary>
      {older.slice(0, old).map(line)}
      {old > 0 && old < older.length && <button type="button" className="btn btn-ghost" onClick={() => setOld(n => n + 10)}>Show more</button>}
    </details>}
  </div>;
}
