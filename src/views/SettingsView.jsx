import React, { useEffect, useRef, useState } from 'react';
import { storageProtected } from '../utils/persistStorage';
import { useData } from '../store/DataContext';
import TapAgainButton from '../components/TapAgainButton';
import { useTapAgain } from '../utils/useTapAgain';
import NumericInput from '../components/NumericInput';
import UsageReport from '../components/UsageReport';
import { useToast } from '../components/Toast';
import { useBackClose } from '../utils/useBackClose';
import { peso } from '../utils/peso';
import { Download, Upload, Plus, Pencil, Trash2, Check, X, Wifi, WifiOff, LogOut } from 'lucide-react';

const quantity = (count, name) => `${count} ${name}${count === 1 ? '' : 's'}`;
// Restore only adds missing services; current names and prices are kept.
const restoreText = (plan) =>
  `This adds ${quantity(plan.records.length, 'missing record')} and ${quantity(plan.services.length, 'missing service')}.`
  + ` ${quantity(plan.skipped, 'matching record')} will be skipped. Nothing will be overwritten or deleted.`;

// Service edits are not kept as drafts.
const LEAVE = 'Not saved yet. Tap Cancel again to leave.';

export default function SettingsView({ onLogout }) {
  const { exportData, previewImport, importData, services, setServices, syncStatus,
    verifyBackup, backupInfo, feeds, isDemo } = useData();
  const toast = useToast();
  const tapAgain = useTapAgain();
  const [reduced,setReduced] = useState(()=>document.documentElement.dataset.motion==='off');
  function changeMotion(off) {
    const mode=off?'off':'auto';
    setReduced(off);
    document.documentElement.dataset.motion=mode;
    try { localStorage.setItem('pc-motion',mode); }
    catch { toast('Motion changed for this session only.', 'warning'); }
  }
  const [guarded, setGuarded] = useState(null);
  useEffect(() => {
    let active = true;
    storageProtected().then(value => { if (active) setGuarded(value); });
    return () => { active = false; };
  }, []);
  const fileInputRef = useRef(null);
  const verifyInput = useRef(null);
  const waiting = Object.values(feeds).includes('saving');
  const failed = Object.values(feeds).some(state => ['error', 'stale'].includes(state));
  const synced = syncStatus === 'online' && !waiting;

  // ── Service editor state ──────────────────────────────────────────────────
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editSub, setEditSub] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newSub, setNewSub] = useState('up to 2 pets');

  const resetAdd = () => { setNewName(''); setNewPrice(''); setNewSub('up to 2 pets'); };
  const closeAdd = () => {
    if ((newName.trim() || newPrice) && !tapAgain('close', LEAVE)) return false;
    resetAdd();
    setAdding(false);
  };
  const closeEdit = () => {
    const svc = services.find(s => s.id === editingId);
    const changed = svc && (editName !== svc.name || editPrice !== String(svc.price) || editSub !== (svc.defaultSub || ''));
    if (changed && !tapAgain('close', LEAVE)) return false;
    setEditingId(null);
  };

  // Android Back closes the open service form instead of leaving Settings.
  useBackClose(adding, closeAdd);
  useBackClose(editingId !== null, closeEdit);

  const startEdit = (svc) => {
    if (adding && closeAdd() === false) return;
    if (editingId !== null && editingId !== svc.id && closeEdit() === false) return;
    setEditingId(svc.id);
    setEditName(svc.name);
    setEditPrice(String(svc.price));
    setEditSub(svc.defaultSub || '');
  };

  const saveServices = change => {
    try {
      setServices(change);
      return true;
    } catch {
      toast('Could not save services. Check phone storage and try again.', 'error');
      return false;
    }
  };

  const saveEdit = () => {
    const price = Math.round((Number(editPrice) || 0) * 100) / 100;
    if (!editName.trim() || price <= 0) {
      toast('Enter a service name and a price above ₱0.', 'warning');
      return;
    }
    if (!saveServices(prev => prev.map(s =>
      s.id === editingId
        ? { ...s, name: editName.trim().replaceAll('|', '/'), price, defaultSub: editSub.trim() }
        : s
    ))) return;
    setEditingId(null);
  };

  const canDelete = () => {
    if (services.length > 1) return true;
    toast('Keep at least one service in the list.', 'warning');
    return false;
  };

  const saveNew = () => {
    const price = Math.round((Number(newPrice) || 0) * 100) / 100;
    if (!newName.trim() || price <= 0) {
      toast('Enter a service name and a price above ₱0.', 'warning');
      return;
    }
    const newId = Date.now().toString();
    if (!saveServices(prev => [...prev, {
      id: newId,
      name: newName.trim().replaceAll('|', '/'),
      price,
      defaultSub: newSub.trim()
    }])) return;
    resetAdd();
    setAdding(false);
  };

  const [busy, setBusy] = useState('');
  const [plan, setPlan] = useState(null);
  const [message, setMessage] = useState('');

  const handleExport = async () => {
    setBusy('Preparing backup…');
    try {
      const count = await exportData();
      setMessage(`Download started for ${quantity(count, 'record')} and ${quantity(services.length, 'service')}.`);
    } catch {
      setMessage('Backup failed. Check your connection and wait for changes to sync before retrying.');
    } finally {
      setBusy('');
    }
  };

  const handleCheck = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setBusy('Checking file on this device…');
    try {
      const result = await verifyBackup(file);
      const status = result.matches ? 'Verified exact match to the latest export on this device.'
        : result.matches === false ? 'Different from the latest export on this device. Check the file before restoring.'
        : 'File format is valid. No local fingerprint available to confirm an exact match.';
      setMessage(`${status} ${quantity(result.total, 'record')} including ${quantity(result.counts.invoices, 'invoice')}, plus ${quantity(result.services, 'service')}. No records changed.`);
    } catch (error) {
      setMessage('Could not verify file. ' + error.message + ' No records changed.');
    } finally {
      setBusy('');
    }
  };

  const handleFileChange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setPlan(null);
    setBusy('Checking backup against current records…');
    setMessage('');
    try {
      const preview = await previewImport(await file.text());
      if (!preview.records.length && !preview.services.length) {
        setMessage('No missing records or services. Nothing changed.');
      } else {
        setPlan(preview);
      }
    } catch (error) {
      setMessage(error.code ? 'Could not check cloud records. Reconnect and try again.' : error.message);
    } finally {
      setBusy('');
    }
  };

  // Android Back puts the restore plan away, like Cancel.
  useBackClose(!!plan, () => setPlan(null));

  const confirmRestore = async () => {
    setPlan(null);
    setBusy('Restoring missing records… Keep this screen open.');
    try {
      const added = await importData(plan);
      const skipped = plan.skipped + plan.records.length - added;
      setMessage(`Restored ${quantity(added, 'record')} and ${quantity(plan.services.length, 'service')}. Kept ${quantity(skipped, 'existing record')}.`);
    } catch {
      setMessage('Restore interrupted. Some missing records may have been added. Retry the same file to continue safely.');
    } finally {
      setBusy('');
    }
  };

  const deleteService = (id) => {
    if (!canDelete()) return;
    if (!saveServices(prev => prev.filter(s => s.id !== id))) return;
    setEditingId(null);
    toast('Service removed.', 'info');
  };

  return (
    <>
      <div className="ph">
        <div>
          <h1>Settings</h1>
          <p>Your services, prices and backups.</p>
        </div>
      </div>

      <div style={{ maxWidth: '680px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>

        {/* ── SYNC STATUS ── */}
        <div className="card" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '14px', padding: '18px 22px' }}>
          <div style={{
            background: syncStatus === 'online' ? '#e6f7ed' : '#fff4e0',
            borderRadius: '10px', padding: '10px', flexShrink: 0
          }}>
            {syncStatus === 'online'
              ? <Wifi size={22} color="var(--green)" />
              : <WifiOff size={22} color="var(--orange)" />
            }
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '14px' }}>
              {failed ? 'Sync interrupted' : waiting ? 'Changes pending' : synced ? 'Synced' : syncStatus === 'offline' ? 'Using cached records' : 'Connecting…'}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--gray)', marginTop: '2px' }}>
              {synced ? 'Active lists are up to date.' : 'Records may be incomplete. Wait for sync before exporting.'}
            </div>
            {guarded !== null && <div style={{ fontSize: '12px', color: 'var(--gray)', marginTop: '2px' }}>
              {guarded ? 'Drafts on this phone are protected from automatic cleanup.'
                : 'Unfinished drafts stay on this phone only. Save them when you can.'}
            </div>}
          </div>
        </div>

        {/* ── SERVICES EDITOR ── */}
        <div className="card" style={{ margin: 0, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '20px 22px 16px', borderBottom: '1px solid #f0f0ee' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '16px' }}>My Services & Prices</div>
                <div style={{ fontSize: '12px', color: 'var(--gray)', marginTop: '2px' }}>
                  Used in new bookings and invoices.
                </div>
              </div>
              {!adding && (
                <button className="btn btn-lime btn-sm" onClick={() => {
                  if (editingId !== null && closeEdit() === false) return;
                  setAdding(true);
                }}>
                  <Plus size={14} /> Add Service
                </button>
              )}
            </div>
          </div>

          {/* Add new service row */}
          {adding && (
            <div style={{ background: 'var(--lime-pale)', padding: '16px 22px', borderBottom: '1px solid #dde8a0' }}>
              <div style={{ fontWeight: 700, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: '10px', color: '#555' }}>
                New Service
              </div>
              <div className="service-edit-row">
                <div className="fg" style={{ margin: 0 }}>
                  <label htmlFor="settings-service-name">Service Name *</label>
                  <input id="settings-service-name" value={newName} onChange={e => setNewName(e.target.value)}
                    placeholder="e.g. Overnight Stay" autoFocus />
                </div>
                <div className="fg" style={{ margin: 0 }}>
                  <label htmlFor="settings-price-day">Price (₱/day) *</label>
                  <NumericInput id="settings-price-day"
                    value={newPrice}
                    min={0}
                    allowDecimal
                    fallbackValue=""
                    onValueChange={setNewPrice}
                    placeholder="e.g. 500"
                  />
                </div>
              </div>
              <div className="fg" style={{ margin: '0 0 12px' }}>
                <label htmlFor="settings-description-optional">Description (optional)</label>
                <input id="settings-description-optional" value={newSub} onChange={e => setNewSub(e.target.value)}
                  placeholder="e.g. up to 3 pets" />
              </div>
              <div className="service-action-row">
                <button type="button" className="btn btn-lime btn-sm" onClick={saveNew}>
                  <Check size={14} /> Save Service
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={closeAdd}>
                  <X size={14} /> Cancel
                </button>
              </div>
            </div>
          )}

          {/* Services list */}
          {services.map((svc, idx) => (
            <div key={svc.id} style={{
              padding: '16px 22px',
              borderBottom: idx < services.length - 1 ? '1px solid #f4f4f0' : 'none',
              background: editingId === svc.id ? '#fffef5' : '#fff'
            }}>
              {editingId === svc.id ? (
                // Edit mode
                <div>
                  <div className="service-edit-row">
                    <div className="fg" style={{ margin: 0 }}>
                      <label htmlFor="settings-service-name-2">Service Name</label>
                      <input id="settings-service-name-2" value={editName} onChange={e => setEditName(e.target.value)} autoFocus />
                    </div>
                    <div className="fg" style={{ margin: 0 }}>
                      <label htmlFor="settings-price-day-2">Price (₱/day)</label>
                      <NumericInput id="settings-price-day-2"
                        value={editPrice}
                        min={0}
                        allowDecimal
                        fallbackValue=""
                        onValueChange={setEditPrice}
                      />
                    </div>
                  </div>
                  <div className="fg" style={{ margin: '0 0 12px' }}>
                    <label htmlFor="settings-description">Description</label>
                    <input id="settings-description" value={editSub} onChange={e => setEditSub(e.target.value)} />
                  </div>
                  <div className="service-action-row">
                    <button type="button" className="btn btn-lime btn-sm" onClick={saveEdit}>
                      <Check size={14} /> Save Changes
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={closeEdit}>
                      <X size={14} /> Cancel
                    </button>
                    <TapAgainButton className="btn btn-danger btn-sm" aria-label={`Delete ${svc.name}`} before={canDelete}
                      item={svc.id} onConfirm={deleteService} note="Gone from new forms. Saved bookings keep it.">
                      <Trash2 size={14} /> Delete
                    </TapAgainButton>
                  </div>
                </div>
              ) : (
                // View mode
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                  <div style={{
                    background: 'var(--lime)', borderRadius: '10px',
                    padding: '10px 14px', fontWeight: 800, fontSize: '15px',
                    minWidth: '80px', textAlign: 'center', flexShrink: 0
                  }}>
                    ₱{peso(svc.price)}
                    <div style={{ fontWeight: 500, fontSize: '11px', color: '#555', marginTop: '1px' }}>/day</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '14px' }}>{svc.name}</div>
                    {svc.defaultSub && (
                      <div style={{ fontSize: '11px', color: 'var(--gray)', marginTop: '2px' }}>{svc.defaultSub}</div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => startEdit(svc)} title="Edit" aria-label={`Edit ${svc.name}`}>
                      <Pencil size={13} /> Edit
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* ── BACKUP MODULE ── */}
        <div className="card" style={{ margin: 0 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '16px', marginBottom: '6px' }}>
            Data Backup
          </div>
          <p style={{ fontSize: '13px', color: 'var(--gray)', lineHeight: 1.6, marginBottom: '14px' }}>
            Save a copy of all your records while online. Keep the file private.
          </p>
          {!isDemo && <p className="backup-status">
            {backupInfo?.exported
              ? 'Last export on this device · ' + new Date(backupInfo.exported).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
              : 'No export recorded on this device.'}
            <br />{backupInfo?.verified ? 'Downloaded file verified.' : 'After exporting, select the file from Downloads to verify it.'}
          </p>}
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <button className="btn btn-lime" style={{ flex: 1, justifyContent: 'center', minWidth: '140px' }} disabled={!!busy || waiting} onClick={handleExport}>
              <Download size={18} /> Export Backup
            </button>
            {!isDemo && <button className="btn btn-ghost" style={{ flex: 1, justifyContent: 'center', minWidth: '140px' }}
              disabled={!!busy} onClick={() => verifyInput.current.click()}>
              <Check size={18} /> Verify file
            </button>}
          </div>
          <details className="review-group" style={{ marginTop: '14px' }}>
            <summary>Restore from a backup</summary>
            <p style={{ fontSize: '13px', color: 'var(--gray)' }}>Adds back only what is missing. Your current records and prices stay as they are.</p>
            <button className="btn btn-ghost" style={{ width: '100%', justifyContent: 'center' }} disabled={!!busy || isDemo} onClick={() => fileInputRef.current.click()}>
              <Upload size={18} /> Import Backup
            </button>
          </details>
          {plan && <div className="restore-plan" role="group" aria-label="Restore missing data">
            <strong>Restore missing data</strong>
            <p role="status">{restoreText(plan)}</p>
            <div className="own-actions">
              <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setPlan(null)}>Cancel</button>
              <button type="button" className="btn btn-lime" disabled={!!busy} onClick={confirmRestore}>Restore missing</button>
            </div>
          </div>}
          <p role="status" style={{ fontSize: '13px', lineHeight: 1.5, margin: '12px 0 0' }}>
            {busy || message || (isDemo ? 'Restore is disabled in demo mode.' : '')}
          </p>
          <input type="file" aria-label="Verify backup file" accept=".json,application/json" ref={verifyInput} onChange={handleCheck} hidden />
          <input type="file" accept=".json,application/json" ref={fileInputRef} onChange={handleFileChange} style={{ display: 'none' }} />
        </div>

        <label className="motion-choice">
          <input type="checkbox" checked={reduced} onChange={e=>changeMotion(e.target.checked)} />
          Reduce animations on this device
        </label>

        {!isDemo && <UsageReport />}

        {/* ── ACCOUNT / SIGN OUT ── */}
        {!isDemo && onLogout && (
          <div className="card" style={{ margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', padding: '18px 22px' }}>
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '15px' }}>Account</div>
              <div style={{ fontSize: '12px', color: 'var(--gray)', marginTop: '2px' }}>
                Sign out on this device when you’re done.
              </div>
            </div>
            <TapAgainButton className="btn btn-danger btn-sm" again="Tap again to sign out" onConfirm={() => onLogout()}
              note={`${waiting ? 'Some changes are still syncing. Wait first. ' : ''}Unfinished drafts stay on this phone.`}>
              <LogOut size={14} /> Sign Out
            </TapAgainButton>
          </div>
        )}

        {/* ── APP INFO ── */}
        <div style={{ textAlign: 'center', padding: '10px', color: 'var(--gray)', fontSize: '11px', lineHeight: 1.6 }}>
          Pet Care Operations 🐾<br/>
          Sample City<br/>
          GCash: 0917 000 0000
        </div>

      </div>

    </>
  );
}
