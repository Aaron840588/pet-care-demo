import { reveal } from '../utils/reveal';
import ClientPage from '../components/ClientPage';
import { editablePets } from '../utils/petEditor';
import { profileOf } from '../utils/clientNotes';
import DraftBar from '../components/DraftBar';
import { HeadPal, PetPal } from '../components/PetPals';
import { peekPal } from '../components/PalPeek';
import { useDraft } from '../utils/useDraft';
import { clientIndex, clientPets as petsOf, matchesClient, possibleDuplicate } from '../utils/dailyReview';
import ClientHistory from '../components/ClientHistory';
import { useToday } from '../utils/useToday';
import { useBackClose } from '../utils/useBackClose';
import { petMeds } from '../utils/phone';
import { fmtShort } from '../utils/dates';
import { peso } from '../utils/peso';
import React, { useEffect, useRef, useState } from 'react';
import { useData } from '../store/DataContext';
import TapAgainButton from '../components/TapAgainButton';
import { useTapAgain } from '../utils/useTapAgain';
import PetBioModal from '../components/PetBioModal';
import { useToast } from '../components/Toast';
import { v4 as uuidv4 } from 'uuid';
import { NotesButton } from '../components/VisitTools';
import { PawPrint, X } from 'lucide-react';
import { settleWrite, QUEUED_MESSAGE } from '../utils/offlineWrite';

const FALLBACK_PET_COLOR = '#436427';
const isLightColor = (hex) => {
  if (typeof hex !== 'string') return false;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const full = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) > 165;
};
const hasText = v => typeof v === 'string' ? v.trim().length > 0 : Boolean(v);
const hasPetBios = c => petsOf(c).some(p =>
  p && typeof p === 'object' && (
    hasText(p.feedingTime) || hasText(p.portionSize) || hasText(p.allergies) ||
    hasText(p.vetName) || hasText(p.vetPhone) || hasText(p.notes) ||
    hasText(p.medicationSequence) || petMeds(p).length > 0
  )
);


// ─── SVG Pet Logos ────────────────────────────────────────────────────────────
const CatSvg = ({ color, size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* Ears */}
    <polygon points="10,22 18,6 22,22" fill={color} />
    <polygon points="42,22 46,6 54,22" fill={color} />
    <polygon points="12,22 18,10 21,22" fill="#fff9" />
    <polygon points="43,22 46,10 52,22" fill="#fff9" />
    {/* Head */}
    <ellipse cx="32" cy="34" rx="22" ry="20" fill={color} />
    {/* Eyes */}
    <ellipse cx="22" cy="30" rx="5" ry="6" fill="#222" />
    <ellipse cx="42" cy="30" rx="5" ry="6" fill="#222" />
    <ellipse cx="23" cy="29" rx="2" ry="2" fill="#fff" />
    <ellipse cx="43" cy="29" rx="2" ry="2" fill="#fff" />
    {/* Nose */}
    <ellipse cx="32" cy="38" rx="3" ry="2" fill="#e88" />
    {/* Mouth */}
    <path d="M29 40 Q32 44 35 40" stroke="#c55" strokeWidth="1.5" fill="none" />
    {/* Cheek lines */}
    <line x1="10" y1="37" x2="26" y2="38" stroke="#777" strokeWidth="1" />
    <line x1="10" y1="40" x2="26" y2="40" stroke="#777" strokeWidth="1" />
    <line x1="38" y1="38" x2="54" y2="37" stroke="#777" strokeWidth="1" />
    <line x1="38" y1="40" x2="54" y2="40" stroke="#777" strokeWidth="1" />
  </svg>
);

const DogSvg = ({ color, size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* Floppy ears */}
    <ellipse cx="12" cy="30" rx="9" ry="14" fill={color} transform="rotate(-15 12 30)" />
    <ellipse cx="52" cy="30" rx="9" ry="14" fill={color} transform="rotate(15 52 30)" />
    {/* Head */}
    <ellipse cx="32" cy="30" rx="20" ry="20" fill={color} />
    {/* Muzzle */}
    <ellipse cx="32" cy="40" rx="12" ry="8" fill="#fff6" />
    {/* Eyes */}
    <circle cx="23" cy="27" r="4.5" fill="#222" />
    <circle cx="41" cy="27" r="4.5" fill="#222" />
    <circle cx="24" cy="26" r="1.5" fill="#fff" />
    <circle cx="42" cy="26" r="1.5" fill="#fff" />
    {/* Nose */}
    <ellipse cx="32" cy="38" rx="5" ry="3.5" fill="#333" />
    <ellipse cx="31" cy="37" rx="1.5" ry="1" fill="#fff6" />
    {/* Mouth */}
    <path d="M27 42 Q32 47 37 42" stroke="#555" strokeWidth="1.5" fill="none" />
  </svg>
);

