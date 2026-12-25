import { firstClients, oldPrep } from '../../utils/assistant';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useData } from '../../store/DataContext';
import { useToast } from '../../components/Toast';
import PrepCard from '../../components/PrepPanel';
import DayStory from './DayStory';
import WeekGrid from './WeekGrid';
import MonthlyList from '../schedule/MonthlyList';
import { capacity, planWeek, reply } from '../../utils/planner';
import { dailyLimit, offsetDate } from '../../utils/visitPlanning';
import { calendarDate, fmtShort, fmtDate, fmtDayLabel } from '../../utils/dates';
import { feedsCurrent } from '../../utils/liveReads';
import { useBackClose } from '../../utils/useBackClose';
import TapAgainButton from '../../components/TapAgainButton';
import { areaOf, visitBounds } from '../../utils/dailyReview';
import { thingsToBring } from '../../utils/errandBilling';
import { loadAreaOrder, loadRouteMode, routeRows, routeLink } from '../../utils/routeOrder';
import { byTime } from '../../utils/visitTimes';
import { peso } from '../../utils/peso';
import './planner.css';

const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

function DayTools({ day, limit, synced }) {
  const toast = useToast();
  const message = reply(day,limit,synced);
  const [manual,setManual] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast('Availability copied. Review before sending.');
    } catch { setManual(true); }
  }
  return <>
    <div className="plan-actions">
      {message && <button onClick={copy}>Copy availability</button>}
      {synced && <details>
        <summary>Private estimate</summary>
        <p>₱{peso(day.estimate/100)} estimated · Confirmed totals split across scheduled dates. Payments and invoices stay unchanged.</p>
        {!!day.unpriced && <p>{plural(day.unpriced,'booking')} without a usable price excluded.</p>}
      </details>}
    </div>
    {manual && message && <textarea aria-label="Availability reply" readOnly rows={4} value={message} onFocus={e=>e.target.select()} />}
  </>;
}

