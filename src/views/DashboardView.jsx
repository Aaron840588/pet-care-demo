import { dateLabel, dueReminders, sortReminders } from '../utils/datedReminders';
import { petReminders } from '../utils/petReminders';
import DayStory from '../features/glance/DayStory';
import DraftHub from '../components/DraftHub';
import PetPals from '../components/PetPals';
import { peekPal } from '../components/PalPeek';
import DayReview from '../components/DayReview';
import MissedVisits from '../components/MissedVisits';
import { offsetDate } from '../utils/visitPlanning';
import { agenda, clientPets } from '../utils/dailyReview';
import { useToday } from '../utils/useToday';
import QuickReminder from '../components/QuickReminder';
import BackupPrompt from '../components/BackupPrompt';
import { feedsCurrent } from '../utils/liveReads';
import { useBilled, useNotInvoiced } from '../utils/useNotInvoiced';
import PaymentInbox from '../components/PaymentInbox';
import { bookingHasVisitOnDate } from '../utils/scheduleLogic';
import { visitDate, visitDay } from '../utils/visitDays';
import { savedTimes } from '../utils/visitTimes';
import { petMeds } from '../utils/phone';
import React, { useEffect, useCallback, useRef, useState, useMemo } from 'react';
import { useData } from '../store/DataContext';
import { useToast } from '../components/Toast';
import { KeyRound, ReceiptText, CalendarCheck2, Users, TrendingUp, Check, Trash2, ChevronLeft, ChevronRight, X, CheckCircle2 } from 'lucide-react';
import { fmtDate, getDateParts } from '../utils/dates';
import PaymentModal from '../components/PaymentModal';
import GlancePanel from '../features/glance/GlancePanel';
import WhatsNew from '../components/WhatsNew';
import { peso } from '../utils/peso';
import { MessageSheet, NoteEditor } from '../components/VisitTools';
import ConfirmedNote from '../components/ConfirmedNote';
import VisitChecklist from '../components/VisitChecklist';
import { dailyVisits } from '../utils/visitProgress';
import { v4 as uuid } from 'uuid';
import { getUnpaidInvoices, getUnpaidInvoiceTotal } from '../utils/dashboardLogic';
import TapAgainButton from '../components/TapAgainButton';
import { useTapAgain } from '../utils/useTapAgain';
import { ConfirmRequestSheet } from '../features/schedule/QuickRequest';
import { settleWrite, QUEUED_MESSAGE } from '../utils/offlineWrite';

const getServiceLabel = (b) => {
  if (b.daySchedule?.length > 0) {
    const svcs = [...new Set(b.daySchedule.map(d => d.service?.split('|')[0]).filter(Boolean))];
    return svcs.length === 1 ? svcs[0] : 'Multiple services';
  }
  return b.service?.split('|')[0] || '—';
};

const fmtMoney = (v) => `₱${peso(v)}`;

