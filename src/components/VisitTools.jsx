import { visitMessageCurrent } from '../utils/assistant';
import { messageKey } from '../utils/daySafety';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Share2, X } from 'lucide-react';
import { useData } from '../store/DataContext';
import { useToast } from './Toast';
import { paymentMessage } from '../utils/visitPlanning';
import { stayDates } from '../utils/bookingMessages';
import { markReminded, loadReminded } from '../utils/reminded';
import { SAMPLE_GCASH } from '../features/invoices/payCodes';
import { fmtDate, fmtGcash } from '../utils/dates';
import { noteFields } from '../utils/clientNotes';
import { paymentMatches } from '../utils/visitProgress';
import { useBackClose } from '../utils/useBackClose';
import { useTapAgain } from '../utils/useTapAgain';
import { checkText, useInvoiceChecks } from '../utils/useInvoiceChecks';
import './visitTools.css';

export function Sheet({ title, close, children }) {
  const ref = useRef(null);
  const mounted = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    mounted.current = true;
    dialog.showModal();
    return () => { mounted.current = false; dialog.close(); };
  }, []);
  // Android Back can close a modal dialog even when cancel is prevented.
  // Only React closes a sheet: if it is still open here, show it again.
  const reopen = () => {
    const dialog = ref.current;
    if (mounted.current && dialog && !dialog.open) dialog.showModal();
  };
  return (
    <dialog className="pc-sheet" aria-label={title} ref={ref} onClose={reopen} onCancel={event => { event.preventDefault(); close(); }}>
      <div className="pc-row"><h2>{title}</h2><button type="button" aria-label="Close" onClick={close}><X size={19} /></button></div>
      {children}
    </dialog>
  );
}

export function MessageSheet({ draft, close, today }) {
  const { bookings, clients, invoices, invoicesCurrent, draftOwner } = useData();
  const { invoice } = draft;
  const check = useInvoiceChecks().get(invoice?.id);
  const key = messageKey(draftOwner, draft);
  const [reminded] = useState(() => invoice && loadReminded(draftOwner)[invoice.id]);
  // Dates only when the booking is still the one on the invoice.
  const stay = invoice?.bookingId && !check && bookings.find(b => b.id === invoice.bookingId);
  const details = invoice && { dates: stay ? stayDates(stay) : '',
    gcash: fmtGcash(String(invoice.gcash || SAMPLE_GCASH)) };
  const options = invoice
    ? [
        { label: 'Friendly', text: paymentMessage(invoice, details) },
        { label: 'Short reminder', text: paymentMessage(invoice, { ...details, brief: true }) },
      ]
    : [{ label: draft.title || 'Summary', text: draft.text }, ...draft.variants];
  const [saved] = useState(() => {
    try { return localStorage.getItem(key); } catch { return null; }
  });
  const last = useRef(saved);
  const [initial] = useState(() => {
    if (saved === null) return {};
    try {
      const values = JSON.parse(saved);
      if (values && typeof values === 'object' && !Array.isArray(values) && Object.values(values).every(v => typeof v === 'string')) return values;
    } catch { /* Leave an unreadable draft intact. */ }
    return null;
  });
  const [edits, setEdits] = useState(() => {
    // Refresh only the application's exact summary sentence when reopening.
    // Keep the sitter's own words and the original stored draft until their next edit.
    if (!initial?.Summary || invoice || draft.title) return initial ?? {};
    const sentence = /I’ve completed \d+ of \d+ visits? today\.|Here’s a quick update for today\./;
    const current = draft.text?.match(sentence)?.[0];
    return current ? { ...initial, Summary: initial.Summary.replace(sentence, current) } : initial;
  });
  const [label, setLabel] = useState(() => Object.keys(edits).reverse()
    .find(name => options.some(o => o.label === name)) || options[0].label);
  const original = options.find(o => o.label === label).text;
  const text = edits[label] ?? original;
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);
  const input = useRef(null);
  function edit(value) {
    const next = { ...edits };
    delete next[label];
    if (value !== original) next[label] = value;
    setEdits(next);
    setStatus('');
    try {
      if (initial === null || localStorage.getItem(key) !== last.current) throw new Error('Draft changed elsewhere');
      const serialized = Object.keys(next).length ? JSON.stringify(next) : null;
      if (serialized === null) localStorage.removeItem(key);
      else localStorage.setItem(key, serialized);
      last.current = serialized;
      setFailed(false);
    } catch { setFailed(true); }
  }
  const tapAgain = useTapAgain();
  const tryClose = () => {
    if (failed && !tapAgain('close', 'Not saved yet. Tap Close again to leave.')) return false;
    close();
  };
  useBackClose(true, tryClose);
  const stale = useMemo(() => {
    if (invoice) {
      const current = invoices.find(i => i.id === invoice.id);
      return !invoicesCurrent || !paymentMatches(current,invoice) ||
        current.toName !== invoice.toName || current.clientId !== invoice.clientId;
    }
    return !visitMessageCurrent(draft,today,bookings.find(b=>b.id===draft.booking.id),
      clients.find(c=>c.id===draft.booking.clientId));
  },[draft,today,bookings,clients,invoice,invoices,invoicesCurrent]);
  const sent = () => { if (invoice) markReminded(draftOwner, invoice.id, today); };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      sent();
      setStatus('Copied. Paste into your client’s chat.');
    } catch {
      input.current?.select();
      setStatus('Select Copy on your phone.');
    }
  };
  const share = async () => {
    try { await navigator.share({ text }); sent(); }
    catch (error) { if (error.name !== 'AbortError') setStatus('Sharing unavailable. Try Copy.'); }
  };
  return (
    <Sheet title={invoice ? 'Payment reminder' : draft.title || 'Visit update'} close={tryClose}>
      <p>Review the message, then choose the client in your chat app.</p>
      {reminded && <p className="reminded-note">You already reminded them {reminded === today ? 'today' : 'on ' + fmtDate(reminded)}.</p>}
      {check && <p className="day-warning">{checkText(check.kind)} Check the amount before you send this.</p>}
      {options.length > 1 && <div className="pc-tools message-options">
        {options.map(option =>
          <button key={option.label} aria-pressed={option.label === label}
            disabled={invoice && stale}
            onClick={() => { setLabel(option.label); setStatus(''); }}>
            {option.label}{option.label in edits && <span aria-hidden="true"> •</span>}
          </button>)}
      </div>}
      {['Feeding','Medication'].includes(label) && <p className="pc-warn">Verify the pet and completed care before sharing. This does not mark a visit done.</p>}
      <textarea aria-label="Client message" ref={input} rows={5} value={text} onChange={e => edit(e.target.value)} />
      {failed ? <p role="alert">Could not save your changes. Copy them before closing.</p>
        : text !== original && <div className="pc-tools">
          <small>Draft on this device · Review before sharing</small>
          <button onClick={() => { edit(original); setStatus('Back to the ready-made message.'); }}>Reset draft</button>
        </div>}
      <p role="status">{stale ? (invoice ? 'Balance changed or sync incomplete. Reopen the reminder after syncing.'
        : 'The day or visit changed. Keep any text you need and reopen the current visit before sharing.') : status}</p>
      <div className="pc-buttons">
        <button className="btn btn-ghost" disabled={stale || !text.trim()} onClick={copy}><Copy size={16} /> Copy</button>
        {navigator.share && <button className="btn btn-lime" disabled={stale || !text.trim()} onClick={share}><Share2 size={16} /> Share</button>}
      </div>
    </Sheet>
  );
}

