import { useReportDrafts } from '../utils/useReportDrafts';
import { reportBegun, reportProgress, shouldCelebrateAllVisits, visitEdge } from '../utils/phase16';
import VisitCelebration from './VisitCelebration';
import { useEffect } from 'react';
import { tickTimes } from '../utils/daySafety';
import { DayQueue, CareDetails } from './DayQueue';
import { extraUpdates, filterVisits } from "../utils/assistant";
import { dayQueue, loadPin, nextVisit, pinKey, savePin, visitTemplates } from '../utils/dailyCare';
import { ReportChecks } from './ReportChecks';
import { reportSlots, reportState, reportToOpen } from '../utils/reportQueue';
import { TimeLabels } from './VisitTimes';
import { byTime, otherDayTime, timesOnCard } from '../utils/visitTimes';
import { fmtShort } from '../utils/dates';
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { clientPets } from '../utils/dailyReview';
import { thingsToBring } from '../utils/errandBilling';
import { keyGoesBack } from '../utils/finishBooking';
import { visitDay } from '../utils/visitDays';
import { extractPhone, petMeds } from '../utils/phone';
import { loadAreaOrder, loadRouteMode, moveArea, routeLink, routeRows, saveAreaOrder, saveRouteMode } from '../utils/routeOrder';
import { NotesButton } from './VisitTools';
import { visitMessage } from '../utils/visitPlanning';
import { Check, ChevronDown, ChevronUp, MapPin, Navigation, Phone, ReceiptText, ClipboardList } from 'lucide-react';
import { useData } from '../store/DataContext';
import { useToast } from './Toast';
import { peekPal } from './PalPeek';
import PetPals from './PetPals';

