import { useEffect, useState } from 'react';
import { prepAlerts } from '../utils/assistant';
import { visitDay } from '../utils/visitDays';
import { fmtDate } from '../utils/dates';
import { ChevronDown, KeyRound, Pill } from 'lucide-react';
import { noteFields } from '../utils/clientNotes';
import { clientPets } from '../utils/dailyReview';
import { extractPhone, petMeds } from '../utils/phone';
import { NotesButton } from './VisitTools';
import { fingerprint } from '../utils/backupCheck';
import { careFlags, prepRevision, slotLabels } from '../utils/planner';

function PrepCheck({ storageKey, revision, previousRevision, newCare, id, report, name }) {
  const [reviewAgain, setReviewAgain] = useState(false);
  const [previousDigest, setPreviousDigest] = useState(null);
  const [digest, setDigest] = useState('');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    report(id,ready && !failed);
    return () => report(id,false);
  },[id,report,ready,failed]);
  useEffect(() => {
    let active = true;
    let signature;
    let previous;
    function sync(event) {
      if (!active || !signature || (event && event.key !== null && event.key !== storageKey)) return;
      try {
        const saved = localStorage.getItem(storageKey);
        const prior = !!previous && previous === saved;
        // Older checks covered neither contact nor special care text. Never silently
        // mark new instructions reviewed. Preserve the old evidence until confirmed.
        setReviewAgain(prior && newCare);
        setReady(saved === signature || (prior && !newCare));
        setFailed(false);
      } catch { setFailed(true); }
    }
    const loadDigests = async () => {
      const value = await fingerprint(new Blob([revision]));
      const saved = localStorage.getItem(storageKey);
      if (saved && saved !== value) previous = await fingerprint(new Blob([previousRevision]));
      if (!active) return;
      if (!value) return setFailed(true);
      signature = value;
      sync();
      setPreviousDigest(previous ?? null);
      setDigest(value);
      window.addEventListener('storage', sync);
    };
    loadDigests().catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      window.removeEventListener('storage', sync);
    };
  }, [storageKey, revision, previousRevision, newCare]);

  const problem = failed ? 'Preparation not saved' : reviewAgain ? 'Previously checked · confirm care and contact details' : '';
  return <><label className="prep-check">
    <input type="checkbox" aria-label={name + ' · Supplies & notes reviewed'} disabled={!digest} checked={!failed && ready} onChange={e=>{
      const checked = e.target.checked;
      try {
        if (checked) localStorage.setItem(storageKey, digest);
        else {
          const saved = localStorage.getItem(storageKey);
          if (!saved || (saved !== digest && saved !== previousDigest)) return setFailed(true);
          localStorage.removeItem(storageKey);
        }
        setReviewAgain(false);
        setReady(checked);
        setFailed(false);
      } catch { setReady(false); setFailed(true); }
    }} />
  </label>{problem && <p className="pc-warn prep-problem" role="status">{problem}</p>}</>;
}

