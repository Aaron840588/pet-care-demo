import CapacityHelp from './CapacityHelp';
import CopyButton from '../../components/CopyButton';
import { openDatesMessage } from '../../utils/bookingMessages';
import { TimeLabels } from '../../components/VisitTimes';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { calendarDate, generateDateRange, todayLocalStr } from '../../utils/dates';
import { peso } from '../../utils/peso';
import { makeDay } from '../../utils/scheduleLogic';
import { assess, dayNames, repeatDates, repeatOptions, workload } from '../../utils/workload';
import { frequency } from '../../utils/monthlySchedule';
import { useBackClose } from '../../utils/useBackClose';
import { byTime } from '../../utils/visitTimes';
import './workload.css';

const asDate = date => new Date(date + 'T12:00:00');
const dayLabel = date => asDate(date).toLocaleDateString('en-PH', {
  weekday: 'short', month: 'short', day: 'numeric',
});
const monthPrefix = (year, month) => year + '-' + String(month + 1).padStart(2, '0') + '-';
const serviceKey = service => service.name + '|' + service.price;

function level(day, limit, synced) {
  if (!synced || day.unknown) return 'unknown';
  if (day.confirmed >= limit) return 'full';
  if (day.tentative || (day.confirmed > 0 && day.confirmed === limit - 1)) return 'busy';
  return day.confirmed ? 'booked' : 'free';
}

