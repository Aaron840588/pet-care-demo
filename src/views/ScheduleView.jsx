import { reveal } from '../utils/reveal';
import { copyTimes, displayTimes, followTime, savedTimes, timeLine, timeNotCopied, timesToCopy, typedTime } from '../utils/visitTimes';
import { useToday } from '../utils/useToday';
import { Sheet } from '../components/VisitTools';
import { dailyLimit, repeatPlan } from '../utils/visitPlanning';
import DraftBar from '../components/DraftBar';
import { useDraft } from '../utils/useDraft';
import { useBackClose } from '../utils/useBackClose';
import { HeadPal } from '../components/PetPals';
import { peekPal } from '../components/PalPeek';
import { bookingMark, sameBilling, isCancelledStatus as isCancelled } from '../utils/invoiceCheck';
import CopyButton from '../components/CopyButton';
import { confirmationMessage } from '../utils/bookingMessages';
import { useInvoiceChecks } from '../utils/useInvoiceChecks';
import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useData } from '../store/DataContext';
import NumericInput from '../components/NumericInput';
import TapAgainButton from '../components/TapAgainButton';
import { useSlowSave } from '../utils/useSlowSave';
import { useTapAgain } from '../utils/useTapAgain';
import { useToast } from '../components/Toast';
import { Clock, Pencil, Copy, Eye, X, Tag, ChevronDown, ChevronUp, Trash2, CalendarPlus, Printer } from 'lucide-react';
import { fmtDate, fmtDayLabel, generateDateRange, dateSortValue } from '../utils/dates';
import { reviewSchedule } from '../utils/workload';
import Workload from '../features/schedule/Workload';
import MonthlyList from '../features/schedule/MonthlyList';
import ViewBookingModal from '../features/schedule/ViewBookingModal';
import { feedsCurrent } from '../utils/liveReads';
import BookingDays from '../features/schedule/BookingDays';
import CapacityHelp from '../features/schedule/CapacityHelp';
import FinishSheet from '../features/schedule/FinishSheet';
import { ConfirmRequestSheet, RequestSheet } from '../features/schedule/QuickRequest';
import { downloadICS } from '../utils/icsExport';
import { settleWrite, QUEUED_MESSAGE } from '../utils/offlineWrite';
import { peso } from '../utils/peso';
import ConfirmedNote from '../components/ConfirmedNote';
import { useBilled } from '../utils/useNotInvoiced';
import { soonestFirst } from '../utils/bookingOrdering.mjs';
import { shownStatus } from '../utils/bookingStatus';
import {
  calcDaySubtotal, calcDayDiscount, calcDayTotal,
  emptyDiscount, defaultBookingForm,
  EXTRA_PET_RATE,
  fitExtraPets,
  petsAbove,
} from '../utils/calculations';
import { clientPets } from '../utils/dailyReview';
import {
  addVisitDateToSchedule,
  bookingCost,
  openDays,
  savedDifference,
  sameAsStored,
  buildVisitScheduleFromRange,
  changeDayDiscount,
  dayTemplate,
  emptyDiscounts,
  getServiceLabel,
  getVisitDateBounds,
  hasSkippedVisitDates,
  normalizeDay,
  datesFit,
  resizeStay,
  savedUnusedDiscount,
  sortVisitSchedule,
  getDayDiscountTotal,
  hasPerDayDiscounts,
} from '../utils/scheduleLogic';

const STATUS_FILTERS = ['all', 'active', 'pending', 'tentative', 'done', 'cancelled'];
// Shown first on a phone. The others are behind More.
const MAIN_FILTERS = ['active', 'pending', 'tentative'];
const PAGE_SIZE = 20;
const phoneLayout = window.matchMedia('(max-width: 768px)');
function subscribeLayout(listener) {
  phoneLayout.addEventListener('change', listener);
  return () => phoneLayout.removeEventListener('change', listener);
}
const STATUS_LABELS = {
  all: 'All',
  active: 'Active',
  pending: 'Upcoming',
  tentative: 'To confirm',
  done: 'Done',
  cancelled: 'Cancelled',
};

const hasLegacyBookingDiscount = (discount) =>
  Boolean(discount?.mode && discount.mode !== 'none' && Number(discount.value) > 0);

// Never replay stale booking fields from a draft over a newer schedule.
const bookingVersion = (row, legacy = false) => row && JSON.stringify([
  row.clientId, row.startDate || row.date, row.endDate, row.status, row.notes, row.timeText,
  row.service, row.discount, row.daySchedule, row.extraPets,
  ...(legacy ? [] : [row.total, row.extraVisit, row.distance, row.specialNeeds, row.dateOnly]),
]);

// A closed part of the booking form. Its fields exist only while it is open.
function Fold({ title, startOpen = false, className = 'form-fold', children }) {
  const [open, setOpen] = useState(startOpen);
  return <details className={className} open={open} onToggle={e => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open); }}>
    <summary>{title}</summary>
    {open && children}
  </details>;
}

const isPerDay = discount => String(discount?.mode).startsWith('rate_flat');

const dayExtras = day => [
  day.extraPets > 0 && `+${day.extraPets} extra pet${Number(day.extraPets) === 1 ? '' : 's'}`,
  day.specialNeeds > 0 && 'Special needs ₱' + peso(day.specialNeeds),
  day.distance > 0 && 'Distance ₱' + peso(day.distance),
  day.extraVisit > 0 && 'Extra visit ₱' + peso(day.extraVisit),
  calcDayDiscount(day) > 0 && 'Discount ₱' + peso(calcDayDiscount(day)),
].filter(Boolean);

// One day needs no fold. With more days each one opens on its own.
function DayBox({ day, single, times, children }) {
  if (single) return <div className="day-box">{children}</div>;
  return <Fold className="day-box" title={<>
    <span><b>{fmtDayLabel(day.date)}</b> · {day.service?.split('|')[0] || 'No service'}</span>
    <strong>₱{peso(calcDayTotal(day))}</strong>
    <small>{[times, dayExtras(day).join(' · ')].filter(Boolean).join('\n')}</small>
  </>}>{children}</Fold>;
}

function RepeatBooking({ booking, client, close, review }) {
  const [start, setStart] = useState('');
  const days = start ? repeatPlan(booking, start) : [];
  const missingPrice = days.some(day => {
    const rate = day.service.split('|')[1];
    return !rate?.trim() || !Number.isFinite(Number(rate)) || Number(rate) < 0;
  });
  const subtotal = days.reduce((sum, day) => sum + calcDaySubtotal(day), 0);
  const oldTime = timeNotCopied(booking, days);
  return (
    <Sheet title="Repeat booking" close={close}>
      <strong>{client?.name || booking.clientName}</strong>
      <p>Same services, prices, times and extras on new dates. Discounts and notes are not copied.</p>
      <label>New first visit<input type="date" value={start} onChange={e => setStart(e.target.value)} /></label>
      {start && !days.length && <p role="alert">Check the original dates and services. Repeat supports up to 120 dates.</p>}
      {missingPrice && <p role="alert">This older service has no valid rate. Create a new booking and select a priced service.</p>}
      {!!days.length && !missingPrice && <>
        <p>{days.map(day => fmtDayLabel(day.date)).join(' · ')}</p>
        <strong>₱{peso(subtotal)} before discounts</strong>
        {oldTime && <p role="alert">Type the time again when you review. It was: {oldTime}</p>}
      </>}
      {!client && <p>Choose the client during review.</p>}
      <div className="pc-buttons">
        <button className="btn btn-lime" disabled={!days.length || missingPrice} onClick={() => {
          close();
          review(days, client?.id || '');
        }}>Review new booking</button>
      </div>
    </Sheet>
  );
}

// Old bookings saved with only a date have no day count stored.
const bookingDays = b => b.daySchedule?.length || b.days
  || generateDateRange(b.startDate || b.date, b.endDate || b.startDate || b.date).length || 1;

