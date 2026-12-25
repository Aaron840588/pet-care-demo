import { HeadPal } from '../components/PetPals';
import { reveal } from '../utils/reveal';
import DraftBar from '../components/DraftBar';
import TapAgainButton from '../components/TapAgainButton';
import { useTapAgain } from '../utils/useTapAgain';
import { profileOf } from '../utils/clientNotes';
import React, { useState, useCallback, useMemo, useRef } from 'react';
import { useData } from '../store/DataContext';
import { useToast } from '../components/Toast';
import { fmtDate, todayLocalStr } from '../utils/dates';
import { KEY_STATUS_ORDER, getOrderedKeyClients, nextKeyDate, fmtKeyDate } from '../utils/keyTrackerLogic';

const STATUS_LABEL = { pending: 'Pending', received: 'Received', returned: 'Returned', none: 'No key' };
// The next step for a key is its own button; the other changes are under More.
const NEXT_STEP = { pending: 'received', received: 'returned', returned: 'received' };
const SECTION_TITLE = { pending: 'To pick up', received: 'With you', returned: 'Returned' };

function ClientName({ c, onOpenClient }) {
  return <div className="key-name">
    {onOpenClient
      ? <button type="button" onClick={() => onOpenClient(c.id)}>{c.name}</button>
      : <b>{c.name}</b>}
    {c.address && <small>{c.address}</small>}
  </div>;
}

// ── One key ───────────────────────────────────────────────────────────────────
function KeyCard({ c, edit, setKeyEdits, onSetStatus, onKeep, onSaveNotes, onOpenClient, busy, more, setMore }) {
  const history = Array.isArray(c.keyStatusHistory) ? c.keyStatusHistory : [];
  const next = NEXT_STEP[c.keyStatus];
  const tapAgain = useTapAgain();
  const noteDraft = edit?.text ?? '';
  const changeEdit = value => setKeyEdits(current => {
    if (current.get(c.id) !== edit) return current;
    const copy = new Map(current);
    if (value) copy.set(c.id, value);
    else copy.delete(c.id);
    return copy;
  });
  const startEditNotes = () => changeEdit({ client: c, text: c.keyNotes || '' });
  const cancelEdit = () => {
    if (noteDraft === (edit.client.keyNotes || '') || tapAgain('close', 'Not saved yet. Tap Cancel again to leave.')) changeEdit(null);
  };
  const handleSaveNotes = async (e) => {
    e.preventDefault();
    if (await onSaveNotes(edit.client, noteDraft)) changeEdit(null);
  };
  const keyDate = c.keyDate ? (fmtKeyDate(c.keyDate) || fmtDate(c.keyDate)) : '';

  return (
    <article className="card key-card">
      <ClientName c={c} onOpenClient={onOpenClient} />
      {keyDate && <small>{c.keyStatus === 'received' ? 'Since' : 'Last received'} {keyDate}</small>}
      {c.keyStatus === 'received' && c.keyStays && <small>You keep this key. It does not go back after a stay.</small>}
      {edit ? (
        <form className="key-note-form" onSubmit={handleSaveNotes}>
          {(c.keyNotes || '') !== (edit.client.keyNotes || '') && (
            <p role="alert">Key note changed. Latest note: {c.keyNotes || '(empty)'}. Copy your edits before reopening.</p>
          )}
          <input
            type="text"
            value={noteDraft}
            disabled={busy}
            onChange={e => changeEdit({ ...edit, text: e.target.value })}
            placeholder="e.g. Black key for Unit 4B"
            aria-label={`Key notes for ${c.name}`}
          />
          <div className="key-actions">
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={cancelEdit}>Cancel</button>
            <button type="submit" className="btn btn-lime" disabled={busy}>{busy ? 'Saving…' : 'Save note'}</button>
          </div>
        </form>
      ) : c.keyNotes && <p>{c.keyNotes}</p>}
      <div className="key-actions">
        <button type="button" disabled={busy} className={'btn ' + (c.keyStatus === 'pending' ? 'btn-lime' : 'btn-ghost')}
          onClick={() => onSetStatus(c, next)}>Mark {STATUS_LABEL[next].toLowerCase()}</button>
        <button type="button" className="btn btn-ghost key-more" aria-expanded={more} onClick={() => setMore(more ? null : c.id)}>{more ? 'Less' : 'Note & more'}</button>
      </div>
      {more && <>
        <div className="key-actions" data-reveal ref={reveal}>
          {!edit && <button type="button" className="btn btn-ghost" disabled={busy} onClick={startEditNotes}
            aria-label={`Edit key notes for ${c.name}`}>{c.keyNotes ? 'Edit note' : 'Add note'}</button>}
          {KEY_STATUS_ORDER.filter(s => s !== c.keyStatus && s !== next).map(s =>
            <button key={s} type="button" disabled={busy} className="btn btn-ghost"
              onClick={() => onSetStatus(c, s)}>Mark {STATUS_LABEL[s].toLowerCase()}</button>)}
          {c.keyStatus === 'received' && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => onKeep(c, !c.keyStays)}>{c.keyStays ? 'Key goes back' : 'I keep this key'}</button>}
          <TapAgainButton disabled={busy} again="Tap again to remove" item={c} onConfirm={client => onSetStatus(client, 'none')}
            note={`${c.keyStatus === 'received' ? 'You still hold this key. ' : ''}The client and key note stay.`}>Remove from tracker</TapAgainButton>
        </div>
        {history.length > 0 && <div className="key-history">
          <b>History</b>
          {[...history].reverse().slice(0, 4).map((h, i) =>
            <p key={i}>{STATUS_LABEL[h.status] || STATUS_LABEL.none} · {fmtKeyDate(h.changedAt) || '—'}</p>)}
          {history.length > 4 && <small>+ {history.length - 4} older. All are in the client profile.</small>}
        </div>}
      </>}
    </article>
  );
}

