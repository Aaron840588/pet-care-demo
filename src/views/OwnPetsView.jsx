import { HeadPal } from '../components/PetPals';
import { peekPal } from '../components/PalPeek';
import { reveal } from '../utils/reveal';
import { useDraft } from '../utils/useDraft';
import DraftBar from '../components/DraftBar';
import { applyScan, donationIndex, duplicateDonation, digits } from '../utils/dailyCare';
import { feedsCurrent } from '../utils/liveReads';
import { petEditConflict } from '../utils/petReminders';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useBackClose } from '../utils/useBackClose';
import { useTapAgain } from '../utils/useTapAgain';
import TapAgainButton from '../components/TapAgainButton';
import { useToday } from '../utils/useToday';
import { ChevronDown, Upload } from 'lucide-react';
import { useData } from '../store/DataContext';
import { useToast } from '../components/Toast';
import { todayLocalStr, fmtDate } from '../utils/dates';
import { settleWrite, QUEUED_MESSAGE } from '../utils/offlineWrite';
import { getOwnPetCareStatus, parseGcashDonationText } from '../utils/ownPetLogic';
import { peso } from '../utils/peso';
import NumericInput from '../components/NumericInput';

let ocrEngineLoaded = false;

const MAX_OCR_DIMENSION = 1600;
const prepareOcrImage = async (file) => {
  try {
    let source = null;
    let cleanup = () => {};
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        source = bitmap;
        cleanup = () => bitmap.close?.();
      } catch {
        // Fallback to Image decode below.
      }
    }
    if (!source) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      cleanup = () => {
        img.removeAttribute('src');
        URL.revokeObjectURL(url);
      };
      await img.decode();
      source = img;
    }
    try {
      const srcW = source.width || source.naturalWidth || 0;
      const srcH = source.height || source.naturalHeight || 0;
      if (srcW <= 0 || srcH <= 0 || Math.max(srcW, srcH) <= MAX_OCR_DIMENSION) return file;
      const scale = MAX_OCR_DIMENSION / Math.max(srcW, srcH);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(srcW * scale));
      canvas.height = Math.max(1, Math.round(srcH * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
      canvas.width = canvas.height = 0;
      return blob || file;
    } finally {
      cleanup();
    }
  } catch {
    return file;
  }
};

const scrollToForm = (el) => {
  if (!el?.scrollIntoView) return;
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
};

// Names what is filled in behind a closed line.
const filledText = pairs => pairs.filter(([value]) => String(value ?? '').trim()).map(([, label]) => label).join(', ');

const emptyPetForm = {
  name: '',
  type: 'Cat',
  sex: '',
  birthday: '',
  color: '',
  isSick: false,
  sickStartedAt: '',
  sicknessNotes: '',
  vaccinesUpdated: true,
  lastVaccineDate: '',
  nextVaccineDate: '',
  nextMedicationDate: '',
  medicationName: '',
  vaccineNotes: '',
  notes: '',
};

// Keep the form and local draft small even when a legacy pet has a large photo.
// Only editable fields can be patched. Unrelated Firestore fields remain intact.
const openPet = pet => ({
  ...Object.fromEntries(Object.keys(emptyPetForm).map(key=>[key,pet[key] ?? emptyPetForm[key]])),
  isSick:Boolean(pet.isSick), vaccinesUpdated:Boolean(pet.vaccinesUpdated),
});

const emptyDonationForm = {
  petId: '',
  donorName: '',
  amount: '',
  rawDate: '',
  referenceNumber: '',
  channel: 'GCash',
  notes: '',
  rawText: '',
  screenshotName: '',
  dateRecorded: '',
};

const openDonation = donation => ({
  petId: donation.petId || '',
  donorName: donation.donorName || '',
  amount: donation.amount ?? '',
  rawDate: donation.rawDate || '',
  referenceNumber: donation.referenceNumber || '',
  channel: donation.channel || 'GCash',
  notes: donation.notes || '',
  rawText: donation.rawText || '',
  screenshotName: donation.screenshotName || '',
  dateRecorded: donation.dateRecorded || '',
});

// "Date recorded" defaults to the day the form is opened or reset, not the
// day the app was loaded.
const newDonationForm = (petId = '', date = todayLocalStr()) => ({ ...emptyDonationForm, petId, dateRecorded: date });
const donationTyped = form => ['donorName', 'amount', 'rawDate', 'referenceNumber', 'notes', 'rawText', 'screenshotName']
  .some(key => String(form[key] ?? '').trim()) || form.channel !== 'GCash';