export default function ScheduleView({ target, go }) {
  const { bookings, addBooking, updateBooking, removeBooking, clients, invoices, services, feeds, isDemo, draftOwner } = useData();
  const toast = useToast();
  // Bookings that changed after their invoice was saved: booking ID to invoice ID.
  const invoiceChecks = useInvoiceChecks();
  const oldInvoices = useMemo(() => new Map([...invoiceChecks].map(([id, { booking }]) => [booking.id, id])), [invoiceChecks]);
  const oldInvoiceNote = b => go && oldInvoices.has(b.id) && (
    <div className="check-note">
      <span>{isCancelled(b.status) ? 'It still has an invoice.' : 'Its invoice has the old details.'}</span>
      <button type="button" className="btn btn-ghost" onClick={() => go('records', { checkId: oldInvoices.get(b.id) })}>Check</button>
    </div>
  );

  const [modalOpen,   setModalOpen]   = useState(false);
  const [editingId,   setEditingId]   = useState(null);
  const [view, setView] = useState('bookings');
  const monthly = view === 'monthly';
  const [planned, setPlanned] = useState(false);
  const [lastPlan, setLastPlan] = useState(null);
  const limitKey = 'pc-daily-limit-' + draftOwner;
  const [limit, setLimit] = useState(() => dailyLimit(draftOwner));
  const [repeat, setRepeat] = useState(null);
  const [request, setRequest] = useState(null);
  const [confirmRequest, setConfirmRequest] = useState(null);
  const [confirmed, setConfirmed] = useState(null); // booking just confirmed, with its message to copy
  const [finishing, setFinishing] = useState(null);
  const [moreId, setMoreId] = useState(null); // booking card with Repeat, Copy, calendar and Delete shown
  const [allFilters, setAllFilters] = useState(false);
  const changeLimit = value => {
    setLimit(value);
    try { localStorage.setItem(limitKey, String(value)); }
    catch { toast('Limit changed for this session only.', 'warning'); }
  };
  const synced = isDemo || (navigator.onLine && ['live', 'saving'].includes(feeds.bookings) && !Object.values(feeds).some(state => ['cached', 'stale', 'error'].includes(state)));
  const today = useToday();
  const billed = useBilled();
  const mobile = React.useSyncExternalStore(subscribeLayout, () => phoneLayout.matches);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [clientQuery, setClientQuery] = useState('');
  // A link to one booking opens the list that booking is shown in today.
  const [filter,      setFilter]      = useState(() => {
    const row = target?.viewId && bookings.find(b => b.id === target.viewId);
    const status = row ? shownStatus(row, today, billed) : target?.filter || 'active';
    return isCancelled(status) ? 'cancelled' : status;
  });
  // A name is looked for in every booking, also the finished ones. The buttons still narrow it down.
  const beforeSearch = useRef(null);
  const findClient = text => {
    if (text.trim() && !clientQuery.trim()) {
      beforeSearch.current = filter;
      setFilter('all');
    } else if (!text.trim() && beforeSearch.current) {
      setFilter(beforeSearch.current);
      beforeSearch.current = null;
    }
    setClientQuery(text);
    setVisibleCount(PAGE_SIZE);
  };
  const [viewBookingId, setViewBookingId] = useState(null);
  const viewBooking = useMemo(
    () => (viewBookingId ? bookings.find(b => b.id === viewBookingId) || null : null),
    [viewBookingId, bookings],
  );
  const clientMap = useMemo(() => new Map(clients.map(c => [c.id, c])), [clients]);
  const liveClientName = useCallback((b) =>
    clientMap.get(b?.clientId)?.name || b?.clientName || 'Unknown client', [clientMap]);
  const [daySchedule, setDaySchedule] = useState([]);
  const [bulkTime, setBulkTime] = useState('');
  const [visitDateToAdd, setVisitDateToAdd] = useState('');
  // Days the sitter just skipped, so choosing a service again brings back their times and charges.
  const [skipped, setSkipped] = useState({});
  // The days as the sitter typed them, while they only changes dates: the start and the end change one
  // after the other. Kept in the draft too, so leaving between the two loses nothing.
  const [moving, setMoving] = useState(null);
  // After "+ Add extra pet": the dates where they typed a number themselves since. null when the button was not used.
  const [autoPets, setAutoPets] = useState(null);
  const [newPrice, setNewPrice] = useState(false); // they chose the counted price over the saved one
  // Extras start closed.
  const [showDays,    setShowDays]    = useState(false);
  const [saving,      setSaving]      = useState(false);
  const slowSave = useSlowSave();
  const { begin: beginSave } = slowSave;
  const [deletingId,  setDeletingId]  = useState(null);

  const [formData, setFormData] = useState({ ...defaultBookingForm });
  const petCount = useMemo(() => clientPets(clientMap.get(formData.clientId)).length, [clientMap, formData.clientId]);
  const [original, setOriginal] = useState(null);
  // Keep the existing free-text editor for legacy bookings.
  const editingBooking = editingId ? bookings.find(b => b.id === editingId) : null;
  // The form follows the dates being typed. The saved status stays as the sitter set it.
  const formDates = { startDate: formData.startDate, daySchedule };
  const formShown = shownStatus({ ...formDates, status: formData.status }, today);
  const formStarted = shownStatus({ ...formDates, status: 'pending' }, today) === 'active';
  const hasOldTimes = !!editingBooking && !!(editingBooking.timeText || editingBooking.daySchedule?.some(day => day.time));
  // The same booking with the typed time as it is in the form now.
  const typedBooking = useMemo(() => editingBooking && { ...editingBooking, timeText: formData.timeText }, [editingBooking, formData.timeText]);
  const draft = useDraft('booking', { planned, original, formData, daySchedule, skipped, editingId, visitDateToAdd, bulkTime, newPrice, autoPets,
    movedFrom: moving?.result === daySchedule ? moving.before : null },
    clientMap.get(formData.clientId)?.name || editingBooking?.clientName || 'New booking', modalOpen);
  const { begin, startSave, id: draftId, resumed, requiresCheck, safeToLeave } = draft;
  const tapAgain = useTapAgain();
  const closeModal = () => {
    if (saving) {
      if (!slowSave.slow || !tapAgain(slowSave.id(), 'Still saving. Tap Close again to leave, then check Schedule before trying again.')) return false;
      if (!safeToLeave()) {
        toast('The draft is not safe yet. Keep this screen open.', 'warning');
        return false;
      }
      slowSave.leave();
      setSaving(false);
    }
    if (!safeToLeave() && !tapAgain('close', 'Not saved yet. Tap Close again to leave.')) return false;
    setModalOpen(false);
  };
  useBackClose(view !== 'bookings', () => setView('bookings'));
  useBackClose(modalOpen, closeModal);
  useBackClose(!!viewBooking, () => setViewBookingId(null));
  useBackClose(!!repeat, () => setRepeat(null));
  // Open a booking or Repeat sheet asked for by another screen after this
  // screen's own Back step is in place, so Back closes the sheet first.
  /* eslint-disable react-hooks/set-state-in-effect -- the later render is the point: it adds the sheet's Back step above this screen's */
  useEffect(() => {
    const viewRow = target?.viewId && bookings.find(b => b.id === target.viewId);
    if (viewRow) setViewBookingId(viewRow.id);
    const again = target?.repeatId && bookings.find(b => b.id === target.repeatId);
    if (again) setRepeat(again);
    if (target?.request) setRequest({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const getDefaultService = useCallback(() => {
    if (!services.length) return '';
    return `${services[0].name}|${services[0].price}`;
  }, [services]);

  // ── B1+B2: Date change — uses local-safe generateDateRange, decouple from formData ──
  // With days already chosen, only the edges move: skipped dates stay skipped
  // and new dates copy the booking's main service and extra pets.
  const changeDates = useCallback((startDate, endDate) => {
    setFormData(f => ({ ...f, startDate, endDate }));
    if (!daySchedule.length) return setDaySchedule(buildVisitScheduleFromRange(startDate, endDate, [], getDefaultService()));
    const before = moving?.result === daySchedule ? moving.before : { days: daySchedule, skipped };
    const next = resizeStay(before.days, before.skipped, startDate, endDate, getDefaultService());
    setMoving({ before, result: next.days });
    setDaySchedule(next.days);
    setSkipped(next.skipped);
  }, [daySchedule, skipped, moving, getDefaultService]);

  const syncDaySchedule = useCallback((nextSchedule) => {
    const sorted = sortVisitSchedule(nextSchedule);
    const bounds = getVisitDateBounds(sorted);
    setDaySchedule(sorted);
    if (bounds.startDate && bounds.endDate) {
      setFormData(f => ({ ...f, startDate: bounds.startDate, endDate: bounds.endDate }));
    }
    return sorted;
  }, []);

  const handleStartDateChange = useCallback((value) => {
    const isOneDay = Boolean(formData.startDate && formData.endDate && formData.startDate === formData.endDate);
    changeDates(value, (!formData.endDate || formData.endDate < value || isOneDay) ? value : formData.endDate);
  }, [changeDates, formData.startDate, formData.endDate]);

  const handleEndDateChange = useCallback((value) => changeDates(formData.startDate, value), [changeDates, formData.startDate]);

  const handleAddVisitDate = () => {
    if (!visitDateToAdd) return;
    setVisitDateToAdd('');
    if (skipped[visitDateToAdd]) return visitOn([visitDateToAdd]);
    const nextSchedule = addVisitDateToSchedule(
      daySchedule,
      visitDateToAdd,
      getDefaultService(),
      formData.timeText,
      daySchedule.length ? dayTemplate(daySchedule, getDefaultService()) : null,
    );
    syncDaySchedule(nextSchedule);
  };

  const skipDays = off => {
    const next = daySchedule.filter(day => !off.includes(day));
    if (!next.length) return;
    setSkipped(prev => ({ ...prev, ...Object.fromEntries(off.map(day => [day.date, day])) }));
    syncDaySchedule(next);
  };
  // Extra pets from the button belong to the service: another service can cover more pets.
  const petsFit = days => {
    if (!autoPets) return days;
    const fit = fitExtraPets(days, autoPets, petCount, services);
    if (fit.again) {
      // Also on the days marked "No visit", or one would come back with a charge they were asked about again.
      setSkipped(prev => Object.fromEntries(Object.entries(prev).map(([date, day]) => [date, autoPets.includes(date) ? day : { ...day, extraPets: 0 }])));
      setAutoPets(null);
    }
    return fit.days;
  };
  // A skipped day comes back as it was. Any other new day copies the booking, like a longer stay does.
  const visitOn = (dates, service) => {
    const usual = dayTemplate(daySchedule, getDefaultService());
    const template = !service || service === usual.service ? usual : { service, extraPets: usual.extraPets };
    syncDaySchedule(petsFit(dates.reduce((days, date) => (skipped[date]
      ? sortVisitSchedule([...days, { ...skipped[date], ...(service ? { service } : {}) }])
      : addVisitDateToSchedule(days, date, '', '', template)), daySchedule)));
    setSkipped(prev => Object.fromEntries(Object.entries(prev).filter(([date]) => !dates.includes(date))));
  };
  const changeDay = (old, updated) => setDaySchedule(prev => prev.map(day => (day === old ? updated : day)));
  const setDayService = (date, service, day) => (day
    ? setDaySchedule(petsFit(daySchedule.map(row => (row === day ? { ...day, service } : row)))) : visitOn([date], service));
  // "All days" also counts for a day without a visit, so it does not come back with an old price.
  const changeAll = useCallback(change => {
    setDaySchedule(prev => prev.map(change));
    setSkipped(prev => Object.fromEntries(Object.entries(prev).map(([date, day]) => [date, change(day)])));
  }, []);

  const set = useCallback((patch) => setFormData(f => ({ ...f, ...patch })), []);

  const changeTimeText = timeText => {
    set({ timeText });
    setDaySchedule(prev => followTime(prev, editingBooking?.timeText));
  };

  const applyServiceToAll = svc => {
    if (!svc) return;
    changeAll(d => ({ ...d, service: svc }));
    if (autoPets) setDaySchedule(petsFit(daySchedule.map(d => ({ ...d, service: svc }))));
  };

  const applyTimeToAll = useCallback((value) => {
    const time = value.trim();
    if (!time) return;
    setBulkTime('');
    changeAll(d => ({ ...d, time }));
  }, [changeAll]);

  const applyVisitTimesToAll = (date) => {
    const result = copyTimes(daySchedule, date, editingBooking);
    if (!result.changed) return toast('All days already use these times.', 'info');
    if (result.replaced && !tapAgain('times' + date, 'Other days have their own times. Tap again to replace them.')) return;
    setDaySchedule(result.days);
    toast(`Times copied to ${result.changed} other ${result.changed === 1 ? 'day' : 'days'}. Save to keep them.`);
  };

  const updateDay = useCallback((idx, field, val) => {
    setDaySchedule(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  }, []);

  const updateDayDiscount = useCallback((idx, type, field, value) => {
    setDaySchedule(prev => prev.map((day, i) => i === idx ? changeDayDiscount(day, type, field, value) : day));
  }, []);

  const applyChargeToAll = useCallback((field, value) => {
    changeAll(d => (
      field === 'specialNeedsNote' && !(Number(d.specialNeeds) > 0) ? d : { ...d, [field]: value }
    ));
  }, [changeAll]);

  const applyDiscountToAll = useCallback((type, amount, label) => {
    // Only copy a discount onto days that have that charge (a ₱50 extra-pet
    // discount must not lower a day with no extra pets).
    const charge = { service: d => Number(String(d.service || '').split('|')[1] || 0),
      extraPets: d => Number(d.extraPets || 0), specialNeeds: d => Number(d.specialNeeds || 0),
      distance: d => Number(d.distance || 0), extraVisit: d => Number(d.extraVisit || 0) }[type];
    changeAll(day => charge && !(charge(day) > 0) ? day : ({
      ...day,
      discounts: {
        ...day.discounts,
        [type]: { amount, label },
      },
    }));
  }, [changeAll]);

  const openAdd = useCallback(() => {
    setFormData({ ...defaultBookingForm });
    setDaySchedule([]);
    setVisitDateToAdd('');
    setShowDays(false);
    setSkipped({});
    setEditingId(null);
    setOriginal(null);
    setPlanned(false);
    setBulkTime('');
    setNewPrice(false);
    setAutoPets(null);
    begin();
    setModalOpen(true);
  }, [begin]);

  const reviewPlan = (days, clientId) => {
    setFormData({ ...defaultBookingForm, clientId, ...getVisitDateBounds(days) });
    setDaySchedule(days);
    setVisitDateToAdd('');
    setEditingId(null);
    setOriginal(null);
    setShowDays(false);
    setSkipped({});
    setPlanned(true);
    setBulkTime('');
    setNewPrice(false);
    setAutoPets(null);
    begin(undefined, true);
    setModalOpen(true);
  };

  const openEdit = useCallback((booking) => {
    setFormData({
      clientId:  booking.clientId  || '',
      startDate: booking.startDate || booking.date || '',
      endDate:   booking.endDate || booking.startDate || booking.date || '',
      status:    booking.status    || 'pending',
      timeText:  booking.timeText  || '',
      notes:     booking.notes     || '',
      discount:  booking.discount  || emptyDiscount,
    });

    setDaySchedule(openDays(booking, getDefaultService()));
    setVisitDateToAdd('');
    setShowDays(false);
    setSkipped({});
    setEditingId(booking.id);
    setOriginal(bookingVersion(booking));
    setPlanned(booking.dateOnly === true && hasSkippedVisitDates(booking.daySchedule || []));
    setBulkTime('');
    setNewPrice(false);
    setAutoPets(null);
    begin();
    setModalOpen(true);
  }, [getDefaultService, begin]);

  const cloneBooking = useCallback((booking) => {
    const copyDay = day => {
      const normalized = normalizeDay(day);
      delete normalized.time;
      delete normalized.visitTimes;
      delete normalized.visitEnds;
      return { ...normalized, ...timesToCopy(day, booking) };
    };
    const clonedDays = booking.daySchedule?.length > 0
      ? booking.daySchedule.map(copyDay)
      : openDays(booking, getDefaultService(), '').map(copyDay);
    // An older booking can have a service without its price. The copy is a new booking, so it gets today's.
    let repriced = false;
    for (const day of clonedDays) {
      if (!day.service || day.service.split('|')[1]?.trim()) continue;
      const now = services.find(s => s.name === day.service);
      day.service = now ? `${now.name}|${now.price}` : getDefaultService();
      repriced = true;
    }
    const keepLegacyDiscount = !hasPerDayDiscounts(clonedDays) && hasLegacyBookingDiscount(booking.discount);
    setFormData({
      ...defaultBookingForm,
      clientId: booking.clientId || '',
      startDate: booking.startDate || booking.date || '',
      endDate: booking.endDate || booking.startDate || booking.date || '',
      status: 'pending',
      timeText: '',
      notes:    booking.notes    || '',
      discount: keepLegacyDiscount ? booking.discount : emptyDiscount,
    });
    setDaySchedule(clonedDays);
    setVisitDateToAdd('');
    setShowDays(false);
    setSkipped({});
    setEditingId(null);
    setOriginal(null);
    setPlanned(false);
    setBulkTime('');
    setNewPrice(false);
    setAutoPets(null);
    begin();
    setModalOpen(true);
    const oldTime = timeNotCopied(booking, clonedDays);
    if (repriced) toast('The old booking had no price saved. Check the service and total.', 'warning', 7000);
    else if (oldTime) toast('Type the time again. It was: ' + oldTime, 'info');
  }, [getDefaultService, begin, toast, services]);

  const review = useMemo(() => {
    if (!modalOpen || formData.status === 'done' || isCancelled(formData.status)) return [];
    return reviewSchedule(typedBooking ? bookings.map(b => b.id === editingId ? typedBooking : b) : bookings,
      daySchedule, today, editingId, formData.clientId, limit, synced);
  }, [modalOpen, formData.status, formData.clientId, bookings, typedBooking, daySchedule, today, editingId, limit, synced]);
  const difference = useMemo(() => (editingBooking && !newPrice ? savedDifference(editingBooking, getDefaultService()) : null),
    [editingBooking, newPrice, getDefaultService]);
  const warnings = useMemo(() => review.filter(row => !row.fits), [review]);

  // ── Save booking ─────────────────────────────────────────────────────────────
  const handleSave = useCallback(async (e) => {
    e.preventDefault();
    if (saving) return;
    if (bulkTime.trim() && hasOldTimes && !planned && daySchedule.length) {
      setShowDays(true);
      toast('Apply the time to all days or clear the field before saving.', 'warning');
      return;
    }
    if (visitDateToAdd && !daySchedule.some(day => day.date === visitDateToAdd)) {
      toast('Tap Add Date to use the date you chose, or clear it.', 'warning');
      return;
    }
    if (editingId && !editingBooking) {
      toast('Original booking unavailable. Check sync before saving.', 'error');
      return;
    }
    if (editingId && editingBooking?.clientId && editingBooking.clientId !== formData.clientId) {
      toast('This draft has a different client. Keep the original client or start a separate booking.', 'warning');
      return;
    }
    if (editingId && original !== bookingVersion(editingBooking) && original !== bookingVersion(editingBooking, true)) {
      toast('Booking changed elsewhere. Close this draft and reopen the current booking.', 'error');
      return;
    }
    if (editingId && !isDemo && (!navigator.onLine || feeds.bookings !== 'live')) {
      return toast('Reconnect before saving changes so we can check the current booking.', 'warning');
    }
    if (resumed && !editingId && !navigator.onLine) return toast('Reconnect to check this draft before saving.', 'warning');
    if (!editingId && bookings.some(b => b.sourceDraftId === draftId || b.id === 'draft-' + draftId)) {
      toast('This booking is already saved. Check Schedule.', 'error');
      return;
    }
    const { days: normalizedSchedule, total, perDay: usePerDayDiscounts } = bookingCost(sortVisitSchedule(daySchedule), formData.discount, editingBooking?.daySchedule, difference);
    const scheduleBounds = getVisitDateBounds(normalizedSchedule);
    const startDate = scheduleBounds.startDate || formData.startDate;
    const endDate = scheduleBounds.endDate || formData.endDate;
    if (!formData.clientId || !startDate || !endDate) return;
    if (!datesFit(normalizedSchedule, formData.startDate, formData.endDate)) {
      toast('Check the date range. Long stays must be split into smaller bookings.', 'warning');
      return;
    }
    if (planned && normalizedSchedule.length > 120) {
      toast('Choose up to 120 visit dates per booking.', 'warning');
      return;
    }
    const linking = Boolean(editingId && !editingBooking?.clientId && formData.clientId);
    if (linking && !isDemo && (!navigator.onLine || feeds.bookings !== 'live' || feeds.clients !== 'live' || feeds.invoices !== 'live')) {
      toast('Wait for sync before linking a client. Draft kept.', 'warning');
      return;
    }
    const finishSave = startSave();
    const attempt = beginSave();
    setSaving(true);
    try {
      const client     = clientMap.get(formData.clientId);
      const clientName = client?.name || editingBooking?.clientName || 'Unknown';
      const numDays    = normalizedSchedule.length || generateDateRange(startDate, endDate).length || 1;

      // Dominant service (most common) for backward compat
      const svcCounts = {};
      normalizedSchedule.forEach(d => { svcCounts[d.service] = (svcCounts[d.service] || 0) + 1; });
      const dominantService = Object.entries(svcCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || getDefaultService();

      const payload = {
        ...formData,
        startDate,
        endDate,
        clientName,
        days:     numDays,
        total,
        service:  dominantService,
        discount: usePerDayDiscounts ? emptyDiscount : formData.discount,
        daySchedule: normalizedSchedule.length > 0 ? normalizedSchedule : undefined,
        extraPets: normalizedSchedule.length > 0
          ? Math.round(normalizedSchedule.reduce((s, d) => s + Number(d.extraPets || 0), 0) / numDays)
          : 0,
      };

      if (planned || !hasOldTimes) {
        payload.dateOnly = true;
        delete payload.timeText;
        payload.daySchedule = normalizedSchedule.map(day => {
          const fields = { ...day };
          delete fields.time;
          return fields;
        });
      }

      if (editingId && JSON.stringify(formData.discount) === JSON.stringify(editingBooking.discount || emptyDiscount)
        && sameAsStored(editingBooking, normalizedSchedule, total, getDefaultService())) {
        for (const key of ['days', 'total', 'service', 'discount', 'daySchedule', 'extraPets', 'dateOnly']) delete payload[key];
      }

      // Offline, Firestore keeps the write on the phone and only resolves once
      // the server confirms; don't leave the form on "Saving…" until then.
      // First-time client links and resumed-draft checks run transactions, so
      // await them directly instead of wrapping in settleWrite().
      const check = !editingId && await requiresCheck();
      if (check && !navigator.onLine) return toast('Reconnect to check this draft before saving.', 'warning');
      const pendingWrite = editingId
        ? updateBooking(editingId, payload)
        : addBooking({ ...payload, sourceDraftId: draftId }, check);
      const outcome = (check || editingId)
        ? await pendingWrite.then(() => 'synced')
        : await settleWrite(pendingWrite, {
            onLateError: () => toast('A queued booking change could not sync. Check Schedule.', 'error', 8000),
          });
      const unchanged = finishSave(outcome === 'queued' ? pendingWrite : null);
      // They left the slow form. Only say how it ended, and leave the screen as it is now.
      if (!attempt.current()) return toast(outcome === 'queued' ? QUEUED_MESSAGE : `Booking for ${clientName} is saved.`, 'info');
      if (!unchanged) {
        toast(outcome === 'queued' ? QUEUED_MESSAGE : 'Booking saved. Later edits were kept in drafts.', 'info');
        return;
      }
      if (planned && !editingId) {
        setLastPlan({ startDate, draftId });
        window.scrollTo(0, 0);
      }
      // New bookings are usually Upcoming/Tentative; show them in the list.
      if (!editingId) {
        const shown = shownStatus(payload, today);
        setFilter(current => (current === 'all' || current === shown ? current : 'all'));
        setVisibleCount(PAGE_SIZE);
      }
      setModalOpen(false);
      if (outcome === 'queued') toast(QUEUED_MESSAGE, 'info');
      else if (editingId && invoices.some(i => i.bookingId === editingId) && !sameBilling(bookingMark(editingBooking), { ...editingBooking, ...payload })) {
        toast('Booking updated. Its invoice still has the old details. Tap Check on the booking.', 'warning', 7000);
      } else {
        toast(`✅ Booking ${editingId ? 'updated' : 'added'} successfully!`);
        if (!editingId) peekPal('clover');
      }
    } catch (err) {
      console.error(err);
      if (err.message === 'Booking changed') return toast('Booking changed elsewhere. Reopen the latest booking. Draft kept.', 'warning');
      const message = err.message === 'Wait for sync'
        ? 'Wait for sync before linking this client. Draft kept.'
        : err.message === 'Request changed'
          ? 'This request changed elsewhere. Close and reopen the latest booking. Draft kept.'
          : err.message === 'Client changed'
            ? 'That client changed or was removed. Pick the client again. Draft kept.'
            : err.message === 'Booking has history'
              ? 'This booking has activity. Use Add Booking for a different client. Draft kept.'
              : err.message === 'Draft already saved'
                ? 'Already saved. Check Schedule. Draft kept.'
                : 'Failed to save booking. Check your connection.';
      toast(message, 'error');
    } finally {
      attempt.end();
      if (attempt.current()) setSaving(false);
    }
  }, [beginSave, bulkTime, visitDateToAdd, formData, daySchedule, clientMap, editingId, editingBooking, difference, addBooking, updateBooking, getDefaultService, toast, startSave, draftId, bookings, saving, original, planned, hasOldTimes, resumed, requiresCheck, isDemo, feeds, today, invoices]);

  const renderStatusSelect = useCallback((booking) => {
    const statusValue = shownStatus(booking, today, billed);
    const over = shownStatus({ ...booking, status: 'active' }, today, billed) === 'done'; // done by itself: over and invoiced
    const started = shownStatus({ ...booking, status: 'pending' }, today) === 'active';
    const badgeKey = isCancelled(statusValue) ? 'cancelled' : statusValue;
    return (
      <div className="status-select-wrapper" onClick={(e) => e.stopPropagation()}>
        <select
          className={`badge b-${badgeKey} status-select`}
          value={statusValue}
          onChange={async (e) => {
            const from = statusValue;
            const to = e.target.value;
            if (!booking.clientId && ['active', 'pending', 'done'].includes(to)) {
              e.target.value = from;
              // A request from someone new: choose or add the client, as on Today.
              if (booking.status === 'tentative' && to !== 'done') setConfirmRequest(booking);
              else toast('Edit the request to select a client before confirming.', 'warning');
              return;
            }
            const label = { active: 'Active', pending: 'Upcoming', tentative: 'To confirm', done: 'Done' }[to] || 'Cancelled';
            try {
              const outcome = await settleWrite(updateBooking(booking.id, { status: to }), {
                onLateError: () => toast('A queued status change could not sync. Check Schedule.', 'error'),
              });
              if (booking.status === 'tentative' && ['active', 'pending'].includes(to))
                setConfirmed({ booking: { ...booking, clientName: liveClientName(booking) }, queued: outcome === 'queued' });
              else if (outcome === 'queued') toast(QUEUED_MESSAGE, 'info');
              else toast(`${liveClientName(booking)} is now ${label}.`);
            } catch {
              toast('Status not saved. Try again.', 'error');
            }
          }}
          aria-label="Change booking status"
        >
          {!over && <option value="active">● Active</option>}
          {!started && <option value="pending">● Upcoming</option>}
          <option value="tentative">✏️ To confirm</option>
          <option value="done">✓ Done</option>
          <option value={statusValue === 'canceled' ? 'canceled' : 'cancelled'}>Cancelled</option>
        </select>
        <ChevronDown
          size={11}
          style={{
            position: 'absolute',
            right: '7px',
            top: '50%',
            transform: 'translateY(-50%)',
            pointerEvents: 'none',
            opacity: 0.65,
          }}
        />
      </div>
    );
  }, [updateBooking, toast, liveClientName, today, billed]);

  const handleDelete = async (booking) => {
    if (deletingId) return;
    setDeletingId(booking.id);
    try {
      const outcome = await settleWrite(removeBooking(booking.id), {
        onLateError: () => toast('A queued booking deletion could not sync. Check Schedule.', 'error'),
      });
      toast(outcome === 'queued' ? QUEUED_MESSAGE : 'Booking deleted.', 'info');
    } catch {
      toast('Failed to delete. Try again.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const appendTimeText = (text) => {
    const current = formData.timeText ? formData.timeText.trim() + ', ' : '';
    changeTimeText(current + text);
  };

  const getBookingDateLabel = useCallback((booking, sortedSchedule) => {
    const schedule = sortedSchedule ?? (booking.daySchedule?.length > 0 ? sortVisitSchedule(booking.daySchedule) : []);
    if (schedule.length > 0 && hasSkippedVisitDates(schedule)) {
      const labels = schedule.slice(0, 3).map((day) => fmtDate(day.date)).join(', ');
      return schedule.length > 3 ? `${labels} +${schedule.length - 3} more` : labels;
    }
    const start = booking.startDate || booking.date;
    const end = booking.endDate || start;
    if (!start || !end) return fmtDate(start);
    return start === end ? fmtDate(start) : `${fmtDate(start)} to ${fmtDate(end)}`;
  }, []);

  const deleteNote = booking => [
    invoices.some(i => i.bookingId === booking.id) && 'Its invoice stays.',
    booking.visitChecks && Object.values(booking.visitChecks).some(v => v === true || (typeof v === 'number' && v > 0))
      && 'Its visit ticks go too.',
    'Cannot be undone.',
  ].filter(Boolean).join(' ');
  const deleteProps = booking => ({
    item: booking, onConfirm: handleDelete, note: () => deleteNote(booking),
    disabled: !!deletingId, busy: deletingId === booking.id, 'aria-label': `Delete booking for ${liveClientName(booking)}`,
  });

  // P2: memoized, newest first. Active, Upcoming and To confirm start with the soonest visit.
  const query = clientQuery.trim().toLowerCase();
  const sortedBookings = useMemo(() => {
    const rows = bookings
      .filter(b => filter === 'all'
        ? true
        : filter === 'cancelled'
          ? isCancelled(b.status)
          : shownStatus(b, today, billed) === filter);
    if (!query && MAIN_FILTERS.includes(filter)) return soonestFirst(rows, today);
    return rows
      .map(b => ({
        booking: b,
        startSort: dateSortValue(b.startDate || b.date),
        endSort: dateSortValue(b.endDate),
      }))
      .sort((a, b) => (b.startSort - a.startSort) || (b.endSort - a.endSort))
      .map(item => item.booking);
  }, [bookings, filter, query, today, billed]);
  const filteredBookings = useMemo(() => query
    ? sortedBookings.filter(b =>
        liveClientName(b).toLowerCase().includes(query) ||
        String(b.savedClientName || b.clientName || '').toLowerCase().includes(query))
    : sortedBookings, [sortedBookings, query, liveClientName]);
  const visibleBookings = useMemo(
    () => filteredBookings.slice(0, visibleCount),
    [filteredBookings, visibleCount]
  );

  const renderMetaMap = useMemo(() => {
    const map = new Map();
    for (const booking of visibleBookings) {
      const sorted = booking.daySchedule?.length > 0 ? sortVisitSchedule(booking.daySchedule) : [];
      const hasSkipped = sorted.length > 0 && hasSkippedVisitDates(sorted);
      const dateLabel = getBookingDateLabel(booking, sorted);
      const uniqueServices = sorted.length > 0
        ? [...new Set(sorted.map((day) => day.service?.split('|')[0]).filter(Boolean))]
        : null;
      const dayDiscountTotal = getDayDiscountTotal(sorted);
      const hasLegacyDiscount = hasLegacyBookingDiscount(booking.discount);
      const hasDiscount = dayDiscountTotal > 0 || hasLegacyDiscount;
      const timed = sorted.filter(day => day?.visitTimes?.length && savedTimes(day, booking).length);
      const lines = new Set(timed.map(day => timeLine(displayTimes(savedTimes(day, booking), day, booking))));
      const timeLabel = timed.length ? (timed.length === sorted.length && lines.size === 1
        ? [...lines][0] : timed.length + (timed.length === 1 ? ' date with times' : ' dates with times'))
        : typedTime(booking, 'Per-day times set');
      map.set(booking.id, {
        uniqueServices,
        dayDiscountTotal,
        hasDiscount,
        timeLabel,
        hasSkipped,
        dateLabel,
      });
    }
    return map;
  }, [visibleBookings, getBookingDateLabel]);

  // P3: live cost preview inside modal only
  const cost = useMemo(() => bookingCost(modalOpen ? daySchedule : [], formData.discount, editingBooking?.daySchedule, difference),
    [modalOpen, daySchedule, formData.discount, editingBooking, difference]);

  // One service for the whole booking, unless the sitter chose different ones per day.
  const mixedServices = daySchedule.some(day => day.service !== daySchedule[0].service);
  const mainService = daySchedule.length && !mixedServices ? daySchedule[0].service || '' : '';
  const chooseService = value => {
    if (mixedServices && value && !tapAgain('service' + value, `This changes all ${daySchedule.length} days. Choose it again to do it.`, 15000)) return;
    applyServiceToAll(value);
    if (mixedServices && value) toast(`All ${daySchedule.length} days now use ${value.split('|')[0]}.`, 'info');
  };
  // What the folded part of the form already holds.
  const extrasHeld = [
    hasOldTimes && daySchedule.some(day => day.time || savedTimes(day, typedBooking).some(Boolean)) && 'Visit times',
    daySchedule.some(day => day.extraPets > 0) && 'Extra pets',
    daySchedule.some(day => day.specialNeeds > 0) && 'Special needs',
    daySchedule.some(day => day.distance > 0) && 'Distance',
    daySchedule.some(day => day.extraVisit > 0) && 'Extra visit',
    cost.perDay && 'Discount',
  ].filter(Boolean);
  // New bookings only: one tap for pets above what the service covers. Never added by itself.
  const offerPets = !editingId && daySchedule.length > 0;
  const samePets = offerPets && daySchedule.every(day => Number(day.extraPets) === Number(daySchedule[0].extraPets)) ? Number(daySchedule[0].extraPets) || 0 : 0;
  const petsToAdd = offerPets && !daySchedule.some(day => day.extraPets > 0)
    ? Math.max(...daySchedule.map(day => petsAbove(day.service, petCount, services))) : 0;
  // The extra pets were this client's. Another client gets their own offer. A number they typed themselves stays.
  const changeClient = clientId => {
    set({ clientId });
    if (!autoPets) return;
    changeAll(day => (autoPets.includes(day.date) ? day : { ...day, extraPets: 0 }));
    setAutoPets(null);
  };
  const savedOption = value => value && !services.some(s => `${s.name}|${s.price}` === value) && (
    <option key={value} value={value}>
      {value.includes('|') ? `${value.split('|')[0]} — ₱${peso(value.split('|')[1])}` : value} (saved)
    </option>
  );
  const allDaysButton = apply => daySchedule.length > 1 && (
    <button type="button" className="btn btn-ghost use-all" onClick={apply}>Use for all days</button>
  );
  const statusSelect = (
    <select id="booking-status" aria-label="Status" value={formShown} onChange={e => set({ status: e.target.value })}>
      {!formStarted && <option value="pending">Upcoming</option>}
      <option value="tentative">To confirm</option>
      <option value="active">Active (ongoing)</option>
      <option value="done">Done</option>
      <option value={formData.status === 'canceled' ? 'canceled' : 'cancelled'}>Cancelled</option>
    </select>
  );

  return (
    <>
      <div className="ph">
        <div>
          <h1>Schedule</h1>
          <p>{view === 'workload' ? 'Tap a date. The small number is visits that day.' : monthly ? 'All bookings grouped by client.' : 'All your bookings.'}</p>
        </div>
        {view !== 'workload' && <div className="ph-actions">
          {monthly && <button className="btn btn-ghost" onClick={() => window.print()}><Printer size={16} /> Print</button>}
          {!monthly && <button className="btn btn-ghost" onClick={() => setRequest({})}>+ Request</button>}
          <button className="btn btn-lime" onClick={openAdd}>+ Add Booking</button>
          <HeadPal name="clover" on="schedule" />
        </div>}
      </div>

      {repeat && <RepeatBooking booking={repeat} client={clients.find(c => c.id === repeat.clientId)}
        close={() => setRepeat(null)} review={reviewPlan} />}
      {request && <RequestSheet {...request} close={() => setRequest(null)} onSaved={request.days ? () => setLastPlan({ startDate: request.days[0].date, draftId: 'held-' + Date.now() }) : undefined} />}
      {confirmed && <ConfirmedNote key={confirmed.booking.id} {...confirmed} bookings={bookings} close={() => setConfirmed(null)} />}
      {confirmRequest && <ConfirmRequestSheet booking={confirmRequest} close={() => setConfirmRequest(null)} />}
      <DraftBar draft={draft} resume={entry => {
        if (!entry?.formData || !Array.isArray(entry?.daySchedule)) {
          toast('This draft is incomplete. Discard it and reopen the booking.', 'error');
          return;
        }
        if (entry.editingId && !bookings.some(b => b.id === entry.editingId)) {
          toast('Original booking unavailable. Check sync before editing.', 'error');
          return;
        }
        setPlanned(!!entry.planned);
        setOriginal(entry.original);
        setEditingId(entry.editingId);
        setFormData(entry.formData);
        const days = entry.daySchedule.map(normalizeDay);
        setDaySchedule(days);
        setMoving(entry.movedFrom ? { before: entry.movedFrom, result: days } : null);
        setNewPrice(!!entry.newPrice);
        setAutoPets(entry.autoPets || null);
        setVisitDateToAdd(entry.visitDateToAdd || '');
        setBulkTime(entry.bulkTime || '');
        setSkipped(entry.skipped || {}); // not in a draft from before Phase 28
        if (entry.bulkTime) setShowDays(true);
        setModalOpen(true);
      }} />
      <div className="schedule-views" role="group" aria-label="Schedule view">
        <button aria-pressed={view === 'bookings'} onClick={() => setView('bookings')}>Bookings</button>
        <button aria-pressed={view === 'workload'} onClick={() => setView('workload')}>Calendar</button>
        <button aria-pressed={monthly} onClick={() => setView('monthly')}>Monthly list</button>
      </div>

      {view === 'workload' ? (
        <Workload key={lastPlan?.draftId} initialDate={lastPlan?.startDate || today} bookings={bookings} clients={clients} services={services} today={today}
          limit={limit} changeLimit={changeLimit} synced={synced} onReview={reviewPlan}
          onHold={(days, clientId) => setRequest({ days, clientId })} />
      ) : monthly ? <MonthlyList bookings={bookings} clients={clients} /> : (
      <>
      <div className="filter-bar">
        {STATUS_FILTERS.filter(f => !mobile || allFilters || f === filter || MAIN_FILTERS.includes(f)).map(f => (
          <button
            key={f}
            className={`fchip ${filter === f ? 'active' : ''} ${f === 'cancelled' && filter !== f ? 'b-cancelled' : ''}`.trim()}
            onClick={() => { setFilter(f); beforeSearch.current = null; setVisibleCount(PAGE_SIZE); }}
          >
            {STATUS_LABELS[f]}
          </button>
        ))}
        {mobile && <button className="fchip fchip-more" aria-expanded={allFilters} onClick={() => setAllFilters(v => !v)}>
          {allFilters ? 'Less' : 'Done & more'} {allFilters ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>}
      </div>

      <div className="client-search">
        <input type="search" aria-label="Find bookings by client" placeholder="Find bookings by client"
          value={clientQuery} onChange={event => findClient(event.target.value)} />
      </div>
      {mobile ? (
      <div className="schedule-mobile-list">
        {filteredBookings.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--gray)', marginBottom: 0 }}>
            {query || filter === 'all' ? 'No bookings found' : `No ${STATUS_LABELS[filter].toLowerCase()} bookings`}
          </div>
        ) : visibleBookings.map((b) => {
            const { uniqueServices, dayDiscountTotal, hasDiscount, timeLabel, hasSkipped, dateLabel } = renderMetaMap.get(b.id);
            const displayName = liveClientName(b);

            return (
              <div
                key={b.id}
                className={`card schedule-mobile-card ${b.status === 'tentative' ? 'schedule-card-tentative' : ''}`}
                style={{ marginBottom: '12px', borderTop: b.status === 'tentative' ? '4px solid #d6bf5f' : '4px solid var(--lime)' }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <div style={{ flex: '1 1 8.5em', minWidth: 0, overflowWrap: 'anywhere' }}>
                    <div style={{ fontWeight: 800, fontSize: '16px', lineHeight: 1.2 }}>{displayName}</div>
                    <div style={{ fontSize: '12px', color: 'var(--gray)', marginTop: '4px' }}>
                      {uniqueServices ? uniqueServices.join(' + ') : getServiceLabel(b)}
                    </div>
                  </div>
                  {renderStatusSelect(b)}
                </div>

                <div className="schedule-card-summary booking-facts">
                  <div>{(b.endDate || b.startDate || b.date) === (b.startDate || b.date) ? fmtDate(b.startDate || b.date)
                    : `${fmtDate(b.startDate || b.date)} to ${fmtDate(b.endDate)}`}</div>
                  {hasSkipped && <small>Only {dateLabel}</small>}
                  <div className="booking-total">
                    <span>{bookingDays(b)} {bookingDays(b) === 1 ? 'day' : 'days'}{timeLabel && ' · ' + timeLabel}</span>
                    <strong>₱{peso(b.total)}</strong>
                  </div>
                  {hasDiscount && <small>Discount {dayDiscountTotal > 0 || !String(b.discount.mode).includes('percent')
                    ? '₱' + peso(dayDiscountTotal > 0 ? dayDiscountTotal : b.discount.value) : b.discount.value + '%'}{dayDiscountTotal <= 0 && isPerDay(b.discount) && ' per day'}</small>}
                </div>

                {oldInvoiceNote(b)}
                <div className="schedule-card-actions booking-actions">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setViewBookingId(b.id)}>
                    <Eye size={13} /> View
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(b)}>
                    <Pencil size={13} /> Edit
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" aria-expanded={moreId === b.id}
                    onClick={() => setMoreId(moreId === b.id ? null : b.id)}>{moreId === b.id ? 'Less' : 'Repeat & more'}</button>
                </div>
                {moreId === b.id && <div className="schedule-card-actions" data-reveal ref={reveal}>
                    {b.clientId && ['active', 'pending'].includes(b.status) && <CopyButton className="btn btn-sm btn-ghost card-message"
                      text={confirmationMessage({ ...b, clientName: displayName })}>Copy confirmation message</CopyButton>}
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRepeat(b)}>Repeat</button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => cloneBooking(b)}>
                      <Copy size={13} /> Copy
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      title="Export to Google / Apple Calendar"
                      onClick={() => downloadICS(b, clientMap.get(b.clientId))}
                    >
                      <CalendarPlus size={13} /> Add to calendar
                    </button>
                    <TapAgainButton {...deleteProps(b)} className="btn btn-sm btn-danger">
                      <Trash2 size={13} /> Delete
                    </TapAgainButton>
                </div>}
              </div>
            );
          })}
      </div>

      ) : (
      <div className="schedule-desktop-table card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Client</th>
                <th>Service(s)</th>
                <th>Dates</th>
                <th>Time</th>
                <th>Days</th>
                <th>Total</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBookings.length === 0
                ? <tr className="empty-row"><td colSpan="8">No bookings found</td></tr>
                : visibleBookings.map(b => {
                    const { uniqueServices, dayDiscountTotal, hasDiscount, timeLabel, hasSkipped, dateLabel } = renderMetaMap.get(b.id);
                    const matchedClient = clientMap.get(b.clientId);
                    const displayName = liveClientName(b);

                    return (
                      <tr key={b.id} className={b.status === 'tentative' ? 'schedule-row-tentative' : undefined}>
                        <td style={{ fontWeight: 'bold' }}>{displayName}</td>
                        <td>
                          {uniqueServices
                            ? <>
                                <span style={{ fontWeight: 700, fontSize: '12px' }}>
                                  {uniqueServices.join(' + ')}
                                </span>
                                {uniqueServices.length > 1 && (
                                  <span style={{ display: 'block', fontSize: '11px', color: 'var(--gray)', marginTop: '2px' }}>
                                    {uniqueServices.map(svc => {
                                      const count = b.daySchedule.filter(d => d.service?.split('|')[0] === svc).length;
                                      return `${svc}×${count}d`;
                                    }).join(', ')}
                                  </span>
                                )}
                              </>
                            : <>
                                {b.service?.split('|')[0]}
                                {b.extraPets > 0 && (
                                  <span style={{ display: 'block', color: 'var(--gray)', fontSize: '11px' }}>
                                    +{b.extraPets} extra pet{b.extraPets !== 1 ? 's' : ''}
                                  </span>
                                )}
                              </>
                          }
                          {hasDiscount && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '3px', background: '#fff0c0', color: '#7a5200', borderRadius: '20px', padding: '2px 8px', fontSize: '11px', fontWeight: 700 }}>
                              <Tag size={9} />
                              {dayDiscountTotal > 0
                                ? `₱${peso(dayDiscountTotal)} spread across days`
                                : `${String(b.discount.mode).includes('percent') ? `${b.discount.value}%` : `₱${peso(b.discount.value)}`} off${isPerDay(b.discount) ? ' per day' : ''}`
                              }
                              {dayDiscountTotal <= 0 && b.discount.label ? ` · ${b.discount.label}` : ''}
                            </span>
                          )}
                        </td>
                        <td style={{ fontSize: '12px', lineHeight: 1.5 }}>
                          {hasSkipped && (
                            <>
                              <span style={{ color: 'var(--gray)', fontSize: '11px', fontWeight: 600 }}>
                                Selected: {dateLabel}
                              </span>
                              <br />
                            </>
                          )}
                          <span style={{ fontWeight: 600 }}>{fmtDate(b.startDate || b.date)}</span>
                          {b.endDate && b.endDate !== (b.startDate || b.date) && <>
                            <br /><span style={{ color: 'var(--gray)' }}>to</span><br />
                            <span style={{ fontWeight: 600 }}>{fmtDate(b.endDate)}</span>
                          </>}
                        </td>
                        <td>
                          {!timeLabel ? '—' : <span className="time-flex">
                            <Clock size={12} style={{ marginRight: '4px', marginBottom: '-2px' }} />
                            {timeLabel}
                          </span>}
                        </td>
                        <td>{bookingDays(b)}</td>
                        <td style={{ fontWeight: 'bold' }}>
                          ₱{peso(b.total)}
                          {hasDiscount && <div style={{ fontSize: '11px', color: 'var(--green-text)', fontWeight: 600 }}>discounted</div>}
                        </td>
                        <td>
                          {renderStatusSelect(b)}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            <button className="btn btn-xs btn-ghost" onClick={() => setViewBookingId(b.id)}>
                              <Eye size={11} /> View
                            </button>
                            <button className="btn btn-xs btn-ghost" onClick={() => openEdit(b)}>
                              <Pencil size={11} /> Edit
                            </button>
                            <button className="btn btn-xs btn-ghost" onClick={() => setRepeat(b)}>Repeat</button>
                            <button className="btn btn-xs btn-ghost" onClick={() => cloneBooking(b)}>
                              <Copy size={11} /> Copy
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadICS(b, matchedClient)}
                              className="btn btn-xs btn-ghost"
                              title="Export to Calendar"
                            >
                              <CalendarPlus size={11} /> Calendar
                            </button>
                            <TapAgainButton {...deleteProps(b)} className="btn btn-xs btn-danger">
                              <Trash2 size={11} />
                            </TapAgainButton>
                          </div>
                        </td>
                      </tr>
                    );
                  })
              }
            </tbody>
          </table>
        </div>
      </div>
      )}
      {visibleCount < filteredBookings.length && (
        <button className="btn btn-ghost" style={{ width: '100%', minHeight: 48 }}
          onClick={() => setVisibleCount(count => count + PAGE_SIZE)}>
          Show more bookings ({visibleCount} of {filteredBookings.length})
        </button>
      )}
      </>
      )}

      {/* ── ADD / EDIT MODAL ── */}
      {modalOpen && (
        <div className="overlay open">
          <div className="modal" style={{ maxWidth: '680px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', flexShrink: 0 }}>
              <div className="modal-title" style={{ margin: 0 }}>
                {editingId ? 'Edit Booking' : planned ? 'Review booking' : 'Add Booking'}
                {draft.status && <small className="inline-draft">{draft.status}</small>}
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={saving && !slowSave.slow}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray)', padding: '6px' }}
                aria-label="Close"
              >
                <X size={22} />
              </button>
            </div>

            {slowSave.slow && <div className="save-warning" role="status">
              Still saving. You can wait, or check Schedule later.
              <button type="button" className="btn btn-ghost" onClick={closeModal}>Close anyway</button>
            </div>}
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="modal-content-scroller" style={{ flex: 1, overflowY: 'auto', paddingRight: '4px' }}>
              <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
              {/* First what every booking needs: client, dates, service */}
              <div className="fg">
                <label htmlFor="booking-client">Client *</label>
                <select id="booking-client" required disabled={!!editingBooking?.clientId && editingBooking.clientId === formData.clientId} value={formData.clientId} onChange={e => changeClient(e.target.value)}>
                  <option value="">— Select client —</option>
                  {formData.clientId && !clientMap.has(formData.clientId) && (
                    <option value={formData.clientId}>
                      {editingBooking?.clientName || 'Deleted client'} (removed)
                    </option>
                  )}
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {editingBooking?.clientId && editingBooking.clientId !== formData.clientId &&
                  <small role="alert">This draft changed clients. Select {editingBooking.clientName || 'the original client'} to save here.</small>}
                {editingBooking?.clientId && <small>For someone else, use Add Booking.</small>}
                {editingId && !formData.clientId && editingBooking?.clientName &&
                  <small>Request from {editingBooking.clientName}. Choose or add the client first.</small>}
              </div>

              {/* A repeated booking starts from its new dates, including gaps. A saved one can be moved or made longer. */}
              {planned && !editingId ? (
                <div className="wl-plan">
                  <strong>{daySchedule.length} selected {daySchedule.length === 1 ? 'date' : 'dates'}</strong>
                  <small>Saved as one booking. Change single days below.</small>
                </div>
              ) : (
              <div className="booking-dates">
                <div className="fg">
                  <label htmlFor="booking-start">Start Date *</label>
                  <input id="booking-start"
                    required type="date" value={formData.startDate}
                    onChange={e => handleStartDateChange(e.target.value)}
                  />
                </div>
                <div className="fg">
                  <label htmlFor="booking-end">End Date *</label>
                  <input id="booking-end"
                    required type="date" value={formData.endDate} min={formData.startDate || undefined}
                    onChange={e => handleEndDateChange(e.target.value)}
                  />
                </div>
              </div>

              )}
              <div className="fg">
                <label htmlFor="booking-service">Service{daySchedule.length > 1 ? ' (all days)' : ''}</label>
                <select id="booking-service" value={mainService} disabled={!daySchedule.length}
                  onChange={e => chooseService(e.target.value)}>
                  {!mainService && <option value="">{!daySchedule.length ? 'Choose the dates first'
                    : mixedServices ? 'Different for each day' : 'Choose a service'}</option>}
                  {savedOption(mainService)}
                  {services.map(s => (
                    <option key={s.id} value={`${s.name}|${s.price}`}>{s.name} — ₱{peso(s.price)}</option>
                  ))}
                </select>
              </div>

              {(petsToAdd > 0 || samePets > 0) && <div className="pets-offer">
                {samePets > 0 ? <>
                  <span>{samePets} extra {samePets === 1 ? 'pet' : 'pets'} · ₱{peso(samePets * EXTRA_PET_RATE)} per day</span>
                  <button type="button" className="btn btn-ghost" onClick={() => { changeAll(day => ({ ...day, extraPets: 0 })); setAutoPets(null); }}>Remove</button>
                </> : <button type="button" className="btn btn-ghost" onClick={() => { changeAll(day => ({ ...day, extraPets: petsAbove(day.service, petCount, services) })); setAutoPets([]); }}>
                  + Add {petsToAdd} extra {petsToAdd === 1 ? 'pet' : 'pets'} · ₱{peso(petsToAdd * EXTRA_PET_RATE)} per day
                </button>}
              </div>}

              {daySchedule.length > 0 && <div className="days-box">
                <BookingDays days={daySchedule} start={formData.startDate} end={formData.endDate} skipped={skipped}
                  services={services} savedOption={savedOption} booking={editingBooking} today={today} textTimes={hasOldTimes}
                  setService={setDayService} skip={skipDays} setDates={dates => visitOn(dates)} changeDay={changeDay}
                  applyTimes={applyVisitTimesToAll} />
                <Fold className="add-day" title="+ Add another date" startOpen={!!visitDateToAdd}>
                  <div className="add-date">
                    <input id="visit-date-to-add" aria-label="Another date" className="day-input" type="date" value={visitDateToAdd}
                      onChange={e => setVisitDateToAdd(e.target.value)} />
                    <button type="button" className="btn btn-ghost" disabled={!visitDateToAdd} onClick={handleAddVisitDate}>
                      <CalendarPlus size={14} /> Add Date
                    </button>
                  </div>
                </Fold>
              </div>}

              {warnings.length > 0 && (
                <div className="wl-alert" role="status">
                  <strong>Review before saving · Daily limit {limit}</strong>
                  <CapacityHelp {...{bookings,today,warnings,synced,limit,editingId}} days={daySchedule} clientId={formData.clientId} />
                </div>
              )}

              {hasLegacyBookingDiscount(formData.discount) && (
                <div
                  role="status"
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap',
                    background: '#fff8dc', border: '1px solid #e6d080', color: '#6b4e00',
                    borderRadius: '10px', padding: '8px 12px', marginBottom: '12px', fontSize: '12px',
                  }}
                >
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    <strong>Discount on the whole booking:</strong>{' '}
                    {String(formData.discount.mode).includes('percent')
                      ? `${formData.discount.value}%`
                      : `₱${peso(formData.discount.value)}`}
                    {formData.discount.mode === 'rate_flat' ? '/day' : ' off'}
                    {formData.discount.label ? ` · ${formData.discount.label}` : ''}
                    {cost.perDay ? ' (not used: single days have their own discount)' : ''}
                  </span>
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost"
                    onClick={() => set({ discount: { ...emptyDiscount } })}
                  >
                    Remove discount
                  </button>
                </div>
              )}

              {!planned && hasOldTimes && <>
{/* Visit Time */}
              <div className="fg" style={{ background: '#f8f8f8', padding: '14px', borderRadius: '10px', border: '1px solid #eee' }}>
                <label htmlFor="booking-time">Visit time</label>
                <input id="booking-time"
                  type="text" value={formData.timeText}
                  onChange={e => changeTimeText(e.target.value)}
                  placeholder="e.g. 8:00 AM, Flexible Morning"
                  style={{ fontSize: '16px' }}
                />
                <Fold className="day-discounts" title="Quick times">
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {['Morning', 'Afternoon', 'Evening', '7:00 AM', '8:00 AM', '9:00 AM', '5:00 PM', '6:00 PM', 'Flexible', '2x a day'].map(chip => (
                    <button
                      key={chip} type="button" className="btn btn-xs btn-ghost"
                      onClick={() => appendTimeText(chip)}
                      style={{ fontSize: '11px', borderRadius: '20px', backgroundColor: '#fff' }}
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                </Fold>
              </div>

              </>}
              {/* Notes */}
              <div className="fg">
                <label htmlFor="booking-notes">Notes</label>
                <textarea id="booking-notes" rows={2}
                  value={formData.notes}
                  onChange={e => set({ notes: e.target.value })}
                  placeholder="Feeding schedule, locked gates, medicine, etc."
                />
              </div>

              {/* ── PER-DAY SCHEDULE ── */}
              {daySchedule.length > 0 && (
                <div className="form-fold">
                  <button type="button" className="fold-head" aria-expanded={showDays} onClick={() => setShowDays(v => !v)}>
                    <span>{hasOldTimes ? 'Times, extra pets, charges & discounts' : 'Extra pets, charges & discounts'}
                      <small>{extrasHeld.length ? extrasHeld.join(' · ') : 'Optional'}</small>
                    </span>
                    {showDays ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {showDays && (
                    <div>
                      {!planned && hasOldTimes && (daySchedule.length > 1 || bulkTime) && <>
{/* Apply-to-all: Time */}
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '10px', background: '#f4f4f0', padding: '8px 10px', borderRadius: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '11px', fontWeight: 700, color: '#555', whiteSpace: 'nowrap' }}>Time — all days:</span>
                        <input
                          type="text"
                          placeholder="e.g. 9:00 PM or 7AM & 8PM"
                          aria-label="Time for all days"
                          value={bulkTime}
                          onChange={e => setBulkTime(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              applyTimeToAll(bulkTime);
                            }
                          }}
                          style={{ flex: '1 1 120px', minWidth: 0, maxWidth: '100%', padding: '6px 8px', fontSize: '13px', borderRadius: '8px', border: '1px solid #ddd', fontFamily: 'var(--font-body)' }}
                        />
                        <button className="btn btn-sm btn-dark" type="button" disabled={!bulkTime.trim()} onClick={() => applyTimeToAll(bulkTime)}>Apply</button>
                        {['7AM','8AM','9AM','5PM','6PM','7PM','9PM','2x/day'].map(chip => (
                          <button
                            key={chip} type="button"
                            onClick={() => applyTimeToAll(chip)}
                            style={{ padding: '4px 9px', fontSize: '11px', borderRadius: '20px', border: '1px solid #ccc', background: '#fff', cursor: 'pointer', whiteSpace: 'nowrap', touchAction: 'manipulation', fontFamily: 'var(--font-body)', fontWeight: 600 }}
                          >
                            {chip}
                          </button>
                        ))}
                      </div>

                      </>}
{/* Day rows */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {daySchedule.map((day, idx) => (
                          <DayBox key={day.date} day={cost.days[idx]} single={daySchedule.length === 1}
                            times={day.time || timeLine(displayTimes(savedTimes(day, typedBooking), day, typedBooking))}>
                            {!planned && hasOldTimes && <>
{/* Per-day time input */}
                            <div style={{ display: 'flex', gap: '4px', marginBottom: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                              <input
                                type="text"
                                value={day.time || ''}
                                onChange={e => updateDay(idx, 'time', e.target.value)}
                                placeholder="Visit time (e.g. 9:00 PM)"
                                style={{ flex: '1 1 130px', minWidth: 0, maxWidth: '100%', padding: '5px 8px', fontSize: '13px', borderRadius: '8px', border: '1px solid #ddd', fontFamily: 'var(--font-body)', color: '#222' }}
                              />
                              {['7AM','8AM','9AM','5PM','6PM','7PM','9PM'].map(chip => (
                                <button
                                  key={chip} type="button"
                                  onClick={() => updateDay(idx, 'time', day.time ? `${day.time} & ${chip}` : chip)}
                                  style={{ padding: '4px 7px', fontSize: '11px', borderRadius: '16px', border: '1px solid #ddd', background: day.time?.includes(chip) ? 'var(--lime)' : '#fff', cursor: 'pointer', whiteSpace: 'nowrap', touchAction: 'manipulation', fontFamily: 'var(--font-body)', fontWeight: 600, lineHeight: 1.2 }}
                                >
                                  {chip}
                                </button>
                              ))}
                              {day.time && (
                                <button
                                  type="button"
                                  className="chip-x"
                                  onClick={() => updateDay(idx, 'time', '')}
                                  style={{ padding: '2px 7px', fontSize: '11px', borderRadius: '16px', border: '1px solid #f5cece', background: '#fff0f0', color: 'var(--red-text)', cursor: 'pointer', touchAction: 'manipulation', fontFamily: 'var(--font-body)', fontWeight: 600 }}
                                >
                                  ✕
                                </button>
                              )}
                            </div>

                            </>}
{/* Charge row (M1: compact grid) */}
                            <div className="day-charge-grid">
                              <div className="day-charge-field">
                                <label htmlFor={day.date + '-extraPets'}>Extra pets</label>
                                <NumericInput
                                  id={day.date + '-extraPets'}
                                  value={day.extraPets}
                                  min={0}
                                  fallbackValue="0"
                                  onValueChange={(raw) => {
                                    updateDay(idx, 'extraPets', Math.max(0, Number.parseInt(raw || '0', 10) || 0));
                                    setAutoPets(typed => typed && [...typed, day.date]);
                                  }}
                                  className="day-input"
                                />
                                {day.extraPets > 0 && allDaysButton(() => { applyChargeToAll('extraPets', day.extraPets); setAutoPets(null); })}
                              </div>
                              <div className="day-charge-field">
                                <label htmlFor={day.date + '-specialNeeds'}>Special needs ₱</label>
                                <NumericInput
                                  id={day.date + '-specialNeeds'}
                                  allowDecimal
                                  value={day.specialNeeds}
                                  min={0}
                                  fallbackValue="0"
                                  onValueChange={(raw) => updateDay(idx, 'specialNeeds', Math.round(Math.max(0, Number.parseFloat(raw) || 0) * 100) / 100)}
                                  className="day-input"
                                />
                                {day.specialNeeds > 0 && allDaysButton(() => applyChargeToAll('specialNeeds', day.specialNeeds))}
                              </div>
                              <div className="day-charge-field">
                                <label htmlFor={day.date + '-distance'}>Distance ₱</label>
                                <NumericInput
                                  id={day.date + '-distance'}
                                  allowDecimal
                                  value={day.distance}
                                  min={0}
                                  fallbackValue="0"
                                  onValueChange={(raw) => updateDay(idx, 'distance', Math.round(Math.max(0, Number.parseFloat(raw) || 0) * 100) / 100)}
                                  className="day-input"
                                />
                                {day.distance > 0 && allDaysButton(() => applyChargeToAll('distance', day.distance))}
                              </div>
                              <div className="day-charge-field">
                                <label htmlFor={day.date + '-extraVisit'}>Extra visit ₱</label>
                                <NumericInput
                                  id={day.date + '-extraVisit'}
                                  allowDecimal
                                  value={day.extraVisit}
                                  min={0}
                                  fallbackValue="0"
                                  onValueChange={(raw) => updateDay(idx, 'extraVisit', Math.round(Math.max(0, Number.parseFloat(raw) || 0) * 100) / 100)}
                                  className="day-input"
                                />
                                {day.extraVisit > 0 && allDaysButton(() => applyChargeToAll('extraVisit', day.extraVisit))}
                              </div>
                            </div>

                            {/* Special needs note */}
                            {day.specialNeeds > 0 && (
                              <div className="day-note">
                                <input
                                  type="text" className="day-input" value={day.specialNeedsNote || ''}
                                  onChange={e => updateDay(idx, 'specialNeedsNote', e.target.value)}
                                  placeholder="Special needs note (e.g. Spay wound care)"
                                />
                                {day.specialNeedsNote?.trim().length > 0
                                  && allDaysButton(() => applyChargeToAll('specialNeedsNote', day.specialNeedsNote))}
                              </div>
                            )}

                            {/* ── Per-component discounts ── */}
                            {(() => {
                              const disc = day.discounts || {};
                              const kept = type => savedUnusedDiscount(day, type, editingBooking?.daySchedule);
                              const rows = [
                                { type: 'service', label: 'Service', show: true },
                                { type: 'extraPets', label: Number(day.extraPets) > 0 ? `+${day.extraPets} Pets` : 'Extra pets', show: Number(day.extraPets) > 0 },
                                { type: 'specialNeeds', label: 'Special Needs', show: Number(day.specialNeeds) > 0 },
                                { type: 'distance', label: 'Distance', show: Number(day.distance) > 0 },
                                { type: 'extraVisit', label: 'Extra Visit', show: Number(day.extraVisit) > 0 },
                              ].filter(r => r.show || kept(r.type));
                              const hasLegacyDayDisc = !day.discounts && Number(day.dayDiscount) > 0;
                              const anyDisc = hasLegacyDayDisc || rows.some(r => Number(disc[r.type]?.amount || 0) > 0);
                              return (
                                <Fold startOpen={anyDisc || rows.some(r => disc[r.type]?.label)} className="day-discounts"
                                  title={'Discount' + (anyDisc ? ' · ₱' + peso(calcDayDiscount(cost.days[idx])) : ' (optional)')}>
                                  {hasLegacyDayDisc && (
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap', background: '#fff8dc', border: '1px solid #e6d080', color: '#6b4e00', borderRadius: '7px', padding: '5px 8px', marginBottom: '6px', fontSize: '11px' }}>
                                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                                        Discount on this day: ₱{peso(day.dayDiscount)}{day.dayDiscountNote ? ` (${day.dayDiscountNote})` : ''}
                                      </span>
                                      <button
                                        type="button"
                                        className="btn btn-ghost use-all"
                                        onClick={() => setDaySchedule(prev => prev.map((item, i) => i === idx
                                          ? { ...item, dayDiscount: 0, dayDiscountNote: '', discounts: emptyDiscounts() }
                                          : item))}
                                      >
                                        Clear
                                      </button>
                                    </div>
                                  )}
                                  {rows.map(({ type, label }) => {
                                    const d = disc[type] || { amount: 0, label: '' };
                                    return (
                                      <div key={type} className="discount-line">
                                        <span>{label} ₱</span>
                                        <NumericInput
                                          allowDecimal
                                          aria-label={label + ' discount'}
                                          value={d.amount || 0}
                                          min={0}
                                          fallbackValue="0"
                                          onValueChange={(raw) => updateDayDiscount(idx, type, 'amount', Math.round(Math.max(0, Number.parseFloat(raw) || 0) * 100) / 100)}
                                          className="day-input"
                                        />
                                        <input
                                          type="text"
                                          className="day-input"
                                          aria-label={label + ' discount reason'}
                                          value={d.label || ''}
                                          onChange={e => updateDayDiscount(idx, type, 'label', e.target.value)}
                                          placeholder="Reason"
                                        />
                                        {(Number(d.amount) > 0 || d.label)
                                          && allDaysButton(() => applyDiscountToAll(type, Number(d.amount) || 0, d.label || ''))}
                                      </div>
                                    );
                                  })}
                                </Fold>
                              );
                            })()}
                          </DayBox>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* A new booking is Upcoming unless the sitter changes it here. */}
              {editingId ? <div className="fg"><label htmlFor="booking-status">Status</label>{statusSelect}</div> : (
                <Fold startOpen={!['pending', 'active'].includes(formShown)}
                  title={<span>Status<small>{STATUS_LABELS[isCancelled(formShown) ? 'cancelled' : formShown]}</small></span>}>
                  <div className="fg">{statusSelect}</div>
                </Fold>
              )}

              {/* ── LIVE COST PREVIEW (P3: inside modal, only when open) ── */}
              {daySchedule.length > 0 && (
                <div className="booking-cost">
                  {cost.saved > 0 && <>
                    <div><span>Before discount</span><s>₱{peso(cost.gross)}</s></div>
                    <div className="cost-off"><span>Discount</span><span>−₱{peso(cost.saved)}</span></div>
                  </>}
                  {cost.kept !== 0 && <div className="cost-kept">
                    <span>Kept from the saved price{difference && !difference.services &&
                      <button type="button" onClick={() => setNewPrice(true)}>Use ₱{peso(cost.total - cost.kept)} instead</button>}</span>
                    <span>{cost.kept < 0 ? '−' : '+'}₱{peso(Math.abs(cost.kept))}</span>
                  </div>}
                  <div className="cost-total">
                    <span>Total <small>{daySchedule.length} {daySchedule.length === 1 ? 'day' : 'days'}</small></span>
                    <span>₱{peso(cost.total)}</span>
                  </div>
                  {daySchedule.length > 1 && <Fold className="cost-days" title="Price for each day">
                    {cost.days.map(day => (
                      <div key={day.date}>
                        <span>{fmtDayLabel(day.date)} · {[day.service?.split('|')[0] || 'No service', ...dayExtras(day)].join(' · ')}</span>
                        <span>₱{peso(calcDayTotal(day))}</span>
                      </div>
                    ))}
                  </Fold>}
                </div>
              )}

              {/* M3: sticky footer actions so Save is always visible */}
              </fieldset>
              </div>
              {warnings.length > 0 && <p className="save-warning">
                {fmtDate(warnings[0].date)} · {warnings[0].reasons.join(', ')}{warnings.length > 1 && ` · ${warnings.length - 1} more above`}
              </p>}
              <div className="modal-actions modal-action-footer booking-save">
                <button type="button" className="btn btn-ghost" onClick={closeModal} disabled={saving && !slowSave.slow}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-lime" disabled={saving}>
                  {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Add Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {finishing && <FinishSheet booking={finishing} today={today} go={go} close={() => setFinishing(null)} />}
      {/* ── VISIT QUICK-VIEW MODAL ── */}
      <ViewBookingModal
        viewBooking={viewBooking}
        onInvoice={viewBooking && go && synced && (isDemo || feedsCurrent(feeds,['invoices'])) &&
          viewBooking.status !== 'tentative' && !isCancelled(viewBooking.status) &&
          !invoices.some(i=>i.bookingId===viewBooking.id)
          ? b=>go('invoices',{bookingId:b.id}) : undefined}
        setViewBooking={() => setViewBookingId(null)}
        clients={clients}
        onSeeInvoice={viewBooking && go && !oldInvoices.has(viewBooking.id) && invoices.some(i => i.bookingId === viewBooking.id)
          ? b => go('records', { invoiceId: invoices.find(i => i.bookingId === b.id).id }) : undefined}
        note={viewBooking && oldInvoiceNote(viewBooking)}
        onEdit={(b) => { setViewBookingId(null); openEdit(b); }}
        onRepeat={(b) => { setViewBookingId(null); setRepeat(b); }}
        onDone={go ? b => { setViewBookingId(null); setFinishing(b); } : undefined}
      />
    </>
  );
}