// Opens by itself when a search, a linked client or an open note is inside.
function Folded({ title, forced, children }) {
  const [open, setOpen] = useState(false);
  return <details className="calm-more key-group" open={forced || open} onToggle={e => { if (!forced) setOpen(e.currentTarget.open); }}>
    <summary>{title}</summary>
    {children}
  </details>;
}

// ── Main View ─────────────────────────────────────────────────────────────────
export default function KeysView({ keyDraft, keyEdits, setKeyEdits, clientId, onBackToClient, backClientName, onOpenClient }) {
  const { clients, updateClient, isDemo } = useData();
  const toast = useToast();
  const [moreId, setMoreId] = useState(null);
  const [busyIds, setBusyIds] = useState({});
  const busyRef = useRef(new Set());

  const [focused, setFocused] = useState(clientId || null);
  const [prevClientId, setPrevClientId] = useState(clientId);
  if (clientId !== prevClientId) {
    setPrevClientId(clientId);
    setFocused(clientId || null);
  }
  const [query, setQuery] = useState('');
  const [keyLimit, setKeyLimit] = useState(16);
  const [noKeyLimit, setNoKeyLimit] = useState(16);
  const visible = useMemo(() => clients.filter(c => focused ? c.id === focused :
    [c.name, c.contact, c.phone, c.address, c.area, c.keyNotes].join(' ').toLowerCase().includes(query.trim().toLowerCase())), [clients, query, focused]);
  const clientsNoKey    = visible.filter(c => !c.keyStatus || c.keyStatus === 'none');
  const orderedKeyClients = useMemo(() => {
    const ordered = getOrderedKeyClients(visible);
    return keyEdits.size ? [...ordered].sort((a,b)=>Number(keyEdits.has(b.id))-Number(keyEdits.has(a.id))) : ordered;
  }, [visible, keyEdits]);

  const searching = !!focused || !!query.trim();

  const setKeyStatus = useCallback(async (client, newStatus) => {
    if (busyRef.current.has(client.id)) return;
    if (client.keyStatus === newStatus) return;
    if (!isDemo && !navigator.onLine) {
      toast('Reconnect before updating keys.', 'warning');
      return;
    }
    busyRef.current.add(client.id);
    setBusyIds(prev => ({ ...prev, [client.id]: true }));
    try {
      const original = profileOf(client);
      await updateClient(client.id, {
        ...original,
        keyStatus: newStatus,
        keyDate: nextKeyDate(client, newStatus, todayLocalStr()) ?? '',
      }, original);
      toast(`🔑 ${client.name} → ${STATUS_LABEL[newStatus] || newStatus}`);
    } catch {
      toast('Key not updated. Check sync and the latest status.', 'error');
    } finally {
      busyRef.current.delete(client.id);
      setBusyIds(prev => {
        const next = { ...prev };
        delete next[client.id];
        return next;
      });
    }
  }, [updateClient, toast, isDemo]);

  const saveKeyField = useCallback(async (client, changes, done) => {
    if (busyRef.current.has(client.id)) return false;
    if (!isDemo && !navigator.onLine) {
      toast('Reconnect before updating keys.', 'warning');
      return false;
    }
    busyRef.current.add(client.id);
    setBusyIds(prev => ({ ...prev, [client.id]: true }));
    try {
      const original = profileOf(client);
      await updateClient(client.id, { ...original, ...changes }, original);
      toast(done);
      return true;
    } catch {
      toast('Key not updated. Check sync and try again.', 'error');
      return false;
    } finally {
      busyRef.current.delete(client.id);
      setBusyIds(prev => {
        const next = { ...prev };
        delete next[client.id];
        return next;
      });
    }
  }, [updateClient, toast, isDemo]);

  const saveKeyNotes = (client, text) => {
    const keyNotes = String(text ?? '').trim();
    return keyNotes === String(client.keyNotes ?? '').trim() || saveKeyField(client, { keyNotes }, `Key notes updated for ${client.name}.`);
  };
  const keepKey = (client, keyStays) => saveKeyField(client, { keyStays },
    keyStays ? `You keep the key of ${client.name}.` : `The key of ${client.name} goes back after a stay.`);

  return (
    <div className="keys-view">
      {onBackToClient && (
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: '10px', minHeight: '44px' }} onClick={onBackToClient}>
          ← Back to {backClientName || 'client'}
        </button>
      )}
      <DraftBar draft={keyDraft} busy={!!keyEdits.size} resume={({notes})=>{
        const list = Array.isArray(notes) ? notes : [];
        const restored = new Map(list.map(({id,name,original,text})=>[id,{client:{id,name,keyNotes:original},text}]));
        setKeyEdits(restored);
        setQuery(''); setFocused(null);
        setKeyLimit(Math.max(16,restored.size));
      }} />
      {keyEdits.size>0 && keyDraft.entries.length>0 && <small>Save or cancel open notes before resuming another draft.</small>}
      {Array.from(keyEdits,([id,edit])=>!clients.some(c=>c.id===id && c.keyStatus && c.keyStatus!=='none') &&
        <div key={id} className="day-warning">Key no longer active · {edit.client.name}
          <p>{edit.text}</p>
          <TapAgainButton className="btn btn-ghost" again="Tap again to discard" note="This text will be gone."
            onConfirm={()=>setKeyEdits(prev=>{const copy=new Map(prev);copy.delete(id);return copy;})}>Discard note</TapAgainButton>
        </div>)}
      <div className="ph">
        <div>
          <h1>Key Tracker</h1>
          <p>Mark a key when you pick it up or return it.</p>
        </div>
        <HeadPal name="biscuit" on="keys" />
      </div>

      {focused ? <button type="button" className="btn btn-ghost key-all" onClick={() => setFocused(null)}>Show all clients</button> :
        <label className="client-search">Find keys
          <input type="search" placeholder="Client, phone, area or key note" value={query}
            onChange={e => { setQuery(e.target.value); setKeyLimit(16); setNoKeyLimit(16); }} />
        </label>}
      {!orderedKeyClients.length && <div className="card key-empty">
        {query.trim() || focused ? 'No active key found.' : 'No keys to pick up or return.'}
      </div>}
      {KEY_STATUS_ORDER.map(status => {
        const total = orderedKeyClients.filter(c => c.keyStatus === status).length;
        if (!total) return null;
        const title = `${SECTION_TITLE[status]}${status === 'returned' ? ', or got it again' : ''} (${total})`;
        const cards = <div className="key-grid">
          {orderedKeyClients.filter(c => c.keyStatus === status).slice(0, keyLimit).map(c => (
            <KeyCard
              edit={keyEdits.get(c.id)} setKeyEdits={setKeyEdits}
              key={c.id}
              c={c}
              busy={Boolean(busyIds[c.id])}
              onSetStatus={setKeyStatus}
              onSaveNotes={saveKeyNotes}
              onKeep={keepKey}
              onOpenClient={onOpenClient}
              more={moreId === c.id}
              setMore={setMoreId}
            />
          ))}
        </div>;
        return status === 'returned'
          ? <Folded key={status} title={title} forced={searching || orderedKeyClients.some(c => c.keyStatus === status && keyEdits.has(c.id))}>{cards}</Folded>
          : <section key={status} className="key-group"><h2>{title}</h2>{cards}</section>;
      })}
      {KEY_STATUS_ORDER.some(status => orderedKeyClients.filter(c => c.keyStatus === status).length > keyLimit) && (
        <button type="button" className="btn btn-ghost client-more" onClick={() => setKeyLimit(n => n + 16)}>
          Show more keys
        </button>
      )}
      {clientsNoKey.length > 0 && (
        <Folded title={`Add a key for another client (${clientsNoKey.length})`} forced={searching}>
          <div className="key-grid">
            {clientsNoKey.slice(0, noKeyLimit).map(c => <article key={c.id} className="card key-card">
              <ClientName c={c} onOpenClient={onOpenClient} />
              <div className="key-actions">
                <button type="button" disabled={Boolean(busyIds[c.id])} className="btn btn-ghost" onClick={() => setKeyStatus(c, 'pending')}>Mark pending</button>
                <button type="button" disabled={Boolean(busyIds[c.id])} className="btn btn-ghost" onClick={() => setKeyStatus(c, 'received')}>Mark received</button>
              </div>
            </article>)}
          </div>
          {clientsNoKey.length > noKeyLimit && (
            <button type="button" className="btn btn-ghost client-more" onClick={() => setNoKeyLimit(n => n + 16)}>
              Show more clients ({noKeyLimit} of {clientsNoKey.length})
            </button>
          )}
        </Folded>
      )}
    </div>
  );
}
