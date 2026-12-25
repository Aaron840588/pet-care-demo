import { useTapAgain } from '../utils/useTapAgain';
import { canCopy, rememberReport, recentReport } from '../utils/reportCopy';
import DraftBar from '../components/DraftBar';
import { peekPal } from '../components/PalPeek';
import { PetPal } from '../components/PetPals';
import { localDrafts, useDraft } from '../utils/useDraft';
import TapAgainButton from '../components/TapAgainButton';
import { DraftTarget } from '../utils/draftTarget';
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useData } from '../store/DataContext';
import { useToast } from '../components/Toast';
import { toPng } from 'html-to-image';
import { Download, Share2, Loader, Image as ImageIcon } from 'lucide-react';
import { calendarDate, todayLocalStr } from '../utils/dates';
import { petMeds } from '../utils/phone';
import { linkedSlot, exportCurrent, readStage, recordStage, wasExported } from '../utils/phase16';
import { offsetDate } from '../utils/visitPlanning';
import { shareImageFile, downloadImage } from '../utils/share';
import { assertPngDataUrlHasVisibleContent, waitForCaptureReady } from '../utils/imageExport';
import { reportDateLabel, reportFileName } from '../utils/reportCard';
import { REPORT_FONT_FACES } from '../utils/reportFonts';

// ── Categories ───────────────────────────────────────────────────────────────
const CATEGORIES = [
  { id: 'energy',    label: 'Energy Level',     emoji: '🐾', options: ['Sleepy', 'Calm', 'Playful', 'Zoomies', 'Other'] },
  { id: 'social',    label: 'Sociability',       icon: <PetPal name="mango" width={22} />, options: ['Came to greet', 'Needed time', 'Hid', 'Clingy', 'Other'] },
  { id: 'appetite',  label: 'Appetite',          emoji: '🍽️', options: ['Ate all', 'Ate some', 'Ignored', 'Encouragement', 'Other'] },
  { id: 'potty',     label: 'Litter / Potty',   emoji: '🚽', options: ['Normal', 'Slight change', 'Not observed', 'Other'] },
  { id: 'condition', label: 'Condition Today',  emoji: '🩺', options: ['Normal', 'Minor concern', 'See notes', 'Other'] },
];

const MOOD_OPTIONS = [
  '😴 Caught Sleeping', '😁 Caught in 4K', '🎭 Drama Mode', '😇 Perfect Angel',
  '😤 A Bit Judgey', '🤪 Chaos Gremlin', '🥰 Extra Clingy', '😑 Unimpressed', 'Other'
];

const TASKS = [
  { id: 'fed', label: 'Fed', emoji: '🍽️' },
  { id: 'walked', label: 'Walked', emoji: '🦮' },
  { id: 'played', label: 'Played', emoji: '🎾' },
  { id: 'pooped', label: 'Potty Break', emoji: '✅' },
  { id: 'groomed', label: 'Groomed', emoji: '✨' },
  { id: 'meds', label: 'Medicine', emoji: '💊' },
  { id: 'otherTask', label: 'Other', emoji: '📌' },
];

// Older client records may store pets as one string or contain empty entries.
const petList = client => Array.isArray(client?.pets) ? client.pets.filter(Boolean)
  : typeof client?.pets === 'string' && client.pets.trim() ? [client.pets] : [];

const emptyReport = () => ({
    clientId: '', petNames: '',
    visitDate: todayLocalStr(), sitterName: 'Your sitter',
    energy: '', social: '', appetite: '', potty: '', condition: '',
    checkedTasks: {}, observations: '', mood: '', message: '',
  });

// It appears after sharing, far above the Share button: bring it to them.
const showSentButton = node => node?.scrollIntoView({ block: 'center', behavior: 'instant' });

