import { errandVersion } from '../store/careWrites';
import { HeadPal } from '../components/PetPals';
import { peekPal } from '../components/PalPeek';
import { reveal } from '../utils/reveal';
import React, { useState } from 'react';
import { useData } from '../store/DataContext';
import TapAgainButton from '../components/TapAgainButton';
import { useSlowSave } from '../utils/useSlowSave';
import { useTapAgain } from '../utils/useTapAgain';
import DraftBar from '../components/DraftBar';
import { useDraft } from '../utils/useDraft';
import { Check, Plus, Trash2, Pencil, X } from 'lucide-react';
import NumericInput from '../components/NumericInput';
import { useBackClose } from '../utils/useBackClose';
import { useToast } from '../components/Toast';
import { settleWrite, QUEUED_MESSAGE } from '../utils/offlineWrite';
import { peso } from '../utils/peso';

const roundCentavos = (val) => Math.round((Number(val) || 0) * 100) / 100;
const generateId = () => Math.random().toString(36).slice(2, 11);

const getErrandTime = (e) => {
  const raw = e?.createdAt;
  if (raw == null) return Number.MAX_SAFE_INTEGER;
  if (typeof raw?.toMillis === 'function') return raw.toMillis();
  if (typeof raw?.toDate === 'function') return raw.toDate().getTime();
  if (typeof raw?.seconds === 'number') return raw.seconds * 1000 + Math.round((raw.nanoseconds || 0) / 1e6);
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
};

