import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import { useData } from '../store/DataContext';
import { changeReminder } from '../utils/daySafety';
import { visitDate } from '../utils/visitDays';
import { settleWrite, QUEUED_MESSAGE } from '../utils/offlineWrite';
import { useToast } from './Toast';
import TapAgainButton from './TapAgainButton';

function load(key) {
  const state = JSON.parse(localStorage.getItem(key) || '{"text":"","pending":{}}');
  if (typeof state?.text !== 'string' || !state.pending || typeof state.pending !== 'object'
    || Array.isArray(state.pending) || !Object.values(state.pending).every(text => typeof text === 'string')) throw new Error('Invalid reminder draft');
  // A damaged date must never lock the text.
  const { date, dates, ...rest } = state;
  return { ...rest, ...(visitDate(date) && { date: visitDate(date) }), ...(dates && typeof dates === 'object' && { dates }) };
}

export default function QuickReminder({ today }) {
  const { draftOwner, reminders, feeds, addReminder, isDemo } = useData();
  const key = 'pc-reminder-v1:' + draftOwner;
  const toast = useToast();
  const busy = useRef(false);
  const field = useRef(null);
  const [saving, setSaving] = useState(false);
  const [dating, setDating] = useState(false);
  const [state, setState] = useState(() => {
    try { return load(key); } catch { return { text: '', pending: {}, error: true }; }
  });
  const live = isDemo || feeds.reminders === 'live';
  function change(action) {
    const next = changeReminder(load(key), action);
    localStorage.setItem(key, JSON.stringify(next));
    setState(next);
  }
  useEffect(() => {
    function refresh(event) {
      if (event && event.key !== key) return;
      try {
        const saved = load(key);
        const ids = live && Object.keys(saved.pending).length
          ? reminders.filter(r => Object.hasOwn(saved.pending, r.id)).map(r => r.id) : [];
        if (ids.length) {
          const next = changeReminder(saved, { type: 'confirmed', ids });
          localStorage.setItem(key, JSON.stringify(next));
          setState(previous => ({ ...previous, pending: next.pending, dates: next.dates }));
        } else if (event) {
          const focused = document.activeElement === field.current;
          setState(previous => {
            if (previous.error) return previous;
            if (focused && previous.text && previous.text !== saved.text) return { ...previous, error: true };
            return saved;
          });
        }
      } catch { /* Preserve in-memory text on storage failure. */ }
    }
    refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [key, live, reminders]);

  async function submit() {
    if (busy.current || !state.text.trim() || state.error) return;
    busy.current = true;
    setSaving(true);
    try {
      const write = addReminder(state.text.trim(), id => change({ type: 'submit', id, text: state.text }), state.date);
      if (isDemo) { change({ type: 'edit', previous: state.text, text: '' }); change({ type: 'date', date: '' }); }
      setDating(false);
      const outcome = await settleWrite(write, {
        onLateError: () => toast('Reminder sync failed. Check Quick Reminders for your draft.', 'error'),
      });
      if (outcome === 'queued') toast(QUEUED_MESSAGE, 'info');
    } catch {
      toast('Could not save. Check Quick Reminders before retrying.', 'error');
    } finally { busy.current = false; setSaving(false); }
  }
  function edit(text) {
    try { change({ type: 'edit', text, previous: state.text }); }
    catch { setState({ ...state, text, error: true }); }
  }
  function pickDate(date) {
    try { change({ type: 'date', date }); }
    catch { toast('This phone could not keep that date.', 'warning'); }
  }
  return <>
    <div className="reminder-form">
      <input ref={field} value={state.text} onChange={e => edit(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit(); }}
        placeholder="Add a reminder… (press Enter)"
        style={{ flex: 1, minWidth: 0, padding: '10px 14px', border: '1.5px solid #ddd', borderRadius: '10px', fontSize: '16px', fontFamily: 'var(--font-body)', background: '#fafafa', color: 'var(--black)' }} />
      <button type="button" className="btn btn-lime btn-sm" disabled={saving || state.error || !state.text.trim()} onClick={submit}>
        <Plus size={16} /> Add
      </button>
    {dating || state.date ? <div className="reminder-date">
      <label>Show on Today from <input type="date" min={today} value={state.date || ''} disabled={saving || state.error} onChange={e => pickDate(e.target.value)} /></label>
      <button type="button" className="btn btn-ghost" disabled={saving || state.error} onClick={() => { pickDate(''); setDating(false); }}>No date</button>
    </div> : <button type="button" className="reminder-add-date" disabled={saving || state.error} onClick={() => setDating(true)}><CalendarDays size={16} /> Add a date</button>}
    </div>
    {state.error && <p role="alert">Draft unavailable or changed elsewhere. Copy this text before leaving.</p>}
    {Object.entries(state.pending).filter(([id]) => !reminders.some(r => r.id === id)).map(([id, text]) =>
      <div key={id} className="review-row">
        <span>{live ? 'Check before retrying' : 'Waiting for sync'} · {text}</span>
        {live && <>
          <button className="btn btn-ghost" disabled={saving || !!state.text || state.error}
            onClick={() => {
              try { change({ type: 'recover', id }); }
              catch { toast('Draft unavailable. Copy the text before leaving.', 'error'); }
            }}>Recover</button>
          <TapAgainButton className="btn btn-ghost" disabled={saving || state.error} again="Tap again to remove"
            note="This reminder may not be saved yet. Its text will be gone."
            onConfirm={() => {
              try { change({ type: 'confirmed', ids: [id] }); }
              catch { toast('Draft unavailable. Copy the text before leaving.', 'error'); }
            }}>Dismiss</TapAgainButton>
        </>}
      </div>)}
  </>;
}
