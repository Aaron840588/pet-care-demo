import { linkBooking, editBooking } from './bookingLink';
import { bookingPatch, hasBookingHistory } from '../utils/daySafety';
import { editRecoveredErrand, createCareRecord, donationPatch, editDonation } from './careWrites';
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  collection,
  onSnapshot,
  query,
  where,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  runTransaction,
  setDoc,
  db,
} from '../firebase';
import { createLiveReads, dashboardReady, feedsCurrent } from '../utils/liveReads';
import { getBookingCreatedSortValue } from '../utils/bookingOrdering.mjs';
import {
  COLLECTION_KEYS, makeBackup, mergeServices, parseBackup, planRestore, readCloud, readRestoreTargets, restoreMissing, snapshotRows,
} from '../utils/backup';
import { fingerprint, checkDownload } from '../utils/backupCheck';
import { notesPatch, profilePatch, createClientOnce } from '../utils/clientNotes';
import { paymentMatches } from '../utils/visitProgress';
import { changeSavedInvoice, createRecovered, deleteInvoiceAndUnbill, saveInvoiceWithErrands } from './invoiceWrites';
import { errandsToUnbill } from '../utils/errandBilling';
import { todayLocalStr, bookingForDisplay } from '../utils/dates';
import { withClientName } from '../utils/bookingStatus';
import { byClientName } from '../utils/clientOrder';
import {
  sampleBookings, sampleClients, sampleDonations, sampleErrands, sampleInvoices, sampleOwnPets, sampleReminders,
} from './sampleData';

const DataContext = createContext();

// eslint-disable-next-line react-refresh/only-export-components
export const initialServices = [
  { id: '1', name: 'Basic Visit',              price: 200, defaultSub: 'up to 2 pets' },
  { id: '2', name: 'Play & Visit',             price: 250, defaultSub: 'up to 2 pets' },
  { id: '3', name: 'Twice-a-day Visit',        price: 350, defaultSub: 'up to 2 pets' },
  { id: '4', name: 'Twice-a-day Play & Visit', price: 450, defaultSub: 'up to 2 pets' },
];

const sanitizeServices = (servicesArray) => {
  if (!Array.isArray(servicesArray)) return initialServices;
  const sanitized = servicesArray.map((s, idx) => {
    if (!s || typeof s !== 'object') return null;
    const price = Math.max(0, Number(s.price) || 0);
    return {
      id: s.id ? String(s.id) : `imported-service-${idx}-${Date.now()}`,
      name: s.name ? String(s.name).replaceAll('|', '/').trim() : 'Unnamed Service',
      price: isNaN(price) ? 0 : price,
      defaultSub: s.defaultSub ? String(s.defaultSub).trim() : '',
    };
  }).filter(Boolean);
  return sanitized.length > 0 ? sanitized : initialServices;
};


const loadLocal = (key, fallbackValue) => {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallbackValue;
  } catch {
    return fallbackValue;
  }
};

const isDemo = import.meta.env.VITE_DEMO_MODE !== 'false';