const money = (value) => `₱${peso(value)}`;

const statusStyle = (tone) => {
  if (tone === 'danger') return { background: '#fff0f0', color: 'var(--red-text)', border: '1px solid #f5cece' };
  if (tone === 'warning') return { background: '#fff4e0', color: '#9a5a00', border: '1px solid #f2ce82' };
  if (tone === 'notice') return { background: '#fff8d7', color: '#6f5a00', border: '1px solid #e6d46b' };
  return { background: '#e6f7ed', color: 'var(--green-text)', border: '1px solid #bfe5c9' };
};

export default function OwnPetsView() {
  const {
    ownPets, feeds, isDemo,
    addOwnPet,
    updateOwnPet,
    removeOwnPet,
    donations,
    addDonation,
    updateDonation,
    removeDonation,
  } = useData();
  const toast = useToast();
  const today = useToday();
  const petFormRef = useRef(null);
  const donationFormRef = useRef(null);

  const [petForm, setPetForm] = useState(emptyPetForm);
  const [editingPetId, setEditingPetId] = useState(null);
  const [petBase, setPetBase] = useState(emptyPetForm);
  const [donationForm, setDonationForm] = useState(() => newDonationForm('', today));
  const [editingDonationId, setEditingDonationId] = useState(null);
  const [donationBase, setDonationBase] = useState(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [savingPet, setSavingPet] = useState(false);
  const [savingDonation, setSavingDonation] = useState(false);
  // The forms stay closed until the sitter adds, edits or resumes something.
  const [petOpen, setPetOpen] = useState(false);
  const [donationOpen, setDonationOpen] = useState(false);
  const [morePetId, setMorePetId] = useState(null);

  const petDraft = useDraft('ownPet',{petForm,petBase,editingPetId},petForm.name || 'My pet');
  const donationDraft = useDraft(
    'donation',
    {donationForm, editingDonationId, donationBase},
    donationForm.donorName || (editingDonationId ? 'Edit donation' : 'Donation'),
  );
  const indexed = useMemo(
    () => donationIndex(editingDonationId ? donations.filter(row => row.id !== editingDonationId) : donations),
    [donations, editingDonationId],
  );
  const duplicate = duplicateDonation(indexed, donationForm, editingDonationId ? '' : donationDraft.id);
  const scan = useRef(0);
  const scanning = useRef(false);

  const donationsByPet = useMemo(() => {
    const totals = {};
    donations.forEach((donation) => {
      const petId = donation.petId || 'unassigned';
      totals[petId] = (totals[petId] || 0) + Number(donation.amount || 0);
    });
    return totals;
  }, [donations]);

  const sickCount = useMemo(() => ownPets.filter((pet) => pet.isSick).length, [ownPets]);
  const vaccineWatchCount = useMemo(() => (
    ownPets.filter((pet) => {
      const status = getOwnPetCareStatus({ ...pet, isSick:false }, today);
      return status.key === 'vaccine_due_soon' || status.key === 'vaccine_overdue';
    }).length
  ), [ownPets, today]);
  const totalDonations = useMemo(
    () => donations.reduce((sum, donation) => sum + Number(donation.amount || 0), 0),
    [donations],
  );

  const setPet = (patch) => setPetForm((prev) => ({ ...prev, ...patch }));
  const setDonation = (patch) => setDonationForm((prev) => ({ ...prev, ...patch }));

  const resetPetForm = () => {
    setPetForm(emptyPetForm);
    setPetBase(emptyPetForm);
    setEditingPetId(null);
    setPetOpen(false);
  };

  const resetDonationForm = () => {
    setDonationForm(newDonationForm(donationForm.petId, today));
    setEditingDonationId(null);
    setDonationBase(null);
    setDonationOpen(false);
  };

  // Cancel and Android Back keep what was typed in Unfinished drafts.
  const tapAgain = useTapAgain();
  const leaveForm = (draft, changed) => {
    if (!changed) {
      draft.complete();
      return true;
    }
    if (!draft.safeToLeave()) {
      if (!tapAgain('close', 'Not saved yet. Tap Cancel again to leave.')) return false;
    } else toast('Kept in Unfinished drafts.', 'info');
    draft.begin();
    return true;
  };
  const petChanged = Object.keys(emptyPetForm).some(key=>petForm[key] !== petBase[key]);
  const tryCancelPetEdit = () => {
    if (savingPet) return false;
    if (!leaveForm(petDraft, petChanged)) return false;
    resetPetForm();
  };
  const petFormOpen = petOpen || petChanged || Boolean(editingPetId);
  useBackClose(petFormOpen, tryCancelPetEdit);
  useEffect(() => { if (petFormOpen) scrollToForm(petFormRef.current); }, [petFormOpen, editingPetId]);

  const donationChanged = editingDonationId && donationBase
    ? Object.keys(emptyDonationForm).some(key => String(donationForm[key] ?? '') !== String(donationBase[key] ?? ''))
    : donationTyped(donationForm);
  const tryCancelDonationEdit = () => {
    if (savingDonation) return false;
    if (!leaveForm(donationDraft, donationChanged)) return false;
    scan.current++;
    scanning.current = false;
    setOcrBusy(false);
    resetDonationForm();
  };
  const donationFormOpen = donationOpen || donationChanged || Boolean(editingDonationId) || ocrBusy;
  useBackClose(donationFormOpen, tryCancelDonationEdit);
  useEffect(() => { if (donationFormOpen) scrollToForm(donationFormRef.current); }, [donationFormOpen, editingDonationId]);

  const handlePetSubmit = async (event) => {
    event.preventDefault();
    if (savingPet) return;
    if (!petForm.name.trim()) {
      toast('Pet name is required.', 'error');
      return;
    }

    const payload = {
      ...petForm,
      name: petForm.name.trim(),
      type: petForm.type || 'Pet',
      isSick: Boolean(petForm.isSick),
      vaccinesUpdated: Boolean(petForm.vaccinesUpdated),
    };

    // Offline, Firestore keeps the write on the phone; don't sit on the
    // form (a second tap would add the pet twice).
    if (!editingPetId && ownPets.some(row=>row.sourceDraftId === petDraft.id)) {
      return toast('Pet already recorded. Check the saved record before discarding this draft.', 'warning');
    }
    const finish = petDraft.startSave();
    setSavingPet(true);
    try {
      const changes = Object.fromEntries(Object.entries(payload).filter(([key])=>petForm[key] !== petBase[key]));
      if (editingPetId && !Object.keys(changes).length) {
        if (finish()) resetPetForm();
        return;
      }
      if (editingPetId) {
        const latest = ownPets.find(pet=>pet.id === editingPetId);
        if (!latest || petEditConflict(petBase,changes,openPet(latest))) {
          toast('Pet record changed elsewhere. Your edits are still here. Review before saving.', 'warning');
          return;
        }
      }
      const verify = !editingPetId && await petDraft.requiresCheck();
      if (verify && !isDemo && !navigator.onLine) return toast('Reconnect to verify this pet draft.', 'warning');
      const write = editingPetId ? updateOwnPet(editingPetId, changes) :
        addOwnPet({...payload,sourceDraftId:petDraft.id},verify);
      const result = verify
        ? await write.then(() => 'synced')
        : await settleWrite(write, { onLateError: () => toast('A queued pet change could not sync. Check Own Pets.', 'error') });
      toast(result === 'queued' ? QUEUED_MESSAGE : editingPetId ? 'Pet record updated.' : 'Pet record added.');
      if (result !== 'queued' && !editingPetId) peekPal('biscuit');
      if (finish(result === 'queued' ? write : null)) resetPetForm();
    } catch (error) {
      console.error(error);
      toast(error?.message === 'Already recorded'
        ? 'Pet already recorded. Check your pets list before discarding this draft.'
        : 'Could not save pet record.', error?.message === 'Already recorded' ? 'warning' : 'error');
    } finally {
      setSavingPet(false);
    }
  };

  const deletePetNote = pet => {
    const linked = donations.filter(donation => donation.petId === pet.id).length;
    return (linked ? `${linked} ${linked === 1 ? 'donation' : 'donations'} (${money(donationsByPet[pet.id] || 0)}) will stay, with no pet chosen. ` : '')
      + 'Cannot be undone.';
  };
  const deletePet = async (pet) => {
    if (savingPet) return;
    if (editingPetId === pet.id) return toast('Finish or cancel this edit before deleting the pet.', 'warning');
    try {
      const result = await settleWrite(removeOwnPet(pet.id), {
        onLateError: () => toast('A queued pet deletion could not sync. Check Own Pets.', 'error'),
      });
      toast(result === 'queued' ? QUEUED_MESSAGE : 'Pet record deleted.');
    } catch (error) {
      console.error(error);
      toast('Could not delete pet record.', 'error');
    }
  };

  const deleteDonation = async (donation) => {
    if (savingDonation) return;
    if (editingDonationId === donation.id) return toast('Finish or cancel this edit before deleting the donation.', 'warning');
    try {
      const result = await settleWrite(removeDonation(donation.id), {
        onLateError: () => toast('A queued donation deletion could not sync. Check Donation Records.', 'error'),
      });
      toast(result === 'queued' ? QUEUED_MESSAGE : 'Donation deleted.');
    } catch (error) {
      console.error(error);
      toast('Could not delete donation.', 'error');
    }
  };

  const editPet = (pet) => {
    if (savingPet || editingPetId === pet.id) return;
    if (petChanged && tryCancelPetEdit() === false) return;
    // Match the list: a pet with no vaccinesUpdated field shows "Needs update".
    petDraft.begin();
    const opened = openPet(pet);
    setPetForm(opened);
    setPetBase(opened);
    setPetOpen(true);
    setEditingPetId(pet.id);
  };

  const editDonation = (donation) => {
    if (savingDonation || ocrBusy || editingDonationId === donation.id) return;
    if (donationChanged && tryCancelDonationEdit() === false) return;
    donationDraft.begin();
    const opened = openDonation(donation);
    setDonationForm(opened);
    setDonationBase(opened);
    setDonationOpen(true);
    setEditingDonationId(donation.id);
  };

  const handleDonationScreenshot = async (event) => {
    const file = event.target.files?.[0];
    if (!file || scanning.current || savingDonation) return;
    // The scanner downloads its reading engine the first time it is used, so
    // it needs signal. Offline, say so right away instead of spinning.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast('Scanning needs signal. You can type the details manually.', 'error');
      event.target.value = ''; // let them pick the same screenshot again later
      return;
    }
    scanning.current = true;
    const version = ++scan.current;
    setOcrBusy(true);
    try {
      const prepared = await prepareOcrImage(file);
      if (version !== scan.current) return;
      // Loaded only when the sitter scans a screenshot, not every time this screen opens.
      const { default: Tesseract } = await import('tesseract.js');
      const result = await Tesseract.recognize(prepared, 'eng');
      ocrEngineLoaded = true;
      const rawText = result?.data?.text || '';
      const parsed = parseGcashDonationText(rawText);
      if (version !== scan.current) return;
      setDonationForm(prev => {
        const next = applyScan(prev, donationForm, parsed, rawText, file.name);
        return editingDonationId ? { ...next, referenceNumber: prev.referenceNumber } : next;
      });
      const foundAny = Boolean(parsed.amount > 0 || parsed.donorName || parsed.referenceNumber || parsed.rawDate);
      if (foundAny) toast('Only blank fields filled. Review the reference and amount before saving.');
      else toast('No GCash details found in that image. You can type them manually.', 'info');
    } catch (error) {
      console.error(error);
      toast('Could not read the screenshot. You can type the details manually.', 'error');
    } finally {
      event.target.value = '';
      if (version === scan.current) {
        scanning.current = false;
        setOcrBusy(false);
      }
    }
  };

  const handleDonationSubmit = async (event) => {
    event.preventDefault();
    if (savingDonation || scanning.current) return;
    if (donationForm.petId && !ownPets.some(pet=>pet.id===donationForm.petId)) {
      return toast('Review the selected pet before saving. The pet may have changed.', 'warning');
    }
    if (duplicate) return toast('Already recorded. Review Donation Records.', 'warning');
    const reference = digits(donationForm.referenceNumber);
    const referenceChanged = !editingDonationId || reference !== digits(donationBase?.referenceNumber);
    if (editingDonationId && (!donationBase || referenceChanged)) {
      return toast('Saved references are locked. Check the original donation. Your draft was kept.', 'warning');
    }
    if (editingDonationId && !isDemo && !navigator.onLine) {
      return toast('Reconnect to verify the original donation. Your draft was kept.', 'warning');
    }
    if (reference && referenceChanged && !isDemo && (!navigator.onLine || !feedsCurrent(feeds,['donations']))) {
      return toast('Reconnect to check the GCash reference before saving.', 'warning');
    }
    const rawAmount = Number(donationForm.amount || 0);
    const amount = Number.isFinite(rawAmount) ? Math.round(rawAmount * 100) / 100 : 0;
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Donation amount is required.', 'error');
      return;
    }

    const payload = {
      ...donationForm,
      referenceNumber: reference,
      amount,
      dateRecorded: donationForm.dateRecorded || today,
    };

    const finish = donationDraft.startSave();
    setSavingDonation(true);
    try {
      if (editingDonationId) {
        const changes = Object.fromEntries(Object.entries(payload).filter(([key]) =>
          key !== 'referenceNumber' && String(payload[key] ?? '') !== String(donationBase[key] ?? '')));
        if (Object.keys(changes).length) await updateDonation(editingDonationId, changes, donationBase);
        if (finish()) resetDonationForm();
        toast('Donation updated.');
      } else {
        const verify = !!reference || await donationDraft.requiresCheck();
        if (verify && !isDemo && !navigator.onLine) return toast('Reconnect to verify this donation draft.', 'warning');
        const write = addDonation({ ...payload, sourceDraftId: donationDraft.id }, verify);
        const result = verify
          ? await write.then(() => 'synced')
          : await settleWrite(write, { onLateError: () => toast('A queued donation could not sync. Check Donation Records.', 'error') });
        if (finish(result === 'queued' ? write : null)) resetDonationForm();
        toast(result === 'queued' ? QUEUED_MESSAGE : 'Donation recorded.');
      }
    } catch (error) {
      toast(error.message === 'Donation changed' ? 'Donation changed. Check the latest record. Your draft was kept.' :
        error.message === 'Already recorded' ? 'Already recorded. Review Donation Records.' :
        'Could not save donation. Check your connection and try again.', 'error');
    } finally {
      setSavingDonation(false);
    }
  };

  const [visibleDonations,showDonations] = useState(5);
  const petNames = useMemo(()=>new Map(ownPets.map(pet=>[pet.id,pet.name])),[ownPets]);
  const getPetName = (petId) => petNames.get(petId) || 'Unassigned';

  const summary = [
    ownPets.length + (ownPets.length === 1 ? ' pet' : ' pets'),
    sickCount > 0 && sickCount + ' sick',
    vaccineWatchCount > 0 && vaccineWatchCount + (vaccineWatchCount === 1 ? ' vaccine due' : ' vaccines due'),
  ].filter(Boolean).join(' · ');
  const petMore = filledText([[petForm.sex, 'sex'], [petForm.color, 'color'], [petForm.birthday, 'birthday'],
    [petForm.lastVaccineDate, 'last vaccine'], [petForm.vaccineNotes, 'vaccine notes']]);
  const donationMore = filledText([[donationForm.rawDate, 'GCash date'], [donationForm.screenshotName, 'screenshot'],
    [donationForm.notes, 'notes'], [donationForm.rawText, 'scanned text']]);

  return (
    <>
      <div className="ph">
        <div>
          <h1>Own Pets</h1>
          <p>{summary}</p>
        </div>
        {!petFormOpen && <div className="ph-actions">
          <button type="button" className="btn btn-lime" onClick={() => setPetOpen(true)}>+ Add pet</button>
          <HeadPal name="biscuit" on="own-pets" />
        </div>}
      </div>

      <div className="own-pets-layout">
        <section className="own-pets-column">
          <DraftBar busy={savingPet} draft={petDraft} resume={entry=>{
            setPetBase(entry.petBase);
            setEditingPetId(entry.editingPetId);
            setPetForm(entry.petForm);
            setPetOpen(true);
          }} />
          {petFormOpen && <form ref={petFormRef} className="card own-form" onSubmit={handlePetSubmit}>
            <fieldset disabled={savingPet}>
            <h2>{editingPetId ? 'Edit pet' : 'Add pet'}</h2>
            <div className="form-row">
              <div className="fg">
                <label htmlFor="own-pets-pet-name">Pet name *</label>
                <input id="own-pets-pet-name" value={petForm.name} onChange={e => setPet({ name: e.target.value })} placeholder="e.g. Mochi" />
              </div>
              <div className="fg">
                <label htmlFor="own-pets-animal">Animal</label>
                <select id="own-pets-animal" value={petForm.type} onChange={e => setPet({ type: e.target.value })}>
                  <option>Cat</option>
                  <option>Dog</option>
                  <option>Other</option>
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="fg">
                <label htmlFor="own-pets-sick-now">Sick now?</label>
                <select id="own-pets-sick-now" value={petForm.isSick ? 'yes' : 'no'} onChange={e => setPet({ isSick: e.target.value === 'yes' })}>
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
              </div>
              <div className="fg">
                <label htmlFor="own-pets-vaccines-updated">Vaccines updated?</label>
                <select id="own-pets-vaccines-updated" value={petForm.vaccinesUpdated ? 'yes' : 'no'} onChange={e => setPet({ vaccinesUpdated: e.target.value === 'yes' })}>
                  <option value="yes">Yes</option>
                  <option value="no">No / Unsure</option>
                </select>
              </div>
            </div>
            {petForm.isSick && <>
              <div className="fg">
                <label htmlFor="own-pets-sick-since">Sick since</label>
                <input id="own-pets-sick-since" type="date" value={petForm.sickStartedAt} onChange={e => setPet({ sickStartedAt: e.target.value })} />
              </div>
              <div className="fg">
                <label htmlFor="own-pets-sickness-notes">Sickness notes</label>
                <input id="own-pets-sickness-notes" value={petForm.sicknessNotes} onChange={e => setPet({ sicknessNotes: e.target.value })} placeholder="symptoms, vet, meds" />
              </div>
            </>}
            <div className="fg">
              <label htmlFor="own-pets-next-vaccine-date">Next vaccine date</label>
              <input id="own-pets-next-vaccine-date" type="date" value={petForm.nextVaccineDate} onChange={e => setPet({ nextVaccineDate: e.target.value })} />
            </div>
            <div className="fg">
              <label htmlFor="medicationName">Medication (optional)</label>
              <input id="medicationName" value={petForm.medicationName || ''} onChange={e=>setPet({medicationName:e.target.value})} />
            </div>
            <div className="fg">
              <label htmlFor="medicationDate">Next medication date</label>
              <input id="medicationDate" type="date" value={petForm.nextMedicationDate || ''} onChange={e=>setPet({nextMedicationDate:e.target.value})} />
              <small>Today reminds you 7 days before medication and 30 days before a vaccine. Change or clear the date after care.</small>
            </div>
            <div className="fg">
              <label htmlFor="own-pets-notes">Notes</label>
              <textarea id="own-pets-notes" value={petForm.notes} onChange={e => setPet({ notes: e.target.value })} placeholder="food, temperament, rescue details" />
            </div>
            <details className="calm-more">
              <summary>Vaccine history, birthday, sex &amp; color{petMore && <small> · {petMore}</small>}</summary>
              <div className="form-row">
                <div className="fg">
                  <label htmlFor="own-pets-sex">Sex</label>
                  <select id="own-pets-sex" value={petForm.sex} onChange={e => setPet({ sex: e.target.value })}>
                    <option value="">Not set</option>
                    <option>Female</option>
                    <option>Male</option>
                  </select>
                </div>
                <div className="fg">
                  <label htmlFor="own-pets-color-markings">Color / markings</label>
                  <input id="own-pets-color-markings" value={petForm.color} onChange={e => setPet({ color: e.target.value })} placeholder="orange tabby" />
                </div>
              </div>
              <div className="fg">
                <label htmlFor="own-pets-birthday-estimate">Birthday / estimate</label>
                <input id="own-pets-birthday-estimate" type="date" value={petForm.birthday} onChange={e => setPet({ birthday: e.target.value })} />
              </div>
              <div className="fg">
                <label htmlFor="own-pets-last-vaccine-date">Last vaccine date</label>
                <input id="own-pets-last-vaccine-date" type="date" value={petForm.lastVaccineDate} onChange={e => setPet({ lastVaccineDate: e.target.value })} />
              </div>
              <div className="fg">
                <label htmlFor="own-pets-vaccine-notes">Vaccine notes</label>
                <input id="own-pets-vaccine-notes" value={petForm.vaccineNotes} onChange={e => setPet({ vaccineNotes: e.target.value })} placeholder="vaccine type / vet" />
              </div>
            </details>
            <div className="own-actions">
              <button type="button" className="btn btn-ghost" onClick={tryCancelPetEdit}>Cancel</button>
              <button type="submit" className="btn btn-lime">
                {savingPet ? 'Saving…' : editingPetId ? 'Save pet' : 'Add pet'}
              </button>
            </div>
            </fieldset>
          </form>}

          <div className="own-pet-card-grid">
            {ownPets.length === 0 ? (
              !petFormOpen && <div className="card" style={{ color: 'var(--gray)' }}>No own pets recorded yet.</div>
            ) : ownPets.map((pet) => {
              const careStatus = getOwnPetCareStatus(pet, today);
              // A sick pet can still have a vaccine due, so show both.
              const vaccineStatus = pet.isSick ? getOwnPetCareStatus({ ...pet, isSick: false }, today) : null;
              const badges = [careStatus, vaccineStatus?.key !== 'ok' && vaccineStatus].filter(Boolean);
              const petDonations = donationsByPet[pet.id] || 0;
              const more = morePetId === pet.id;
              const details = [
                [pet.type, pet.sex, pet.color].filter(Boolean).join(' · '),
                pet.birthday && `Born ${fmtDate(pet.birthday)}`,
                pet.lastVaccineDate && `Last vaccine · ${fmtDate(pet.lastVaccineDate)}`,
                `Donations · ${money(petDonations)}`,
              ].filter(Boolean);
              return (
                <article key={pet.id} className="card own-pet-card">
                  <h2>{pet.name}</h2>
                  <div className="own-badges">
                    {badges.map(status => <span key={status.key} style={statusStyle(status.tone)}>{status.label}</span>)}
                  </div>
                  {pet.sicknessNotes && <p>{pet.sicknessNotes}</p>}
                  {(pet.medicationName || pet.nextMedicationDate) && <p>
                    <b>Medication</b> · {[pet.medicationName, pet.nextMedicationDate && fmtDate(pet.nextMedicationDate)].filter(Boolean).join(' · ')}
                  </p>}
                  {pet.nextVaccineDate && !badges.some(status => status.label.includes(fmtDate(pet.nextVaccineDate))) &&
                    <p><b>Next vaccine</b> · {fmtDate(pet.nextVaccineDate)}</p>}
                  {pet.vaccineNotes && <p><b>Vaccine</b> · {pet.vaccineNotes}</p>}
                  {pet.notes && <p>{pet.notes}</p>}
                  {more && <div className="own-pet-more" data-reveal ref={reveal}>
                    {details.map((line, i) => <p key={i}>{line}</p>)}
                  </div>}
                  <div className="own-actions">
                    <button type="button" className="btn btn-ghost" disabled={savingPet || editingPetId === pet.id} onClick={() => editPet(pet)}>Edit</button>
                    <button type="button" className="btn btn-ghost" aria-expanded={more} onClick={() => setMorePetId(more ? null : pet.id)}>{more ? 'Less' : 'Details'}</button>
                    {more && <TapAgainButton disabled={savingPet || editingPetId === pet.id} item={pet} onConfirm={deletePet}
                      note={() => deletePetNote(pet)}>Delete pet</TapAgainButton>}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="own-pets-column">
          <DraftBar busy={savingDonation || ocrBusy} draft={donationDraft}
            resume={entry => {
              setDonationBase(entry.donationBase || null);
              setEditingDonationId(entry.editingDonationId || null);
              setDonationForm(entry.donationForm);
              setDonationOpen(true);
            }} />
          {donationFormOpen && <form ref={donationFormRef} className="card own-form" onSubmit={handleDonationSubmit}>
            <fieldset disabled={savingDonation}>
            <h2>{editingDonationId ? 'Edit donation' : 'Add donation'}</h2>
            <div className="fg">
              <label className="btn btn-ghost own-upload">
                <Upload size={15} />
                {ocrBusy ? 'Scanning…' : 'Fill from GCash screenshot'}
                <input disabled={ocrBusy} type="file" accept="image/*" onChange={handleDonationScreenshot} style={{ display: 'none' }} />
              </label>
              <small>{donationTyped(donationForm) ? 'Use the same receipt. Only blank fields get filled. ' : 'Scanning needs signal. You can also type the details. '}
                {!ocrEngineLoaded && 'The first scan downloads about 10 MB.'}</small>
            </div>
            <div className="form-row">
              <div className="fg">
                <label htmlFor="own-pets-amount">Amount *</label>
                <NumericInput id="own-pets-amount" min={0} allowDecimal value={donationForm.amount} onValueChange={val => setDonation({ amount: val })} placeholder="0" />
              </div>
              <div className="fg">
                <label htmlFor="own-pets-from">From</label>
                <input id="own-pets-from" value={donationForm.donorName} onChange={e => setDonation({ donorName: e.target.value })} placeholder="Donor name" />
              </div>
            </div>
            <div className="fg">
              <label htmlFor="own-pets-for-pet">For pet</label>
              <select id="own-pets-for-pet" value={donationForm.petId} onChange={e => setDonation({ petId: e.target.value })}>
                {donationForm.petId && !petNames.has(donationForm.petId) && <option disabled value={donationForm.petId}>Review missing pet</option>}
                <option value="">Unassigned / general fund</option>
                {ownPets.map((pet) => <option key={pet.id} value={pet.id}>{pet.name}</option>)}
              </select>
            </div>
            <div className="fg">
              <label>GCash reference number</label>
              {editingDonationId && donationBase && digits(donationBase.referenceNumber) !== digits(donationForm.referenceNumber) && (
                <button type="button" className="btn btn-ghost" onClick={() => setDonation({ referenceNumber: donationBase.referenceNumber || '' })}>
                  Use saved reference {donationBase.referenceNumber || '(none)'} and keep other edits
                </button>
              )}
              <input readOnly={!!editingDonationId} inputMode="numeric" value={donationForm.referenceNumber} onChange={e => setDonation({ referenceNumber: e.target.value.replace(/\D/g, '') })} placeholder="Optional" />
              <small>{editingDonationId ? 'Locked to prevent duplicates.' : 'Needs signal to check for duplicates. Offline, it stays a draft.'}</small>
            </div>
            <details className="calm-more">
              <summary>Dates and notes{donationMore && <small> · {donationMore}</small>}</summary>
              <div className="fg">
                <label htmlFor="own-pets-date-recorded">Date recorded</label>
                <input id="own-pets-date-recorded" type="date" value={donationForm.dateRecorded} onChange={e => setDonation({ dateRecorded: e.target.value })} />
              </div>
              <div className="fg">
                <label htmlFor="own-pets-date-on-gcash-receipt">Date on GCash receipt</label>
                <input id="own-pets-date-on-gcash-receipt" value={donationForm.rawDate} onChange={e => setDonation({ rawDate: e.target.value })} placeholder="e.g. June 5, 2026" />
              </div>
              <div className="fg">
                <label htmlFor="own-pets-notes-2">Notes</label>
                <textarea id="own-pets-notes-2" value={donationForm.notes} onChange={e => setDonation({ notes: e.target.value })} placeholder="medicine, vet bill, food, donor request" />
              </div>
              <div className="fg">
                <label htmlFor="own-pets-screenshot-file-name">Screenshot file name</label>
                <input id="own-pets-screenshot-file-name" value={donationForm.screenshotName} onChange={e => setDonation({ screenshotName: e.target.value })} placeholder="optional" />
              </div>
              {donationForm.rawText && (
                <div className="fg">
                  <label htmlFor="own-pets-text-read-from-screenshot">Text read from screenshot</label>
                  <textarea id="own-pets-text-read-from-screenshot" value={donationForm.rawText} onChange={e => setDonation({ rawText: e.target.value })} />
                </div>
              )}
            </details>
            {duplicate && <p role="alert" className="day-warning">Already recorded. Check Donation Records before starting another entry.</p>}
            <div className="own-actions">
              <button type="button" className="btn btn-ghost" onClick={tryCancelDonationEdit}>Cancel</button>
              <button type="submit" className="btn btn-lime" disabled={ocrBusy || duplicate}>
                {savingDonation ? 'Saving…' : 'Save donation'}
              </button>
            </div>
            </fieldset>
          </form>}

          <div className="card own-donations">
            <h2>Donation Records</h2>
            <p>{donations.length === 0 ? 'No donations recorded yet.' : <><b>{money(totalDonations)}</b> received in total</>}</p>
            {donations.slice(0,visibleDonations).map((donation) => (
              <details key={donation.id} className="own-donation">
                <summary>
                  <b>{donation.donorName || 'Unknown donor'}</b>
                  <strong>{money(donation.amount)}<ChevronDown size={16} aria-hidden="true" /></strong>
                  <small>{getPetName(donation.petId)} · {donation.rawDate || (donation.dateRecorded ? fmtDate(donation.dateRecorded) : 'No date')}</small>
                </summary>
                {donation.referenceNumber && <p>Ref {donation.referenceNumber}</p>}
                {donation.notes && <p>{donation.notes}</p>}
                <div className="own-actions">
                  <button type="button" className="btn btn-ghost" disabled={savingDonation || ocrBusy || editingDonationId === donation.id} onClick={() => editDonation(donation)}>Edit</button>
                  <TapAgainButton disabled={savingDonation || editingDonationId === donation.id} item={donation} onConfirm={deleteDonation}
                    note={`Deletes this ${money(donation.amount)} record. Cannot be undone.`}>Delete</TapAgainButton>
                </div>
              </details>
            ))}
            {visibleDonations < donations.length && <button type="button" className="btn btn-ghost client-more" onClick={()=>showDonations(n=>n+20)}>
              Show more donations ({donations.length-visibleDonations} left)
            </button>}
            {!donationFormOpen && <button type="button" className="btn btn-ghost client-more" onClick={() => setDonationOpen(true)}>+ Add donation</button>}
          </div>
        </section>
      </div>
    </>
  );
}