export default function PrepCard({ row, date, owner, tomorrow, go, onEdit, report, first, continuing, onMessage, area, bring }) {
  const { booking, visits:count, tentative, client, name } = row;
  const pets = clientPets(client);
  const flags = careFlags(row,date);
  const day = visitDay(booking, date);
  const conflict = row.uncertain && day?.conflictingCount;
  const specialNeedsNote = String(day?.specialNeedsNote || '').trim();
  const storageKey = JSON.stringify(['pc-prep',owner,date,booking.id,booking.clientId]);
  const revision = tomorrow && !tentative ? prepRevision(row, date) : null;
  const address = String(client?.address || '').trim();
  const phone = extractPhone(client?.contact || client?.phone);
  const canCheck = tomorrow && !tentative && !conflict;
  const edge = row.of > 1 && (row.day === 1 ? 'First day' : row.day === row.of && 'Last day');
  // Only what needs attention shows before the sitter opens a client.
  const attention = [tentative && 'To confirm', ...flags, ...(tomorrow ? prepAlerts(row, first, continuing) : []), tomorrow && bring].filter(Boolean);
  return (
    <article className={'pc-prep' + (tomorrow ? ' has-check' : '')} data-person={row.person} tabIndex={-1}>
      {canCheck && <PrepCheck report={report} id={booking.id} key={revision} revision={revision} name={name}
        previousRevision={prepRevision(row, date, true)} newCare={!!(specialNeedsNote || client?.contact || client?.phone)}
        storageKey={storageKey} />}
      <details className="prep-client">
      <summary>
        <h3>{name}</h3>
        <strong>{!row.uncertain && count ? count + (count === 1 ? ' visit' : ' visits') : 'Check count'}<ChevronDown size={16} aria-hidden="true" /></strong>
        <small>{[area, row.times?.some(Boolean) && slotLabels(row), edge].filter(Boolean).join(' · ')}</small>
        {attention.length > 0 && <small className="prep-attention">{attention.join(' · ')}</small>}
        {(specialNeedsNote || booking.notes) && <span className="prep-note">{[specialNeedsNote, booking.notes].filter(Boolean).join(' · ')}</span>}
      </summary>
      <small>{row.of === 1 ? 'One day' : (row.day===1 ? 'First day · ' : row.day===row.of ? 'Last day · ' : '') + 'Day ' + row.day + ' of ' + row.of}</small>
      {tomorrow && conflict && <p className="pc-warn">Verify conflicting counts in Schedule before marking preparation complete.</p>}
      <p>{row.pets.join(', ') || 'No pets saved'}</p>
      {specialNeedsNote && <p className="pc-warn">Special needs · {specialNeedsNote}</p>}
      {client?.keyStatus && client.keyStatus !== 'none' && <p className="pc-key"><KeyRound size={16} /> Key {client.keyStatus}</p>}
      {booking.notes && <p>{booking.notes}</p>}
        {pets.map((pet, index) => typeof pet === 'object' && pet && <div key={index}>
          {petMeds(pet).map((m, i) =>
            <p key={i} className="pc-med"><Pill size={15} /> {pet.name} · {[m.name, m.dose, m.frequency, m.instructions].filter(Boolean).join(' · ')}</p>)}
          {(pet.portionSize || pet.feedingTime) && <p>{pet.name} · Feed · {[pet.portionSize,pet.feedingTime].filter(Boolean).join(' · ')}</p>}
          {pet.medicationSequence && <p>{pet.name} · {pet.medicationSequence}</p>}
          {pet.allergies && <p className="pc-warn">{pet.name} · Allergies · {pet.allergies}</p>}
          {pet.notes && <p>{pet.name} · {pet.notes}</p>}
        </div>)}
        {client?.keyNotes && <p>Key notes · {client.keyNotes}</p>}
        {client?.notes && <p>{client.notes}</p>}
        {Object.entries(noteFields).map(([key, label]) => client?.quickNotes?.[key] &&
          <p key={key}><b>{label}</b> · {client.quickNotes[key]}</p>)}
        <div className="plan-actions">
          {tomorrow && !conflict && <button onClick={()=>onMessage({booking,client,date,index:'tomorrow',title:'Confirm tomorrow',variants:[],
            text:'Hi '+(client?.name || booking.clientName || 'there')+'! Could you confirm the visit plan'+
              (row.pets.length?' for '+row.pets.join(', '):'')+' on '+fmtDate(date)+'? Thank you! 🐾'})}>Confirm tomorrow</button>}
          <NotesButton onEdit={onEdit} client={client} />
          {client && <button onClick={()=>go('clients',{clientId:client.id,from:'dashboard'})}>Client</button>}
          <button onClick={()=>go('schedule',{viewId:booking.id,filter:booking.status||'pending'})}>Schedule</button>
          {phone && <a href={'tel:'+phone}>Call</a>}
          {address && <a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(address)} target="_blank" rel="noreferrer">Map</a>}
        </div>
      </details>
    </article>
  );
}