export function DataProvider({ children, userId }) {
  const [bookings, setBookings] = useState([]);
  const [clients, setClients] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [errands, setErrands] = useState([]);
  const [ownPets, setOwnPets] = useState([]);
  const [donations, setDonations] = useState([]);
  const [services, setServicesState] = useState(() => sanitizeServices(isDemo ? initialServices : loadLocal('pc_services', initialServices)));
  const [loading, setLoading] = useState(true);
  const [feeds, setFeeds] = useState({});
  const backupKey = 'pc-backup-v1:' + (isDemo ? 'demo' : userId);
  const [backupInfo, setBackupInfo] = useState(() => loadLocal(backupKey, null));
  const backupInfoRef = useRef(backupInfo);
  useEffect(() => {
    function syncBackup(event) {
      if (event.key !== backupKey) return;
      const latest = loadLocal(backupKey, null);
      backupInfoRef.current = latest;
      setBackupInfo(latest);
    }
    window.addEventListener('storage', syncBackup);
    return () => window.removeEventListener('storage', syncBackup);
  }, [backupKey]);
  const rememberBackup = info => {
    backupInfoRef.current = info;
    setBackupInfo(info);
    try { localStorage.setItem(backupKey, JSON.stringify(info)); }
    catch { /* Keep the status for this session if storage is unavailable. */ }
  };
  const verifyBackup = async file => {
    const latest = backupInfoRef.current;
    const result = await checkDownload(file, latest);
    // A larger file may still be hashing when another export finishes.
    // Never mark that newer download verified with an older file.
    const stored = loadLocal(backupKey, latest);
    if (latest !== backupInfoRef.current || stored?.digest !== latest?.digest || stored?.exported !== latest?.exported) {
      return { ...result, matches: false };
    }
    if (result.matches) rememberBackup({ ...latest, verified: true });
    return result;
  };
  const [online, setOnline] = useState(() => window.navigator.onLine);
  const liveReads = useRef(null);
  const states = Object.values(feeds);
  const offline = !online || states.includes('cached') || states.includes('error') || states.includes('stale');
  const syncStatus = isDemo ? 'online' : offline ? 'offline'
    : !dashboardReady(feeds) || states.includes('pending') || states.includes('retrying') ? 'connecting' : 'online';

  useEffect(() => {
    if (isDemo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setClients([...sampleClients].sort(byClientName));
      setBookings(sampleBookings);
      setInvoices(sampleInvoices);
      setReminders(sampleReminders);
      setErrands(sampleErrands);
      setOwnPets(sampleOwnPets);
      setDonations(sampleDonations);
      setLoading(false);
      return;
    }

    const timeout = setTimeout(() => setLoading(false), 8000);
    const setters = { bookings: setBookings, clients: setClients, invoices: setInvoices,
      reminders: setReminders, errands: setErrands, ownPets: setOwnPets, donations: setDonations };

    const subscribe = (name, next, error) => {
      const source = name === 'pendingErrands'
        ? query(collection(db, 'errands'), where('status', '==', 'pending'))
        : collection(db, name);
      return onSnapshot(source, { includeMetadataChanges: true }, next, error);
    };

    const receive = (key, snapshot) => {
      const rows = snapshotRows(snapshot);
      if (['bookings', 'invoices', 'ownPets', 'donations', 'reminders', 'errands'].includes(key)) {
        rows.sort((a, b) => getBookingCreatedSortValue(b) - getBookingCreatedSortValue(a));
      } else if (key === 'clients') {
        rows.sort(byClientName);
      }
      setters[key](rows);
    };

    const reads = createLiveReads(subscribe, receive, status => {
      setFeeds(status);
      if (dashboardReady(status)) {
        clearTimeout(timeout);
        setLoading(false);
      }
    });
    liveReads.current = reads;
    const handleOnline = () => {
      setOnline(true);
      reads.retry();
    };
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      clearTimeout(timeout);
      liveReads.current = null;
      reads.close();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Publish the new list only after it has actually reached phone storage.
  const setServices = change => {
    const next = change(services);
    if (!isDemo) localStorage.setItem('pc_services', JSON.stringify(next));
    setServicesState(next);
  };

  const fakeId = () => Math.random().toString(36).substr(2, 9);
  const _add = (setter) => (obj) => {
    if (isDemo) return setter(p => [{ ...obj, id: fakeId(), createdAt: { toDate: () => new Date() } }, ...p]);
  };
  const _update = (setter) => (id, updates) => {
    if (isDemo) return setter(p => p.map(item => item.id === id ? { ...item, ...updates } : item));
  };
  const _remove = (setter) => (id) => {
    if (isDemo) return setter(p => p.filter(item => item.id !== id));
  };

  const addBooking = async (booking, resumed = false) => {
    if (isDemo) return _add(setBookings)(booking);
    if (resumed) return createRecovered(db, 'bookings', booking);
    const { id: _id, ...data } = booking;
    // A retried save of the same draft lands on the same document instead of
    // creating a second booking. setDoc also works while offline (queued).
    // Never overwrite a booking that is already saved under this draft's ID
    // (e.g. edits kept after a slow save, then saved again): add a new one.
    const fixedId = data.sourceDraftId && 'draft-' + data.sourceDraftId;
    if (fixedId && !bookings.some(row => row.id === fixedId)) {
      return setDoc(doc(db, 'bookings', fixedId), { ...data, createdAt: serverTimestamp() });
    }
    await addDoc(collection(db, 'bookings'), { ...data, createdAt: serverTimestamp() });
  };
  const updateBooking = async (id, updates, profile) => {
    const original = bookings.find(b => b.id === id);
    const patch = bookingPatch(original, updates);
    if ('clientId' in patch) {
      if (!isDemo && (!online || feeds.bookings !== 'live' || feeds.invoices !== 'live')) {
        throw new Error('Wait for sync');
      }
      if (hasBookingHistory(original, invoices, isDemo ? 'demo' : userId, localStorage)) {
        throw new Error('Booking has history');
      }
      if (!isDemo) return linkBooking(db, original, patch, profile);
      if (profile) setClients(list => [{ ...profile, id: patch.clientId }, ...list]);
    }
    if (isDemo) return _update(setBookings)(id, patch);
    if ('startDate' in patch) return editBooking(db, original, patch);
    await updateDoc(doc(db, 'bookings', id), patch);
  };
  const setVisit = async (booking, key, checked) => {
    if (isDemo) {
      setBookings(list => list.map(row => row.id === booking.id
        ? { ...row, visitChecks: { ...row.visitChecks, [key]: checked } } : row));
      return;
    }
    await updateDoc(doc(db, 'bookings', booking.id), { ['visitChecks.' + key]: checked });
  };

  const removeBooking = async (id) => {
    if (isDemo) return _remove(setBookings)(id);
    await deleteDoc(doc(db, 'bookings', id));
  };

  // Resolves with the new client's id.
  const addClient = async (client) => {
    const { id: _id, ...data } = client;
    if (isDemo) {
      const id = fakeId();
      setClients(p => [{ ...data, id, createdAt: { toDate: () => new Date() } }, ...p].sort(byClientName));
      return id;
    }
    if (!data.sourceDraftId) throw new Error('Missing client draft');
    const ref = doc(db, 'clients', 'draft-' + data.sourceDraftId);
    await runTransaction(db, tx => createClientOnce(tx, ref, { ...data, createdAt: serverTimestamp() }));
    return ref.id;
  };
  const updateClient = async (id, updates, original) => {
    if (original) {
      const changes = current => profilePatch(original, updates, current);
      if (isDemo) return _update(setClients)(id, changes(clients.find(c => c.id === id)));
      const ref = doc(db, 'clients', id);
      return runTransaction(db, async tx => {
        const patch = changes((await tx.get(ref)).data());
        if (Object.keys(patch).length) tx.update(ref, patch);
      });
    }
    // The profile form may hold an older copy of the separately edited notes.
    const { id: _id, createdAt: _createdAt, quickNotes: _notes, ...safeData } = updates;
    if (isDemo) return _update(setClients)(id, safeData);
    await updateDoc(doc(db, 'clients', id), safeData);
  };
  const saveQuickNotes = async (client, values) => {
    const patch = row => notesPatch(row, client.quickNotes, values);
    if (isDemo) return _update(setClients)(client.id, patch(clients.find(c => c.id === client.id)));
    const ref = doc(db, 'clients', client.id);
    await runTransaction(db, async tx => {
      const current = await tx.get(ref);
      tx.update(ref, patch(current.data()));
    });
  };
  const removeClient = async (id) => {
    if (isDemo) return _remove(setClients)(id);
    await deleteDoc(doc(db, 'clients', id));
  };

  const addInvoice = async (invoice) => addInvoiceWithErrands(invoice, []);
  // Save the invoice and mark its errands billed in one atomic batch, so an
  // errand can never stay unbilled after its invoice is saved (or the reverse).
  // A batch is queued while offline and keeps the same document ID on retry.
  const addInvoiceWithErrands = async (invoice, errandIds = [], resumed = false, billed = []) => {
    const ids = [...new Set(errandIds.filter(Boolean))];
    if (isDemo) {
      _add(setInvoices)(invoice);
      if (ids.length) setErrands(list => list.map(e => ids.includes(e.id) ? { ...e, isBilled: true } : e));
      return;
    }
    if (resumed) return createRecovered(db, 'invoices', invoice, ids, billed);
    await saveInvoiceWithErrands(db, invoices, invoice, ids).done;
  };
  const updateInvoice = async (id, updates) => {
    if (isDemo) return _update(setInvoices)(id, updates);
    const { id: _id, createdAt: _createdAt, ...safeData } = updates;
    await updateDoc(doc(db, 'invoices', id), safeData);
  };
  const changePayment = async (expected, changes) => {
    if (isDemo) {
      if (!paymentMatches(invoices.find(row => row.id === expected.id), expected, changes)) {
        throw new Error('Payment changed. Reopen the invoice.');
      }
      return updateInvoice(expected.id, changes);
    }
    await changeSavedInvoice(db, expected, changes);
  };

  const removeInvoice = async (invoice) => {
    const { id } = invoice;
    if (isDemo) {
      const ids = errandsToUnbill(invoice, invoices, errands);
      if (ids.length) setErrands(list => list.map(e => ids.includes(e.id) ? { ...e, isBilled: false } : e));
      return _remove(setInvoices)(id);
    }
    if (!online || feeds.invoices !== 'live' || feeds.errands !== 'live') throw new Error('Wait for sync');
    await deleteInvoiceAndUnbill(db, invoice, invoices, errands).done;
  };

  const addReminder = async (text, beforeWrite, date) => {
    const row = { text, done: false, ...(date && { date }) };
    if (isDemo) return _add(setReminders)(row);
    const ref = doc(collection(db, 'reminders'));
    beforeWrite(ref.id);
    await setDoc(ref, { ...row, createdAt: serverTimestamp() });
  };
  const toggleReminder = async (id, current) => {
    if (isDemo) return _update(setReminders)(id, { done: !current });
    await updateDoc(doc(db, 'reminders', id), { done: !current });
  };
  const removeReminder = async (id) => {
    if (isDemo) return _remove(setReminders)(id);
    await deleteDoc(doc(db, 'reminders', id));
  };

  const addErrand = async (errand, verify = true) => {
    const { id: _id, ...data } = errand;
    if (errands.some(row => row.sourceDraftId === data.sourceDraftId || row.id === 'draft-' + data.sourceDraftId)) {
      throw new Error('Already recorded');
    }
    if (isDemo) return _add(setErrands)(data);
    return createCareRecord(db, 'errands', data, verify);
  };
  const updateErrand = async (id, updates, expected) => {
    if (isDemo) return _update(setErrands)(id, updates);
    const { id: _id, createdAt: _createdAt, ...safeData } = updates;
    if (expected) return editRecoveredErrand(db, id, expected, safeData);
    await updateDoc(doc(db, 'errands', id), safeData);
  };
  const deleteErrand = async (id) => {
    if (isDemo) return _remove(setErrands)(id);
    await deleteDoc(doc(db, 'errands', id));
  };

  const addOwnPet = async (pet, verify = false) => {
    if (isDemo) return _add(setOwnPets)(pet);
    const { id: _id, ...data } = pet;
    return createCareRecord(db, 'ownPets', data, verify);
  };
  const updateOwnPet = async (id, updates) => {
    if (isDemo) return _update(setOwnPets)(id, updates);
    const { id: _id, createdAt: _createdAt, ...safeData } = updates;
    await updateDoc(doc(db, 'ownPets', id), safeData);
  };
  const removeOwnPet = async (id) => {
    if (isDemo) return _remove(setOwnPets)(id);
    await deleteDoc(doc(db, 'ownPets', id));
  };

  const addDonation = async (donation, verify = false) => {
    if (isDemo) return _add(setDonations)(donation);
    const { id: _id, ...data } = donation;
    return createCareRecord(db, 'donations', data, verify);
  };
  const updateDonation = async (id, updates, original) => {
    if (isDemo) return _update(setDonations)(id, donationPatch(donations.find(row => row.id === id), original, updates));
    return editDonation(db, id, original, updates);
  };
  const removeDonation = async (id) => {
    if (isDemo) return _remove(setDonations)(id);
    await deleteDoc(doc(db, 'donations', id));
  };

  const exportData = async () => {
    const records = isDemo
      ? { bookings, clients, invoices, reminders, errands, ownPets, donations, demo: true }
      : await readCloud(db);
    const blob = new Blob([makeBackup(records, services)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Pet_Care_Backup_${todayLocalStr()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    if (!isDemo) {
      const digest = await fingerprint(blob).catch(() => null);
      rememberBackup({ exported: Date.now(), digest, verified: false });
    }
    return COLLECTION_KEYS.reduce((sum, key) => sum + records[key].length, 0);
  };

  const previewImport = async text => {
    if (isDemo) throw new Error('Restore is disabled in demo mode.');
    const data = parseBackup(text);
    return planRestore(data, await readRestoreTargets(db, data), services);
  };

  const importData = async plan => {
    if (isDemo) throw new Error('Restore is disabled in demo mode.');
    const added = await restoreMissing(db, plan.records);
    if (plan.services.length) {
      const restored = sanitizeServices(plan.services);
      setServices(current => mergeServices(current, restored));
    }
    return added;
  };

  const displayBookings = React.useMemo(() => {
    const names = new Map(clients.map(client => [client.id, client.name]));
    return bookings.map(row => withClientName(bookingForDisplay(row), names));
  }, [bookings, clients]);
  return (
    <DataContext.Provider value={{
      draftOwner: isDemo ? 'demo' : userId, setVisit, changePayment,
      bookings: displayBookings, addBooking, updateBooking, removeBooking,
      clients, addClient, updateClient, removeClient, saveQuickNotes,
      invoices, addInvoice, addInvoiceWithErrands, updateInvoice, removeInvoice,
      reminders, addReminder, toggleReminder, removeReminder,
      errands, addErrand, updateErrand, deleteErrand,
      ownPets, addOwnPet, updateOwnPet, removeOwnPet,
      donations, addDonation, updateDonation, removeDonation,
      services, setServices,
      exportData, previewImport, importData, verifyBackup, backupInfo,
      invoicesCurrent: isDemo || (online && feedsCurrent(feeds, ['invoices'])),
      feeds, openTab: tab => liveReads.current?.open(tab), retrySync: () => liveReads.current?.retry(),
      loading, syncStatus, online, isDemo,
    }}
    >
      {children}
    </DataContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useData = () => useContext(DataContext);