export default function GlancePanel({ today, tab, planner, setPlanner, go, onEdit, onMessage }) {
  const { bookings, clients, errands, feeds, isDemo, draftOwner, syncStatus } = useData();
  const tomorrow = tab === 'Tomorrow';
  const [view,setView] = useState('day'); // Week tab: day, client or month
  const monthly = !tomorrow && view === 'month';
  useBackClose(!tomorrow && view !== 'day', () => setView('day'));
  const { offset, index } = tomorrow ? {offset:0,index:1}
    : planner?.today === today ? planner : {offset:0,index:0};
  const select = (offset,index) => setPlanner({today,offset,index});
  const { days, totals, people } = useMemo(()=>planWeek(bookings,clients,today,offset),[bookings,clients,today,offset]);
  const synced = isDemo || (syncStatus === 'online' && feedsCurrent(feeds, ['bookings', 'clients']));
  const day = days[index];
  const limit = useMemo(() => dailyLimit(draftOwner), [draftOwner]);
  const [prepared, setPrepared] = useState(()=>new Set());
  const report = useCallback((id,ready)=>setPrepared(prev=>{
    if (prev.has(id)===ready) return prev;
    const next = new Set(prev);
    if (ready) next.add(id); else next.delete(id);
    return next;
  }),[]);
  const first = useMemo(()=>tomorrow && synced ? firstClients(bookings,day.date) : null,[tomorrow,synced,bookings,day.date]);
  const continuing = useMemo(() => {
    if (!tomorrow) return null;
    // Any later stay counts: the sitter keeps the key for that one.
    return new Set(bookings.filter(b => b.clientId && !['tentative', 'done', 'cancelled', 'canceled'].includes(b.status)
      && visitBounds(b, day.date).last > day.date).map(b => b.clientId));
  }, [tomorrow, bookings, day.date]);
  const bring = useMemo(() => thingsToBring(errands), [errands]);
  const confirmed = useMemo(()=>tomorrow ? day.rows.filter(row=>!row.tentative) : [],[tomorrow,day]);
  const readyCount = confirmed.filter(row=>prepared.has(row.booking.id)).length;
  const toast = useToast();
  const [oldTicks,setOldTicks] = useState([]);
  function findOldTicks() {
    try {
      const old = oldPrep(localStorage,draftOwner,today);
      setOldTicks(old);
      if (old.length) return true;
      toast('No ticks older than 90 days.');
    } catch { toast('Phone storage unavailable. Try again later.','error'); }
    return false;
  }
  function clearOldTicks() {
    try {
      for (const {key,value} of oldTicks) if (localStorage.getItem(key)===value) localStorage.removeItem(key);
      toast('Old ticks cleared.');
    } catch { toast('Phone storage unavailable. Try again later.','error'); }
  }
  const detail = useRef(null);
  const areaOrder = useMemo(() => loadAreaOrder(draftOwner), [draftOwner]);
  // Same order as Today: by time, or by area when the sitter chose that there.
  const groups = useMemo(()=>loadRouteMode(draftOwner) ? routeRows(byTime(day.rows),areaOrder)
    : byTime(day.rows).map(row=>({ name:areaOf(row.client), rows:[row] })),[day,areaOrder,draftOwner]);
  // Tomorrow only includes confirmed stops. Today's visit checks do not apply.
  const route = useMemo(() => tomorrow ? routeLink(groups.map(g=>({
    ...g, rows:g.rows.filter(r=>!r.tentative).map(r=>({...r,checks:[{checked:false}]})),
  }))) : null, [tomorrow, groups]);
  const pick = (i,person) => {
    select(offset,i);
    requestAnimationFrame(()=>{
      const target = person && Array.from(detail.current?.querySelectorAll('[data-person]') || [])
        .find(el=>el.dataset.person===person);
      const el = target || detail.current;
      const more = target?.querySelector('details');
      if (more) more.open = true;
      el?.scrollIntoView({block:'start'});
      el?.focus({preventScroll:true});
    });
  };
  const sum = key => days.reduce((n,d)=>n+d[key],0);
  const counts = days.map(d=>d.visits);
  const extremes = (f) => days.filter(d=>d.visits===f(...counts)).map(d=>fmtShort(d.date)).join(', ');
  const over = days.filter(d=>d.visits>limit);
  const ready = synced && !sum('unknown');
  const paused = <p className="pc-warn" role="status">Availability replies and exports wait until your records are up to date.</p>;
  return <section className="pc-panel planner" aria-label={tomorrow?'Tomorrow preparation':'Weekly workload'}>
    {!tomorrow && <div className="plan-actions plan-views" role="group" aria-label="Show the week">
      {[['day','By day'],['client','By client'],['month','Month']].map(([key,label])=>
        <button key={key} aria-pressed={view===key} onClick={()=>setView(key)}>{label}</button>)}
    </div>}
    {monthly ? <MonthlyList initialDate={day.date} bookings={bookings} clients={clients}/> : <>
      {!tomorrow && <>
        <div className="pc-row">
          <button aria-label="Previous week" onClick={()=>select(offset-7,0)}><ChevronLeft size={20}/></button>
          <h2>{fmtDayLabel(days[0].date).slice(0,-4)} – {fmtDayLabel(days[6].date).slice(0,-4)}</h2>
          <button aria-label="Next week" onClick={()=>select(offset+7,0)}><ChevronRight size={20}/></button>
        </div>
        {(offset !== 0 || index !== 0) && <button className="plan-reset" onClick={()=>select(0,0)}>Back to today</button>}
        {!!sum('unknown') && <p className="pc-warn">Some visit counts need review. Totals show known visits only.</p>}
        {!!over.length && <p className="pc-warn">{plural(over.length,'day')} over limit including holds · {over.map(d=>fmtShort(d.date)).join(', ')}</p>}
        {view === 'client' ? <WeekGrid owner={draftOwner} key={offset} days={days} people={people} index={index} pick={pick} synced={synced}/> :
          <div className="pc-week">
            {days.map((d,i)=>{
              const [tone,status] = capacity(d,limit,synced);
              const scale = Math.max(limit,d.visits);
              return <button key={d.date} data-tone={tone} aria-pressed={i===index} onClick={()=>pick(i)}>
                <span>{d.isToday?'Today':fmtDayLabel(d.date)}</span>
                <span className="pc-bar"><i style={{width:(d.visits-d.holds)*100/scale+'%'}}/>
                  <i style={{width:d.holds*100/scale+'%'}}/></span>
                <b>{d.visits}{d.unknown?'+?':''}/{limit}</b><small>{status}</small>
                {!!d.tentative && <span className="plan-hold">{plural(d.tentative,'booking')} to confirm</span>}
              </button>;
            })}
          </div>}
      </>}
      <div ref={detail} tabIndex={-1} className="plan-detail">
        <div className="pc-row plan-date">
          <h2 aria-live="polite">{tomorrow?'Tomorrow · '+fmtDayLabel(day.date):fmtDate(day.date)}</h2>
        </div>
        <p>{plural(new Set(day.rows.map(r=>r.person)).size,'client')} · {plural(day.visits-day.holds,'visit')}
          {day.tentative>0 && ' · '+day.holds+' to confirm'}{day.unknown>0 && ' · + ?'}{(!tomorrow || day.visits>limit) && <> · <b>{capacity(day,limit,synced)[1]}</b></>}</p>
        {!!day.unknown && <p className="pc-warn">Check the visit count. Only known visits are counted.</p>}
        {!!day.cancelled.length && <p className="pc-warn">Cancelled · {day.cancelled.map(b=>b.clientName || 'Booking').join(', ')} · excluded from workload</p>}
        {tomorrow && confirmed.length > 0 && <p className="prep-hint"><b role="status">{readyCount} of {confirmed.length} ready.</b> Tick a client when you are ready for them. Tap a name for details.</p>}
        {groups.map(group=>group.rows.map(row=><PrepCard key={day.date+row.booking.id} row={row} date={day.date}
          area={group.name==='No area'?'':group.name} first={first} continuing={continuing} bring={bring.get(row.booking.clientId)} report={report} onMessage={onMessage}
          tomorrow={tomorrow} owner={draftOwner} go={go} onEdit={onEdit}/>))}
        {!tomorrow && <details className="prep-more"><summary>Jump to a date, totals, availability &amp; Story</summary>
          {!synced && paused}
          <label className="plan-jump">Jump to date
            <input type="date" value={day.date} onChange={e=>{
              const date=calendarDate(e.target.value);
              if (!date || date<'1000-01-01' || date>'9999-12-24') return;
              const delta=(Date.parse(date)-Date.parse(today))/86400000;
              const start=7*Math.floor(delta/7);
              if (offsetDate(today,start)) select(start,delta-start);
            }}/>
          </label>
          <div className="plan-stats">
            <div><b>{sum('visits')-sum('holds')}</b>Confirmed visits</div>
            <div><b>{sum('holds')}</b>To confirm</div>
            <div><b>{limit}</b>Daily limit</div>
          </div>
          <p className="plan-totals">{plural(totals.bookings,'booking')} · {plural(totals.pets,'pet')} · {plural(totals.areas,'area')}</p>
          {ready && <p>{Math.max(...counts)===Math.min(...counts)?'Same load each day': 'Busiest · '+extremes(Math.max)+'\nLightest · '+extremes(Math.min)}</p>}
          {day.date >= today && <DayTools key={day.date} day={day} limit={limit} synced={synced}/>}
          <DayStory today={today} initialDate={day.date} synced={synced}/>
        </details>}
        {tomorrow && <details className="prep-more"><summary>Maps, availability &amp; more</summary>
          {!synced && paused}
          {route?.url && <div className="plan-actions"><a target="_blank" rel="noreferrer" href={route.url}>
            {route.count === route.total ? `Maps · ${route.count} confirmed stop${route.count === 1 ? '' : 's'}` : `Maps · first ${route.count} of ${route.total} confirmed stops`}
          </a></div>}
          {route?.missing > 0 && <small className="route-hint">
            {route.missing} confirmed client{route.missing === 1 ? ' has' : 's have'} no address for Maps.
          </small>}
          <p>Availability · <b>{capacity(day,limit,synced)[1]}</b></p>
          <DayTools key={day.date} day={day} limit={limit} synced={synced}/>
          <small>Ticks stay on this phone. They clear if a client&apos;s details or plans change.</small>
          <div className="plan-actions"><TapAgainButton className="" again="Tap again to clear" before={findOldTicks} onConfirm={clearOldTicks}
            note="Clears old ticks from this phone. Drafts, reports and bookings stay.">Clear ticks older than 90 days</TapAgainButton></div>
        </details>}
      </div>
    </>}
  </section>;
}