export function NotesButton({ client, onEdit }) {
  const [editing, setEditing] = useState(null);
  if (!client) return null;
  return <>
    <button type="button" className="pc-note-link" onClick={() => (onEdit || setEditing)(client)}>
      {Object.keys(noteFields).some(k => client.quickNotes?.[k]) ? 'View notes' : 'Quick notes'}
    </button>
    {editing && <NoteEditor client={editing} close={() => setEditing(null)} />}
  </>;
}

export function NoteEditor({ client, close }) {
  const { saveQuickNotes, isDemo } = useData();
  const toast = useToast();
  const [values, setValues] = useState(() => Object.fromEntries(
    Object.keys(noteFields).map(k => [k, client.quickNotes?.[k] || ''])));
  const tapAgain = useTapAgain();
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const mountedRef = useRef(true);
  const slowTimerRef = useRef(null);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (slowTimerRef.current !== null) {
        clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
    };
  }, []);
  const dirty = Object.keys(noteFields).some(key => values[key] !== (client.quickNotes?.[key] || ''));
  // Return false to keep the sheet (and its Back entry) open.
  const tryClose = () => {
    if (busy && !slow) return false;
    if (busy && slow && !tapAgain('busy', 'Still saving. Tap Close again to leave, then reopen the notes to check.')) return false;
    if (!busy && dirty && !tapAgain('close', 'Not saved yet. Tap Close again to leave.')) return false;
    close();
  };
  useBackClose(true, tryClose);
  const save = async () => {
    if (busy) return;
    // Quick notes save in a transaction, which needs a connection. Say so
    // at once and keep the sheet open with everything typed.
    if (!isDemo && !navigator.onLine) {
      setError('You are offline. Notes not saved yet. Keep this open and tap Save when you are back online.');
      return;
    }
    setError('');
    setBusy(true);
    setSlow(false);
    slowTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setSlow(true);
    }, 10000);
    try {
      await saveQuickNotes(client, values);
      if (slowTimerRef.current !== null) {
        clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
      toast('Quick notes saved.', 'success');
      if (mountedRef.current) close();
    } catch {
      if (slowTimerRef.current !== null) {
        clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
      if (mountedRef.current) {
        setError('Not saved. Check your connection or reopen the latest notes.');
        setBusy(false);
        setSlow(false);
      } else {
        toast('Slow quick notes save failed. Reopen notes to check.', 'error');
      }
    }
  };
  return (
    <Sheet title={client.name} close={tryClose}>
      <p>Private care notes. Leave out passwords and access codes.</p>
      {Object.entries(noteFields).map(([key, label]) =>
        <label key={key}>{label}
          <textarea rows={2} disabled={busy} value={values[key]} onChange={e => setValues({ ...values, [key]: e.target.value })} />
        </label>)}
      {error && <p role="alert">{error}</p>}
      {busy && slow && <p role="status">Taking longer than usual on this connection. You can keep waiting or close and check back later.</p>}
      <div className="pc-buttons">
        {busy && slow && <button type="button" className="btn btn-ghost" onClick={tryClose}>Close anyway</button>}
        <button className="btn btn-lime" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save notes'}</button>
      </div>
    </Sheet>
  );
}
