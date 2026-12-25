import { DraftStep, DraftTarget } from '../utils/draftTarget';
import { useContext, useEffect, useRef } from 'react';
import TapAgainButton from './TapAgainButton';
import { useToast } from './Toast';
import { fmtDate } from '../utils/dates';

// Steps whose draft was opened already, so it does not open again when this bar is shown anew.
const opened = new WeakSet();

const fmtDraftDate = (ms) => {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return fmtDate(ymd);
};

export default function DraftBar({ draft, resume, busy = false }) {
  const target = useContext(DraftTarget);
  const toast = useToast();
  const selected = useRef(null);
  const focused = useRef(null);
  const step = useContext(DraftStep);
  useEffect(()=>{
    if (target && selected.current && focused.current !== target) {
      selected.current.scrollIntoView({block:'center'});
      focused.current = target;
    }
  },[target,draft.entries]);
  const open = async entry => {
    const saved = await draft.load(entry.id);
    if (!saved) return;
    if (!draft.safeToLeave()) {
      toast('Wait for the current draft to save, then tap Resume again.', 'warning');
      return;
    }
    draft.begin(saved);
    resume(saved.value, saved);
  };
  // Picked in the list on Today: no second tap. The screen has only just opened, so nothing is typed yet.
  useEffect(() => {
    const entry = step?.openDraft && !busy && !opened.has(step) && draft.entries.find(e => e.id === step.draftId);
    if (!entry) return;
    opened.add(step);
    if (draft.safeToLeave()) open(entry);
  });
  if (!draft.entries.length && !draft.status) return null;
  return (
    <div className="draft-bar">
      {draft.status && <span role="status">{draft.status}</span>}
      {draft.entries.length > 0 && (
        <details open={draft.entries.some(e => e.id === target) || undefined}>
          <summary>Unfinished drafts ({draft.entries.length})</summary>
          {[...draft.entries].sort((a,b) => Number(b.id === target) - Number(a.id === target)).map(entry => (
            <div className="draft-entry" ref={entry.id === target ? selected : null} data-selected={entry.id === target} key={entry.id}>
              <span>{entry.label || 'Untitled'}{fmtDraftDate(entry.updated) ? ` · ${fmtDraftDate(entry.updated)}` : ''}</span>
              <button disabled={busy} className="btn btn-lime" onClick={() => open(entry)}>{entry.id === target ? 'Resume selected' : 'Resume'}</button>
              <TapAgainButton disabled={busy} className="btn btn-ghost" again="Tap again to discard" item={entry} onConfirm={draft.discard}
                note="Only this unfinished copy goes. Saved records stay.">Discard</TapAgainButton>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
