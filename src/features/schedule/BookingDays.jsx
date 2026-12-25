import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { TimeFields } from '../../components/VisitTimes';
import { fmtDayLabel } from '../../utils/dates';
import { peso } from '../../utils/peso';
import { dayRows, everyOtherDay } from '../../utils/scheduleLogic';
import { savedTimes } from '../../utils/visitTimes';

const SKIP = '';
const NONE = 'none'; // a visit without a service yet, never shown as "No visit"
const FIRST = 14;

// Every date of the booking, with its own service. "No visit" skips that day.
export default function BookingDays({ days, start, end, skipped, services, savedOption, booking, today, textTimes, setService, skip, setDates, changeDay, applyTimes }) {
  const [all, setAll] = useState(false);
  const rows = dayRows(days, start, end, Object.keys(skipped));
  // In a long stay that already started, today and the next days are never folded away.
  const now = rows.findIndex(row => (row.until || row.date) >= today);
  const shown = all ? rows : rows.slice(0, Math.max(FIRST, now + 7));
  const single = rows.length === 1;
  if (single && textTimes) return null;
  const gaps = rows.some(row => !row.day);
  const other = !gaps && rows.length > 2 ? everyOtherDay(days) : null;
  // Prices of this booking that are not in the list any more can be chosen again on every day,
  // so a day skipped or changed by mistake does not come back with today's price.
  const oldServices = [...new Set([...days, ...Object.values(skipped), ...(booking?.daySchedule || []), booking].map(day => day?.service).filter(Boolean))];
  return <div className="booking-days" role="group" aria-label="Days">
    {!single && <div className="days-head">
      <strong>Days</strong>
      <small>{days.length} {days.length === 1 ? 'day' : 'days'} with a visit</small>
    </div>}
    {shown.map(({ date, until, day }, i) => {
      if (until) return <p key={date} className="day-gap">{fmtDayLabel(date)} to {fmtDayLabel(until)} · No visits</p>;
      const label = fmtDayLabel(date);
      const times = day && savedTimes(day, booking).filter(Boolean).join(' · ');
      return <div key={rows[i - 1]?.date === date ? date + '/' + i : date} className={'day-row' + (day ? '' : ' skipped')}>
        {!single && <>
          <span>{label}</span>
          <select aria-label={label + ' service'} value={day ? day.service || NONE : SKIP}
            onChange={e => (e.target.value === SKIP ? skip([day]) : setService(date, e.target.value, day))}>
            {/* The last day left cannot be skipped: a booking needs one. */}
            {day && !day.service && <option value={NONE} disabled>Choose a service</option>}
            {(!day || days.length > 1) && <option value={SKIP}>No visit</option>}
            {oldServices.map(savedOption)}
            {services.map(s => <option key={s.id} value={`${s.name}|${s.price}`}>{s.name} ₱{peso(s.price)}</option>)}
          </select>
        </>}
        {day && (textTimes ? times && !single && <small>{times}</small>
          : <TimeFields day={day} booking={booking} total={days.length} title={times ? times + ' · Change' : '+ Add time (optional)'}
            applyAll={() => applyTimes(date)} change={updated => changeDay(day, updated)} />)}
      </div>;
    })}
    {rows.length > shown.length && <button type="button" className="btn btn-ghost" onClick={() => setAll(true)}>
      Show {rows.length - shown.length} more {rows.length - shown.length === 1 ? 'day' : 'days'} <ChevronDown size={14} />
    </button>}
    {other && <button type="button" className="btn btn-ghost" onClick={() => skip(days.filter(day => other.includes(day.date)))}>Visit every other day</button>}
    {gaps && !rows.some(row => row.until) && <button type="button" className="btn btn-ghost"
      onClick={() => setDates(rows.filter(row => !row.day).map(row => row.date))}>Visit every day</button>}
  </div>;
}
