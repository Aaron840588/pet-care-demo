import { plannedCount } from '../utils/visitProgress';
import { displayTimes, setEnd, setClock, timeLine, timedVisits, validClock } from '../utils/visitTimes';
import { fmtDayLabel } from '../utils/dates';

export function TimeFields({ day, booking, change, total = 1, applyAll, title }) {
  const times = Array.isArray(day.visitTimes) ? day.visitTimes : [];
  const count = plannedCount(day, booking || {}, day.date).length;
  const length = Math.min(24, Math.max(1, count, times.length));
  return <details className="clock-fields">
    <summary>{title || (times.some(validClock) ? 'Edit visit times' : '+ Add time (optional)')}</summary>
    {Array.from({length}, (_,i) => <div key={i}>
      <label>Visit {i+1}
        <input type="time" aria-label={fmtDayLabel(day.date) + ' visit ' + (i+1) + ' time'}
          value={validClock(times[i]) ? times[i] : ''}
          onChange={e => change(setClock(day,i,e.target.value))} />
      </label>
      {times[i] && <button type="button" className="btn btn-ghost"
        aria-label={'Clear visit ' + (i+1) + ' time'} onClick={() => change(setClock(day,i,''))}>Clear</button>}
      {validClock(times[i]) && <label className="clock-end">End (optional)
        <input type="time" aria-label={fmtDayLabel(day.date) + ' visit ' + (i+1) + ' end'}
          value={day.visitEnds?.[i] || ''} onChange={e => change(setEnd(day,i,e.target.value))} />
      </label>}
      {day.visitEnds?.[i] && <button type="button" className="btn btn-ghost"
        aria-label={'Clear visit ' + (i+1) + ' end'} onClick={() => change(setEnd(day,i,''))}>Clear end</button>}
      {day.visitEnds?.[i] && day.visitEnds[i] < times[i] && <small>Ends the next day.</small>}
    </div>)}
    {applyAll && total > 1 && times.slice(0, count || times.length).some(validClock) &&
      <button type="button" className="btn btn-ghost clock-all" onClick={applyAll}>Use for all {total} days</button>}
    {!count && <small>For custom services, set the visit count in Today first to see more slots.</small>}
    {!!count && times.length > count && <small>This service has {count} {count === 1 ? 'visit' : 'visits'}, so only the first {count === 1 ? 'time is' : count + ' times are'} used.</small>}
  </details>;
}

export function TimeLabels({ times, day, booking, count, separateTimes }) {
  if (!times?.length) return null;
  const labels = displayTimes(times,day,booking,count,separateTimes);
  return <span className="visit-clock">{timeLine(labels)}</span>;
}

export function BarTimes({ rows, selected }) {
  const visits = timedVisits(rows);
  if (!visits.length) return null;
  const visible = selected ? visits : visits.slice(0,2);
  return <span className="bar-times">
    {visible.map(({ id, index, name, label, tentative }) =>
      <span key={id + '/' + index}><span>{label}</span><span>{name}{tentative ? ' · To confirm' : ''}</span></span>)}
    {selected && rows.map(({ booking, name, times, separateTimes, count, visits: planned, tentative }) => {
      const remaining = (count ?? planned ?? 0) - (times?.filter(Boolean).length || 0);
      if (times?.length && (remaining <= 0 || !separateTimes)) return null;
      return <span key={'date/' + booking.id}><span>Date only</span>
        <span>{name || booking.clientName || 'Client'}{remaining > 1 ? ' ×' + remaining : ''}{tentative ? ' · To confirm' : ''}</span>
      </span>;
    })}
    {visits.length > visible.length && <span>+{visits.length - visible.length} more</span>}
  </span>;
}