export default function VisitChecklist({ onEdit, today, rows, synced, onOpen, onMessage, tentative, onConfirm, confirming }) {
  const { bookings, errands, setVisit, draftOwner } = useData();
  const toast = useToast();
  const [route, setRoute] = useState(() =>
    ({ owner: draftOwner, byArea: loadRouteMode(draftOwner), order: loadAreaOrder(draftOwner) }));
  if (route.owner !== draftOwner) setRoute({ owner: draftOwner, byArea: loadRouteMode(draftOwner), order: loadAreaOrder(draftOwner) });
  const { byArea, order } = route;
  const [expanded,toggleOpen] = useState(new Set()); // cards with details shown
  const [celebration, setCelebration] = useState(null);
  const [lastTick, setLastTick] = useState(null);
  const [justTicked, setJustTicked] = useState(null); // any visit, for its report
  const tapped = useRef({});
  const tickedAt = useRef(-Infinity);
  const drafts = useReportDrafts(draftOwner);
  const [,refresh] = useState(0);
  useEffect(()=>{
    const sync = () => refresh(n=>n+1);
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[draftOwner]);
  const [filter,setFilter] = useState('All');
  const visible = useMemo(()=>filterVisits(rows,filter),[rows,filter]);
  const groups = useMemo(() => routeRows(visible, order), [visible, order]);
  const ordered = useMemo(()=>byArea ? groups.flatMap(group => group.rows) : byTime(visible),[byArea,groups,visible]);
  const [pinned, setPinned] = useState(() => loadPin(draftOwner));
  const queue = useMemo(()=>dayQueue(ordered,today),[ordered,today]);
  const next = filter!=='Completed' ? nextVisit(queue, pinned) : undefined;
  const bring = useMemo(() => thingsToBring(errands), [errands]);
  const maps = byArea && filter !== 'Completed' ? routeLink(groups) : null;
  const listRef = useRef(null);
  const moved = useRef(null);
  const toTop = useRef(false);
  useLayoutEffect(() => {
    if (!toTop.current) return;
    toTop.current = false;
    const card = listRef.current?.querySelector('.up-next');
    card?.scrollIntoView({ block: 'center' });
    card?.focus({ preventScroll: true });
  }, [pinned]);
  useLayoutEffect(() => {
    const last = moved.current;
    moved.current = null;
    if (!last) return;
    const head = [...(listRef.current?.querySelectorAll('[data-area]') || [])].find(el => el.dataset.area === last.key);
    const button = head?.querySelector(`[data-step="${last.step}"]:not(:disabled)`) || head?.querySelector('button:not(:disabled)');
    head?.scrollIntoView({ block: 'center' });
    button?.focus({ preventScroll: true });
  }, [order]);
  const toggleArea = () => {
    saveRouteMode(draftOwner, !byArea);
    setRoute({ ...route, byArea: !byArea });
  };
  const move = (key, step) => {
    const next = moveArea(order, groups.map(group => group.key), key, step);
    if (next === order) return;
    if (!saveAreaOrder(draftOwner, next)) toast('Route order is not saved on this phone.', 'error');
    moved.current = { key, step };
    setRoute({ ...route, order: next });
  };
  const reports = useMemo(()=>new Map(rows.map(row=>[row.booking.id,reportSlots(draftOwner,row.booking,today)])),[rows,draftOwner,today]);
  const closedReports = useMemo(()=>bookings.filter(b=>b.status==='done' && visitDay(b,today))
    .flatMap(b=>reportSlots(draftOwner,b,today)),[bookings,draftOwner,today]);
  const slots = [...Array.from(reports.values()).flat(),...closedReports];
  const progress = new Map(slots.map(slot=>[slot.key,reportProgress(slot,drafts)]));
  const pending = slots.filter(slot=>!progress.get(slot.key).sent);
  const clientsToday = new Set(rows.map(row=>row.booking.clientId || row.booking.id));
  const begun = pending.filter(slot => reportBegun(progress.get(slot.key)));
  // One they began comes first. Otherwise the visit just finished, only as an offer.
  const over = pending.filter(slot => slot.done || slot.booking.status === 'done');
  const doneIndex = id => (justTicked?.id === id && rows.find(row => row.booking.id === id)?.checks.findIndex(check => check.key === justTicked.key) + 1) || 0;
  const nextReport = begun[0] || over.find(slot => slot.booking.id === justTicked?.id && slot.index === doneIndex(justTicked.id)) || over.at(-1);
  const openReport = slot => onOpen(slot.booking,'report',slot.index,progress.get(slot.key)?.draftId);
  const checks = rows.flatMap(row => row.checks);
  const complete = checks.filter(check => check.checked).length;
  const uncertainCount = rows.filter(row => row.uncertain).length;
  const remaining = new Set(rows.filter(row => row.uncertain || row.checks.some(check => !check.checked))
    .map(row => row.booking.clientId ? 'client/' + row.booking.clientId : 'booking/' + row.booking.id)).size;

  const tick = (row, visit) => {
    const checking = !visit.checked;
    const willFinishAll = shouldCelebrateAllVisits({ synced, uncertainCount, total: checks.length, completed: complete, checking });
    if (willFinishAll) setCelebration({ count: checks.length, clients: clientsToday.size, date: today });
    if (checking) peekPal(willFinishAll ? 'all' : undefined);
    else setCelebration(null);
    setVisit(row.booking, visit.key, checking)
      .catch(() => {
        if (willFinishAll) setCelebration(null);
        toast('Visit change failed. Check the list and retry.', 'error');
      });
  };
  // After the yellow button, another card takes its place, so the second half
  // of a double tap must not tick another visit.
  const tickCard = (row, visit, main, time) => {
    if (time - tickedAt.current < 800) return;
    // One shaky tap on the same visit is not a tick and an undo.
    const key = row.booking.id + '/' + visit.key;
    if (tapped.current.key === key && time - tapped.current.time < 800) return;
    tapped.current = { key, time };
    if (!visit.checked) setJustTicked({ id: row.booking.id, key: visit.key });
    if (main) {
      tickedAt.current = time;
      setLastTick({ id: row.booking.id, key: visit.key });
    }
    tick(row, visit);
  };
  const makeNext = (row, visit, time) => {
    tickedAt.current = time; // the yellow button may land under a double tap
    const key = pinKey(row.booking, visit);
    savePin(draftOwner, key);
    setPinned(key);
    toggleOpen(ids => new Set([...ids].filter(id => id !== row.booking.id)));
    toTop.current = true;
  };
  const lastRow = lastTick && rows.find(row => row.booking.id === lastTick.id);
  const lastIndex = lastRow ? lastRow.checks.findIndex(check => check.key === lastTick.key && check.checked) : -1;
  const ticked = lastIndex < 0 ? null : { name: lastRow.name, index: lastIndex + 1, many: lastRow.checks.length > 1 };

  const areaHead = group =>
    <div className="area-head" data-area={groups[group].key}>
      <h2 className="area-label">{groups.length > 1 && `${group + 1}. `}{groups[group].name}</h2>
      {groups.length > 1 && filter === 'All' && <>
        <button type="button" data-step="-1" aria-label={`Move ${groups[group].name} earlier`}
          disabled={group === 0} onClick={() => move(groups[group].key, -1)}><ChevronUp size={18} /></button>
        <button type="button" data-step="1" aria-label={`Move ${groups[group].name} later`}
          disabled={group === groups.length - 1} onClick={() => move(groups[group].key, 1)}><ChevronDown size={18} /></button>
      </>}
    </div>;

  // `upNext` is its place in the queue when this is the card at the top.
  const visitCard = (row, upNext, group = -1) => {
    const { booking, client, name, service, checks: visits, countKey, custom, uncertain } = row;
    const day = visitDay(booking, today);
    const labels = tickTimes(booking, today, row.times);
    const otherDay = otherDayTime(booking, today);
    const pets = clientPets(client);
    // What could hurt a pet is written out here, not behind Details.
    const special = String(day?.specialNeedsNote || '').trim();
    const warnings = [
      ...pets.flatMap(pet => [
        pet?.allergies && `Allergies · ${pet.name} · ${pet.allergies}`,
        ...petMeds(pet).map(m => `Medicine · ${[pet.name, m.name, m.dose, m.frequency].filter(Boolean).join(' · ')}`),
      ]),
      special && `Special needs · ${special}`,
      !special && (client?.quickNotes?.care || booking.specialNeeds > 0 || day?.specialNeeds > 0 || pets.some(p => p?.notes))
        && 'Special care · see Details',
    ].filter(Boolean);
    const phone = extractPhone(client?.contact || client?.phone);
    const address = String(client?.address || '').trim();
    const done = !uncertain && visits.length>0 && visits.every(v => v.checked);
    const open = expanded.has(booking.id);
    const petNames = pets.map(p => (typeof p === 'string' ? p : String(p?.name || '')).trim()).filter(Boolean).join(', ');
    const subtitle = petNames && service ? `${petNames} · ${service}` : (petNames || service);
    const bookingReports = reports.get(booking.id) || [];
    const nextReportSlot = reportToOpen(bookingReports, slot => {
      try { return reportState(slot, localStorage); } catch { return 'unchecked'; }
    }, upNext?.index, doneIndex(booking.id));
    const toDo = !upNext && !uncertain && filter !== 'Completed' && visits.find(visit => !visit.checked);
    const nextReportIndex = uncertain ? 0 : (visits.length < 2 ? 1 : (nextReportSlot?.index ?? 1));
    return (
      <article tabIndex={-1} data-booking={booking.id} className={`visit-item${done ? ' checked' : ''}${upNext ? ' up-next' : ''}`} key={booking.id}>
        {upNext ? <p className="next-kicker"><strong>Up next</strong>{[upNext.label.replace(/ (AM|PM)\b/g,'\u00a0$1'),
          uncertain ? 'Check count' : visits.length>1 && `Visit ${upNext.index} of ${visits.length}`].filter(Boolean).map(text => ` · ${text}`)}</p>
          : group >= 0 && areaHead(group)}
        <div className="visit-title">
          <h3><button type="button" className="visit-open" aria-expanded={open} onClick={() => toggleOpen(ids => {
            const next = new Set(ids);
            if (open) next.delete(booking.id); else next.add(booking.id);
            return next;
          })}><b>{name}</b><span>{done && <><Check size={15} aria-hidden="true" /> Done · </>}{open ? 'Hide' : 'Details'}<ChevronDown size={16} aria-hidden="true" /></span></button></h3>
        </div>
        {(!done || open) && <>
        {timesOnCard(row.times, labels, visits.length, upNext?.label) && <TimeLabels times={row.times} />}
        {otherDay && <small className="other-time">No time for today. {fmtShort(otherDay.date)}: {otherDay.label}</small>}
        <p>{subtitle}</p>
        {(() => {
          const visitMeta = [visitEdge(booking,today),!uncertain && visits.length>1 && `${visits.filter(v=>v.checked).length} of ${visits.length} visits done`].filter(Boolean).join(' · ');
          return visitMeta ? <small>{visitMeta}</small> : null;
        })()}
        <div className="visit-flags">
          {client?.keyStatus === 'pending' && <span className="key-flag">Key to pick up</span>}
          {open && client?.keyStatus === 'received' && !keyGoesBack(booking, client, bookings, today) && <span className="key-flag">Key with you</span>}
          {keyGoesBack(booking, client, bookings, today) && <span className="key-flag">Return key today</span>}
          {bring.has(booking.clientId) && <span className="bring-flag">{bring.get(booking.clientId)}</span>}
          {warnings.map(text => <span className="care-flag" key={text}>{text}</span>)}
          {uncertain && <span>{custom?'Check visit count':'Conflicting counts · Review Schedule'} · {service || 'Custom service'}</span>}
        </div>
        {booking.notes && <p className="visit-notes">{booking.notes}</p>}
        {custom && <label className="custom-visits">Visits today
          <select value={visits.length || ''} onChange={event =>
            setVisit(booking, countKey, Number(event.target.value))
              .catch(() => toast('Visit count could not be saved.', 'error'))}>
            <option disabled value="">Choose count</option>
            {Array.from({ length: 24 }, (_, i) => <option key={i} value={i + 1}
              disabled={visits.slice(i + 1).some(v => v.checked)}>{i + 1}</option>)}
          </select>
        </label>}
        {open && toDo && <button type="button" className="btn btn-ghost make-next" onClick={event => makeNext(row, toDo, event.timeStamp)}>Make this next</button>}
        {open && <CareDetails open pets={pets} client={client} day={day} />}
        </>}
        <div className="visit-checks">
          {visits.map((visit, i) => {
            const main = !uncertain && upNext?.check?.key === visit.key;
            const several = visits.length > 1;
            const words = visit.checked ? (several ? `Visit ${i + 1} done` : 'Done')
              : main ? `Mark visit ${several ? i + 1 + ' ' : ''}done` : several ? `Visit ${i + 1}` : 'Mark visit done';
            const under = visit.checked ? 'Tap to undo' : !main && several && labels?.[i] && labels[i] !== 'Date only' ? labels[i] : '';
            return (
            <button type="button" key={visit.key} className={main ? 'next-tick' : undefined} aria-pressed={visit.checked}
              aria-label={[`${words} ${under}`.trim(), name, !under && labels?.[i]].filter(Boolean).join(' · ')}
              onClick={event => tickCard(row, visit, main, event.timeStamp)}>
              <span>{visit.checked && <Check size={15} />}</span>
              <b>{words}
                {under && <small>{under}</small>}
              </b>
            </button>);
          })}
        </div>
        {(open || upNext) && <div className="visit-actions">
          {address && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
            target="_blank" rel="noreferrer"><MapPin size={16} />Map</a>}
          {phone && <a href={'tel:' + phone}><Phone size={16} />Call</a>}
          <button onClick={() => nextReportSlot ? openReport(nextReportSlot) : onOpen(booking, 'report', nextReportIndex)}><ClipboardList size={16} />{!uncertain && visits.length > 1 && nextReportSlot?.index ? `Report · Visit ${nextReportSlot.index}` : 'Report'}</button>
          {open && <button onClick={() => onOpen(booking, 'invoice')}><ReceiptText size={16} />Invoice</button>}
        </div>}
        {open && <>
        <ReportChecks key={today + booking.id} compact title="Reports"
          slots={bookingReports} progress={progress} open={openReport} onChange={()=>refresh(n=>n+1)} />
        <div className="pc-tools">
          {booking.clientId && <button type="button" onClick={() => onOpen(booking, 'client')}>Client</button>}
          <NotesButton onEdit={onEdit} client={client} />
          <button onClick={() => onMessage({ booking, client, date: today, text: visitMessage(name, pets, uncertain ? [] : visits),
            variants:[...visitTemplates(name,pets,uncertain ? [] : visits),...extraUpdates(name,pets)] })}>Visit update</button>
        </div>
        </>}
      </article>
    );
  };

  return (
    <section className="visit-list" aria-label="Daily checklist" ref={listRef}>
      <div className="visit-summary">
        <div>
          <h2>Today's visits</h2>
          <strong aria-live="polite">{(synced || rows.length > 0) && `${complete} of ${checks.length} done`}</strong>
        </div>
        <div className="visit-progress" role="progressbar" aria-label="Visits completed" aria-valuemin={0}
          aria-valuenow={complete} aria-valuemax={checks.length || 1}>
          <span style={{ transform:'scaleX(' + complete / (checks.length || 1) + ')' }} />
        </div>
        <p>{!rows.length ? synced ? 'No confirmed visits today.' : 'No visits to show yet.' : remaining ?
          `${checks.length-complete}${uncertainCount ? ' + ?' : ''} ${checks.length-complete===1 && !uncertainCount ? 'visit':'visits'} · ${remaining} client${remaining === 1 ? '' : 's'} left` : ''}</p>
        {synced && !rows.length && !tentative.length && <div className="pals-asleep" aria-hidden="true"><PetPals asleep /></div>}
        {uncertainCount > 0 && <small>Verify custom counts or conflicting dates in Schedule.</small>}
        {filter!=='All' && <p role="status">{visible.length} {filter.toLowerCase()} {visible.length===1?"booking":"bookings"} · {rows.length} total</p>}
      </div>
      {next && visitCard(next.row, next)}
      <div className="visit-summary">
        {!!rows.length && <DayQueue queue={queue} remainingOnly={filter==='Remaining'} showNext={filter!=='Completed'} synced={synced} listRef={listRef}
          allDone={!next} ticked={ticked} onUndo={() => { tick(lastRow, lastRow.checks[lastIndex]); setLastTick(null); }}>
          {!!rows.length && <div className="daily-filter" aria-label="Filter bookings" role="group">
            {['All','Remaining','Completed'].map(value=><button key={value} aria-pressed={filter===value}
              onClick={()=>setFilter(value)}>{value === 'Completed' ? 'Done' : value}</button>)}
          </div>}
          {rows.length > 1 && <div className="route-tools">
            <button className="area-switch" aria-pressed={byArea} onClick={toggleArea}>
              {byArea ? 'Sort by time' : 'Group by area & map'}
            </button>
            {maps?.url && <a className="area-switch" href={maps.url} target="_blank" rel="noreferrer">
              <Navigation size={15} />{maps.count === maps.total ? 'Route' : `Next ${maps.count}`} in Maps
            </a>}
          </div>}
          {byArea && filter === 'All' && rows.length > 1 && <small className="route-hint">
            {groups.length > 1 ? 'Use the arrows to set your driving order. It stays saved on this phone.' : 'All visits today are in one area.'}
            {maps?.missing > 0 && ` ${maps.missing} client${maps.missing === 1 ? ' has' : 's have'} no address for Maps.`}
          </small>}
        </DayQueue>}
        {synced && nextReport && <button className="review-link phase-next" onClick={event => { if (event.timeStamp - tickedAt.current >= 800) openReport(nextReport); }}>
          <strong>{begun.length ? 'Finish your report' : 'Make a report'}{begun.length > 1 && ` · ${begun.length} not sent`}{!begun.length && <small> · optional</small>}</strong>
          <span>{nextReport.booking.clientName || 'Client'} · {nextReport.index ? 'Visit '+nextReport.index : 'Check count'}{progress.get(nextReport.key).label !== 'Not ticked' && ' · ' + progress.get(nextReport.key).label}</span>
        </button>}
      </div>
      {tentative.map(booking => (
        <div className="visit-tentative" key={booking.id}>
          <span>{booking.clientName || 'Client'} · To confirm</span>
          <button className="btn btn-ghost" onClick={() => onConfirm(booking)}
            disabled={!synced || confirming === booking.id}>Confirm</button>
        </div>
      ))}
      {(byArea ? groups : [{ rows: ordered }]).map((group, i) => {
        // The next client is already at the top. Its area keeps its place and arrows here.
        const rest = next ? group.rows.filter(row => row !== next.row) : group.rows;
        return <Fragment key={group.key ?? 'all'}>
          {byArea && !rest.length && <div className="visit-item">{areaHead(i)}<p>{next.row.name} is up next, at the top.</p></div>}
          {rest.map((row, at) => visitCard(row, null, byArea && !at ? i : -1))}
        </Fragment>;
      })}
      {celebration && celebration.date === today && (
        <VisitCelebration
          count={celebration.count}
          clients={celebration.clients}
          pendingReports={begun.length}
          onReviewReports={begun.length ? () => openReport(nextReport) : undefined}
          onClose={() => setCelebration(null)}
        />
      )}
    </section>
  );
}
