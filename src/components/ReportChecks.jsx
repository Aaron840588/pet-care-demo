import { useEffect, useMemo, useState } from 'react';
import { reportState } from '../utils/reportQueue';
import { fmtShort } from '../utils/dates';

export function ReportChecks({ slots, title, compact, open, onChange, progress }) {
  const [limit,setLimit] = useState(6);
  const [version,refresh] = useState(0);
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    const sync = () => refresh(v => v+1);
    window.addEventListener('storage',sync);
    return () => window.removeEventListener('storage',sync);
  },[]);
  const status = useMemo(() => {
    try { return { version, states:slots.map(slot => reportState(slot,localStorage)) }; }
    catch { return { version, states:[], unavailable:true }; }
  },[slots,version]);
  const sent = status.states.filter(s => s === 'sent').length;
  function change(slot,checked) {
    try {
      localStorage.setItem(slot.key,checked ? '1' : '0');
      setFailed(false);
      refresh(v=>v+1);
      onChange?.();
    } catch { setFailed(true); }
  }
  if (!slots.length && compact) return null;
  return <details className="review-group report-slots">
    <summary>{title} · {status.unavailable ? 'Check storage' : sent ? sent + ' of ' + slots.length + ' sent' : 'optional'}</summary>
    <small>Tick after sending. Saved on this device only.</small>
    {(failed || status.unavailable) && <p role="alert">Check your messages. Report tracking unavailable.</p>}
    {slots.slice(0,limit).map((slot,i) => <div className="review-row" key={slot.key}>
      <label><input type="checkbox" disabled={status.unavailable} checked={status.states[i]==='sent'}
        onChange={e=>change(slot,e.target.checked)} />
        <span>{!compact && (slot.booking.clientName || 'Client') + ' · ' + fmtShort(slot.date) + ' · '}
        {slot.count ? 'Visit ' + slot.index : 'Whole day · visit count unknown'}{slot.time && ' · ' + slot.time}
        {slot.done && ' · Done'}
        {progress && status.states[i] !== 'day-marked' && progress.get(slot.key)?.label && progress.get(slot.key).label !== 'Not ticked' && <small> · {progress.get(slot.key).label}</small>}
        {status.states[i]==='day-marked' && <small> Previous day-level tick. Check messages before sending.</small>}
        </span>
      </label>
      <button className="btn btn-ghost" onClick={()=>open(slot)}>Report</button>
    </div>)}
    {limit < slots.length && <button className="btn btn-ghost" onClick={()=>setLimit(limit+10)}>Show more</button>}
  </details>;
}
