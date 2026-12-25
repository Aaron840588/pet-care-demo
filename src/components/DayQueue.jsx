import { PawPrint } from 'lucide-react';
import { noteFields } from '../utils/clientNotes';
import { petMeds } from '../utils/phone';

export function DayQueue({ queue, synced, listRef, showNext, remainingOnly, ticked, onUndo, allDone, children }) {
  const visible = remainingOnly ? queue.filter(item=>!item.check?.checked || item.row.uncertain) : queue;
  function locate(item) {
    const card = Array.from(listRef.current.querySelectorAll('[data-booking]'))
      .find(el=>el.dataset.booking === String(item.row.booking.id));
    const target = card?.querySelectorAll('.visit-checks button')[item.index-1] || card?.querySelector('select') || card;
    target?.scrollIntoView({block:'center'});
    target?.focus({preventScroll:true});
  }
  const label = item => <>
    {item.label && <b>{item.label.replace(/ (AM|PM)\b/g,'\u00a0$1')}</b>}
    <span>{item.row.name} · {item.row.uncertain ? 'Check count' : 'Visit '+item.index}</span>
  </>;
  return <div className="day-queue">
    {synced && showNext && allDone &&
      <div className="paws-done" role="status"><PawPrint size={22} aria-hidden="true"/> All visits done!</div>}
    {ticked && <div className="tick-undo" role="status">
      <span>✓ {ticked.name}{ticked.many ? ' · Visit '+ticked.index : ''} done</span>
      <button type="button" onClick={onUndo}>Undo</button>
    </div>}
    <details>
      <summary>Visit order, map &amp; filter</summary>
      {children}
      {visible.length>1 && visible.map(item=><button type="button" key={item.row.booking.id+'/'+item.index}
        onClick={()=>locate(item)} data-done={!!item.check?.checked}>
        {label(item)}{item.check?.checked && <strong>✓ Done</strong>}
      </button>)}
    </details>
  </div>;
}

export function CareDetails({pets,client,day,specialNeedsNote,open=false}) {
  const specialNote = String(specialNeedsNote ?? day?.specialNeedsNote ?? '').trim();
  const noteEntries = Object.entries(noteFields).filter(([key]) => String(client?.quickNotes?.[key] || '').trim());
  const keyNotes = String(client?.keyNotes || '').trim();
  const generalNotes = String(client?.notes || '').trim();
  const petNotes = pets.filter(p=>p && typeof p==='object' &&
    (p.feedingTime || p.portionSize || p.notes || p.allergies || p.medicationSequence ||
     petMeds(p).length > 0));
  if (!petNotes.length && !noteEntries.length && !keyNotes && !generalNotes && !specialNote) return null;
  return <details className="visit-care" open={open}>
    <summary>Feeding &amp; care</summary>
    {specialNote && <p className="pc-warn">Special needs · {specialNote}</p>}
    {noteEntries.map(([key, label]) => <p key={key}><b>{label}</b> · {client.quickNotes[key]}</p>)}
    {keyNotes && <p><b>Key notes</b> · {keyNotes}</p>}
    {generalNotes && <p>{generalNotes}</p>}
    {petNotes.map((pet,i)=>{
      const meds = petMeds(pet);
      return <div key={i}>
        <strong>{pet.name}</strong>
        {pet.allergies && <p className="pc-warn">Allergies · {pet.allergies}</p>}
        {(pet.portionSize || pet.feedingTime) && <p>Feed · {[pet.portionSize,pet.feedingTime].filter(Boolean).join(' · ')}</p>}
        {meds.map((m,j)=>
          <p key={j}>Medication · {[m.name,m.dose,m.frequency,m.instructions].filter(Boolean).join(' · ')}</p>)}
        {pet.medicationSequence && <p>{pet.medicationSequence}</p>}
        {pet.notes && <p>{pet.notes}</p>}
      </div>;
    })}
  </details>;
}