export default function ErrandsView({ go }) {
  const { isDemo, errands, clients, addErrand, updateErrand, deleteErrand } = useData();
  const toast = useToast();
  const tapAgain = useTapAgain();
  const [activeTab, setActiveTab] = useState('pending');
  const [completedLimit, setCompletedLimit] = useState(20);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingBilled, setEditingBilled] = useState(false);
  const [saving, setSaving] = useState(false);
  const slowSave = useSlowSave();
  const [busyId, setBusyId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [moreId, setMoreId] = useState(null); // card with its rare actions shown

  const [form, setForm] = useState(() => ({
    title: '',
    clientId: '',
    items: [{ id: generateId(), title: '', note: '', amount: '' }]
  }));

  const [formBase, setFormBase] = useState('');
  const [original, setOriginal] = useState(null);
  const draft = useDraft('errand', { form, editingId, editingBilled, original }, form.title || 'Errand', formOpen);

  const openAdd = () => {
    draft.begin(undefined, false);
    setOriginal(null);
    setEditingId(null);
    setEditingBilled(false);
    const blank = {
      title: '',
      clientId: '',
      items: [{ id: generateId(), title: '', note: '', amount: '' }]
    };
    setFormBase(JSON.stringify(blank));
    setForm(blank);
    setFormOpen(true);
  };

  const openEdit = (errand) => {
    draft.begin(undefined, false);
    setOriginal(errandVersion(errand));
    setEditingId(errand.id);
    setEditingBilled(Boolean(errand.isBilled));
    // Saved items have no id; give each row its own so editing one row
    // doesn't change every row (undefined === undefined).
    // Store amounts as strings to match NumericInput's emitted value.
    let newItems = (Array.isArray(errand.items) ? errand.items : [])
      .filter(it => it && typeof it === 'object')
      .map(it => ({
        ...it,
        id: it.id || generateId(),
        title: String(it.title ?? ''),
        note: String(it.note ?? ''),
        amount: it.amount != null && it.amount !== '' ? String(it.amount) : '',
      }));
    // Migrate legacy errands that only had 'amount' and no items
    if (newItems.length === 0 && errand.amount) {
      newItems = [{ id: generateId(), title: errand.title || 'Item', note: '', amount: String(errand.amount) }];
    }
    // Ensure at least one empty item exists if blank
    if (newItems.length === 0) {
      newItems = [{ id: generateId(), title: '', note: '', amount: '' }];
    }

    const opened = {
      title: errand.title || '',
      clientId: errand.clientId || '',
      items: newItems
    };
    setFormBase(JSON.stringify(opened));
    setForm(opened);
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (saving) return;
    if (!form.title.trim() && form.items.every(i => !i.title.trim() && !(Number(i.amount) > 0))) {
      toast('Add a title or at least one item before saving.', 'warning');
      return;
    }

    // Clean up empty lines and round every item amount to centavos
    const validItems = form.items.filter(i => i.title.trim() || Number(i.amount) > 0).map(i => ({
      title: i.title.trim() || 'Untitled Item',
      note: i.note.trim() || '',
      amount: roundCentavos(i.amount)
    }));

    // Auto-calculate exact total amount
    const totalAmount = roundCentavos(validItems.reduce((sum, item) => sum + item.amount, 0));

    const payload = {
      title: form.title.trim() || 'Various Errands',
      clientId: form.clientId || null,
      amount: totalAmount, // Master amount is now dynamically updated
      items: validItems,
    };

    if (editingId && (!liveErrand || (original && original !== errandVersion(liveErrand)))) {
      return toast('Errand changed. Your draft was kept. Reopen the current errand to edit it.', 'warning');
    }
    // Older drafts have no snapshot. Show today's cost before a deliberate second tap.
    if (editingId && !original && !tapAgain('legacy-' + draft.id + errandVersion(liveErrand) + JSON.stringify(payload),
      `Saved cost ₱${peso(liveErrand.amount)}. Tap Save again to replace it with ₱${peso(totalAmount)}.`)) return;
    const finishSave = draft.startSave();
    const attempt = slowSave.begin();
    setSaving(true);
    try {
      const verify = !!editingId || await draft.requiresCheck();
      if (verify && !isDemo && !navigator.onLine) {
        return toast('Reconnect to check this errand draft before saving.', 'warning');
      }
      const writePromise = editingId
        ? updateErrand(editingId, payload, errandVersion(liveErrand))
        : addErrand({ ...payload, status: 'pending', sourceDraftId: draft.id }, verify);
      const outcome = verify ? await writePromise.then(() => 'synced') : await settleWrite(
        writePromise,
        { onLateError: () => toast('A queued errand change could not sync. Check Errands.', 'error') }
      );
      const unchanged = finishSave(outcome === 'queued' ? writePromise : null);
      if (outcome === 'queued') toast(QUEUED_MESSAGE, 'info');
      else if (!unchanged && attempt.current()) toast('Errand saved. Later draft edits were kept.');
      else toast(editingId ? 'Errand updated.' : 'Errand saved.', 'success');
      if (unchanged && attempt.current()) setFormOpen(false);
    } catch (error) {
      console.error(error);
      if (error.message === 'Errand changed') return toast('Errand changed. Your draft was kept. Review the current errand.', 'warning');
      toast(error.message === 'Already recorded'
        ? 'Already saved. Review Errands before making changes. Your draft was kept.'
        : 'Could not save errand. Check your connection and try again.', 'error');
    } finally {
      attempt.end();
      if (attempt.current()) setSaving(false);
    }
  };

  const handleToggleStatus = async (errand) => {
    if (busyId === errand.id) return;
    setBusyId(errand.id);
    const nextStatus = errand.status === 'done' ? 'pending' : 'done';
    try {
      const outcome = await settleWrite(
        updateErrand(errand.id, { status: nextStatus }),
        { onLateError: () => toast('A queued errand status update could not sync. Check Errands.', 'error') }
      );
      if (outcome === 'queued') toast(QUEUED_MESSAGE, 'info');
      else toast(nextStatus === 'done' ? 'Errand marked done.' : 'Errand moved back to To do.');
      if (outcome !== 'queued' && nextStatus === 'done') peekPal('mango');
    } catch (error) {
      console.error(error);
      toast('Could not update errand status. Try again.', 'error');
    } finally {
      setBusyId(current => current === errand.id ? null : current);
    }
  };

  const liveErrand = editingId ? errands.find(e => e.id === editingId) : null;
  const isBilledNow = Boolean(liveErrand ? liveErrand.isBilled : editingBilled);

  // Android Back and the X keep what was typed in Unfinished drafts.
  const formChanged = formOpen && JSON.stringify(form) !== formBase;
  const closeForm = () => {
    if (saving) {
      if (!slowSave.slow || !tapAgain(slowSave.id(), 'Still saving. Tap Close again to leave, then check Errands before trying again.')) return false;
      if (!draft.safeToLeave()) {
        toast('The draft is not safe yet. Keep this screen open.', 'warning');
        return false;
      }
      slowSave.leave();
      setSaving(false);
    }
    if (formChanged) {
      if (!draft.safeToLeave()) {
        if (!tapAgain('close', 'Not saved yet. Tap Close again to leave.')) return false;
      } else toast('Kept in Unfinished drafts.', 'info');
    }
    setFormOpen(false);
  };
  useBackClose(formOpen, closeForm);

  const handleDelete = async (errand) => {
    if (deletingId) return;
    setDeletingId(errand.id);
    try {
      const outcome = await settleWrite(
        deleteErrand(errand.id),
        { onLateError: () => toast('A queued errand deletion could not sync. Check Errands.', 'error') }
      );
      toast(outcome === 'queued' ? QUEUED_MESSAGE : 'Errand deleted.', 'info');
    } catch (error) {
      console.error(error);
      toast('Could not delete errand right now.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const updateItem = (id, field, val) => {
    setForm(f => ({
      ...f,
      items: f.items.map(it => it.id === id ? { ...it, [field]: val } : it)
    }));
  };

  const removeItem = (id) => {
    setForm(f => ({
      ...f,
      items: f.items.filter(it => it.id !== id)
    }));
  };

  const addItemRow = () => {
    setForm(f => ({
      ...f,
      items: [...f.items, { id: generateId(), title: '', note: '', amount: '' }]
    }));
  };

  const pending = errands.filter(e => e.status !== 'done').sort((a, b) => getErrandTime(b) - getErrandTime(a));
  const unbilled = errands.filter(e => !e.isBilled).sort((a, b) => getErrandTime(b) - getErrandTime(a));
  const completed = errands.filter(e => e.status === 'done').sort((a, b) => getErrandTime(b) - getErrandTime(a));
  const displayErrands = activeTab === 'pending'
    ? pending
    : activeTab === 'unbilled'
      ? unbilled
      : completed.slice(0, completedLimit);
  const remainingCompleted = activeTab === 'done' ? Math.max(0, completed.length - completedLimit) : 0;

  return (
    <div>
      <div className="ph">
        <div>
          <h1>Errands & Pabili</h1>
          <p>Things to buy or do for clients.</p>
        </div>
        {!formOpen && (
          <div className="ph-actions">
            <button type="button" className="btn btn-lime" onClick={openAdd}>
              <Plus size={18} /> New errand
            </button>
            <HeadPal name="mango" on="errands" />
          </div>
        )}
      </div>

      <DraftBar
        busy={saving}
        draft={draft}
        resume={entry => {
          if (!entry?.form) return;
          setOriginal(entry.original ?? null);
          setEditingId(entry.editingId ?? null);
          setEditingBilled(Boolean(entry.editingBilled));
          setForm(entry.form);
          setFormBase(JSON.stringify(entry.form));
          setFormOpen(true);
        }}
      />

      {/* ── TABS ── */}
      {!formOpen && (
        <div className="errand-tabs" role="group" aria-label="Show errands">
          <button
            type="button"
            className={`fchip${activeTab === 'pending' ? ' active' : ''}`}
            aria-pressed={activeTab === 'pending'}
            onClick={() => setActiveTab('pending')}
          >
            To do ({pending.length})
          </button>
          <button
            type="button"
            className={`fchip${activeTab === 'unbilled' ? ' active' : ''}`}
            aria-pressed={activeTab === 'unbilled'}
            onClick={() => setActiveTab('unbilled')}
          >
            Not billed ({unbilled.length})
          </button>
          <button
            type="button"
            className={`fchip${activeTab === 'done' ? ' active' : ''}`}
            aria-pressed={activeTab === 'done'}
            onClick={() => { setActiveTab('done'); setCompletedLimit(20); }}
          >
            Done ({completed.length})
          </button>
        </div>
      )}

      {/* ── FORM ── */}
      {formOpen && (
        <div className="card errand-form">
          <div className="money-sheet-head">
            <div className="modal-title">{editingId ? 'Edit errand' : 'New errand'}</div>
            <button type="button" aria-label="Close errand form" onClick={closeForm}><X size={20} /></button>
          </div>

          <div className="fg">
            <label htmlFor="errand-title">What is it for?</label>
            <input
              id="errand-title"
              type="text"
              placeholder="e.g. Weekly groceries"
              value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="fg">
            <label htmlFor="errand-client">Client</label>
            <select
              id="errand-client"
              value={form.clientId}
              onChange={e => setForm({ ...form, clientId: e.target.value })}
            >
              <option value="">No client</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          {form.items.map((item, i) => (
            <div key={item.id} className="errand-item">
              <div className="errand-item-row">
                <div className="fg">
                  <label htmlFor={`item-${item.id}`}>Item{form.items.length > 1 ? ` ${i + 1}` : ''}</label>
                  <input
                    id={`item-${item.id}`} type="text" placeholder="e.g. Cat food" value={item.title || ''}
                    onChange={e => updateItem(item.id, 'title', e.target.value)}
                  />
                </div>
                <div className="fg">
                  <label htmlFor={`cost-${item.id}`}>Cost (₱)</label>
                  <NumericInput
                    id={`cost-${item.id}`}
                    allowDecimal
                    placeholder="0" value={item.amount ?? ''}
                    onValueChange={val => updateItem(item.id, 'amount', val)}
                  />
                </div>
              </div>
              <div className="errand-item-note">
                <input
                  type="text" aria-label={`Note for item ${i + 1}`} placeholder="Note (optional)" value={item.note || ''}
                  onChange={e => updateItem(item.id, 'note', e.target.value)}
                />
                {form.items.length > 1 && (
                  <button type="button" className="btn btn-danger" aria-label={`Remove item ${i + 1}`} onClick={() => removeItem(item.id)}>
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          ))}

          <button type="button" className="btn btn-ghost errand-wide" onClick={addItemRow}>
            <Plus size={14} /> Add another item
          </button>

          <div className="inv-total">
            <span>Total</span>
            <strong>₱{peso(roundCentavos(form.items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0)))}</strong>
          </div>
          {isBilledNow && <p className="save-warning" role="status">Already billed. Saving here does not change the saved invoice.</p>}
          {slowSave.slow && <div className="save-warning" role="status">
            Still saving. You can wait, or check Errands later.
            <button type="button" className="btn btn-ghost" onClick={closeForm}>Close anyway</button>
          </div>}
          <button type="button" className="btn btn-lime errand-wide" disabled={saving} onClick={handleSave}>
            {saving ? 'Saving…' : editingId ? 'Save changes' : 'Save errand'}
          </button>
        </div>
      )}

      {/* ── ERRANDS LIST ── */}
      {!formOpen && (
        <div>
          {displayErrands.length === 0 ? (
            <div className="card errand-empty">
              <strong>{activeTab === 'done' ? 'Nothing done yet' : activeTab === 'unbilled' ? 'Everything is billed' : 'Nothing to do'}</strong>
              <p>Tap New errand to add one.</p>
            </div>
          ) : (
            <div className="errand-list">
              {displayErrands.map(errand => {
                const client = clients.find(c => c.id === errand.clientId);
                const items = Array.isArray(errand.items) ? errand.items.filter(Boolean) : [];
                const isBusy = busyId === errand.id;
                const done = errand.status === 'done';
                const more = moreId === errand.id;
                const moreName = done ? 'Undo & more' : 'More';

                return (
                  <div key={errand.id} className="card errand-card">
                    <div className="errand-top">
                      <strong>{errand.title}</strong>
                      {errand.amount > 0 && <span>₱{peso(errand.amount || 0)}</span>}
                    </div>
                    <p>
                      {client ? client.name : 'No client'}
                      {errand.isBilled ? ' · Billed' : done ? ' · Not billed yet' : ''}
                      {activeTab === 'unbilled' && (done ? ' · Done' : ' · To do')}
                    </p>
                    {items.length > 0 && (
                      <ul>
                        {items.map((it, idx) => (
                          <li key={idx}>
                            <span>{it.title}{it.note && <small>{it.note}</small>}</span>
                            {items.length > 1 && <span>₱{peso(it.amount || 0)}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="record-actions">
                      {!done && (
                        <button type="button" className="btn btn-lime" disabled={isBusy}
                          aria-label={`Mark ${errand.title} done`} onClick={() => handleToggleStatus(errand)}>
                          <Check size={16} /> Done
                        </button>
                      )}
                      {activeTab === 'unbilled' && done && client && (
                        <button type="button" className="btn btn-lime" onClick={() => go('invoices', { clientId: client.id })}>
                          Add to an invoice
                        </button>
                      )}
                      <button type="button" className="btn btn-ghost" aria-label={`Edit ${errand.title}`} onClick={() => openEdit(errand)}>
                        <Pencil size={14} /> Edit
                      </button>
                      <button type="button" className="btn btn-ghost" aria-expanded={more}
                        aria-label={`${more ? 'Less' : moreName} for ${errand.title}`}
                        onClick={() => setMoreId(more ? null : errand.id)}>{more ? 'Less' : moreName}</button>
                    </div>
                    {more && (
                      <div className="record-actions" data-reveal ref={reveal}>
                        {done && (
                          <button type="button" className="btn btn-ghost" disabled={isBusy}
                            aria-label={`Move ${errand.title} back to to do`} onClick={() => { setMoreId(null); handleToggleStatus(errand); }}>
                            Not done yet
                          </button>
                        )}
                        <TapAgainButton aria-label={`Delete ${errand.title}`} item={errand} onConfirm={handleDelete}
                          disabled={!!deletingId} busy={deletingId === errand.id}
                          note={errand.isBilled ? 'Already billed. The saved invoice stays as it is.' : 'Not billed yet. Cannot be undone.'}>
                          <Trash2 size={14} /> Delete
                        </TapAgainButton>
                      </div>
                    )}
                  </div>
                );
              })}
              {remainingCompleted > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => setCompletedLimit(n => n + 20)}
                >
                  Show more ({remainingCompleted} left)
                </button>
              )}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
