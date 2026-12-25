import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { monthlySchedule } from '../../utils/monthlySchedule';
import './MonthlyList.css';

const thisMonth = () => {
  const now = new Date();
  return now.getFullYear() * 12 + now.getMonth();
};

export default function MonthlyList({ bookings, clients, initialDate }) {
  const [period, setPeriod] = useState(() => initialDate ? Number(initialDate.slice(0,4))*12 + Number(initialDate.slice(5,7))-1 : thisMonth());
  const swipe = useRef(null);
  const year = Math.floor(period / 12);
  const month = period % 12;
  const title = new Date(year, month, 1).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
  const groups = useMemo(() => monthlySchedule(bookings, clients, year, month), [bookings, clients, year, month]);
  const unconfirmed = groups.filter(group => group.lines.some(line => line.status === 'tentative')).length;

  return (
    <section className="month-sheet" aria-label="Monthly client list"
      onTouchStart={event => {
        swipe.current = event.touches.length === 1 ? event.touches[0] : null;
      }}
      onTouchEnd={event => {
        if (!swipe.current) return;
        const dx = event.changedTouches[0].clientX - swipe.current.clientX;
        const dy = event.changedTouches[0].clientY - swipe.current.clientY;
        swipe.current = null;
        if (Math.abs(dx) > 75 && Math.abs(dx) > 2 * Math.abs(dy)) setPeriod(p => p + (dx < 0 ? 1 : -1));
      }}>
      <header>
        <div className="month-switch">
          <button aria-label="Previous month" onClick={() => setPeriod(p => p - 1)}><ChevronLeft size={19} /></button>
          <h2 aria-live="polite">{title}</h2>
          <button aria-label="Next month" onClick={() => setPeriod(p => p + 1)}><ChevronRight size={19} /></button>
        </div>
        {period !== thisMonth() && <button className="month-reset" onClick={() => setPeriod(thisMonth())}>This month</button>}
      </header>
      {groups.length === 0 ? (
        <p className="month-empty">No bookings for {title}.</p>
      ) : (
        <>
          <div className="month-count">
            <strong>{groups.length} {groups.length === 1 ? 'client' : 'clients'}</strong>
            {unconfirmed > 0 && <span>{unconfirmed} to confirm</span>}
          </div>
          <div className="month-labels" aria-hidden="true">
            <span>Client</span><span>Visit dates</span><span>Visits per day</span>
          </div>
          {groups.map(group => {
            const tentative = group.lines.every(line => line.status === 'tentative');
            return (
              <article className="month-client" key={group.key}>
                <h3>{group.name}{tentative && <span className="month-pending">To confirm</span>}</h3>
                <ul>
                  {group.lines.map(line => (
                    <li key={line.id}>
                      <span className="month-dates">{line.range}</span>
                      <div className="month-visits">
                        {line.visits > 0
                          ? <strong>{line.visits}× a day</strong>
                          : line.status !== 'tentative' && <span>Check frequency</span>}
                        {line.everyOther && <span>Every other day</span>}
                        {!tentative && line.status === 'tentative' && <span className="month-pending">To confirm</span>}
                        {line.status === 'done' && <span>Done</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </>
      )}
    </section>
  );
}