const RabbitSvg = ({ color, size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="22" cy="14" rx="6" ry="16" fill={color} />
    <ellipse cx="42" cy="14" rx="6" ry="16" fill={color} />
    <ellipse cx="22" cy="14" rx="3" ry="13" fill="#ffb0b0" />
    <ellipse cx="42" cy="14" rx="3" ry="13" fill="#ffb0b0" />
    <ellipse cx="32" cy="38" rx="20" ry="18" fill={color} />
    <circle cx="23" cy="34" r="4" fill="#222" />
    <circle cx="41" cy="34" r="4" fill="#222" />
    <circle cx="24" cy="33" r="1.5" fill="#fff" />
    <circle cx="42" cy="33" r="1.5" fill="#fff" />
    <ellipse cx="32" cy="41" rx="4" ry="3" fill="#ffb0b0" />
    <path d="M28 44 Q32 48 36 44" stroke="#e88" strokeWidth="1.5" fill="none" />
  </svg>
);

const BirdSvg = ({ color, size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="32" cy="34" rx="18" ry="20" fill={color} />
    <ellipse cx="32" cy="20" rx="14" ry="14" fill={color} />
    <circle cx="26" cy="18" r="5" fill="#222" />
    <circle cx="27" cy="17" r="2" fill="#fff" />
    <polygon points="28,22 38,22 33,28" fill="#f90" />
    <ellipse cx="48" cy="34" rx="8" ry="5" fill={color} style={{transform:'rotate(-20deg)', transformOrigin:'center'}} />
    <ellipse cx="16" cy="34" rx="8" ry="5" fill={color} style={{transform:'rotate(20deg)', transformOrigin:'center'}} />
  </svg>
);

const getPetSvg = (type, color, size = 28) => {
  const safeColor = color || FALLBACK_PET_COLOR;
  switch(type) {
    case 'dog': return <DogSvg color={safeColor} size={size} />;
    case 'cat': return <CatSvg color={safeColor} size={size} />;
    case 'rabbit': return <RabbitSvg color={safeColor} size={size} />;
    case 'bird': return <BirdSvg color={safeColor} size={size} />;
    default: return <PawPrint size={size} color={safeColor} />;
  }
};

// ─── Top 10 Common Cat Colors in the Philippines ──────────────────────────────
const CAT_COLORS = [
  { label: 'Orange Tabby',    color: '#d4823a' },
  { label: 'Black',           color: '#2b2b2b' },
  { label: 'White',           color: '#e8e8e0', border: true },
  { label: 'Gray / Blue',     color: '#8090a0' },
  { label: 'Brown Tabby',     color: '#7a5230' },
  { label: 'Calico (Orange)', color: '#c47a35' },
  { label: 'Tuxedo',         color: '#3b4048' },
  { label: 'Tortoiseshell',   color: '#a0541e' },
  { label: 'Cream / Beige',   color: '#d4b896' },
  { label: 'Silver Tabby',    color: '#a0a8b0' },
];

const DOG_COLORS = [
  { label: 'Golden / Aspin',  color: '#c89648' },
  { label: 'Black',           color: '#2b2b2b' },
  { label: 'White',           color: '#e8e8e0', border: true },
  { label: 'Brown',           color: '#7a4a20' },
  { label: 'Gray',            color: '#888898' },
  { label: 'Cream',           color: '#d4c09a' },
  { label: 'Brindle',         color: '#6b4820' },
  { label: 'Spotted',         color: '#c4a060' },
];

export default function ClientsView({ onRepeat, go, clientId, fromToday, listRequest }) {
  const { clients, addClient, updateClient, removeClient, bookings, invoices, invoicesCurrent, isDemo, feeds } = useData();
  const toast = useToast();
  // A Today visit card can open a client's profile directly; closing it goes back to Today.
  const [profileId, setProfileId] = useState(clientId || null);
  const selection = clientId || listRequest;
  const [prevClientId, setPrevClientId] = useState(selection);
  if (selection !== prevClientId) {
    setPrevClientId(selection);
    setProfileId(clientId || null);
  }
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [moreId, setMoreId] = useState(null); // client card with the less used actions shown
  const [deletingId, setDeletingId] = useState(null);
  const [petBioClient, setPetBioClient] = useState(null);
  const [saving, setSaving] = useState(false);
  const [slow, setSlow] = useState(false);
  const attempt = useRef(0);
  const [original, setOriginal] = useState(null);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(12);
  const today = useToday();
  const cards = React.useMemo(() => clientIndex(clients, bookings, invoices, today),
    [clients, bookings, invoices, today]);
  const results = React.useMemo(() => cards.filter(card => matchesClient(card, query)), [cards, query]);
  const ready = isDemo || (invoicesCurrent && feeds.clients === 'live' && feeds.bookings === 'live');
  const [bioPets, setBioPets] = useState([]);
  const petDraft = useDraft('pet', { client: petBioClient, pets: bioPets },
    'Pet bios · ' + (petBioClient?.name || 'Client'), !!petBioClient);
  const openBios = c => {
    try {
      const pets = editablePets(c.pets);
      petDraft.begin();
      setBioPets(pets);
      setPetBioClient({ id: c.id, name: c.name, original: profileOf(c) });
    } catch {
      toast('Unrecognized pet data. No changes made. Review the original record first.', 'error');
    }
  };

  const emptyClient = { name: '', contact: '', address: '', pets: [], notes: '', keyStatus: 'none', keyDate: '', keyNotes: '' };
  const [formData, setFormData] = useState(emptyClient);

  const [petInput, setPetInput] = useState('');
  const [petIcon, setPetIcon] = useState('cat');
  const [petColor, setPetColor] = useState('#d4823a'); // default orange tabby

  const draft = useDraft('client', { formData, editingId, original, petInput, petIcon, petColor },
    formData.name || 'New client', modalOpen);
  const tapAgain = useTapAgain();
  const closeProfile = () => {
    if (saving) {
      if (!slow || !tapAgain('busy/' + attempt.current, 'Still saving. Tap Close again to leave, then check Clients before trying again.')) return false;
      if (!draft.safeToLeave()) {
        toast('The draft is not safe yet. Keep this screen open.', 'warning');
        return false;
      }
      attempt.current++;
      setSlow(false);
      setSaving(false);
    }
    if (!draft.safeToLeave() && !tapAgain('close', 'Not saved yet. Tap Close again to leave.')) return false;
    setModalOpen(false);
  };
  // Return false to keep the form (and its Back entry) open while saving or
  // after the first tap on unsaved text, so Android Back cannot leave the app under it.
  useBackClose(modalOpen, closeProfile);
  const closeProfileRef = useRef(() => {});
  useEffect(() => {
    closeProfileRef.current = () => {
      closeProfile();
    };
  });
  useEffect(() => {
    if (!modalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event) => {
      if (event.key === 'Escape') closeProfileRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [modalOpen]);
  const duplicate = modalOpen && possibleDuplicate(clients, formData, editingId);
  const resume = entry => {
    setFormData(entry.formData);
    setEditingId(entry.editingId);
    setOriginal(entry.original);
    setPetInput(entry.petInput);
    setPetIcon(entry.petIcon);
    setPetColor(entry.petColor);
    setModalOpen(true);
  };
  const openEdit = client => {
    draft.begin();
    const profile = client ? profileOf(client) : null;
    // The form edits a list; an old record may hold pets as one string.
    resume({ formData: profile ? { ...profile, pets: petsOf(profile) } : emptyClient, editingId: client?.id || null, original: profile,
      petInput: '', petIcon: 'cat', petColor: '#d4823a' });
  };
  const openAdd = () => openEdit(null);

  const handlePetTypeChange = (type) => {
    setPetIcon(type);
    if (type === 'cat') setPetColor('#d4823a');
    else if (type === 'dog') setPetColor('#c89648');
    else if (type === 'rabbit') setPetColor('#d4c09a');
    else if (type === 'bird') setPetColor('#58b0e0');
  };

  const typedPet = () => ({
    name: petInput.trim(),
    icon: petIcon,
    type: petIcon.charAt(0).toUpperCase() + petIcon.slice(1),
    color: petColor,
  });
  const handleAddPetObj = () => {
    if (petInput.trim() !== '') {
      setFormData(prev => ({ ...prev, pets: [...prev.pets, typedPet()] }));
      setPetInput('');
    } else toast("Type the pet's name first, then tap Add.", 'info');
  };

  const removePet = (idx) => {
    const pet = formData.pets[idx];
    const name = (typeof pet === 'string' ? pet : pet?.name) || 'this pet';
    if (!tapAgain('pet/' + idx + name, `Tap × again to remove ${name} and its care details.`)) return;
    setFormData(prev => ({ ...prev, pets: prev.pets.filter((_, i) => i !== idx) }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!formData.name.trim()) return toast('Enter a client name before saving.', 'warning');
    if (!editingId && clients.some(c => c.sourceDraftId === draft.id)) {
      return toast('This draft has already been saved. Check the existing client.', 'warning');
    }
    if (!isDemo && !navigator.onLine) return toast('Reconnect before saving. Keep this draft on your device.', 'warning');
    // A pet name still in the box counts, even without tapping Add.
    const profile = petInput.trim() ? { ...formData, pets: [...formData.pets, typedPet()] } : formData;
    const finishSave = draft.startSave();
    const token = ++attempt.current;
    const timer = setTimeout(() => { if (attempt.current === token) setSlow(true); }, 12000);
    setSaving(true);

    try {
      if (editingId) {
        // Preserve the raw legacy value on unrelated edits. The display list
        // can hide unknown entries or convert a single name to an array.
        const unchangedPets = original && JSON.stringify(profile.pets) === JSON.stringify(petsOf(original));
        if (!unchangedPets && original?.pets != null && typeof original.pets !== 'string' &&
          (!Array.isArray(original.pets) || original.pets.some(p => !p))) {
          return toast('Check the original pet list before changing pets. This draft was kept.', 'warning');
        }
        await updateClient(editingId, unchangedPets ? { ...profile, pets: original.pets } : profile, original);
        toast(`Updated ${formData.name}.`, 'success');
      } else {
        await addClient({ ...profile, id: uuidv4(), sourceDraftId: draft.id });
        toast(`Added ${formData.name}.`, 'success');
        if (attempt.current === token) peekPal('biscuit');
      }

      if (finishSave() && token === attempt.current) setModalOpen(false);
    } catch (error) {
      console.error(error);
      if (error.message === 'Client already saved') {
        toast('Already saved in another session. Your local copy was kept for review.', 'warning');
        return;
      }
      toast(error.message === 'Profile changed' || error.message === 'Profile unavailable'
        ? 'Client changed elsewhere. Keep this draft and review the current profile.'
        : 'Unable to save this client right now.', 'error');
    } finally {
      clearTimeout(timer);
      if (attempt.current === token) {
        setSlow(false);
        setSaving(false);
      }
    }
  };

  const handleDeleteClient = async (client) => {
    if (deletingId) return;
    setDeletingId(client.id);
    try {
      const outcome = await settleWrite(
        removeClient(client.id),
        { onLateError: () => toast('A queued client deletion could not sync. Check Clients.', 'error') }
      );
      toast(outcome === 'queued' ? QUEUED_MESSAGE : `Deleted ${client.name}.`, 'info');
    } catch (error) {
      console.error(error);
      toast('Unable to delete this client right now.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const colorPresets = petIcon === 'dog' ? DOG_COLORS : petIcon === 'cat' ? CAT_COLORS : null;
  // Named on the closed "Key and area" line so nothing saved there is missed.
  const moreFilled = [
    formData.area && 'area ' + formData.area,
    ['pending', 'received', 'returned'].includes(formData.keyStatus) && 'key ' + formData.keyStatus,
    formData.keyNotes && 'key notes',
  ].filter(Boolean);
  const deleteNote = (client, card) => {
    const held = [
      card.upcoming?.length > 0 && `${card.upcoming.length} upcoming ${card.upcoming.length === 1 ? 'booking' : 'bookings'}`,
      (card.balance?.outstanding || 0) > 0 && `₱${peso(card.balance.outstanding)} unpaid`,
    ].filter(Boolean);
    return [
      client.keyStatus === 'received' && 'You still hold their key.',
      client.keyStatus === 'pending' && 'Their key is still to pick up.',
      held.length ? `Has ${held.join(' and ')}. They stay.` : 'Saved bookings and invoices stay.',
    ].filter(Boolean).join(' ');
  };

  return (
    <>
      {!modalOpen && <DraftBar draft={draft} resume={resume} />}
      {!petBioClient && <DraftBar draft={petDraft} resume={entry => {
        setBioPets(entry.pets);
        setPetBioClient(entry.client);
      }} />}
      {profileId ? <ClientPage card={cards.find(card => card.client.id === profileId)} ready={ready}
        go={go} edit={openEdit} bios={openBios} onRepeat={onRepeat}
        backLabel={fromToday && profileId === clientId ? '← Today' : '← Clients'}
        close={() => fromToday && profileId === clientId ? go('dashboard', { restorePlan: true }) : setProfileId(null)} /> : <>
      <div className="ph">
        <div>
          <h1>Clients</h1>
          <p>Tap a client to open their profile.</p>
        </div>
        <div className="ph-actions">
          <button className="btn btn-lime" onClick={openAdd}>+ Add Client</button>
          <HeadPal name="biscuit" on="clients" />
        </div>
      </div>

      <label className="client-search">Find a client
        <input type="search" placeholder="Client, pet, phone or address" value={query}
          onChange={e => { setQuery(e.target.value); setLimit(12); }} />
      </label>
      {!ready && <p role="status">Waiting for sync. Profiles and totals may be incomplete.</p>}
      {clients.length > 0 && !results.length && <p>No matching clients.</p>}
      <div className="clients-grid">
        {clients.length === 0 ? (
          <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '50px 20px', background: '#fff', borderRadius: '14px', boxShadow: 'var(--shadow)' }}>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginBottom: '16px' }}>
              <PetPal name="biscuit" width={56} />
              <DogSvg color="#c89648" size={48} />
            </div>
            <p style={{ color: 'var(--gray)', fontSize: '14px' }}>No clients yet. Add your first one!</p>
          </div>
        ) : (
          results.slice(0, limit).map(({ client: c, ...card }) => (
             <div key={c.id} className="client-card">
                <button type="button" className="client-open" onClick={() => {
                  setProfileId(c.id); window.scrollTo(0, 0);
                }}><span className="cc-name">{c.name}{c.address && <small>{c.address}</small>}</span><span>Profile →</span></button>
                <div className="cc-pets">
                  {petsOf(c).map((p, idx) => {
                    const petName = typeof p === 'string' ? p : (p?.name || 'Pet');
                    const petType = typeof p === 'string' ? 'paw' : (p?.icon || p?.type || 'paw').toLowerCase();
                    const pColor = typeof p === 'string' ? '#888' : (p?.color || FALLBACK_PET_COLOR);
                    return <span key={idx}>{getPetSvg(petType, pColor, 20)} {petName}</span>;
                  })}
                  {petsOf(c).length === 0 && 'No pets listed'}
                </div>
                {c.notes && <p className="cc-note">{c.notes}</p>}
                <div className="cc-foot">
                  <p>
                    {ready && card.balance.outstanding > 0 && <b>₱{peso(card.balance.outstanding)} unpaid</b>}
                    {card.balance.ambiguous && <b>Same name as another client · check invoices</b>}
                    {c.keyStatus === 'pending' && <b>Key to pick up</b>}
                    {c.keyStatus === 'received' && <span>Key with you</span>}
                    {card.upcoming[0]?.date && <span>{card.upcoming[0].date === today ? 'Visit today' : 'Next visit ' + fmtShort(card.upcoming[0].date)}</span>}
                  </p>
                  <button type="button" className="btn btn-ghost" aria-expanded={moreId === c.id}
                    onClick={() => setMoreId(moreId === c.id ? null : c.id)}>{moreId === c.id ? 'Less' : 'Edit & more'}</button>
                </div>
                {moreId === c.id && <div className="cc-more" data-reveal ref={reveal}>
                  <ClientHistory card={card} ready={ready} onRepeat={onRepeat} />
                  <div className="cc-actions">
                    <NotesButton client={c} />
                    <button type="button" className="btn btn-ghost" onClick={() => openBios(c)}>Pet bios{hasPetBios(c) ? ' ✓' : ''}</button>
                    <button type="button" className="btn btn-ghost" onClick={() => openEdit(c)}>Edit profile</button>
                    <TapAgainButton item={c} onConfirm={handleDeleteClient} disabled={!!deletingId} busy={deletingId === c.id}
                      note={() => deleteNote(c, card)}>Delete client</TapAgainButton>
                  </div>
                </div>}
             </div>
          ))
        )}
      </div>

      {limit < results.length && <button className="btn btn-ghost client-more" onClick={() => setLimit(n => n + 12)}>
        Show more clients ({limit} of {results.length})
      </button>}
      </>}
      {modalOpen && (
        <div className="overlay open">
          <div className="modal calm-sheet" role="dialog" aria-modal="true" aria-label={editingId ? 'Edit Client' : 'Add Client'} style={{ display: 'flex', flexDirection: 'column' }}>
            <div className="sheet-head">
              <div className="modal-title">{editingId ? 'Edit Client' : 'Add Client'}</div>
              <button type="button" aria-label="Close" onClick={closeProfile}><X size={22} /></button>
            </div>
            {draft.status && <small role="status" className="inline-draft">{draft.status}</small>}
            {slow && <div className="save-warning" role="status">
              Still saving. You can wait or check Clients later.
              <button type="button" className="btn btn-ghost" onClick={closeProfile}>Close anyway</button>
            </div>}
            <form inert={saving} onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="modal-content-scroller">
                <div className="fg"><label htmlFor="clients-client-name">Client Name *</label><input id="clients-client-name" required type="text" value={formData.name} onChange={e=>setFormData({...formData, name: e.target.value})} placeholder="e.g. Sam Reyes" /></div>
                <div className="form-row">
                  <div className="fg"><label htmlFor="clients-contact-number">Contact Number</label><input id="clients-contact-number" type="text" value={formData.contact} onChange={e=>setFormData({...formData, contact: e.target.value})} /></div>
                  <div className="fg"><label htmlFor="clients-address">Address</label><input id="clients-address" type="text" value={formData.address} onChange={e=>setFormData({...formData, address: e.target.value})} /></div>
                </div>

                {/* ── PET ADDER SECTION ── */}
                <div className="fg">
                  <label>Pets</label>
                  {/* Added pets list */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                    {formData.pets.map((p, idx) => {
                      const petName = typeof p === 'string' ? p : (p?.name || 'Pet');
                      const petType = typeof p === 'string' ? 'paw' : (p?.icon || p?.type || 'paw').toLowerCase();
                      const pColor = typeof p === 'string' ? '#888' : (p?.color || FALLBACK_PET_COLOR);
                      const light = isLightColor(pColor);
                      return (
                        <div key={idx} style={{ background: light ? '#f0f0ea' : `${pColor}15`, border: `1.5px solid ${light ? '#999' : `${pColor}50`}`, borderRadius: '20px', padding: '4px 10px 4px 8px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          {getPetSvg(petType, pColor, 22)}
                          <span style={{ fontWeight: 700, fontSize: '12px', color: light ? '#2c2c2c' : pColor }}>{petName}</span>
                          <button
                            type="button"
                            className="chip-x"
                            onClick={() => removePet(idx)}
                            style={{ cursor: 'pointer', color: '#666', fontWeight: 'bold', fontSize: '14px', lineHeight: 1, marginLeft: '2px', background: 'none', border: 'none', padding: 0 }}
                            aria-label={`Remove ${petName}`}
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pet builder row */}
                  <div style={{ background: '#fafafa', borderRadius: '10px', padding: '12px', border: '1px solid #eee' }}>
                    {/* Type selector */}
                    <div style={{ display: 'flex', gap: '6px', marginBottom: '10px', flexWrap: 'wrap' }}>
                      {[
                        { id: 'cat',    label: 'Cat',    Svg: CatSvg,    c: '#d4823a' },
                        { id: 'dog',    label: 'Dog',    Svg: DogSvg,    c: '#c89648' },
                        { id: 'rabbit', label: 'Rabbit', Svg: RabbitSvg, c: '#d4c09a' },
                        { id: 'bird',   label: 'Bird',   Svg: BirdSvg,   c: '#58b0e0' },
                      ].map(t => (
                        <button type="button" key={t.id}
                          onClick={() => handlePetTypeChange(t.id)}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', flex: '1 1 auto',
                            padding: '6px', borderRadius: '20px', border: `2px solid ${petIcon === t.id ? petColor : '#ddd'}`,
                            background: petIcon === t.id ? `${petColor}15` : '#fff',
                            cursor: 'pointer', fontWeight: 600, fontSize: '12px', transition: 'all .15s'
                          }}>
                          <t.Svg color={petIcon === t.id ? petColor : '#aaa'} size={20} />
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {/* Preview + Name input */}
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <div style={{ background: isLightColor(petColor) ? '#f0f0ea' : `${petColor}20`, borderRadius: '8px', padding: '6px', flexShrink: 0, border: `1px solid ${isLightColor(petColor) ? '#999' : `${petColor}50`}` }}>
                        {getPetSvg(petIcon, petColor, 32)}
                      </div>
                      <input type="text" value={petInput} onChange={e => setPetInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddPetObj(); }}}
                        placeholder={`${petIcon === 'cat' ? 'e.g. Luna' : petIcon === 'dog' ? 'e.g. Bruno' : 'Pet name...'}`}
                        style={{ flex: 1, minWidth: 0, margin: 0 }}
                      />
                      <button type="button" className="btn btn-sm btn-ghost" onClick={handleAddPetObj}>Add</button>
                    </div>

                    {/* Color presets */}
                    {colorPresets && (
                      <details className="calm-more pet-color">
                        <summary>Color · {colorPresets.find(c => c.color === petColor)?.label || 'Custom Color'}</summary>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                          {colorPresets.map(cp => (
                            <button type="button" className="swatch-btn" key={`${cp.label}-${cp.color}`} onClick={() => setPetColor(cp.color)}
                              aria-label={`Choose ${cp.label} pet color`}
                              aria-pressed={petColor === cp.color}
                              title={cp.label}
                              style={{
                                background: cp.color,
                                border: petColor === cp.color ? '3px solid #333' : cp.border ? '2px solid #ccc' : '2px solid transparent',
                              }}
                            />
                          ))}
                          {/* Manual color picker */}
                          <label title="Custom color" className="swatch-btn" style={{ border: '2px dashed #bbb', overflow: 'hidden', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px' }}>
                            ✏️
                            <input type="color" aria-label="Custom color" value={petColor} onChange={e => setPetColor(e.target.value)} style={{ opacity: 0, width: 0, height: 0, position: 'absolute' }} />
                          </label>
                        </div>
                      </details>
                    )}
                  </div>
                </div>

                <div className="fg"><label htmlFor="clients-special-instructions">Special instructions</label>
                   <textarea id="clients-special-instructions" value={formData.notes} onChange={e=>setFormData({...formData, notes: e.target.value})} placeholder="Feeding schedule, medicine, quirks..."></textarea>
                </div>

                <details className="calm-more">
                  <summary>Key and area{moreFilled.length > 0 && <small> · {moreFilled.join(', ')}</small>}</summary>
                  <div className="fg"><label>Area for grouping visits
                    <input placeholder="Neighborhood or barangay" value={formData.area || ''}
                      onChange={e => setFormData({ ...formData, area: e.target.value })} />
                  </label></div>
                  <div className="form-row">
                    <div className="fg"><label htmlFor="clients-key-status">Key status</label>
                      <select id="clients-key-status" value={formData.keyStatus} onChange={e=>setFormData({...formData, keyStatus: e.target.value})}>
                        <option value="none">No key needed</option>
                        <option value="pending">Pending — not yet received</option>
                        <option value="received">Received ✓</option>
                        <option value="returned">Returned to owner</option>
                      </select>
                    </div>
                    <div className="fg"><label htmlFor="clients-date-key-received">Date key received</label><input id="clients-date-key-received" type="date" value={formData.keyDate} onChange={e=>setFormData({...formData, keyDate: e.target.value})} /></div>
                  </div>
                  <div className="fg"><label htmlFor="clients-key-notes">Key notes</label><input id="clients-key-notes" type="text" value={formData.keyNotes} onChange={e=>setFormData({...formData, keyNotes: e.target.value})} placeholder="e.g. Black key for Unit 4B" /></div>
                </details>
              </div>

              {duplicate && <p role="alert" className="save-warning">{duplicate.name} may already be a client. Check before saving.</p>}
              <div className="modal-actions modal-action-footer">
                <button type="button" className="btn btn-ghost" onClick={closeProfile}>Cancel</button>
                <button type="submit" className="btn btn-lime">{saving ? 'Saving…' : 'Save Client'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {petBioClient && (
        <PetBioModal
          client={petBioClient} pets={bioPets} setPets={setBioPets} draft={petDraft}
          onClose={() => setPetBioClient(null)}
        />
      )}
    </>
  );
}