export default function Workload({ initialDate, bookings, clients, services, limit, changeLimit, synced, today, onReview, onHold }) {
  const safeInitial = calendarDate(initialDate) || calendarDate(today) || todayLocalStr();
  const [selected, setSelected] = useState(safeInitial);
  const [start, setStart] = useState(safeInitial);
  const [end, setEnd] = useState(safeInitial);
  const [pattern, setPattern] = useState('daily');
  const [weekdays, setWeekdays] = useState([]);
  const [clientId, setClientId] = useState('');
  const [choice, setChoice] = useState('');
  const [excluded, setExcluded] = useState([]);
  // Next to the calendar on a wide screen. On a phone it opens from a chosen date.
  const [wide] = useState(() => window.matchMedia('(min-width: 1051px)').matches);
  const [checking, setChecking] = useState(wide);
  const [jump, setJump] = useState(0);
  const checker = useRef(null);
  const calendar = useRef(null);
  const swipe = useRef(null);
  useBackClose(checking && !wide, () => setChecking(false));
  useEffect(() => { if (jump) checker.current?.scrollIntoView({ block: 'start' }); }, [jump]);
  const year = asDate(selected).getFullYear();
  const month = asDate(selected).getMonth();
  const prefix = monthPrefix(year, month);
  const title = asDate(selected).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
  const names = useMemo(() => new Map(clients.map(c => [c.id, c.name])), [clients]);
  const days = useMemo(() => workload(bookings,
    generateDateRange(prefix + '01', prefix + new Date(year, month + 1, 0).getDate()), today),
  [bookings, year, month, prefix, today]);
  const day = days.get(selected) || { date: selected, confirmed: 0, tentative: 0, unknown: 0, entries: [] };
  const slots = limit - day.confirmed - day.tentative;
  const open = synced ? [...days.values()].filter(row => row.date >= today && !row.unknown && row.confirmed + row.tentative < limit).map(row => row.date) : [];
  const move = delta => {
    const next = new Date(year, month + delta, 1);
    setSelected(monthPrefix(next.getFullYear(), next.getMonth()) + '01');
  };
  // What they chose can get another price or name meanwhile. They choose again, it never becomes the first service.
  const gone = !!choice && !services.some(s => serviceKey(s) === choice);
  const service = gone ? '' : choice || (services.length ? serviceKey(services[0]) : '');
  const count = frequency({ service }, {});
  const { dates, error } = useMemo(() => repeatDates(start, end, pattern, weekdays), [start, end, pattern, weekdays]);
  const loads = useMemo(() => workload(bookings, dates, today), [bookings, dates, today]);
  const rows = dates.map(date => {
    const load = loads.get(date);
    return { ...load, ...assess(load, limit, count, clientId, synced) };
  });
  const chosen = rows.filter(row => !excluded.includes(row.date));
  const conflicts = chosen.filter(row => !row.fits).length;
  const toggle = (list, item) => list.includes(item) ? list.filter(v => v !== item) : [...list, item];
  const chooseDate = () => {
    setStart(selected);
    setEnd(selected);
    setExcluded([]);
    setPattern('daily');
    setChecking(true);
    setJump(n => n + 1);
  };

  return (
    <div className="workload">
      <section className="wl-panel" ref={calendar} aria-label="Workload calendar">
        {!synced && <p className="wl-alert" role="status">Booking sync incomplete. Reconnect before confirming availability.</p>}
        <div className="wl-row wl-month">
          <button aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft size={19} /></button>
          <h2 aria-live="polite">{title}</h2>
          <button aria-label="Next month" onClick={() => move(1)}><ChevronRight size={19} /></button>
        </div>
        <div className="wl-grid"
          onTouchStart={e => { swipe.current = e.touches.length === 1 ? e.touches[0] : null; }}
          onTouchEnd={e => {
            if (!swipe.current) return;
            const dx = e.changedTouches[0].clientX - swipe.current.clientX;
            const dy = e.changedTouches[0].clientY - swipe.current.clientY;
            swipe.current = null;
            if (Math.abs(dx) > 75 && Math.abs(dx) > 2 * Math.abs(dy)) move(dx < 0 ? 1 : -1);
          }}>
          {dayNames.map(name => <span key={name}>{name}</span>)}
          {[...days.values()].map((item, i) => (
            <button key={item.date} style={i ? undefined : { gridColumnStart: asDate(item.date).getDay() + 1 }}
              data-level={level(item, limit, synced)} aria-pressed={item.date === selected}
              aria-current={item.date === today ? 'date' : undefined}
              aria-label={`${dayLabel(item.date)}, ${item.confirmed} booked, ${item.tentative} to confirm${item.unknown ? ', check count' : ''}`}
              onClick={() => setSelected(item.date)}>
              <b>{i + 1}</b>
              <small>{item.confirmed + item.tentative || (item.unknown ? 0 : '\u00a0')}{item.unknown ? '+?' : item.tentative ? '*' : ''}</small>
            </button>
          ))}
        </div>
        <div className="wl-key">
          <span data-level="booked">Booked</span><span data-level="busy">Almost full or to confirm*</span>
          <span data-level="full">Full</span>
          {[...days.values()].some(item => item.unknown) && <span data-level="unknown">? Check count</span>}
        </div>
        <div className="wl-row wl-selected">
          <h2>{dayLabel(selected)}</h2>
          <button className="wl-link" onClick={() => setSelected(today)}>Today</button>
        </div>
        <p className="wl-count">{day.confirmed} booked · {day.tentative} to confirm · <strong>
          {!synced || day.unknown ? 'Check availability' : slots < 0 ? `${-slots} over limit` : slots ? `${slots} free` : 'Full'}
        </strong></p>
        {byTime(day.entries).map(({ booking, count: visits, tentative, times, separateTimes }, i) =>
          <div key={booking.id + '-' + i} className="wl-row wl-person">
            <span>{names.get(booking.clientId) || booking.clientName || 'Client'}<TimeLabels count={visits} separateTimes={separateTimes} times={times} /></span>
            <strong>{tentative ? 'To confirm · ' : ''}{visits ? visits + '×' : 'Check count'}</strong>
          </div>)}
        <button className="btn btn-lime wl-wide" onClick={chooseDate}>Check dates or repeat from {dayLabel(selected)}</button>
        {open.length > 0 && <CopyButton className="btn btn-ghost wl-wide" text={openDatesMessage(open)}>Copy my open dates</CopyButton>}
        <details className="wl-limit">
          <summary>Daily limit · {limit} {limit === 1 ? 'visit' : 'visits'}</summary>
          <div className="wl-row">
            <span>Most visits you want in one day. Visits to confirm count too.</span>
            <div className="wl-step">
              <button aria-label="Decrease daily limit" disabled={limit <= 1} onClick={() => changeLimit(limit - 1)}><Minus size={16} /></button>
              <strong aria-live="polite">{limit}</strong>
              <button aria-label="Increase daily limit" disabled={limit >= 99} onClick={() => changeLimit(limit + 1)}><Plus size={16} /></button>
            </div>
          </div>
          <p className="wl-note">Saved on this phone.</p>
        </details>
      </section>

      {checking && <section className="wl-panel" ref={checker} aria-label="Availability checker">
        <h2>Check dates</h2>
        <p className="wl-note">See if the dates are free, then book them.</p>
        <div className="wl-range">
          <label>From<input type="date" value={start} onChange={e => {
            const value = e.target.value;
            setStart(value);
            if (value > end || start === end) setEnd(value);
            setExcluded([]);
          }} /></label>
          <label>Through<input type="date" value={end} min={start} onChange={e => {
            setEnd(e.target.value); setExcluded([]);
          }} /></label>
        </div>
        <label>Repeat<select value={pattern} onChange={e => { setPattern(e.target.value); setExcluded([]); }}>
          {Object.entries(repeatOptions).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select></label>
        {pattern === 'custom' && <div className="wl-week" role="group" aria-label="Repeat on">
          {dayNames.map((name, i) => <button key={name} aria-pressed={weekdays.includes(i)}
            onClick={() => { setWeekdays(toggle(weekdays, i)); setExcluded([]); }}>{name}</button>)}
        </div>}
        <label>Service<select value={service} onChange={e => setChoice(e.target.value)}>
          {gone && <option value="" disabled>{choice.split('|')[0]} changed · choose again</option>}
          {services.map(s => <option key={s.id} value={serviceKey(s)}>{s.name} · ₱{peso(s.price)}</option>)}
        </select></label>
        <label>Client<select value={clientId} onChange={e => setClientId(e.target.value)}>
          <option value="">Choose later</option>
          {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        {error ? <p className="wl-alert" role="alert">{error}</p> : <>
          <div className="wl-result" aria-live="polite">
            <strong>{chosen.length} {chosen.length === 1 ? 'date' : 'dates'} selected · {count ? chosen.length * count + (chosen.length * count === 1 ? ' visit' : ' visits') : 'Check visit count'}</strong>
            <p>{!chosen.length ? 'Select at least one date.' : !synced ? 'Waiting for booking sync.'
              : conflicts ? conflicts === 1 ? '1 date needs review.' : `${conflicts} dates need review.`
                : rows.length > 1 ? 'All selected dates fit.'
                  : rows[0].left === count ? 'It fits exactly.' : `It fits. ${rows[0].left - count} left after.`}</p>
          </div>
          {!!conflicts && synced && <CapacityHelp {...{bookings,today,synced,limit,clientId}}
            warnings={chosen.filter(row=>!row.fits).map(row=>({...row,requested:count}))}
            days={chosen.map(row=>makeDay(row.date,service))} />}
          {rows.length > 1 && <details className="wl-skip">
            <summary>Skip some dates{rows.length > chosen.length && ` · ${rows.length - chosen.length} skipped`}</summary>
            <p className="wl-note">Uncheck a date to skip it.</p>
          <div className="wl-results">
            {rows.map(row => <label key={row.date} className="wl-choice">
              <input type="checkbox" checked={!excluded.includes(row.date)} aria-label={dayLabel(row.date)}
                onChange={() => setExcluded(toggle(excluded, row.date))} />
              <span>{dayLabel(row.date)}<small>{row.confirmed} booked · {row.tentative} to confirm</small></span>
              <strong className={row.fits ? 'wl-ok' : 'wl-warn'}>{excluded.includes(row.date) ? 'Skipped' : row.fits
                ? row.left === count ? 'Fits exactly' : `${row.left - count} left after` : row.reasons.join(' · ')}</strong>
            </label>)}
          </div>
          </details>}
          {chosen.length > 120 && <p className="wl-alert">Select up to 120 visit dates per booking. No dates have been dropped.</p>}
          <button disabled={!chosen.length || chosen.length > 120 || !service} className="btn btn-lime wl-wide"
            onClick={() => onReview(chosen.map(row => makeDay(row.date, service)), clientId)}>
            Review booking
          </button>
          {onHold && <button disabled={!chosen.length || chosen.length > 120 || !service} className="btn btn-ghost wl-wide"
            onClick={() => onHold(chosen.map(row => makeDay(row.date, service)), clientId)}>
            Hold these dates
          </button>}
          <p className="wl-note">Nothing is saved yet. You check it first.</p>
        </>}
        {!wide && <button className="wl-link wl-back" onClick={() => { setChecking(false); calendar.current.scrollIntoView(); }}>Back to calendar</button>}
      </section>}
    </div>
  );
}
