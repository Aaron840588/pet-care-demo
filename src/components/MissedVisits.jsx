import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { useData } from '../store/DataContext';
import { missedVisits, unticked } from '../utils/missedVisits';
import { fmtDayLabel } from '../utils/dates';
import { visitDay } from '../utils/visitDays';
import { validClock } from '../utils/visitTimes';
import { useToast } from './Toast';

// Visits from yesterday that were never ticked. Nothing is ticked unless the sitter taps
// it, and a tick writes the same single check as Today's list.
// `night`: just after midnight, on Today, when the day has already changed.
export default function MissedVisits({ date, night }) {
  const { bookings, clients, setVisit } = useData();
  const toast = useToast();
  const [touched, setTouched] = useState(() => new Set());
  const rows = useMemo(() => missedVisits(bookings, clients, date, touched), [bookings, clients, date, touched]);
  if (!rows.length) return null;
  const left = unticked(rows);
  // An older typed time belongs to the whole day, so with two visits it is never put on one of them.
  const timeOf = ({ booking, times, checks }, i) =>
    (checks.length === 1 || visitDay(booking, date)?.visitTimes?.some(validClock)) && times?.[i];
  const change = (booking, key, value) => {
    setTouched(ids => new Set(ids).add(booking.id));
    setVisit(booking, key, value).catch(() => toast('Visit change failed. Check the list and retry.', 'error'));
  };
  return <details className={'review-group missed-visits' + (night ? ' card' : '')}>
    <summary>{night ? 'Last night' : 'Yesterday'} · {left ? `not ticked (${left})` : 'all ticked'}</summary>
    <small>{fmtDayLabel(date)} · Tick only the visits you did.</small>
    {rows.map(({ booking, name, service, checks, custom, countKey, times }) => <div className="review-row" key={booking.id}>
      <span>{name}<br /><small>{service}</small></span>
      {custom && <select aria-label={`${name} visits yesterday`} value={checks.length || ''}
        onChange={event => change(booking, countKey, Number(event.target.value))}>
        <option disabled value="">Visits?</option>
        {Array.from({ length: 24 }, (_, i) => <option key={i} value={i + 1}
          disabled={checks.slice(i + 1).some(check => check.checked)}>{i + 1}</option>)}
      </select>}
      {!!checks.length && <div className="visit-checks">
        {checks.map((check, i) => <button type="button" key={check.key} aria-pressed={check.checked}
          aria-label={`${name} yesterday visit ${i + 1}`} onClick={() => change(booking, check.key, !check.checked)}>
          <span>{check.checked && <Check size={15} />}</span><b>{check.checked ? 'Undo' : 'Visit'} {i + 1}{timeOf({ booking, times, checks }, i) && <small>{times[i]}</small>}</b>
        </button>)}
      </div>}
    </div>)}
  </details>;
}