// ─── Mini Calendar ─────────────────────────────────────────────────────────────
function MiniCalendar({ bookings }) {
  const today = new Date();
  const [viewYear, setViewYear]   = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0-indexed

  const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  // All dates in the current view month that have bookings
  const bookedDates = useMemo(() => {
    const set = new Set();
    const daysInViewMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
    const monthStart = `${monthPrefix}-01`;
    const monthEnd = `${monthPrefix}-${String(daysInViewMonth).padStart(2, '0')}`;
    for (const booking of bookings) {
      if (['done', 'cancelled', 'canceled'].includes(booking.status)) continue;
      if (set.size === daysInViewMonth) break;
      if (Array.isArray(booking.daySchedule) && booking.daySchedule.length > 0) {
        for (const entry of booking.daySchedule) {
          const date = visitDate(entry?.date);
          if (!date || date < monthStart || date > monthEnd) continue;
          const day = Number(date.slice(-2));
          if (!set.has(day)) set.add(day);
        }
        continue;
      }
      const start = visitDate(booking.startDate || booking.date);
      const end = visitDate(booking.endDate) || start;
      if (!start || start > monthEnd || end < monthStart) continue;
      const firstDayNum = start > monthStart ? Number(start.slice(-2)) : 1;
      const lastDayNum = end < monthEnd ? Number(end.slice(-2)) : daysInViewMonth;
      for (let day = firstDayNum; day <= lastDayNum; day += 1) {
        if (!set.has(day)) set.add(day);
      }
    }
    return set;
  }, [bookings, viewYear, viewMonth]);

  const firstDay = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const todayInView = today.getFullYear() === viewYear && today.getMonth() === viewMonth
    ? today.getDate() : null;

  const prevMonth = () => {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11); }
    else setViewMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0); }
    else setViewMonth(m => m + 1);
  };

  const monthName = new Date(viewYear, viewMonth, 1).toLocaleString('default', { month: 'long', year: 'numeric' });

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
        <button type="button" aria-label="Previous month" onClick={prevMonth} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', borderRadius: '6px', display: 'flex', alignItems: 'center' }}>
          <ChevronLeft size={16} color="#555" />
        </button>
        <span style={{ fontWeight: 700, fontSize: '13px', color: '#111' }}>{monthName}</span>
        <button type="button" aria-label="Next month" onClick={nextMonth} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', borderRadius: '6px', display: 'flex', alignItems: 'center' }}>
          <ChevronRight size={16} color="#555" />
        </button>
      </div>

      {/* Day headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', marginBottom: '4px' }}>
        {DAYS.map(d => (
          <div key={d} style={{ textAlign: 'center', fontSize: '11px', fontWeight: 800, color: 'var(--gray)', textTransform: 'uppercase', letterSpacing: '.06em', padding: '2px 0' }}>
            {d}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
        {cells.map((day, i) => {
          if (!day) return <div key={`e-${i}`} />;
          const isToday   = day === todayInView;
          const isBooked  = bookedDates.has(day);
          return (
            <div key={day} style={{
              position: 'relative',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              borderRadius: '8px', padding: '5px 2px',
              background: isToday ? 'var(--lime)' : isBooked ? '#f0fce8' : 'transparent',
              border: isToday ? '2px solid var(--lime-dark)' : isBooked ? '1.5px solid #c8e8a8' : '1.5px solid transparent',
              cursor: 'default',
            }}>
              <span style={{ fontSize: '12px', fontWeight: isToday ? 800 : isBooked ? 700 : 400, color: isToday ? '#111' : isBooked ? '#2a6e00' : '#555', lineHeight: 1 }}>
                {day}
              </span>
              {isBooked && (
                <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: isToday ? '#111' : 'var(--lime-dark)', marginTop: '3px', display: 'block' }} />
              )}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: '14px', marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #eee', justifyContent: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--gray)' }}>
          <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: 'var(--lime)', border: '1.5px solid var(--lime-dark)', display: 'inline-block' }} />
          Today
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--gray)' }}>
          <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#f0fce8', border: '1.5px solid #c8e8a8', display: 'inline-block' }} />
          Pet-sit day
        </div>
      </div>
    </div>
  );
}

// ─── Main Dashboard ────────────────────────────────────────────────────────────
// Leaving a tab steps the phone's Back history, and the browser then restores the old scroll.
const showAfterBack = (el, block) => {
  const show = () => { el?.scrollIntoView({ block }); el?.focus({ preventScroll: true }); };
  show();
  const timer = setTimeout(show, 150);
  return () => clearTimeout(timer);
};

// Lists the sitter opened stay open while the app is, so Back never folds what they were working in.
let openedLists = {};
function TodayList({ id, title, info, open, toggle, children }) {
  return <details className="card today-list" id={id} tabIndex="-1" open={!!open[id]} onToggle={event => {
    if (event.target === event.currentTarget && event.currentTarget.open !== !!open[id]) toggle(id, event.currentTarget.open);
  }}>
    <summary>{[title, ...info].filter(Boolean).join(' · ')}</summary>
    {open[id] && children}
  </details>;
}

const requestDates = ({ startDate, date, endDate, next }) => {
  const start = startDate || date || next;
  return endDate && endDate !== start ? `${fmtDate(start)} to ${fmtDate(endDate)}` : fmtDate(start);
};

// The saved time of a booking's next visit, if it has one.
const nextTimes = booking => {
  const times = savedTimes(visitDay(booking, booking.next), booking, booking.next).filter(Boolean);
  return times.length > 0 && <strong className="li-time">{times.join(' · ')}</strong>;
};

export default function DashboardView({ paymentId, setActiveTab, planTab, setPlanTab, planner, setPlanner }) {
  const { bookings, clients, invoices, reminders, errands, isDemo, invoicesCurrent, toggleReminder, removeReminder, changePayment, updateBooking, updateErrand } = useData();
  const toast = useToast();
  const { draftOwner, backupInfo } = useData();
  const checklistTarget = useRef(null);
  function locateVisit(slot) {
    checklistTarget.current = slot;
    setPlanTab('Today');
  }
  useEffect(() => {
    const slot = checklistTarget.current;
    if (planTab !== 'Today' || !slot) return;
    checklistTarget.current = null;
    const card = Array.from(document.querySelectorAll('.visit-item[data-booking]'))
      .find(el => el.dataset.booking === String(slot.booking.id));
    const control = card?.querySelectorAll('.visit-checks button')[slot.index - 1] || card?.querySelector('select') || card;
    return showAfterBack(control, 'center');
  }, [planTab]);
  // Keep unsaved notes open even if a live update removes or moves a card.
  const [noteClient, setNoteClient] = useState(null);
  const [message, setMessage] = useState(null);
  const todayStr = useToday();
  const { feeds, syncStatus } = useData();
  const synced = isDemo || (syncStatus === 'online' && feedsCurrent(feeds, ['bookings', 'clients']));
  const queue = useMemo(() => agenda(bookings, todayStr), [bookings, todayStr]);
  const upcoming = queue.upcoming.slice(0, 4);
  const tentativeBookings = queue.tentative.slice(0, 4);

  const totalClients   = clients.length;
  const upcomingCount = synced ? queue.upcoming.length : '—';
  const due = useMemo(() => dueReminders(reminders, todayStr), [reminders, todayStr]);
  const { rows: toInvoice } = useNotInvoiced();
  const billed = useBilled();
  // A stay that is over and invoiced is finished, even when nobody marked it done.
  const pastOpen = queue.overdue.filter(b => b.status === 'tentative' || !billed.has(b.id)).length;
  const unpaidInvoices = useMemo(() => getUnpaidInvoices(invoices), [invoices]);
  const unpaidBalance  = useMemo(() => getUnpaidInvoiceTotal(invoices), [invoices]);
  const keysPending    = useMemo(() => clients.filter(c => c.keyStatus === 'pending'), [clients]);
  const pendingErrands = useMemo(() => errands.filter(e => e.status === 'pending'), [errands]);

  // Payment modal state (syncs if paymentId prop changes while mounted)
  const [paymentModal, setPaymentModal] = useState(() => paymentId ? invoices.find(inv => inv.id === paymentId) || null : null);
  const [handledPaymentId, setHandledPaymentId] = useState(() => (paymentModal ? paymentId : null));
  const matchedPayment = paymentId ? invoices.find(inv => inv.id === paymentId) || null : null;
  if (!paymentId && handledPaymentId !== null) {
    setHandledPaymentId(null);
  } else if (paymentId && paymentId !== handledPaymentId && matchedPayment) {
    setHandledPaymentId(paymentId);
    setPaymentModal(matchedPayment);
  }

  const [undoBusy, setUndoBusy] = useState(false);
  const [undo, setUndo] = useState(null);
  const [busyErrands, setBusyErrands] = useState(() => new Set());
  const busyErrandsRef = useRef(new Set());
  const [errandUndo, setErrandUndo] = useState(null);
  const errandUndoTimerRef = useRef(null);
  const [busyReminders, setBusyReminders] = useState(() => new Set());
  const busyRemindersRef = useRef(new Set());
  useEffect(() => () => {
    if (errandUndoTimerRef.current !== null) {
      clearTimeout(errandUndoTimerRef.current);
      errandUndoTimerRef.current = null;
    }
  }, []);

  const visits = useMemo(() => dailyVisits(bookings, clients, todayStr), [bookings, clients, todayStr]);
  const todayTentative = useMemo(() => {
    const cache = new Map();
    return bookings.filter(b => b.status === 'tentative' && bookingHasVisitOnDate(b, todayStr, cache));
  }, [bookings, todayStr]);
  const petBioEntries = useMemo(() => {
    const hasBio = p => p && typeof p === 'object' && (p.feedingTime || p.allergies || p.vetName || p.notes || petMeds(p).length > 0);
    const list = [];
    for (const client of clients) {
      const pets = clientPets(client);
      pets.forEach((pet, idx) => {
        if (hasBio(pet)) list.push({ client, pet, key: `${client.id}-${pet.id || pet.name || idx}` });
      });
    }
    return list;
  }, [clients]);

  const todayFull = new Date().toLocaleDateString('en-PH', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });

  const [confirmingTentative, setConfirmingTentative] = useState(null);
  const [linkRequest, setLinkRequest] = useState(null);
  const [moreOpen, setMoreOpen] = useState(() => {
    try { return localStorage.getItem('pc-today-more') === '1'; } catch { return false; }
  });
  const [openLists, setLists] = useState(openedLists);
  const setOpenLists = change => setLists(now => (openedLists = change(now)));
  const listProps = { open: openLists, toggle: (id, open) => setOpenLists(now => ({ ...now, [id]: open })) };
  const [listTarget, setListTarget] = useState(null);
  const openList = id => {
    setOpenLists(now => ({ ...now, [id]: true }));
    setListTarget({ id });
  };
  useEffect(() => {
    if (listTarget) document.getElementById(listTarget.id)?.scrollIntoView({ block: 'start' });
  }, [listTarget]);
  const [declining, setDeclining] = useState({}); // request whose Decline was tapped once

  const [confirmed, setConfirmed] = useState(null); // booking just confirmed, with its message to copy
  const handleConfirmTentative = useCallback(async (b) => {
    // A quick request from someone new needs a client before it becomes a booking.
    if (!b.clientId) { setLinkRequest(b); return; }
    setConfirmingTentative(b.id);
    try {
      const outcome = await settleWrite(updateBooking(b.id, { status: 'pending' }), {
        onLateError: () => toast('A queued booking confirmation could not sync. Check Schedule.', 'error', 8000),
      });
      const saved = clients.find(c => c.id === b.clientId);
      setConfirmed({ booking: { ...b, clientName: saved?.name || b.clientName || 'Client' }, queued: outcome === 'queued' });
    } catch (e) {
      console.error(e);
      toast('Could not update. Try again.', 'error');
    } finally {
      setConfirmingTentative(null);
    }
  }, [updateBooking, toast, clients]);

  const handleDeclineTentative = useCallback(async (b) => {
    setConfirmingTentative(b.id);
    try {
      const outcome = await settleWrite(updateBooking(b.id, { status: 'cancelled' }), {
        onLateError: () => toast('A queued decline could not sync. Check Schedule.', 'error', 8000),
      });
      toast(outcome === 'queued' ? QUEUED_MESSAGE : `${b.clientName || 'Request'} declined. The dates are free again.`, 'info');
    } catch (e) {
      console.error(e);
      toast('Could not update. Try again.', 'error');
    } finally {
      setConfirmingTentative(null);
    }
  }, [updateBooking, toast]);

  const handleCompleteErrand = useCallback(async (errand) => {
    if (busyErrandsRef.current.has(errand.id)) return;
    busyErrandsRef.current.add(errand.id);
    setBusyErrands(new Set(busyErrandsRef.current));
    try {
      const outcome = await settleWrite(updateErrand(errand.id, { status: 'done' }), {
        onLateError: () => toast('A queued errand check-off could not sync. Check Errands.', 'error'),
      });
      setErrandUndo({ id: errand.id, title: errand.title });
      peekPal('mango');
      if (errandUndoTimerRef.current !== null) clearTimeout(errandUndoTimerRef.current);
      errandUndoTimerRef.current = setTimeout(() => {
        setErrandUndo(null);
        errandUndoTimerRef.current = null;
      }, 8000);
      toast(outcome === 'queued' ? QUEUED_MESSAGE : `Marked "${errand.title}" done.`, outcome === 'queued' ? 'info' : 'success');
    } catch (e) {
      console.error(e);
      toast('Could not update errand. Try again.', 'error');
    } finally {
      busyErrandsRef.current.delete(errand.id);
      setBusyErrands(new Set(busyErrandsRef.current));
    }
  }, [updateErrand, toast]);

  const handleUndoErrand = useCallback(async () => {
    if (!errandUndo || busyErrandsRef.current.has(errandUndo.id)) return;
    const item = errandUndo;
    setErrandUndo(null);
    if (errandUndoTimerRef.current !== null) {
      clearTimeout(errandUndoTimerRef.current);
      errandUndoTimerRef.current = null;
    }
    busyErrandsRef.current.add(item.id);
    setBusyErrands(new Set(busyErrandsRef.current));
    try {
      const outcome = await settleWrite(updateErrand(item.id, { status: 'pending' }), {
        onLateError: () => toast('A queued errand restore could not sync. Check Errands.', 'error'),
      });
      toast(outcome === 'queued' ? QUEUED_MESSAGE : `Restored "${item.title}".`, outcome === 'queued' ? 'info' : 'success');
    } catch (e) {
      console.error(e);
      toast('Could not restore errand. Try again.', 'error');
    } finally {
      busyErrandsRef.current.delete(item.id);
      setBusyErrands(new Set(busyErrandsRef.current));
    }
  }, [errandUndo, updateErrand, toast]);

  const handleToggleReminder = useCallback(async (r) => {
    if (busyRemindersRef.current.has(r.id)) return;
    busyRemindersRef.current.add(r.id);
    setBusyReminders(new Set(busyRemindersRef.current));
    try {
      const outcome = await settleWrite(toggleReminder(r.id, r.done), {
        onLateError: () => toast('A queued reminder update could not sync.', 'error'),
      });
      if (outcome === 'queued') toast(QUEUED_MESSAGE, 'info');
    } catch (e) {
      console.error(e);
      toast('Could not update reminder. Try again.', 'error');
    } finally {
      busyRemindersRef.current.delete(r.id);
      setBusyReminders(new Set(busyRemindersRef.current));
    }
  }, [toggleReminder, toast]);

  const tapAgain = useTapAgain();
  const handleRemoveReminder = useCallback(async (r) => {
    if (!tapAgain('reminder/' + r.id, `Tap the bin again to delete “${r.text}”.`)) return;
    try {
      const outcome = await settleWrite(removeReminder(r.id), {
        onLateError: () => toast('A queued reminder deletion could not sync.', 'error'),
      });
      if (outcome === 'queued') toast(QUEUED_MESSAGE, 'info');
    } catch (e) {
      console.error(e);
      toast('Could not delete reminder. Try again.', 'error');
    }
  }, [removeReminder, toast, tapAgain]);

  const undoPayment = async () => {
    if (!undo || undoBusy) return;
    if (!isDemo && !navigator.onLine) {
      toast('You are offline. Reconnect to undo payments.', 'warning');
      return;
    }
    setUndoBusy(true);
    try {
      await changePayment(undo.expected, { ...undo.previous, paymentRevision: uuid() });
      setUndo(null);
      toast('Payment reversed.');
    } catch {
      toast('Could not undo. Check the connection and invoice for changes.', 'error');
    } finally {
      setUndoBusy(false);
    }
  };

  const openPaymentModal = (inv) => {
    setPaymentModal(inv);
  };

  const showUnpaid = useRef(false);
  const openUnpaidInvoices = () => {
    setOpenLists(ids => ({ ...ids, 'unpaid-invoices-card': true }));
    // From Wrap up: the list is on Today.
    showUnpaid.current = true;
    setPlanTab('Today');
  };
  useEffect(() => {
    if (planTab !== 'Today' || !showUnpaid.current) return;
    showUnpaid.current = false;
    return showAfterBack(document.getElementById('unpaid-invoices-card'), 'start');
  }, [planTab]);

  const openBookingWorkflow = useCallback((booking, workflow, index = 1, draftId) => {
    if (!booking?.id || !setActiveTab) return;
    try {
      if (workflow === 'client') {
        if (booking.clientId) setActiveTab('clients', { clientId: booking.clientId, from: 'dashboard' });
      } else if (workflow === 'invoice') {
        setActiveTab('invoices', { bookingId: booking.id });
      } else {
        setActiveTab('report-card', { visit: { id: booking.id, date: todayStr, index }, ...(draftId ? { draftId } : {}) });
      }
    } catch {
      toast('Could not open that shortcut. Try from the side menu.', 'error');
    }
  }, [setActiveTab, toast, todayStr]);

  return (
    <div>
      {/* HERO */}
      <div className="hero-wrapper">
        <div className="hero-pals" aria-hidden="true"><PetPals width={36} /></div>
        <div className="hero-content">
          <div className="hc-super">
            🐾 Pet-sitting Dashboard
          </div>
          <h1 className="hc-title">
            Good day!
          </h1>
          <p className="hc-date">{todayFull}</p>
        </div>
        <div className="hero-stats">
          <div className="hs-label">Active Today</div>
          <div className="hs-val">{synced ? visits.length : '—'}</div>
          <div className="hs-sub">sitting{visits.length !== 1 ? 's' : ''}</div>
        </div>
      </div>

      <div className="today-notices">
      {undo && <div className="payment-undo" role="status">
        <span><b key={undo.expected.paymentRevision} className="payment-tick" aria-hidden="true">✓</b> Payment recorded · {undo.expected.toName}</span>
        <button className="btn btn-ghost" disabled={undoBusy} onClick={undoPayment}>Undo</button>
        <button aria-label="Dismiss payment notice" onClick={() => setUndo(null)}><X size={18} /></button>
      </div>}
      {confirmed && <ConfirmedNote key={confirmed.booking.id} {...confirmed} bookings={bookings} close={() => setConfirmed(null)} />}
      {errandUndo && <div className="payment-undo" role="status">
        <span><b className="payment-tick" aria-hidden="true">✓</b> Errand done · {errandUndo.title}</span>
        <button className="btn btn-ghost" disabled={busyErrands.has(errandUndo.id)} onClick={handleUndoErrand}>Undo</button>
        <button aria-label="Dismiss errand notice" onClick={() => setErrandUndo(null)}><X size={18} /></button>
      </div>}
      </div>
      {noteClient && <NoteEditor client={noteClient} close={() => setNoteClient(null)} />}
      {message && <MessageSheet today={todayStr} draft={message} close={() => setMessage(null)} />}
      {linkRequest && <ConfirmRequestSheet booking={linkRequest} close={() => setLinkRequest(null)} />}
      <div className="pc-tabs" role="group" aria-label="Plan visits">
        {['Today', 'Tomorrow', 'Week', 'Wrap up'].map(tab =>
          <button key={tab} aria-pressed={tab === planTab} onClick={() => setPlanTab(tab)}>{tab}</button>)}
      </div>
      {planTab === 'Today' && due.length > 0 && <section className="card due-reminders" aria-label="Reminders for today">
        <h2>Don’t forget</h2>
        {due.map(r => <div className="review-row" key={r.id}>
          <span>{r.text}{r.date < todayStr && <small className="reminder-when">{dateLabel(r.date, todayStr)}</small>}</span>
          <button type="button" className="btn btn-ghost" disabled={busyReminders.has(r.id)} aria-label={`Mark reminder "${r.text}" done`} onClick={() => handleToggleReminder(r)}><Check size={16} /> Done</button>
        </div>)}
      </section>}
      {planTab === 'Today' && <CareReminders today={todayStr} open={()=>setActiveTab('own-pets')} />}
      {planTab === 'Today' && synced && (pastOpen + queue.undated.length > 0 || queue.tentative.length > 0) &&
        <div className="attention-row">
          {pastOpen > 0 && <button onClick={() => setPlanTab('Wrap up')}>{pastOpen} past still open</button>}
          {queue.undated.length > 0 && <button onClick={() => setActiveTab('schedule', { filter: 'all' })}>{queue.undated.length} missing dates</button>}
          {queue.tentative.length > 0 && <button onClick={() => openList('tentative-list')}>
            {queue.tentative.length} to confirm
          </button>}
        </div>}
      {/* Until 5 AM a late visit still belongs to the day before. */}
      {planTab === 'Today' && new Date().getHours() < 5 && <MissedVisits night key={'night-' + todayStr} date={offsetDate(todayStr, -1)} />}
      {planTab === 'Wrap up' ? <DayReview key={todayStr} today={todayStr} visits={visits} queue={queue}
        open={openBookingWorkflow} locateVisit={locateVisit} setActiveTab={setActiveTab} setPlanTab={setPlanTab}
        unpaid={unpaidInvoices} balance={fmtMoney(unpaidBalance)} synced={synced} onBalance={openUnpaidInvoices} />
      : planTab !== 'Today' ? <GlancePanel onMessage={setMessage} key={planTab + todayStr} today={todayStr} tab={planTab}
        planner={planner} setPlanner={setPlanner} go={setActiveTab} onEdit={setNoteClient} /> :
      <VisitChecklist key={todayStr} onEdit={setNoteClient} today={todayStr} synced={synced} rows={visits} onOpen={openBookingWorkflow} onMessage={setMessage}
        tentative={todayTentative}
        onConfirm={handleConfirmTentative} confirming={confirmingTentative} />}

      {planTab === 'Today' && <DayStory today={todayStr} synced={synced} />}

      <DraftHub go={setActiveTab} />
      <WhatsNew />
      {!isDemo && <BackupPrompt key={backupInfo?.exported} settings={() => setActiveTab('settings')} />}


      {/* The other tabs are for planning, so the day's lists stay on Today. */}
      {planTab === 'Today' && <>
      {/* MAIN GRID */}
      <div className="dash-grid">

        {/* REMINDERS */}
        <div className="card" style={{ margin: 0, gridColumn: '1 / -1' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '15px' }}>📝 Quick Reminders</div>
            <span style={{ fontSize: '11px', color: 'var(--gray)' }}>{reminders.filter(r => !r.done).length} pending</span>
          </div>

          <QuickReminder key={draftOwner} today={todayStr} />

          {reminders.length === 0 ? (
            <p style={{ color: 'var(--gray)', fontSize: '13px', fontStyle: 'italic' }}>No reminders yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {sortReminders(reminders).map(r => {
                  const isBusy = busyReminders.has(r.id);
                  return (
                    <div key={r.id} style={{
                      display: 'flex', alignItems: 'center', gap: '10px',
                      padding: '10px 12px', borderRadius: '10px',
                      background: r.done ? '#f8f8f8' : '#fffef5',
                      border: `1.5px solid ${r.done ? '#eee' : 'var(--lime)'}`,
                      transition: 'all .15s',
                    }}>
                      <button
                        type="button"
                        className="reminder-check"
                        disabled={isBusy}
                        aria-label={r.done ? `Mark reminder "${r.text}" pending` : `Mark reminder "${r.text}" done`}
                        onClick={() => handleToggleReminder(r)}
                        style={{
                          width: '22px', height: '22px', borderRadius: '50%', flexShrink: 0,
                          cursor: isBusy ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: r.done ? 'var(--green)' : 'transparent',
                          border: r.done ? 'none' : '2px solid #ccc', transition: 'all .15s',
                          opacity: isBusy ? 0.6 : 1,
                        }}
                      >
                        {r.done && <Check size={12} color="#fff" />}
                      </button>
                      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontSize: '13px', fontWeight: 500, textDecoration: r.done ? 'line-through' : 'none', color: r.done ? 'var(--gray)' : 'var(--black)' }}>{r.text}
                        {r.date && <small className="reminder-when">{dateLabel(r.date, todayStr)}</small>}</span>
                      <button type="button" onClick={() => handleRemoveReminder(r)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#767676', padding: '8px', borderRadius: '6px' }} aria-label={`Remove reminder: ${r.text}`}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* The day's other lists: one line each, opened with a tap. */}
        {pendingErrands.length > 0 && <TodayList id="errands-list" title="Errands" info={[pendingErrands.length]} {...listProps}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {pendingErrands.map(errand => {
              const client = clients.find(c => c.id === errand.clientId);
              const isBusy = busyErrands.has(errand.id);
              return (
                <div key={errand.id} className="card" style={{ padding: '14px', display: 'flex', alignItems: 'flex-start', gap: '12px', background: '#fffcfc' }}>
                  <button
                    type="button"
                    aria-label={`Mark ${errand.title} done`}
                    disabled={isBusy}
                    onClick={() => handleCompleteErrand(errand)}
                    style={{ background: 'none', border: 'none', cursor: isBusy ? 'wait' : 'pointer', padding: '2px', color: '#6f7a62', opacity: isBusy ? 0.5 : 1 }}
                  >
                    <CheckCircle2 size={22} />
                  </button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: '#222', fontSize: '14px', overflowWrap: 'anywhere' }}>{errand.title}</div>
                    <div style={{ fontSize: '12px', color: 'var(--gray)', marginTop: '4px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {client && <span>👤 {client.name}</span>}
                      {Number(errand.amount) > 0 && <span style={{ color: 'var(--green-text)' }}>💰 ₱{peso(errand.amount)}</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </TodayList>}

        {tentativeBookings.length > 0 && <TodayList id="tentative-list" title="Bookings to confirm" info={[queue.tentative.length]} {...listProps}>
            {queue.tentative.length > 4 && <button className="btn btn-ghost" onClick={() => setActiveTab('schedule', { filter: 'tentative' })}>Review all in Schedule</button>}
          {tentativeBookings.map(b => {
              const parts = getDateParts(b.next);
              const isConfirming = confirmingTentative === b.id;
              
              return (
                <div key={b.id} className="list-item tentative-row" style={{ alignItems: 'center' }}>
                  <div className="date-badge" style={{ background: '#f5f2c8', color: '#7a5200', flexShrink: 0 }}>
                    <div className="db-day">{parts?.d ?? '—'}</div>
                    <div className="db-mon">{parts ? new Date(parts.y, parts.m - 1, parts.d).toLocaleString('default', { month: 'short' }).toUpperCase() : ''}</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="li-main">{b.clientName}</div>
                    <div className="li-sub">{getServiceLabel(b)}</div>
                    <div className="li-sub">Next visit · {fmtDate(b.next)}{nextTimes(b)}</div>
                  </div>
                  <div className="tentative-actions">
                  <button
                    type="button"
                    disabled={!synced || isConfirming}
                    onClick={() => handleConfirmTentative(b)}
                    style={{
                      flexShrink: 0, display: 'flex', alignItems: 'center', gap: '4px',
                      padding: '6px 10px', borderRadius: '8px', cursor: isConfirming ? 'wait' : 'pointer',
                      border: '1.5px solid #d6bf5f', background: '#fffcf2',
                      fontWeight: 700, fontSize: '11px', color: '#7a5200',
                      transition: 'all .15s', whiteSpace: 'nowrap',
                      opacity: isConfirming ? 0.6 : 1,
                    }}
                  >
                    <Check size={12} />
                    {isConfirming ? '...' : 'Confirm'}
                  </button>
                  <TapAgainButton className="tentative-decline" disabled={!synced || isConfirming}
                    aria-label={`Decline request from ${b.clientName || 'client'}`}
                    again="Tap again" item={b} onConfirm={handleDeclineTentative}
                    note={`Declines ${requestDates(b)}. The dates become free. It moves to Cancelled in Schedule.`}
                    onArm={note => setDeclining(now => note || now.id === b.id ? { id: b.id, note } : now)}>
                    Decline
                  </TapAgainButton>
                  </div>
                  {declining.id === b.id && declining.note && <small className="tap-note" role="status">{declining.note}</small>}
                </div>
              );
            })}
        </TodayList>}

        {!unpaidInvoices.length && !toInvoice.length ? <p className="card today-list today-clear" id="unpaid-invoices-card" tabIndex="-1">
          {invoicesCurrent ? 'All invoices paid 🎉' : 'Unpaid · —'}</p>
        : <TodayList id="unpaid-invoices-card" title={unpaidInvoices.length ? 'Unpaid' : 'Invoices'} info={[
          unpaidInvoices.length > 0 && (invoicesCurrent ? fmtMoney(unpaidBalance) : '—'),
          toInvoice.length > 0 && `${toInvoice.length} not invoiced yet`]} {...listProps}>
          {unpaidInvoices.length > 0 && <PaymentInbox clients={clients} invoices={invoices} ready={synced && invoicesCurrent}
            openCheck={checkId => setActiveTab('records', { checkId, from: 'dashboard' })}
            pay={openPaymentModal} remind={invoice => setMessage({ invoice })}
            profile={clientId => setActiveTab('clients', { clientId, from: 'dashboard' })} />}
          {toInvoice.length > 0 && <button className="review-link" onClick={() => setActiveTab('invoices')}>
            {toInvoice.length === 1 ? '1 finished booking is' : `${toInvoice.length} finished bookings are`} not invoiced yet
          </button>}
        </TodayList>}

        {keysPending.length > 0 && <TodayList id="keys-list" title="Keys to pick up" info={[keysPending.length]} {...listProps}>
          {keysPending.map(c => (
            <button
              key={c.id}
              type="button"
              className="list-item"
              onClick={() => setActiveTab('keys', { clientId: c.id })}
              style={{ width: '100%', background: 'transparent', border: 'none', textAlign: 'left', fontFamily: 'var(--font-body)', color: 'inherit', cursor: 'pointer', touchAction: 'manipulation' }}
            >
              <div style={{ background: '#fff4e0', borderRadius: '10px', padding: '8px 10px', flexShrink: 0 }}>
                <KeyRound size={18} color="var(--orange)" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="li-main">{c.name}</div>
                <div className="li-sub">{c.address || 'No address on file'}</div>
              </div>
            </button>
          ))}
        </TodayList>}

        {/* LOOK-UP ONLY: closed until the sitter opens it, then remembered on this phone */}
        <details className="card today-more" open={moreOpen} onToggle={event => {
          if (event.target !== event.currentTarget) return;
          setMoreOpen(event.currentTarget.open);
          try { localStorage.setItem('pc-today-more', event.currentTarget.open ? '1' : '0'); } catch { /* only a view preference */ }
        }}>
          <summary>Upcoming, calendar, totals{petBioEntries.length > 0 && ' & pet bios'}</summary>
          <div className="stats-row">
            {[
              { icon: Users,          label: 'Clients',       val: synced ? totalClients : '—',            sub: 'total registered',  color: '#4a90d9', bg: '#eef4fc', onClick: () => setActiveTab('clients'), ariaLabel: 'Open clients' },
              { icon: CalendarCheck2, label: 'Upcoming',      val: upcomingCount,           sub: 'bookings queued',   color: '#e08c30', bg: '#fff8ee', onClick: () => setActiveTab('schedule'), ariaLabel: 'Open schedule' },
            ].map(item => {
              const IconComponent = item.icon;
              return (
                <button key={item.label} type="button" onClick={item.onClick} aria-label={item.ariaLabel} className="stat-card" style={{ background: '#fff', borderRadius: '14px', padding: '18px 20px', boxShadow: 'var(--shadow)', display: 'flex', alignItems: 'flex-start', gap: '14px', width: '100%', minWidth: 0, border: 'none', textAlign: 'left', fontFamily: 'var(--font-body)', color: 'var(--black)', cursor: 'pointer', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
                  <div style={{ background: item.bg, borderRadius: '10px', padding: '10px', flexShrink: 0 }}>
                    <IconComponent size={20} color={item.color} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--gray)', marginBottom: '2px' }}>{item.label}</div>
                    <div style={{ fontSize: 'clamp(16px, 4.8vw, 22px)', fontWeight: 800, lineHeight: 1.15, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' }}>{item.val}</div>
                    <div style={{ fontSize: '11px', color: 'var(--gray)', marginTop: '2px' }}>{item.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* UPCOMING BOOKINGS */}
          <div className="card" style={{ margin: 0 }}>
            <div className="card-title">🗓 Upcoming Bookings</div>
            {upcoming.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--gray)' }}>
                <CalendarCheck2 size={32} style={{ margin: '0 auto 8px', opacity: .3 }} />
                <p style={{ fontSize: '13px' }}>{synced ? 'No upcoming bookings yet.' : 'Waiting for booking sync.'}</p>
              </div>
            ) : upcoming.map(b => {
              const parts = getDateParts(b.next);
              return (
                <button
                  key={b.id}
                  type="button"
                  className="list-item"
                  onClick={() => setActiveTab('schedule', { viewId: b.id, filter: b.status || 'pending' })}
                  style={{ width: '100%', background: 'transparent', border: 'none', textAlign: 'left', fontFamily: 'var(--font-body)', color: 'inherit', cursor: 'pointer', touchAction: 'manipulation' }}
                >
                  <div className="date-badge">
                    <div className="db-day">{parts?.d ?? '—'}</div>
                    <div className="db-mon">{parts ? new Date(parts.y, parts.m - 1, parts.d).toLocaleString('default', { month: 'short' }).toUpperCase() : ''}</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="li-main">{b.clientName}</div>
                    <div className="li-sub">{getServiceLabel(b)}</div>
                    <div className="li-sub">Next visit · {fmtDate(b.next)}{nextTimes(b)}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* PHYSICAL CALENDAR */}
          <div className="card" style={{ margin: 0 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '15px', marginBottom: '14px' }}>
              📅 Booking Calendar
            </div>
            <MiniCalendar key={todayStr} bookings={bookings} />
          </div>

          {/* PET BIOS SUMMARY */}
          {petBioEntries.length > 0 && (
            <details className="card" style={{ margin: 0, gridColumn: '1 / -1' }}>
              <summary style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', cursor: 'pointer', listStyle: 'none' }}>
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '15px' }}>🐾 Pet Bios</span>
                <span style={{ fontSize: '11px', color: 'var(--gray)' }}>
                  {petBioEntries.length} {petBioEntries.length === 1 ? 'pet' : 'pets'} on file
                </span>
              </summary>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '12px', marginTop: '14px' }}>
                {petBioEntries.map(({ client, pet, key }) => {
                  const kind = (pet.type || pet.icon || '').toLowerCase();
                  const emoji = kind === 'dog' ? '🐶' : kind === 'cat' ? '🐱' : kind === 'rabbit' ? '🐰' : kind === 'bird' ? '🐦' : '🐾';
                  const typeLabel = pet.type || (pet.icon ? pet.icon[0].toUpperCase() + pet.icon.slice(1) : 'Pet');
                  const isDog = kind === 'dog';
                  const accentColor = isDog ? '#94540a' : '#7d3f98';
                  const accentBg   = isDog ? '#fff8ee' : '#f5eeff';
                  const meds = petMeds(pet);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveTab('clients', { clientId: client.id, from: 'dashboard' })}
                      style={{
                        background: '#fafcf7',
                        border: '1.5px solid #e0ecd0',
                        borderRadius: '14px',
                        padding: '14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        textAlign: 'left',
                        fontFamily: 'var(--font-body)',
                        color: 'inherit',
                        cursor: 'pointer',
                        width: '100%',
                        minWidth: 0,
                        touchAction: 'manipulation',
                      }}
                    >
                      {/* Pet header */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', minWidth: 0 }}>
                        <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: accentBg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', flexShrink: 0 }}>
                          {emoji}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: '14px', color: '#111', overflowWrap: 'anywhere' }}>{pet.name || 'Unnamed'}</div>
                          <div style={{ fontSize: '11px', color: accentColor, fontWeight: 700 }}>
                            {typeLabel} · <span style={{ color: 'var(--gray)', fontWeight: 500 }}>{client.name}</span>
                          </div>
                        </div>
                      </div>

                      {/* Info chips */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', width: '100%' }}>
                        {pet.feedingTime && (
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
                            <span style={{ fontSize: '11px', fontWeight: 800, color: '#3a7c2a', background: '#e8fce4', padding: '2px 7px', borderRadius: '6px', flexShrink: 0 }}>🍽 Feed</span>
                            <span style={{ fontSize: '12px', color: '#444' }}>{pet.feedingTime}{pet.portionSize ? ` · ${pet.portionSize}` : ''}</span>
                          </div>
                        )}
                        {pet.allergies && (
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
                            <span style={{ fontSize: '11px', fontWeight: 800, color: '#b86a00', background: '#fff3e0', padding: '2px 7px', borderRadius: '6px', flexShrink: 0 }}>⚠️ Allergy</span>
                            <span style={{ fontSize: '12px', color: '#444' }}>{pet.allergies}</span>
                          </div>
                        )}
                        {meds.length > 0 && (
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
                            <span style={{ fontSize: '11px', fontWeight: 800, color: '#9b1c1c', background: '#fee2e2', padding: '2px 7px', borderRadius: '6px', flexShrink: 0 }}>💊 Meds</span>
                            <span style={{ fontSize: '12px', color: '#444' }}>{meds.map(m => m.name).join(', ')}</span>
                          </div>
                        )}
                        {pet.vetName && (
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
                            <span style={{ fontSize: '11px', fontWeight: 800, color: '#2040a0', background: '#e8eeff', padding: '2px 7px', borderRadius: '6px', flexShrink: 0 }}>🏥 Vet</span>
                            <span style={{ fontSize: '12px', color: '#444' }}>{pet.vetName}{pet.vetPhone ? ` · ${pet.vetPhone}` : ''}</span>
                          </div>
                        )}
                        {pet.notes && (
                          <div style={{ background: '#f5f5f5', borderRadius: '8px', padding: '6px 9px', fontSize: '11px', color: '#666', fontStyle: 'italic', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                            {pet.notes}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </details>
          )}
        </details>
      </div>
      </>}

      {/* PAYMENT MODAL */}
      {paymentModal && (
        <PaymentModal
          key={paymentModal.id}
          invoice={paymentModal}
          invoicesCurrent={invoicesCurrent}
          isDemo={isDemo}
          onPaid={({ expected, previous }) => setUndo({ expected, previous })}
          onClose={() => setPaymentModal(null)}
        />
      )}
    </div>
  );
}

function CareReminders({today,open}) {
  const { ownPets, feeds, openTab, isDemo } = useData();
  useEffect(()=>{
    if (!isDemo && !feeds.ownPets) openTab('pet-care');
  },[isDemo,feeds.ownPets,openTab]);
  const rows = useMemo(()=>petReminders(ownPets,today),[ownPets,today]);
  if (!rows.length) return null;
  return <details className="pet-alert">
    <summary>Own pets · {rows.length} care {rows.length===1?'reminder':'reminders'} · {rows[0].date < today ? 'Overdue' : rows[0].date===today ? 'Due today' : fmtDate(rows[0].date)}</summary>
    {!isDemo && feeds.ownPets!=='live' && <p>Waiting for fresh pet records.</p>}
    {rows.map((row, idx)=><p key={`${row.id}-${row.label}-${idx}`}><strong>{row.name}</strong> · {row.label} · {fmtDate(row.date)}
      {row.date<today?' · Overdue':row.date===today?' · Today':''}</p>)}
    <button className="btn btn-ghost" onClick={open}>Review my pets</button>
  </details>;
}