export default function ReportCardView({ visit, leaveGuardRef }) {
  const { clients, bookings, feeds, isDemo, draftOwner } = useData();
  const toast = useToast();
  const cardRef = useRef(null);
  const bookingHandoffRef = useRef(false);
  const targetDraftId = useContext(DraftTarget);

  const [form, setForm] = useState(emptyReport);
  const [downloading, setDownloading] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [exportedReport, setExportedReport] = useState(null);
  const [, refreshSent] = useState(0);
  useEffect(()=>{
    const sync = () => refreshSent(n=>n+1);
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[]);

  const draft = useDraft(
    'report',
    { form, photos },
    (form.petNames || 'Visit report') + (String(form.visitDate || '').trim() ? ' · ' + reportDateLabel(form.visitDate) : '') + (form.visitIndex ? ' · Visit ' + form.visitIndex : ''),
    true,
    { debounceMs: 250 },
  );
  const { begin: beginDraft, complete: completeDraft, load: loadDraft, status: draftStatus, capture, revision } = draft;
  const photoBatch = useRef(0);
  // Back to a saved report. If nothing changed since its picture was saved or
  // shared, the sent button comes back too, so the sitter never has to share it twice.
  const resumeReport = useCallback((value, entry) => {
    bookingHandoffRef.current = true;
    photoBatch.current++;
    const next = value.form.visitBookingId && !value.form.originDate
      ? {...value.form,originDate:calendarDate(value.form.visitDate)} : value.form;
    const key = linkedSlot(draftOwner, next, bookings)?.key;
    setExportedReport(key && wasExported(readStage(key), entry) ? {key,form:next,photos:value.photos} : null);
    refreshSent(n=>n+1);
    setForm(next);
    setPhotos(value.photos);
  }, [bookings, draftOwner]);
  const fld = (k, v) => {
    bookingHandoffRef.current = true;
    setForm(p => ({
      ...p, [k]: v,
      ...(p.copiedFrom && ['petNames','visitDate'].includes(k) ? {reviewedCopy:false} : {}),
    }));
  };

  useEffect(() => {
    if (bookingHandoffRef.current || bookings.length === 0) return;

    const bookingId = visit?.id;
    if (!bookingId) return;

    const booking = bookings.find((item) => item.id === bookingId);
    if (!booking) return;

    const client = clients.find((item) => item.id === booking.clientId);
    if (booking.clientId && !client && !isDemo && feeds.clients !== 'live') return;

    const pets = petList(client);
    const petNames = pets
      .map((pet) => (typeof pet === 'string' ? pet : pet.name || ''))
      .filter(Boolean)
      .join(', ');
    const visitDate = calendarDate(visit?.date) || todayLocalStr();

    let active = true;
    const openSaved = async () => {
      const key = linkedSlot(draftOwner, { visitBookingId: booking.id, clientId: booking.clientId || '',
        visitDate, originDate: visitDate, visitIndex: visit.index ?? 1 }, bookings)?.key;
      const id = targetDraftId || (key && readStage(key)?.id);
      if (!id) return false;
      const saved = (await localDrafts(draftOwner)).some(row => row.kind === 'report' && row.id === id) && await loadDraft(id);
      // Only this visit's report, and only while the sitter has not started typing.
      if (!active || bookingHandoffRef.current || saved?.value?.form?.visitBookingId !== booking.id
        || calendarDate(saved.value.form.visitDate) !== visitDate) return false;
      beginDraft(saved);
      resumeReport(saved.value, saved);
      toast('Your saved report is back.');
      return true;
    };
    const timer = setTimeout(async () => {
      if (await openSaved().catch(() => false)) return;
      if (!active || bookingHandoffRef.current) return;
      bookingHandoffRef.current = true;
      // The automatic booking fill is not an edit: start saving a draft only
      // once the sitter changes something, so tapping Report never piles up drafts.
      beginDraft(undefined, false);
      setForm((prev) => ({
        ...prev,
        clientId: booking.clientId || prev.clientId,
        petNames: petNames || prev.petNames,
        visitDate,
        visitIndex: visit.index ?? 1,
        visitBookingId: booking.id, originDate: visitDate,
        sitterName: prev.sitterName || 'Your sitter',
      }));
      if (booking.clientId && !client) toast('Client missing. Verify the pet and owner before sharing.', 'warning');
      else toast('Report card started from selected booking.');
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [bookings, clients, toast, visit, feeds.clients, isDemo, beginDraft, targetDraftId, draftOwner, loadDraft, resumeReport]);

  // ── Photo handling ────────────────────────────────────────────────────────
  const [compressing, setCompressing] = useState(false);
  const confirmLeave = useTapAgain();
  useEffect(() => {
    if (!leaveGuardRef) return;
    leaveGuardRef.current = () => {
      if (compressing) {
        toast('Wait for your photos to finish before leaving.', 'warning');
        return false;
      }
      if (photos.length && !draft.safeToLeave()) {
        return confirmLeave('photos/' + draft.revision(), 'Photos are not saved yet. Wait, or tap again to leave.');
      }
      return true;
    };
    return () => { leaveGuardRef.current = null; };
  }, [compressing, confirmLeave, draft, leaveGuardRef, photos.length, toast]);
  useEffect(() => () => { photoBatch.current++; }, []);
  const handlePhotoSelect = async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length || compressing) return;
    bookingHandoffRef.current = true;
    if (photos.length + files.length > 4) { toast('Maximum 4 photos.', 'error'); return; }
    const batch = ++photoBatch.current;
    setCompressing(true);
    let failedCount = 0;
    try {
      // Decode one phone photo at a time. Keep selection order for the cover photo.
      for (const file of files) {
        if (batch !== photoBatch.current) break;
        let source = null;
        let cleanup = () => {};
        try {
          if (typeof createImageBitmap === 'function') {
            try {
              const bitmap = await createImageBitmap(file, { resizeWidth: 800 });
              source = bitmap;
              cleanup = () => bitmap.close?.();
            } catch {
              // Fall back to Image decode when resize options or format are unsupported.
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
          if (batch !== photoBatch.current) break;
          const srcW = source.width || source.naturalWidth || 0;
          const srcH = source.height || source.naturalHeight || 0;
          if (srcW <= 0 || srcH <= 0) throw new Error('Empty image');
          const scale = Math.min(1, 800 / Math.max(srcW, srcH));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(srcW * scale));
          canvas.height = Math.max(1, Math.round(srcH * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable');
          ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.82);
          canvas.width = canvas.height = 0;
          setPhotos(prev => [...prev, compressed]);
        } catch {
          failedCount++;
        } finally {
          cleanup();
        }
      }
      if (batch === photoBatch.current && failedCount > 0) {
        toast(
          failedCount === files.length
            ? 'Could not load those photos. Try smaller JPG/PNG images.'
            : `Skipped ${failedCount} photo${failedCount === 1 ? '' : 's'} that could not be loaded.`,
          failedCount === files.length ? 'error' : 'warning',
        );
      }
    } finally {
      if (batch === photoBatch.current) setCompressing(false);
    }
  };
  const removePhoto = idx => {
    bookingHandoffRef.current = true;
    setPhotos(p => p.filter((_, i) => i !== idx));
  };

  const movePhoto = (idx, dir) => {
    bookingHandoffRef.current = true;
    setPhotos(prev => {
      const arr = [...prev];
      if (dir === -1 && idx > 0) {
        [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
      } else if (dir === 1 && idx < arr.length - 1) {
        [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
      }
      return arr;
    });
  };

  // ── Data helpers ──────────────────────────────────────────────────────────
  const selectedClient = clients.find(c => c.id === form.clientId);
  const selectedPets = React.useMemo(() => petList(selectedClient), [selectedClient]);
  // Until there is a photo, a drawing of the same kind of animal stands in.
  const petType = selectedPets.find(p => p?.name && p.name === form.petNames)?.type;
  const petPal = petType === 'Dog' ? 'biscuit' : petType === 'Cat' ? 'mango' : 'clover';
  const allPetsValue = React.useMemo(
    () => selectedPets.map((p) => typeof p === 'string' ? p : p?.name || '').filter(Boolean).join(', '),
    [selectedPets],
  );
  const petSelectOptions = React.useMemo(() => {
    const names = selectedPets.map((p) => typeof p === 'string' ? p : p?.name || '').filter(Boolean);
    const values = new Set(names);
    if (selectedPets.length > 1 && allPetsValue) values.add(allPetsValue);
    return { names, values };
  }, [selectedPets, allPetsValue]);

  const petMedTasks = React.useMemo(() => {
    const chosenNames = new Set(
      String(form.petNames || '')
        .split(',')
        .map(s => s.trim().toLowerCase())
        .filter(Boolean),
    );
    const matchedPets = chosenNames.size
      ? selectedPets.filter(pet => {
          const name = (typeof pet === 'string' ? pet : pet?.name || '').trim().toLowerCase();
          return name && chosenNames.has(name);
        })
      : [];
    const petsForMeds = matchedPets.length ? matchedPets : selectedPets;
    const tasks = [];
    petsForMeds.forEach((pet, petIdx) => {
      if (!pet || typeof pet === 'string') return;
      petMeds(pet).forEach((med, medIdx) => {
        tasks.push({
          id: `med-${pet.id || petIdx}-${med.id || medIdx}`,
          label: `${pet.name ? pet.name + ': ' : ''}${med.name}${med.dose ? ' (' + med.dose + ')' : ''}`,
          emoji: '💊',
          isMed: true,
        });
      });
    });
    return tasks;
  }, [selectedPets, form.petNames]);
  const allTasks = [...TASKS, ...petMedTasks];

  const toggleTask = id => {
    bookingHandoffRef.current = true;
    setForm(prev => {
      const checked = { ...(prev.checkedTasks || {}) };
      if (checked[id]) delete checked[id];
      else { checked[id] = true; }
      return { ...prev, checkedTasks: checked };
    });
  };

  const fmtDate = reportDateLabel;
  const checkedTasks = form.checkedTasks || {};
  const visibleCheckedTasks = allTasks.filter(t => checkedTasks[t.id]);
  const observationLines = String(form.observations || '').split('\n').map(l => l.trim()).filter(Boolean);

  const slot = React.useMemo(()=>linkedSlot(draftOwner, {
    visitDate:form.visitDate, visitBookingId:form.visitBookingId, originDate:form.originDate,
    visitIndex:form.visitIndex, clientId:form.clientId,
  }, bookings),[draftOwner,form.visitDate,form.visitBookingId,form.originDate,form.visitIndex,form.clientId,bookings]);
  const currentReportKey = slot?.key;
  const showMarkSent = exportCurrent(exportedReport,currentReportKey,form,photos);
  useEffect(() => {
    if (currentReportKey && !showMarkSent && /Draft saved/.test(draftStatus)) {
      recordStage(currentReportKey,draft.localId,'draft');
    }
  }, [currentReportKey,draft.localId,draftStatus,showMarkSent]);
  let alreadyMarkedSent = false;
  if (currentReportKey) {
    try {
      alreadyMarkedSent = localStorage.getItem(currentReportKey) === '1';
    } catch {
      alreadyMarkedSent = false;
    }
  }
  const handleMarkSent = () => {
    if (!showMarkSent || alreadyMarkedSent || compressing || downloading) return;
    try {
      localStorage.setItem(currentReportKey, '1');
      refreshSent(n=>n+1);
      if (draftStatus) completeDraft();
      toast(form.visitIndex ? `Visit ${form.visitIndex} report marked sent.` : 'Report marked sent.');
      peekPal('clover');
    } catch {
      toast('Could not save sent status on this device.', 'warning');
    }
  };

  // ── PNG generation ────────────────────────────────────────────────────────
  const fetchBgBase64 = async () => {
    try {
      const res = await fetch(`${window.location.origin}/invoice-bg.webp`);
      if (!res.ok) return '';
      const blob = await res.blob();
      return await new Promise(resolve => {
        const r = new FileReader();
        r.onloadend = () => resolve(typeof r.result === 'string' ? r.result : '');
        r.onerror = () => resolve('');
        r.readAsDataURL(blob);
      });
    } catch { return ''; }
  };

  const buildReportCaptureNode = useCallback(async (sourceEl) => {
    const bgDataUrl = await fetchBgBase64();
    const captureEl = sourceEl.cloneNode(true);
    const whiteCard = captureEl.querySelector('.rc-white-card');
    const petPhotoBox = captureEl.querySelector('.rc-pet-photo');

    captureEl.setAttribute('aria-hidden', 'true');
    captureEl.style.cssText = `
      position: fixed !important;
      left: 0 !important;
      top: 0 !important;
      display: block !important;
      width: 640px !important;
      max-width: 640px !important;
      min-height: 520px !important;
      padding: 22px 18px !important;
      box-sizing: border-box !important;
      background-color: #d4e84a !important;
      background-size: cover !important;
      background-position: center !important;
      background-repeat: no-repeat !important;
      border-radius: 0 !important;
      margin: 0 !important;
      overflow: visible !important;
      pointer-events: none !important;
      z-index: 2147483647 !important;
      opacity: 1 !important;
      transform: none !important;
      visibility: visible !important;
    `;
    captureEl.style.backgroundImage = bgDataUrl ? `url(${bgDataUrl})` : 'none';

    if (whiteCard) {
      whiteCard.style.cssText = `
        background: #fffef8 !important;
        border-radius: 12px !important;
        width: 100% !important;
        max-width: 100% !important;
        padding: 28px 24px 24px !important;
        box-shadow: 0 6px 30px rgba(0,0,0,0.18) !important;
        box-sizing: border-box !important;
        margin: 0 !important;
      `;
    }

    if (petPhotoBox) {
      petPhotoBox.style.width = '160px';
      petPhotoBox.style.height = '160px';
    }

    document.body.appendChild(captureEl);
    await waitForCaptureReady();
    return captureEl;
  }, []);

  const renderReportPng = useCallback(async () => {
    const el = cardRef.current;
    if (!el) return null;

    const captureEl = await buildReportCaptureNode(el);

    try {
      const dataUrl = await toPng(captureEl, {
        pixelRatio: 2,
        backgroundColor: '#d4e84a',
        cacheBust: true,
        width: 640,
        height: Math.ceil(captureEl.scrollHeight),
      });
      await assertPngDataUrlHasVisibleContent(dataUrl, 'Report card image');
      return dataUrl;
    } finally {
      captureEl.remove();
    }
  }, [buildReportCaptureNode]);

  const copyRecent = () => {
    if (compressing || downloading || !draft.safeToLeave()) {
      toast('Wait for this draft and photos to finish saving.', 'warning');
      return;
    }
    try {
      const copy = recentReport(localStorage, draftOwner, form, 3);
      if (!copy) return toast('No saved report on this device in the last 3 days for the same pets and visit.', 'info');
      bookingHandoffRef.current = true;
      photoBatch.current++;
      draft.begin(undefined,true);
      setExportedReport(null);
      setPhotos([]);
      setForm({
        ...emptyReport(),
        ...copy,
        ...(form.visitBookingId ? { visitBookingId: form.visitBookingId, originDate: form.originDate } : {}),
      });
      const yesterday = calendarDate(form.visitDate) ? offsetDate(calendarDate(form.visitDate), -1) : '';
      toast(copy.copiedFrom === yesterday
        ? 'New draft. Review yesterday’s notes before sharing. Tasks and photos reset.'
        : `New draft copied from ${reportDateLabel(copy.copiedFrom)}. Review notes before sharing. Tasks and photos reset.`);
    } catch { toast('Could not read saved reports on this device.', 'warning'); }
  };

  // The phone cannot tell if Messenger really sent the picture. The draft and
  // its photos stay until the sitter marks the report sent or clears it.
  const finishReport = useCallback((unchanged, done) => {
    if (!unchanged()) return toast(done + '.');
    if (currentReportKey) {
      recordStage(currentReportKey,draft.localId,'exported',revision());
      setExportedReport({key:currentReportKey,form,photos});
    }
    try { rememberReport(localStorage,draftOwner,form); }
    catch { toast('Report exported. Could not keep a copy for tomorrow.', 'warning'); }
    toast(done + '.');
  }, [draftOwner, form, toast, currentReportKey, photos, draft.localId, revision]);

  const handleDownload = useCallback(async () => {
    const unchanged = capture(photoBatch);
    setDownloading(true);
    try {
      const dataUrl = await renderReportPng();
      if (!dataUrl) return;
      downloadImage(dataUrl, reportFileName((selectedClient?.name || form.petNames) + (form.visitIndex ? ' visit ' + form.visitIndex : ''), form.visitDate));
      finishReport(unchanged, 'Report saved');
    } catch { toast('Download failed.', 'error'); }
    finally { setDownloading(false); }
  }, [form, selectedClient, toast, renderReportPng, finishReport, capture]);

  const handleShare = useCallback(async () => {
    const unchanged = capture(photoBatch);
    setDownloading(true);
    try {
      const dataUrl = await renderReportPng();
      if (!dataUrl) return;
      const name = reportFileName((selectedClient?.name || form.petNames) + (form.visitIndex ? ' visit ' + form.visitIndex : ''), form.visitDate);
      const result = await shareImageFile(dataUrl, name);
      // Closing the share sheet is not a failure: keep the report as it is.
      if (result === 'cancelled') return;
      if (result !== 'shared') downloadImage(dataUrl, name);
      finishReport(unchanged, result === 'shared' ? 'Report shared' : 'Saved to your phone instead');
    } catch { toast('Share failed.', 'error'); }
    finally { setDownloading(false); }
  }, [form, selectedClient, toast, renderReportPng, finishReport, capture]);

  // ── What is unfolded on screen. None of this is saved with the draft. ─────
  const [folds, setFolds] = useState({});
  const fold = (name, usual) => {
    const open = folds[name] ?? usual;
    return { open, summary: { onClick: event => { event.preventDefault(); setFolds(f => ({ ...f, [name]: !open })); } } };
  };
  // A pet name typed by hand never counts as known: the box would fold away while they type.
  const visitKnown = !!(form.visitBookingId && slot && petSelectOptions.values.has(form.petNames));
  const visitFold = fold('visit', !visitKnown);
  const petFold = fold('pet', false);
  const taskFold = fold('tasks', petMedTasks.length > 0); // medicine to give stays in sight
  const noteFold = fold('note', false);
  const chosenBehaviour = CATEGORIES.filter(cat => form[cat.id])
    .map(cat => `${cat.label}: ${form[cat.id] === 'Other' ? form[cat.id + '_other'] || 'Other' : form[cat.id]}`);
  const taskLabel = task => task.id === 'otherTask' && form.otherTaskNote ? form.otherTaskNote : task.label;

  // photo[0] = pet photo (top), photos[1..] = mood photos
  const petPhoto = photos[0] || null;
  const moodPhotos = photos.slice(1);

  // ── Preview option chip ───────────────────────────────────────────────────
  const PreviewChip = ({ label, selected }) => (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '3px',
      padding: '3px 9px', borderRadius: '100px', fontSize: '10px',
      fontWeight: selected ? 700 : 400, fontFamily: 'Inter, sans-serif',
      border: selected ? '2px solid #7a9a20' : '1px solid #ddd',
      background: selected ? '#f0fce0' : 'transparent',
      color: selected ? '#4a7010' : '#6b6b6b',
    }}>
      {label}{selected ? ' ✓' : ''}
    </span>
  );

  return (
    <div>
      <style>{REPORT_FONT_FACES}</style>

      {/* ── PAGE HEADER ── */}
      <div className="ph report-heading">
        <div>
          <h1>Visit Report Card</h1>
          <p>Fill this in, then save or share the picture.</p>
        </div>
        <div className="ph-actions" style={{ display: 'flex', gap: '8px' }}>
          <button type="button" onClick={handleDownload} disabled={downloading || compressing || (!!form.copiedFrom && !form.reviewedCopy)} className="btn btn-lime">
            {downloading ? <><Loader size={16} style={{ animation: 'spin 1s linear infinite' }} /> Generating…</> : <><Download size={16} /> Save</>}
          </button>
          <button type="button" onClick={handleShare} disabled={downloading || compressing || (!!form.copiedFrom && !form.reviewedCopy)} className="btn btn-dark">
            <Share2 size={15} /> Share
          </button>
        </div>
      </div>

      <DraftBar busy={compressing || downloading} draft={draft} resume={resumeReport} />
      {form.visitBookingId && !slot && <p className="day-warning" role="status">This date or visit no longer matches the booking. Export only. Open the correct visit to track delivery.</p>}
      {slot && exportedReport && !showMarkSent && <p className="day-warning" role="status">Report changed. Save or share this version before marking it sent.</p>}
      {showMarkSent && (
        <div ref={showSentButton} className="card" style={{ marginBottom: '14px', padding: '12px 14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', background: alreadyMarkedSent ? '#e6f7ed' : '#fdffd1', border: `1px solid ${alreadyMarkedSent ? '#bfe5c9' : '#d4d800'}` }}>
          <span style={{ fontSize: '13px', fontWeight: 700, color: alreadyMarkedSent ? '#1f6e3a' : '#334627' }}>
            {alreadyMarkedSent
              ? (form.visitIndex ? `Visit ${form.visitIndex} report marked sent` : 'Report marked sent')
              : 'Tick this after you send it to the client.'}
          </span>
          <button
            type="button"
            disabled={alreadyMarkedSent || compressing || downloading}
            className="btn btn-lime btn-sm"
            style={{ minHeight: '44px' }}
            onClick={handleMarkSent}
          >
            {alreadyMarkedSent
              ? '✓ Sent'
              : (form.visitIndex ? `Mark Visit ${form.visitIndex} report sent` : 'Mark report sent')}
          </button>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '380px 1fr', gap: '24px', alignItems: 'start', maxWidth: '1100px' }} className="report-grid">

        {/* ══ LEFT: FORM ══ */}
        <div className="card" style={{ margin: 0 }}>
          {/* What they fill in every time comes first. The rest is folded, with its choices in the title. */}
          <details className="review-group" open={visitFold.open}>
            <summary {...visitFold.summary}>{visitKnown ? <>
              {form.petNames}<small>{[selectedClient?.name, reportDateLabel(form.visitDate), form.visitIndex && 'Visit ' + form.visitIndex, 'Tap to change'].filter(Boolean).join(' · ')}</small>
            </> : 'Which visit?'}</summary>
            {!visitKnown && form.visitIndex ? <strong>Visit {form.visitIndex} · {reportDateLabel(form.visitDate)}</strong> : null}
            <div className="fg" style={{ marginBottom: '12px' }}>
              <label htmlFor="report-card-client">Client</label>
              <select id="report-card-client" value={form.clientId} onChange={e => {
                bookingHandoffRef.current = true;
                const clientId = e.target.value;
                const nextClient = clients.find(c => c.id === clientId);
                const nextPets = petList(nextClient);
                const autoPetName = nextPets.length === 1
                  ? (typeof nextPets[0] === 'string' ? nextPets[0] : nextPets[0]?.name || '')
                  : '';
                if (form.clientId && form.clientId !== clientId) {
                  if (compressing || downloading || !draft.safeToLeave()) {
                    toast('Wait for photos and the draft to finish saving before switching.', 'warning');
                    return;
                  }
                  if (draftStatus) toast('New report started. The other one is in Unfinished drafts.', 'info');
                  photoBatch.current++;
                  draft.begin();
                  setExportedReport(null);
                  setPhotos([]);
                  setForm({ ...emptyReport(), clientId, petNames: autoPetName });
                } else {
                  setForm(p => ({
                    ...p,
                    clientId,
                    petNames: autoPetName,
                    ...(p.copiedFrom ? { reviewedCopy: false } : {}),
                  }));
                }
              }} style={{ width: '100%', minHeight: '44px', padding: '10px 12px', border: '1.5px solid #ddd', borderRadius: '8px', fontSize: '14px' }}>
                <option value="">— Select a client —</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            {/* Individual pet picker */}
            {selectedPets.length > 0 && (
              <div className="fg" style={{ marginBottom: '12px' }}>
                <label htmlFor="report-card-which-pet-is-this-report-for">Which Pet is This Report For?</label>
                <select id="report-card-which-pet-is-this-report-for"
                  value={form.petNames}
                  onChange={e => fld('petNames', e.target.value)}
                  style={{ width: '100%', minHeight: '44px', padding: '10px 12px', border: '1.5px solid #ddd', borderRadius: '8px', fontSize: '14px' }}
                >
                  <option value="">— Select a pet —</option>
                  {selectedPets.length > 1 && allPetsValue && (
                    <option value={allPetsValue}>
                      All pets
                    </option>
                  )}
                  {petSelectOptions.names.map((name, i) => (
                    <option key={i} value={name}>{name}</option>
                  ))}
                  {form.petNames && !petSelectOptions.values.has(form.petNames) && (
                    <option value={form.petNames}>{form.petNames}</option>
                  )}
                </select>
              </div>
            )}

            {/* Manual pet name (fallback if no pets on client) */}
            {!selectedPets.length && (
              <div className="fg" style={{ marginBottom: '12px' }}>
                <label htmlFor="report-card-pet-name">Pet Name</label>
                <input id="report-card-pet-name" value={form.petNames || ''} onChange={e => fld('petNames', e.target.value)} placeholder="e.g. Coco" />
              </div>
            )}

            <div className="fg"><label htmlFor="report-date">Visit Date</label><input id="report-date" type="text" value={form.visitDate || ''} onChange={e => fld('visitDate', e.target.value)} placeholder="e.g. April 12-14" /></div>
          </details>
          {canCopy(draftOwner,form) && <div className="report-copy">
            <button type="button" className="btn btn-ghost" style={{ justifyContent: 'center' }} disabled={compressing || downloading} onClick={copyRecent}>Copy recent report</button>
            <small>Starts a new draft from your last report (past 3 days).</small>
          </div>}
          {form.copiedFrom && <label className="copy-review">
            <input type="checkbox" checked={!!form.reviewedCopy} onChange={e=>fld('reviewedCopy',e.target.checked)} />
            I reviewed the notes from {reportDateLabel(form.copiedFrom)} for this visit.
          </label>}

          {/* Photos */}
          <div className="fg" style={{ marginBottom: '16px' }}>
            <span className="report-label">Photos (up to 4)</span>
            <label className={`report-photos${photos.length ? '' : ' first'}`} style={{ cursor: photos.length >= 4 ? 'not-allowed' : 'pointer', opacity: photos.length >= 4 ? 0.6 : 1 }}>
              <ImageIcon size={16} /> {compressing ? 'Preparing photos…' : photos.length >= 4 ? '4 of 4 photos added' : photos.length ? `Add more photos (${photos.length}/4)` : 'Add photos'}
              <input type="file" accept="image/*" multiple onChange={handlePhotoSelect} style={{ display: 'none' }} disabled={compressing || photos.length >= 4} />
            </label>
            <div className="hint">The first photo is the pet&apos;s profile picture.</div>
            {photos.length > 0 && (
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '10px' }}>
                {photos.map((p, idx) => (
                  <div key={idx} style={{ position: 'relative', width: '140px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ position: 'relative', width: '140px', height: '140px' }}>
                      <div style={{ position: 'absolute', top: '4px', left: '4px', background: idx === 0 ? '#4a7010' : '#555', color: '#fff', fontSize: '11px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', zIndex: 1 }}>{idx === 0 ? 'Profile' : `Photo ${idx + 1}`}</div>
                      <img src={p} style={{ width: '140px', height: '140px', objectFit: 'cover', borderRadius: '8px', border: idx === 0 ? '2px solid #7a9a20' : '1px solid #ccc', display: 'block' }} alt={idx === 0 ? 'Pet profile photo' : `Mood photo ${idx}`} />
                    </div>
                    <div className="photo-thumb-actions" style={{ display: 'flex', gap: '4px' }}>
                      <button
                        type="button"
                        aria-label="Move photo left"
                        disabled={idx === 0}
                        onClick={() => movePhoto(idx, -1)}
                        style={{ flex: 1, minHeight: '36px', background: '#f5f5f5', color: idx === 0 ? '#6b6b6b' : '#333', border: '1px solid #ddd', borderRadius: '8px', cursor: idx === 0 ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 700 }}
                      >←</button>
                      <button
                        type="button"
                        aria-label="Move photo right"
                        disabled={idx === photos.length - 1}
                        onClick={() => movePhoto(idx, 1)}
                        style={{ flex: 1, minHeight: '36px', background: '#f5f5f5', color: idx === photos.length - 1 ? '#6b6b6b' : '#333', border: '1px solid #ddd', borderRadius: '8px', cursor: idx === photos.length - 1 ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 700 }}
                      >→</button>
                      <button
                        type="button"
                        aria-label="Remove photo"
                        onClick={() => removePhoto(idx)}
                        style={{ flex: 1, minHeight: '36px', background: '#fef2f2', color: '#e74c3c', border: '1px solid #f5cece', borderRadius: '8px', cursor: 'pointer', fontSize: '15px', fontWeight: 700 }}
                      >×</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Personal Message */}
          <div className="fg">
            <label htmlFor="report-message">Message to the owner</label>
            <textarea id="report-message" value={form.message || ''} onChange={e => fld('message', e.target.value)}
              placeholder="e.g. All good today, nothing concerning ♡" rows={2}
              style={{ width: '100%', padding: '10px 12px', border: '1.5px solid #ddd', borderRadius: '8px', fontSize: '13px', resize: 'vertical', fontFamily: 'var(--font-body)', boxSizing: 'border-box' }} />
          </div>

          <details className="review-group" open={petFold.open}>
            <summary {...petFold.summary}>How was the pet?<small>{chosenBehaviour.join(' · ') || 'Optional'}</small></summary>
            <div style={{ background: '#fafaf8', borderRadius: '12px', border: '1.5px solid #eee', marginBottom: '16px', overflow: 'hidden' }}>
              {CATEGORIES.map((cat, i) => (
                <div className="report-category" key={cat.id} style={{ display: 'flex', alignItems: 'center', padding: '10px 14px', gap: '10px', borderBottom: i < CATEGORIES.length - 1 ? '1px solid #eee' : 'none' }}>
                  <span style={{ fontSize: '18px', width: '26px', flexShrink: 0, textAlign: 'center' }}>{cat.icon || cat.emoji}</span>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#444', width: '120px', flexShrink: 0, lineHeight: 1.3 }}>{cat.label}</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', flex: 1, minWidth: 0 }}>
                    {cat.options.map(opt => (
                      <button key={opt} type="button" onClick={() => fld(cat.id, form[cat.id] === opt ? '' : opt)} style={{
                        padding: '4px 12px', borderRadius: '100px', fontSize: '11px', fontWeight: form[cat.id] === opt ? 700 : 500,
                        border: form[cat.id] === opt ? '2px solid #7a9a20' : '1.5px solid #ddd',
                        background: form[cat.id] === opt ? '#f0fce0' : '#fff', color: form[cat.id] === opt ? '#4a7010' : '#4d514a',
                        cursor: 'pointer', transition: 'all .15s', outline: 'none',
                      }}>
                        {opt}{form[cat.id] === opt ? ' ✓' : ''}
                      </button>
                    ))}
                    {form[cat.id] === 'Other' && (
                      <input type="text" placeholder="Specify..." value={form[cat.id + '_other'] || ''} onChange={e => fld(cat.id + '_other', e.target.value)} style={{ padding: '0 8px', fontSize: '11px', borderRadius: '8px', border: '1.5px solid #7a9a20', background: '#f0fce0', outline: 'none', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </details>
          <details className="review-group" open={taskFold.open}>
            <summary {...taskFold.summary}>What did you do?<small>{visibleCheckedTasks.map(taskLabel).join(' · ') || 'Nothing ticked'}</small></summary>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '14px' }}>
              {allTasks.map(t => (
                <button key={t.id} type="button" aria-pressed={!!checkedTasks[t.id]} onClick={() => toggleTask(t.id)} style={{
                  display: 'flex', gap: '6px', padding: '8px 12px', borderRadius: '10px', cursor: 'pointer',
                  border: checkedTasks[t.id] ? '2px solid var(--lime-dark)' : '1.5px solid #eee',
                  background: checkedTasks[t.id] ? (t.isMed ? '#f0eeff' : '#f0fce8') : '#fafafa',
                  fontWeight: 600, fontSize: '13px', transition: 'all .15s', alignItems: 'center', textAlign: 'left',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%' }}>
                    <span>{t.emoji}</span>
                    <span style={{ flex: 1, textAlign: 'left' }}>{t.label}</span>
                    {checkedTasks[t.id] && <span style={{ color: t.isMed ? '#7c3aed' : '#4a7010' }}>✓</span>}
                  </div>
                </button>
              ))}
              {checkedTasks['otherTask'] && (
                <input type="text" placeholder="Specify other task..." value={form.otherTaskNote || ''} onChange={e => fld('otherTaskNote', e.target.value)} style={{ gridColumn: '1 / -1', padding: '10px 12px', borderRadius: '8px', border: '1.5px solid #99dd88', background: '#e8fce4', fontSize: '12px', marginTop: '-6px', maxWidth: '100%', boxSizing: 'border-box' }} />
              )}
            </div>
          </details>
          <details className="review-group" open={noteFold.open}>
            <summary {...noteFold.summary}>Anything to note?<small>{observationLines.join(' · ') || 'Optional'}</small></summary>
            <div className="fg" style={{ marginBottom: '14px' }}>
              <textarea aria-label="Anything to note?" value={form.observations || ''} onChange={e => fld('observations', e.target.value)}
                placeholder={`e.g. "Kept scratching right ear intermittently"`} rows={2}
                style={{ width: '100%', padding: '10px 12px', border: '1.5px solid #ddd', borderRadius: '8px', fontSize: '13px', resize: 'vertical', fontFamily: 'var(--font-body)', boxSizing: 'border-box' }} />
            </div>
          </details>
          <details className="review-group">
            <summary>Today&apos;s mood{form.mood ? ' · ' + (form.mood === 'Other' && form.mood_other ? form.mood_other : form.mood) : ' (optional)'}</summary>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
              {MOOD_OPTIONS.map(m => (
                <button key={m} type="button" onClick={() => fld('mood', form.mood === m ? '' : m)} style={{
                  padding: '5px 12px', borderRadius: '100px', fontSize: '12px', fontWeight: form.mood === m ? 700 : 500,
                  border: form.mood === m ? '2px solid #7a9a20' : '1.5px solid #ddd',
                  background: form.mood === m ? '#f0fce0' : '#fafafa', color: form.mood === m ? '#4a7010' : '#4d514a',
                  cursor: 'pointer', transition: 'all .15s',
                }}>{m}</button>
              ))}
              {form.mood === 'Other' && (
                <input type="text" placeholder="Specify mood..." value={form.mood_other || ''} onChange={e => fld('mood_other', e.target.value)} style={{ padding: '0 10px', fontSize: '12px', borderRadius: '100px', border: '2px solid #7a9a20', background: '#f0fce0', outline: 'none', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }} />
              )}
            </div>
          </details>
          <details className="review-group">
            <summary>Sitter · {form.sitterName || 'No name'}</summary>
            <div className="fg"><label htmlFor="report-sitter">Sitter Name</label><input id="report-sitter" value={form.sitterName || ''} onChange={e => fld('sitterName', e.target.value)} /></div>
          </details>
          {draft.status && <TapAgainButton disabled={compressing || downloading} className="btn btn-ghost" style={{ marginTop: '10px', width: '100%' }}
            again="Tap again to clear" note="This report and its photos will be gone from this phone."
            onConfirm={() => {
              bookingHandoffRef.current = true;
              photoBatch.current++;
              draft.complete();
              setExportedReport(null);
              setForm(emptyReport());
              setPhotos([]);
            }}>Clear report</TapAgainButton>}
        </div>

        {/* ══ RIGHT: LIVE PREVIEW ══ */}
        <div style={{ position: 'sticky', top: '20px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em', color: '#65665e', marginBottom: '10px', textAlign: 'center' }}>
            Preview of the picture
          </div>

          {/* Outer: yellow cat doodle bg */}
          <div ref={cardRef} className="rc-preview-outer" style={{
            width: '640px', maxWidth: '640px', margin: '0 auto', padding: '22px 20px',
            boxSizing: 'border-box',
            background: '#d4e84a url(/invoice-bg.webp) center/cover no-repeat',
            borderRadius: '20px', minHeight: '480px',
          }}>
            {/* White clipboard card */}
            <div className="rc-white-card" style={{
              background: '#fffef8', borderRadius: '12px', width: '100%',
              padding: '24px 20px 20px', boxShadow: '0 6px 30px rgba(0,0,0,0.18)', boxSizing: 'border-box',
            }}>

              {/* ── HEADER ── */}
              <div style={{ textAlign: 'center', marginBottom: '14px' }}>
                <div style={{ fontFamily: '"Playfair Display", Georgia, serif', fontSize: '28px', fontWeight: 900, color: '#111', letterSpacing: '-0.5px', lineHeight: 1.1 }}>
                  ♡ PET CHECK-UP REPORT ♡
                </div>
                <div style={{ fontFamily: '"Playfair Display", Georgia, serif', fontSize: '13px', fontStyle: 'italic', color: '#5f5f5f', marginTop: '4px' }}>
                  Pet Care Operations
                </div>
              </div>

              {/* ── PET PROFILE ROW ── */}
              <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start', marginBottom: '14px', paddingBottom: '14px', borderBottom: '1.5px dashed #e0dcc8' }}>
                {/* Pet photo — responsive on narrow preview, fixed 160px on PNG clone */}
                <div className="rc-pet-photo" style={{ width: 'clamp(96px, 32vw, 160px)', height: 'clamp(96px, 32vw, 160px)', borderRadius: '14px', overflow: 'hidden', flexShrink: 0, border: '3px solid #b8d060', background: '#f5f5e8', boxShadow: '0 4px 16px rgba(0,0,0,0.15)' }}>
                  {petPhoto
                    ? <img src={petPhoto} alt="Pet" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '44px', flexDirection: 'column', gap: '4px' }}>
                        <PetPal name={petPal} width={72} />
                      </div>
                  }
                </div>
                {/* Pet info */}
                <div style={{ flex: 1, minWidth: 0, fontFamily: 'Inter, sans-serif', paddingTop: '4px' }}>
                  <div style={{ fontWeight: 800, fontSize: '18px', color: '#111', marginBottom: '6px', overflowWrap: 'anywhere' }}>
                    {form.petNames || <span style={{ color: '#707070' }}>Pet Name</span>}
                  </div>
                  <div style={{ fontSize: '11px', color: '#5f5f5f', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <div>Visit Date: {fmtDate(form.visitDate)}{form.visitIndex ? " · Visit " + form.visitIndex : ""}</div>
                    <div>Sitter: {form.sitterName}</div>
                    {selectedClient?.name && <div style={{ color: '#595748' }}>Owner: {selectedClient.name}</div>}
                  </div>
                </div>
              </div>

              {/* ── BEHAVIORAL ROWS ── */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginBottom: '12px' }}>
                {CATEGORIES.map(cat => (
                  <div key={cat.id} style={{ display: 'flex', alignItems: 'center', padding: '6px 10px', borderRadius: '8px', background: '#f9f9f2', border: '1px solid #ebebdc', gap: '8px' }}>
                    <span style={{ fontSize: '14px', width: '20px', flexShrink: 0 }}>{cat.icon || cat.emoji}</span>
                    <span style={{ fontSize: '9px', fontWeight: 800, color: '#626262', letterSpacing: '.5px', textTransform: 'uppercase', width: '65px', flexShrink: 0, lineHeight: 1.2 }}>{cat.label}:</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', overflow: 'visible', gap: '4px', flex: 1, whiteSpace: 'normal' }}>
                      {cat.options.map(opt => <PreviewChip key={opt} label={opt === 'Other' && form[cat.id] === 'Other' ? (form[cat.id + '_other'] || 'Other') : opt} selected={form[cat.id] === opt} />)}
                    </div>
                  </div>
                ))}
              </div>

              {/* ── NOTABLE OBSERVATIONS ── */}
              <div style={{ background: '#f9f9f0', border: '1px dashed #c8c890', borderRadius: '8px', padding: '10px 12px', marginBottom: '12px', fontFamily: 'Inter, sans-serif' }}>
                <div style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', color: '#626262', marginBottom: '5px' }}>Notable Observations:</div>
                <div style={{ fontSize: '11px', color: '#555', lineHeight: 1.6, fontStyle: observationLines.length ? 'normal' : 'italic' }}>
                  {observationLines.length > 0
                    ? <ul style={{ margin: 0, paddingLeft: '16px', listStyleType: 'disc' }}>{observationLines.map((line, i) => <li key={i}>{line}</li>)}</ul>
                    : <span style={{ color: '#707070' }}>No special observations</span>
                  }
                </div>
              </div>

              {/* ── TODAY'S MOOD ── */}
              {(form.mood || moodPhotos.length > 0) && (
                <div style={{ marginBottom: '12px' }}>
                  <div style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', color: '#626262', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Today's Mood
                  </div>
                  {form.mood && (
                    <div style={{ background: '#f5f9e8', border: '1px solid #d4e090', borderRadius: '8px', padding: '8px 12px', marginBottom: moodPhotos.length > 0 ? '8px' : 0 }}>
                      <div style={{ fontWeight: 800, fontSize: '14px', color: '#333', fontFamily: 'Inter, sans-serif' }}>{form.mood === 'Other' && form.mood_other ? form.mood_other : form.mood}</div>
                    </div>
                  )}
                  {moodPhotos.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px' }}>
                      {moodPhotos.map((mp, idx) => (
                        <div key={idx} style={{ flex: moodPhotos.length === 1 ? '1 1 100%' : '0 1 calc(50% - 4px)' }}>
                          <img src={mp} alt={`Mood ${idx + 1}`} style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: '10px', border: '2px solid #b8d060', display: 'block', boxShadow: '0 2px 8px rgba(0,0,0,0.10)' }} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ── TASKS COMPLETED ── */}
              {visibleCheckedTasks.length > 0 && (
                <div style={{ marginBottom: '12px' }}>
                  <div style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', color: '#626262', marginBottom: '6px' }}>
                    Tasks Completed
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px' }}>
                    {visibleCheckedTasks.map(t => (
                      <span key={t.id} style={{ fontSize: '9px', background: t.isMed ? '#f0eeff' : '#e8fce4', border: `1px solid ${t.isMed ? '#c4b5fd' : '#99dd88'}`, borderRadius: '6px', padding: '3px 7px', fontWeight: 700, color: t.isMed ? '#5b21b6' : '#2a7a20', fontFamily: 'Inter, sans-serif' }}>
                        {t.emoji} {t.id === 'otherTask' && form.otherTaskNote ? form.otherTaskNote : t.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* ── FOOTER ── */}
              <div style={{ borderTop: '1.5px dashed #e0dcc8', paddingTop: '12px', textAlign: 'center' }}>
                {form.message && (
                  <div style={{ fontSize: '11px', color: '#555', fontStyle: 'italic', fontFamily: 'Inter, sans-serif', marginBottom: '10px' }}>
                    {form.message}
                  </div>
                )}
                <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: '#F5F882', borderRadius: '100px', padding: '7px 20px', fontWeight: 800, fontSize: '12px', color: '#333', fontFamily: 'Inter, sans-serif' }}>
                  Cared for by {form.sitterName} 🐾
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 1360px) {
          .report-grid {
            grid-template-columns: 1fr !important;
            max-width: 100% !important;
          }

          .report-grid > div {
            min-width: 0 !important;
            width: 100% !important;
          }

          .rc-preview-outer {
            width: 100% !important;
            max-width: 640px !important;
            padding: 18px 12px !important;
          }
        }
      `}</style>
    </div>
  );
}
