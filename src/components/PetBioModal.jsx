import { changeMedication, validatePets } from '../utils/petEditor';
import { useBackClose } from '../utils/useBackClose';
import React, { useEffect, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { X, Plus, Trash2, PawPrint, Copy } from 'lucide-react';
import { useData } from '../store/DataContext';
import { useToast } from './Toast';
import TapAgainButton from './TapAgainButton';
import { useTapAgain } from '../utils/useTapAgain';

const PET_TYPES = ['Dog', 'Cat', 'Rabbit', 'Bird'];

const PET_COLORS = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#e67e22', '#16a085', '#d35400'];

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

const emptyPet = () => ({
  id: uuidv4(),
  name: '',
  type: 'Dog',
  icon: 'dog',
  color: PET_COLORS[Math.floor(Math.random() * PET_COLORS.length)],
  feedingTime: '',
  portionSize: '',
  allergies: '',
  vetName: '',
  vetPhone: '',
  notes: '',
  medications: [],
  medicationSequence: '',
});

export default function PetBioModal({ client, pets, setPets, draft, onClose }) {
  const { updateClient, isDemo } = useData();
  const toast = useToast();
  const tapAgain = useTapAgain();
  const [saving, setSaving] = useState(false);
  const [expandedId, setExpandedId] = useState(pets[0]?.id || null);

  const close = () => {
    if (saving) return false;
    if (!draft.safeToLeave() && !tapAgain('close', 'Not saved yet. Tap Close again to leave.')) return false;
    onClose();
  };
  useBackClose(true, close);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event) => {
      if (event.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const updatePet = (id, field, value) => {
    setPets(prev => prev.map(p => {
      if (p.id !== id) return p;
      const patch = { [field]: value };
      if (field === 'type') {
        const lower = String(value || '').toLowerCase();
        if (['dog', 'cat', 'rabbit', 'bird'].includes(lower)) patch.icon = lower;
      }
      return { ...p, ...patch };
    }));
  };

  const addMedication = (petId) => {
    setPets(prev => prev.map(p => {
      if (p.id !== petId) return p;
      return {
        ...p,
        medications: [...(p.medications || []), { id: uuidv4(), name: '', dose: '', frequency: '', instructions: '' }]
      };
    }));
  };

  const updateMedication = (petId, medId, field, value) =>
    setPets(prev => changeMedication(prev, petId, medId, { [field]: value }));

  const removeMedication = (petId, medId) =>
    setPets(prev => changeMedication(prev, petId, medId, null));

  const copyMedications = async (pet) => {
    let txt = `MEDICATIONS FOR ${pet?.name?.toUpperCase() || 'PET'}:\n`;
    (pet?.medications || []).forEach((m, i) => {
      const parts = [m?.name, m?.frequency, m?.dose, m?.instructions].filter(Boolean);
      txt += `${i + 1}. ${parts.join(' — ')}\n`;
    });
    if (pet?.medicationSequence) txt += `\nSEQUENCE: ${pet.medicationSequence}`;
    try { await navigator.clipboard.writeText(txt); }
    catch { return toast('Clipboard unavailable. Copy the details manually.', 'warning'); }
    toast('📋 Copied medication schedule!', 'success');
  };

  const addPet = () => {
    const np = emptyPet();
    setPets(prev => [...prev, np]);
    setExpandedId(np.id);
  };

  const removePet = id => {
    const next = pets.filter(p => p?.id !== id);
    setPets(next);
    setExpandedId(next[0]?.id || null);
  };

  const handleSave = async () => {
    if (saving) return;
    const problem = validatePets(pets);
    if (problem) return toast(problem, 'warning');
    if (!isDemo && !navigator.onLine) return toast('Reconnect before saving. Keep this draft on your phone.', 'warning');
    const finish = draft.startSave();
    setSaving(true);
    try {
      await updateClient(client.id, { ...client.original, pets }, client.original);
      const unchanged = finish();
      if (unchanged) onClose();
      toast(unchanged ? 'Pet bios saved.' : 'Pet bios saved. Later edits were kept in drafts.', 'success');
    } catch (error) {
      toast(error.message === 'Profile changed' || error.message === 'Profile unavailable'
        ? 'Pets changed elsewhere. Keep this draft and check the latest profile.'
        : 'Save failed. Keep your draft and reconnect.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pet-editor" inert={saving} role="dialog" aria-modal="true" aria-label={`${client.name} pet bios`} style={{
      position: 'fixed', inset: 0, zIndex: 520,
      background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
    }}>
      <div style={{
        background: '#fff',
        borderRadius: '20px 20px 0 0',
        width: '100%',
        maxWidth: '600px',
        maxHeight: '90dvh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: '0 -8px 40px rgba(0,0,0,0.18)',
      }}>
        {/* Header */}
        <div style={{
          padding: '20px 20px 14px',
          borderBottom: '1px solid #f0f0f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '18px', fontWeight: 700 }}>
              Pet bios
            </div>
            <div style={{ fontSize: '13px', color: 'var(--gray)', marginTop: '2px' }}>
              {client.name}
            </div>
          </div>
          <button type="button" aria-label="Close pet bios" onClick={close} style={{ background: '#f5f5f5', border: 'none', borderRadius: '50%', width: '36px', height: '36px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={18} />
          </button>
        </div>

        {Array.isArray(client?.original?.pets) && client.original.pets.some(p => typeof p !== 'string' && !p?.name) &&
          <p className="day-warning">Missing pet name. Check an older backup before saving.</p>}
        {draft.status && <small role="status" className="inline-draft">{draft.status}</small>}
        {!pets.length && <p className="day-warning">Saving will remove all pets from this client.</p>}
        {/* Pet tabs bar */}
        <div style={{ display: 'flex', gap: '8px', padding: '12px 20px', overflowX: 'auto', flexShrink: 0, borderBottom: '1px solid #f0f0f0' }}>
          {pets.map(p => {
            const tabBg = p?.color || '#436427';
            const light = isLightColor(tabBg);
            const active = expandedId === p.id;
            return (
            <button
              key={p.id}
              type="button"
              onClick={() => setExpandedId(p.id)}
              style={{
                flexShrink: 0,
                padding: '6px 14px',
                borderRadius: '20px',
                border: active ? (light ? '1.5px solid #999' : 'none') : '1.5px solid #eee',
                background: active ? tabBg : '#f5f5f5',
                color: active ? (light ? '#222' : '#fff') : '#555',
                fontWeight: 700,
                fontSize: '13px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <PawPrint size={12} /> {p?.name || 'Unnamed'}
            </button>
          ); })}
          <button
            type="button"
            onClick={addPet}
            style={{
              flexShrink: 0,
              padding: '6px 14px',
              borderRadius: '20px',
              border: '1.5px dashed #ccc',
              background: 'transparent',
              color: 'var(--gray)',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Plus size={12} /> Add pet
          </button>
        </div>

        {/* Scrollable form body */}
        <div className="pet-form">
          {pets.filter(p => p.id === expandedId).map(pet => {
            const medications = pet.medications || [];
            const vet = [pet.vetName, pet.vetPhone].filter(Boolean).join(' · ');
            const text = (field, label, placeholder) => <div className="fg"><label>{label}
              <input value={pet[field] ?? ''} placeholder={placeholder} onChange={e => updatePet(pet.id, field, e.target.value)} />
            </label></div>;
            return <div key={pet.id}>
              <div className="form-row">
                {text('name', 'Pet name *', 'e.g. Coco')}
                <div className="fg"><label>Animal
                  <select
                    value={pet.type || PET_TYPES.find(type => type.toLowerCase() === pet.icon) || ''}
                    onChange={e => updatePet(pet.id, 'type', e.target.value)}
                  >
                    <option value="">Choose type</option>
                    {pet.type && !PET_TYPES.includes(pet.type) && <option value={pet.type ?? ''}>{pet.type}</option>}
                    {PET_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label></div>
              </div>
              {text('allergies', 'Allergies and health warnings', 'e.g. Chicken, certain grains')}
              <div className="form-row">
                {text('feedingTime', 'Feeding times', 'e.g. morning and evening')}
                {text('portionSize', 'Portion size', 'e.g. 1 cup')}
              </div>

              <div className="pet-meds">
                <h3>Medications</h3>
                {medications.map((med, idx) => {
                  const field = (key, label, placeholder) => <div className="fg"><label>{label}
                    <input value={med?.[key] ?? ''} placeholder={placeholder} onChange={e => updateMedication(pet.id, med?.id, key, e.target.value)} />
                  </label></div>;
                  return <div key={med?.id || idx} className="pet-med">
                    <div className="review-row">
                      <b>Medicine {idx + 1}</b>
                      <TapAgainButton className="btn btn-ghost" again="Tap again to remove" aria-label={'Remove ' + (med?.name || 'medication')}
                        note={`Removes ${med?.name || 'this medicine'}, its dose and instructions when you save.`}
                        onConfirm={() => removeMedication(pet.id, med?.id)}>Remove</TapAgainButton>
                    </div>
                    {field('name', 'Medicine name', 'e.g. Co-Amoxiclav')}
                    <div className="form-row">
                      {field('dose', 'Dose', 'e.g. 1 mL')}
                      {field('frequency', 'When to give', 'e.g. twice a day')}
                    </div>
                    {field('instructions', 'Special instructions', 'e.g. Shake before use, give after food')}
                  </div>;
                })}
                {(medications.length > 1 || Boolean(pet.medicationSequence)) &&
                  text('medicationSequence', 'Order to give', 'e.g. 1 → 2 → 3 (after 2 hours)')}
                <div className="pet-med-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => addMedication(pet.id)}><Plus size={14} /> Add medicine</button>
                  {medications.length > 0 && <button type="button" className="btn btn-ghost" onClick={() => copyMedications(pet)}><Copy size={14} /> Copy list</button>}
                </div>
              </div>

              <div className="fg"><label>Behavior notes
                <textarea
                  value={pet.notes ?? ''}
                  onChange={e => updatePet(pet.id, 'notes', e.target.value)}
                  placeholder="e.g. Hides under the bed during storms. Loves belly rubs."
                  rows={3}
                />
              </label></div>

              <details className="calm-more">
                <summary>{pets.length > 1 ? 'Vet and remove pet' : 'Vet'}{vet && <small> · {vet}</small>}</summary>
                <div className="form-row">
                  {text('vetName', 'Vet name', 'Dr. Santos')}
                  {text('vetPhone', 'Vet phone', '09171234567')}
                </div>
                {pets.length > 1 && (
                  <TapAgainButton again="Tap again to remove" onConfirm={() => removePet(pet.id)}
                    note={`Removes ${pet.name || 'this pet'} and all its care details when you save.`}>
                    <Trash2 size={14} /> Remove {pet.name || 'this pet'}
                  </TapAgainButton>
                )}
              </details>
            </div>;
          })}
        </div>

        {/* Footer action */}
        <div className="pet-form-actions">
          <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
          <button type="button" className="btn btn-lime" onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : 'Save pet bios'}</button>
        </div>
      </div>
    </div>
  );
}
