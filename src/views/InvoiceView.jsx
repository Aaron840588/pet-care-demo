import { percentageTip } from '../utils/peso';
import DraftBar from '../components/DraftBar';
import { differentBookingTotal } from '../utils/phase16';
import { useDraft } from '../utils/useDraft';
import { useBackClose } from '../utils/useBackClose';
import { duplicateInvoice } from '../utils/visitProgress';
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useData } from '../store/DataContext';
import { SAMPLE_GCASH } from '../features/invoices/payCodes';
import { bookingMark } from '../utils/invoiceCheck';
import { HeadPal } from '../components/PetPals';
import { peekPal } from '../components/PalPeek';
import { useInvoiceChecks } from '../utils/useInvoiceChecks';
import NotInvoiced from '../features/invoices/NotInvoiced';
import InvoiceCard from '../features/invoices/InvoiceCard';
import { PREVIEW_CARD_WIDTH, useInvoicePicture } from '../features/invoices/invoicePicture';
import { useTapAgain } from '../utils/useTapAgain';
import NumericInput from '../components/NumericInput';
import { useToast } from '../components/Toast';
import { Plus, Trash2, Share2, Download, Printer, RotateCcw, Check, Pencil } from 'lucide-react';
import { Sheet } from '../components/VisitTools';
import { getInvoiceBalance } from '../utils/dashboardLogic';
import { calcLine, isErrandLine, splitOverpayment, DISC_MODES, newLineItem } from '../utils/calculations';
import { settleWrite, QUEUED_MESSAGE } from '../utils/offlineWrite';
import { changedErrandLines, invoiceLines, staleErrandLines } from '../utils/invoiceLogic';
import BillingPicker from '../components/BillingPicker';
import { billingChoices, billingWarning } from '../utils/billingLookup';
import { escapeHtml } from '../utils/htmlEscape.mjs';
import { useToday } from '../utils/useToday';
import { generateDateRange, todayLocalStr, dateSortValue } from '../utils/dates';
import { peso } from '../utils/peso';

// Older client records may store pets as one string or contain empty entries.
const petNames = pets => Array.isArray(pets)
  ? pets.map(p => typeof p === 'string' ? p : p?.name).filter(Boolean).join(', ')
  : typeof pets === 'string' ? pets : '';

export default function InvoiceView({ go, bookingId, initialClientId, onBackToClient, backClientName }) {
  const { clients, bookings, invoices, invoicesCurrent, addInvoiceWithErrands, errands = [], services = [] } = useData();
  const servicePresets = useMemo(() => services.map(s => ({
    id: s.id,
    name: s.name,
    rate: String(s.price),
    sub: s.defaultSub ? (s.defaultSub.startsWith('(') ? s.defaultSub : `(${s.defaultSub})`) : '',
  })), [services]);
  const toast  = useToast();
  const invoiceRef = useRef(null);
  const liveRef = useRef(null);
  const tapAgain = useTapAgain();
  const bookingHandoffRef = useRef(false);
  const defaultGcash = SAMPLE_GCASH;

  const initialClient = useMemo(() => initialClientId && clients.find(c => c.id === initialClientId), [clients, initialClientId]);
  const [data, setData] = useState(() => ({
    gcash:    defaultGcash,
    clientId: initialClient?.id || '',
    toName:   initialClient?.name || '',
    pets:     petNames(initialClient?.pets),
    paid:     0,
    tip:      0,
  }));

  const [lineItems, setLineItems]         = useState([newLineItem()]);
  const [importBookingId, setImportBookingId] = useState('');
  const [saving, setSaving]                   = useState(false);
  // What is unfolded on screen. None of this is saved with the draft.
  const [typing, setTyping]       = useState(false);     // "Type it myself": no booking or client picked
  const [openLines, setOpenLines] = useState({});        // line id -> editor shown
  const [folds, setFolds]         = useState({});        // client | names | services | payment -> open
  const [moreOpen, setMoreOpen]   = useState(false);
  useBackClose(moreOpen, () => setMoreOpen(false));
  const refold = () => { setOpenLines({}); setFolds({}); };

  const draft = useDraft('invoice', { data, lineItems, importBookingId }, data.toName || 'New invoice');
  const { complete, startSave, id: draftId, resumed, requiresCheck } = draft;
  const today = useToday();
  const choices = useMemo(() => billingChoices(clients, bookings, invoices, today), [clients, bookings, invoices, today]);
  const picked = useMemo(() => choices.bookings.find(row => row.id === importBookingId), [choices, importBookingId]);
  const statusWarning = billingWarning(picked?.booking, picked?.linked);
  const [lastSaved, setLastSaved] = useState('');
  useBackClose(saving || /unavailable|could not save/i.test(draft.status), () => {
    if (saving) {
      toast('Wait for the invoice to finish saving.', 'warning');
      return false;
    }
    if (!tapAgain('leave', 'This invoice could not be saved on this phone. Go back again to leave it.')) return false;
  });
  const handleAddPresetLine = useCallback((preset) => {
    const newLine = {
      ...newLineItem(),
      customName: preset.name,
      customRate: preset.rate,
      subtitle: preset.sub || '',
      days: 1,
    };
    // Show the new line's editor so the number of days can be set right away.
    setOpenLines({ [newLine.id]: true });
    setFolds(f => ({ ...f, services: false }));
    setLineItems(p => {
      if (p.length === 1 && !isErrandLine(p[0]) && !p[0].customName && !p[0].customRate) {
        return [newLine];
      }
      return [...p, newLine];
    });
    toast(`Added ${preset.name} (₱${peso(preset.rate)})`);
  }, [toast]);

  const startSeparate = () => {
    if (!draft.safeToLeave()) {
      toast('Draft not saved yet. Check device storage before switching.', 'warning');
      return false;
    }
    draft.begin(undefined, true);
    toast(saved ? 'New invoice started. The previous invoice is in Records.'
      : 'New invoice started. The other one is kept in your drafts.', 'info');
    return true;
  };

  const selectClient = clientId => {
    if (saving) return false;
    if (clientId === data.clientId && clientId) return;
    if (data.clientId || importBookingId || data.toName || data.pets || data.paid || data.tip) {
      if (!startSeparate()) return false;
      setLineItems([newLineItem()]);
    }
    refold();
    const client = clients.find(c => c.id === clientId);
    setImportBookingId('');
    setData(prev => ({
      ...prev, paid: 0, tip: 0, clientId, toName: client?.name || '',
      pets: petNames(client?.pets),
    }));
  };

  // Errands bill once: anything not yet billed (bought or still to buy) can be
  // added, and an errand already on this invoice is never added again.
  const unbilledErrands = useMemo(() => {
    if (!data.clientId) return [];
    return errands.filter(e => e.clientId === data.clientId && Number(e.amount) > 0 && !e.isBilled);
  }, [data.clientId, errands]);
  const errandsToImport = useMemo(() => {
    const onInvoice = new Set(lineItems.map(li => li._errandId).filter(Boolean));
    return unbilledErrands.filter(e => !onInvoice.has(e.id));
  }, [unbilledErrands, lineItems]);

  const handleImportErrands = useCallback(() => {
    if (errandsToImport.length === 0) return;
    const toLine = e => ({
      ...newLineItem(),
      customName: e.title || 'Errands / Pabili',
      customRate: '', // Rate left empty for Errands per user request
      days: 1,
      _errandId: e.id,
      isErrand: true,
      _errandAmount: Number(e.amount), // the errand's own amount now, to notice a later change
      amount: Number(e.amount), // Force amount, ignoring rate * days
      items: e.items && e.items.length > 0 ? e.items : []
    });
    setLineItems(p => {
      // Read the latest lines so a quick second tap can't add the same errand twice.
      const onInvoice = new Set(p.map(li => li._errandId).filter(Boolean));
      const newLines = errandsToImport.filter(e => !onInvoice.has(e.id)).map(toLine);
      if (newLines.length === 0) return p;
      // If the only line is empty, replace it
      if (p.length === 1 && !isErrandLine(p[0]) && !p[0].customName && !p[0].customRate) return newLines;
      return [...p, ...newLines];
    });
    toast(`Added ${errandsToImport.length} errand${errandsToImport.length === 1 ? '' : 's'} to the invoice.`);
  }, [errandsToImport, toast]);

  const changedErrands = useMemo(() => changedErrandLines(lineItems, errands, data.clientId), [lineItems, errands, data.clientId]);
  const changedErrandText = changedErrands.length > 0
    ? `${changedErrands[0].line.customName || 'An errand'} changed after you added it. Check the note under "2. Check the services".` : '';
  const fixErrand = ({ line, errand, kind }) => setLineItems(p => {
    if (kind === 'amount') {
      return p.map(li => li.id !== line.id ? li : { ...li, customName: errand.title || li.customName,
        amount: Number(errand.amount) || 0, _errandAmount: Number(errand.amount) || 0, items: errand.items?.length ? errand.items : [] });
    }
    const rest = p.filter(li => li.id !== line.id);
    return rest.length ? rest : [newLineItem()];
  });

  const importedErrandCount = lineItems.filter(li => li._errandId).length;

  const handleClearErrands = useCallback(() => {
    setLineItems(p => {
      const filtered = p.filter(li => !li._errandId);
      return filtered.length > 0 ? filtered : [newLineItem()];
    });
    toast('Errands taken off this invoice.');
  }, [toast]);

  // ── Import from booking ────────────────────────────────────────────────────
  // `keep`: errands already on this invoice for the same client.
  const importFromBooking = useCallback((id, keep = []) => {
    setImportBookingId(id);
    if (!id) return;
    const b = bookings.find(x => x.id === id);
    if (!b) return;
    const c = clients.find(x => x.id === b.clientId);

    setData(p => ({
      ...p, paid: 0, tip: 0,
      clientId: b.clientId || '',
      toName:   c?.name || b.clientName || '',
      pets:     petNames(c?.pets),
      bookingMark: bookingMark(b), // the booking as billed here, to notice a later change
    }));

    // An older booking with no daySchedule and no `days` covers its whole date range.
    const first = b.startDate || b.date;
    const days = Number(b.days) || (first ? generateDateRange(first, b.endDate || first).length : 0) || 1;
    const lines = invoiceLines(b.daySchedule?.length > 0 ? b : { ...b, days }, services);
    setLineItems(lines.length + keep.length > 0 ? [...lines, ...keep] : [newLineItem()]);
    setOpenLines({});
    setFolds({});
  }, [bookings, clients, services]);

  useEffect(() => {
    if (initialClientId || bookingHandoffRef.current || bookings.length === 0) return;

    if (!bookingId) return;

    const bookingExists = bookings.some((booking) => booking.id === bookingId);
    if (!bookingExists) return;

    const timer = setTimeout(() => {
      bookingHandoffRef.current = true;
      draft.begin(undefined, false);
      importFromBooking(bookingId);
      toast('Invoice draft started from this booking.');
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, importFromBooking, toast, initialClientId, bookingId]);

  const setLine = useCallback(
    (id, patch) => {
      setOpenLines(o => ({ ...o, [id]: true })); // keep the editor open while typing
      setLineItems(p => p.map(li => li.id === id ? { ...li, ...patch } : li));
    },
    []
  );

  // Recent/active clients first for Quick Select chips
  const quickClients = useMemo(() => {
    const recency = new Map();
    const bump = (clientId, dateVal) => {
      if (!clientId) return;
      const t = dateVal ? dateSortValue(dateVal) : 0;
      if (t > (recency.get(clientId) || 0)) recency.set(clientId, t);
    };
    for (const inv of invoices) {
      if (inv.dateSaved) bump(inv.clientId, inv.dateSaved);
      else if (inv.clientId && typeof inv.createdAt?.toMillis === 'function') {
        const ms = inv.createdAt.toMillis();
        if (ms > (recency.get(inv.clientId) || 0)) recency.set(inv.clientId, ms);
      }
    }
    for (const b of bookings) {
      const d = b.endDate || b.startDate || b.date || b.daySchedule?.at(-1)?.date || b.daySchedule?.[0]?.date;
      if (d) bump(b.clientId, d);
    }
    return [...clients]
      .sort((a, b) => (recency.get(b.id) || 0) - (recency.get(a.id) || 0) || String(a.name || '').localeCompare(String(b.name || '')))
      .slice(0, 8);
  }, [clients, invoices, bookings]);

  // Totals — memoized
  const { lineCalcs, grandTotal, balance } = useMemo(() => {
    const calcs = lineItems.map(calcLine);
    const grand = Math.round(calcs.reduce((s, c) => s + (Number.isFinite(c.finalAmount) ? c.finalAmount : 0), 0) * 100) / 100;
    // B5/BL2: balance can never be negative
    const bal   = Math.round(Math.max(0, grand - (Number(data.paid) || 0)) * 100) / 100;
    return { lineCalcs: calcs, grandTotal: grand, balance: bal };
  }, [lineItems, data.paid]);
  // Money paid above the total is shown (and saved, after a confirm) as a tip.
  const shownMoney = splitOverpayment(grandTotal, data.paid, data.tip);
  // Errands added on top are not part of the booking's own total.
  const errandsTotal = lineItems.reduce((sum, li, i) => sum + (isErrandLine(li) ? lineCalcs[i].finalAmount || 0 : 0), 0);
  const servicesTotal = Math.round((grandTotal - errandsTotal) * 100) / 100;
  const bookingAmount = differentBookingTotal(picked?.booking, servicesTotal);
  const checks = useInvoiceChecks();
  const unpaidTotal = useMemo(() => invoices.reduce((sum, inv) => sum + getInvoiceBalance(inv), 0), [invoices]);

  // B6/CQ9: async save with error handling
  const handleSave = useCallback(async () => {
    const trimmedName = data.toName.trim();
    if (!trimmedName) {
      toast('Please set a client name before saving.', 'warning');
      return;
    }
    if (saving) return;
    if (!lineItems.some(line => isErrandLine(line) || line.customName?.trim() || Number(line.customRate) > 0)) {
      return toast('Add a service or errand before saving.', 'warning');
    }
    if (resumed && !navigator.onLine) return toast('Reconnect to check this draft before saving.', 'warning');
    if (invoices.some(row => row.sourceDraftId === draftId || row.id === 'draft-' + draftId)) {
      return toast('Already saved. Check Invoice Records before starting another invoice.', 'warning');
    }
    const stale = staleErrandLines(lineItems, errands, invoices, draftId);
    if (stale.length) {
      toast(`Errand already billed or deleted: ${stale.map(li => li.customName || 'Errand').join(', ')}. Remove that line, then save.`, 'warning');
      return;
    }
    if (changedErrands.length) {
      toast(changedErrandText, 'warning');
      return;
    }
    const total = Math.round(grandTotal * 100) / 100;
    const money = splitOverpayment(total, data.paid, data.tip);
    const fingerprint = JSON.stringify([data, lineItems, importBookingId]);
    const existing = duplicateInvoice(invoices, importBookingId, draftId);
    const normName = trimmedName.toLowerCase();
    const sameClient = i => (data.clientId && i.clientId === data.clientId)
      || String(i.toName || '').trim().toLowerCase() === normName;
    const possible = invoices.some(i => !i.bookingId && sameClient(i)
      && Math.abs((Number(i.total) || 0) - total) < 0.01 && i.dateSaved === todayLocalStr());
    const warning = existing || fingerprint === lastSaved
      ? 'An invoice already exists for this booking or draft.'
      : possible ? 'This client already has an invoice for this amount today.'
      : !invoicesCurrent ? 'Invoice sync is incomplete. A duplicate is possible.' : '';
    if (importBookingId && !picked) return toast('Booking unavailable. Check sync or unlink the booking first.', 'warning');
    if (total === 0 && !warning && !tapAgain('zero/' + fingerprint,
      'This invoice is ₱0. Tap Save again only if the visit is free.')) return;
    // A second copy would count the same money twice, so that alone needs another tap.
    if (warning && !tapAgain('save/' + fingerprint, warning + ' Saving again makes a second invoice. Tap Save again only if you want two.')) return;
    const finishSave = startSave();
    setSaving(true);
    try {
      const check = await requiresCheck();
      if (check && !navigator.onLine) return toast('Reconnect to check this draft before saving.', 'warning');
      // Invoice and its errands are saved in one write, also when offline.
      const pendingWrite = addInvoiceWithErrands({
        sourceDraftId: draftId,
        ...(importBookingId ? { bookingId: importBookingId, ...(data.bookingMark ? { bookingMark: data.bookingMark } : {}) } : {}),
        dateSaved:       todayLocalStr(),
        clientId:        data.clientId || null, // U10: for revenue attribution
        gcash:           data.gcash,
        toName:          trimmedName,
        pets:            data.pets,
        baseServiceName: lineItems.map(l => l.customName).filter(Boolean).join(', '),
        total,
        paid:            money.paid,
        tip:             money.tip,

        lineItems:       lineItems.map(item => {
          const line = { ...item, isErrand: isErrandLine(item) };
          delete line._errandAmount;
          return line;
        }),
      }, lineItems.map(item => item._errandId).filter(Boolean), check,
      lineItems.filter(item => item._errandId).map(item => ({ id: item._errandId, clientId: data.clientId, amount: item._errandAmount ?? item.amount })));
      const result = check ? await pendingWrite.then(() => 'synced') : await settleWrite(pendingWrite, {
        onLateError: () => toast('A queued invoice could not sync (an errand may have changed). Check Invoice Records.', 'error', 8000),
      });

      setLastSaved(fingerprint);
      const unchanged = finishSave(result === 'queued' ? pendingWrite : null);
      if (result === 'queued') toast(QUEUED_MESSAGE, 'info');
      else {
        toast(unchanged ? 'Invoice saved to records!' : 'Invoice saved. Later draft edits were kept.');
        peekPal('mango');
      }
    } catch (err) {
      console.error(err);
      toast(err.message === 'Draft already saved' ? 'Already saved. Check Invoice Records. Draft kept.'
        : err.message === 'Errand changed' ? 'An errand changed. Check it before retrying. Draft kept.'
        : 'Save failed. Check your connection. Draft kept.', 'error');
    } finally {
      setSaving(false);
    }
  }, [data, lineItems, grandTotal, addInvoiceWithErrands, toast, saving, invoices, invoicesCurrent,
    importBookingId, draftId, startSave, lastSaved, picked, errands, changedErrands, changedErrandText, resumed, requiresCheck, tapAgain]);

  const { exporting, share: handleShare, download: handleDownload } = useInvoicePicture(invoiceRef, data.toName);

  // CB5: print only the invoice area
  const handlePrint = useCallback(() => {
    const el = invoiceRef.current;
    if (!el) return;
    const win = window.open('', '_blank', 'width=1100,height=980');
    if (!win) return;
    const styleMarkup = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((node) => node.outerHTML)
      .join('\n');

    const clone = el.cloneNode(true);

    win.document.write(`
      <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Invoice — ${escapeHtml(data.toName || 'invoice')}</title>
        ${styleMarkup}
        <style>
          @page { margin: 0; }
          body {
            margin: 0;
            background: #fcff63;
            display: flex;
            justify-content: center;
            padding: 24px;
          }
          .inv-preview-outer {
            width: ${PREVIEW_CARD_WIDTH}px !important;
            max-width: ${PREVIEW_CARD_WIDTH}px !important;
            min-height: auto !important;
            padding: 24px 16px !important;
            box-sizing: border-box !important;
            background-size: cover !important;
            overflow: visible !important;
          }
          .inv-white-card {
            width: 100% !important;
            max-width: 100% !important;
            padding: 48px 44px 44px !important;
          }
        </style>
      </head>
      <body>${clone.outerHTML}</body></html>
    `);
    win.document.close();
    setTimeout(() => { win.print(); win.close(); }, 400);
  }, [data.toName]);

  const handleReset = useCallback(() => {
    if (!tapAgain('start-over', 'This clears the invoice you are making. Saved invoices stay. Tap Start over again.')) return;
    setMoreOpen(false);
    complete();
    setData({ gcash: defaultGcash, clientId: '', toName: '', pets: '', paid: 0, tip: 0 });
    setLineItems([newLineItem()]);
    setImportBookingId('');
    setTyping(false);
    setOpenLines({});
    setFolds({});
  }, [defaultGcash, complete, tapAgain]);

  const pickBooking = id => {
    if (saving) return false;
    if (!id) { setImportBookingId(''); return; }
    const row = choices.bookings.find(item => item.id === id);
    if (!row) return false;
    // A client chosen from the profile (or the quick-select) is not separate
    // work when the booking belongs to that same client. Only ask when picking
    // this booking would replace lines, payments or a different client's details.
    const sameClient = data.clientId && data.clientId === row.booking.clientId;
    const noClient = !data.clientId && !data.toName && !data.pets;
    if (draft.status === 'Draft resumed' || importBookingId || data.paid || data.tip ||
      lineItems.some(item => !item._errandId && (item.customName || item.customRate)) || !(sameClient || noClient)) {
      if (!startSeparate()) return false;
      return importFromBooking(id);
    }
    importFromBooking(id, lineItems.filter(item => item._errandId));
  };

  // ── What to show ───────────────────────────────────────────────────────────
  const isBlankLine = li => !isErrandLine(li) && !li.customName && !li.customRate;
  const onlyBlank = lineItems.length === 1 && isBlankLine(lineItems[0]);
  // Before anything is picked, only step 1 is on screen.
  const started = typing || !!(data.clientId || importBookingId || data.toName || data.pets || data.paid || data.tip)
    || !onlyBlank || !!lineItems[0]?.note || !!lineItems[0]?.subtitle || data.gcash !== defaultGcash;
  const saved = !!lastSaved && lastSaved === JSON.stringify([data, lineItems, importBookingId]);
  const shownWarning = saved ? billingWarning(picked?.booking, false) : statusWarning;
  const fold = (name, open) => ({
    open,
    summary: { onClick: event => { event.preventDefault(); setFolds(f => ({ ...f, [name]: !open })); } },
  });
  const clientFold = fold('client', folds.client ?? false);
  const namesFold = fold('names', folds.names ?? !data.toName);
  const servicesFold = fold('services', folds.services ?? onlyBlank);
  const paymentFold = fold('payment', folds.payment ?? false);
  const keepOpen = name => setFolds(f => (f[name] ? f : { ...f, [name]: true }));
  const addOwnLine = () => {
    const line = onlyBlank ? lineItems[0] : newLineItem();
    if (!onlyBlank) setLineItems(p => [...p, line]);
    setOpenLines({ [line.id]: true });
    setFolds(f => ({ ...f, services: false }));
  };

  // Keep the part being edited in sight in the preview.
  const shownRef = useRef({ data, lineItems });
  useEffect(() => {
    const before = shownRef.current;
    shownRef.current = { data, lineItems };
    const live = liveRef.current;
    if (!live || live.scrollHeight <= live.clientHeight + 1) return;
    const line = lineItems.findIndex((item, i) => item !== before.lineItems[i]);
    const find = selector => live.querySelector(selector);
    let target;
    if (data.clientId !== before.data.clientId || lineItems.length < before.lineItems.length) target = null;
    else if (line >= 0) target = live.querySelectorAll('.inv-tbl-row')[line];
    else if (data.paid !== before.data.paid || data.tip !== before.data.tip) target = find('.inv-balance-row');
    else if (data.toName !== before.data.toName || data.pets !== before.data.pets) target = find('.inv-to-name');
    else if (data.gcash === before.data.gcash) return;
    if (!target) { live.scrollTop = 0; return; }
    const box = live.getBoundingClientRect();
    const spot = target.getBoundingClientRect();
    live.scrollTop += spot.top + spot.height / 2 - box.top - box.height / 2;
  }, [data, lineItems]);

  const runMore = action => {
    setMoreOpen(false);
    if (changedErrands.length) toast(changedErrandText, 'warning');
    else action();
  };

  return (
    <>
      <style>{`
        /* Floating bar */
        .inv-mobile-spacer { display: none; }

        @media (max-width: 768px) {
          .inv-mobile-action-bar {
            display: flex;
            position: fixed;
            bottom: calc(64px + env(safe-area-inset-bottom, 0px));
            left: 10px; right: 10px;
            background: rgba(255, 255, 255, 0.74);
            backdrop-filter: blur(12px) saturate(180%);
            -webkit-backdrop-filter: blur(12px) saturate(180%);
            padding: 10px 12px;
            border-radius: 16px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(0, 0, 0, 0.05);
            z-index: 90;
            gap: 8px;
            align-items: center;
          }
          .inv-mobile-spacer { display: block; }
        }
      `}</style>

      {onBackToClient && (
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: '10px', minHeight: '44px' }} onClick={onBackToClient}>
          ← Back to {backClientName || 'client'}
        </button>
      )}
      <div className="ph">
        <div>
          <h1>Invoice Builder</h1>
          <p>{started ? 'Check it, save it, then share it.' : 'Pick a booking and the invoice fills itself in.'}</p>
        </div>
        <HeadPal name="mango" on="invoices" />
      </div>

      <DraftBar busy={saving} draft={draft} resume={entry => {
        bookingHandoffRef.current = true;
        setData(entry.data);
        setLineItems(entry.lineItems);
        setImportBookingId(entry.importBookingId);
        setTyping(true);
        refold();
      }} />
      <div className="inv-layout">

        {/* ══ LEFT: FORM ══ */}
        <div className="inv-form">

          {/* ── STEP 1: booking or client ── */}
          <h2 className="inv-step">1. Who is it for?</h2>
          {!importBookingId && data.clientId && (
            <BillingPicker rows={choices.clients} selected={data.clientId} choose={selectClient} />
          )}
          <BillingPicker bookings main={!started} rows={choices.bookings} selected={importBookingId} choose={pickBooking} />
          {shownWarning && <p className="day-warning" role="status">{shownWarning}</p>}
          {!invoicesCurrent && <p className="day-warning">Waiting for sync. Existing invoices may be missing.</p>}
          {!data.clientId && (
            <details className="money-fold" open={clientFold.open}>
              <summary {...clientFold.summary}>{started ? 'Pick a saved client instead' : 'No booking? Pick a client'}</summary>
              {quickClients.length > 0 && (
                <div className="inv-chips" role="group" aria-label="Recent clients">
                  {quickClients.map(c => (
                    <button key={c.id} type="button" className="btn btn-ghost" onClick={() => selectClient(c.id)}>{c.name}</button>
                  ))}
                </div>
              )}
              <BillingPicker rows={choices.clients} selected={data.clientId} choose={selectClient} />
              {!started && (
                <button type="button" className="btn btn-ghost inv-wide" onClick={() => { setTyping(true); refold(); }}>
                  Someone new: type it myself
                </button>
              )}
            </details>
          )}

          {!started && <NotInvoiced onPick={pickBooking} />}
          {!started && <button type="button" className="btn btn-ghost inv-wide inv-saved" onClick={() => go('records')}>
            See saved invoices{unpaidTotal > 0 && ` · ₱${peso(unpaidTotal)} unpaid`}{checks.size > 0 && ` · ${checks.size} to check`}
          </button>}
          {started && <>
          <details className="money-fold" open={namesFold.open}>
            <summary {...namesFold.summary}>Name, pets and GCash number</summary>
            {importBookingId && data.clientId && (
              <BillingPicker rows={choices.clients} selected={data.clientId} choose={selectClient} />
            )}
            <div className="fg">
              <label htmlFor="inv-to-name">Client name</label>
              <input id="inv-to-name" type="text" value={data.toName}
                onChange={e => { keepOpen('names'); setData({ ...data, toName: e.target.value }); }} />
            </div>
            <div className="fg">
              <label htmlFor="inv-pets">Pets</label>
              <input id="inv-pets" type="text" value={data.pets} placeholder="Buster, Luna…"
                onChange={e => { keepOpen('names'); setData({ ...data, pets: e.target.value }); }} />
            </div>
            <div className="fg">
              <label htmlFor="inv-gcash">Your GCash number</label>
              <NumericInput
                id="inv-gcash"
                value={data.gcash}
                maxLength={11}
                fallbackValue=""
                preserveLeadingZeros
                onValueChange={(raw) => { keepOpen('names'); setData({ ...data, gcash: raw }); }}
              />
            </div>
          </details>

          {/* ── STEP 2: services ── */}
          <h2 className="inv-step">2. Check the services</h2>
          {bookingAmount > 0 && <p className="day-warning" role="status">
            The booking says ₱{peso(bookingAmount)}, this invoice says ₱{peso(servicesTotal)}. Check the rates and discounts.
          </p>}

          {changedErrands.map(row => (
            <div className="inv-errands" role="status" key={row.line.id}>
              <span>{row.line.customName || 'Errand'} {row.kind === 'amount'
                ? `is now ₱${peso(row.errand.amount)}` : `now belongs to ${clients.find(c => c.id === row.errand.clientId)?.name || 'no client'}`}.</span>
              <button type="button" className="btn btn-dark" onClick={() => fixErrand(row)}>{row.kind === 'amount' ? 'Update' : 'Take off'}</button>
            </div>
          ))}

          {/* Errands not billed yet */}
          {(errandsToImport.length > 0 || importedErrandCount > 0) && (
            <div className="inv-errands">
              {errandsToImport.length > 0 && <>
                <span>{errandsToImport.length === 1 ? '1 errand' : `${errandsToImport.length} errands`} not billed yet
                  · ₱{peso(errandsToImport.reduce((sum, e) => sum + Number(e.amount), 0))}</span>
                <button type="button" className="btn btn-dark" onClick={handleImportErrands}>Add</button>
              </>}
              {importedErrandCount > 0 && <>
                <span>{importedErrandCount === 1 ? '1 errand' : `${importedErrandCount} errands`} on this invoice</span>
                <button type="button" className="btn btn-ghost" onClick={handleClearErrands}>Take off</button>
              </>}
            </div>
          )}

          {lineItems.map((li, idx) => {
            const c = lineCalcs[idx];
            if (!c) return null;
            const isOpen = !!openLines[li.id];
            if (onlyBlank && !isOpen) return null; // "Add a service" below is the way in
            const name = li.customName || 'No service name';
            if (!isOpen) return (
              <div key={li.id} className="inv-line">
                <div className="inv-line-text">
                  <strong>{name}</strong>
                  <small>
                    {li.isErrand
                      ? (Array.isArray(li.items) && li.items.filter(Boolean).map(it => it.title).filter(Boolean).join(', ')) || 'Errand'
                      : `${li.days} ${Number(li.days) === 1 ? 'day' : 'days'} × ₱${peso(c.rate)}`}
                    {li.note ? ` ${li.note}` : ''}
                  </small>
                  {c.discountAmount > 0 && !li.isErrand && <small className="inv-line-off">₱{peso(c.discountAmount)} off{li.discountLabel ? ` · ${li.discountLabel}` : ''}</small>}
                </div>
                <strong className="inv-line-amount">₱{peso(c.finalAmount)}</strong>
                <button type="button" className="btn btn-ghost" aria-label={`Edit ${name}`}
                  onClick={() => setOpenLines(o => ({ ...o, [li.id]: true }))}>
                  <Pencil size={14} /> Edit
                </button>
              </div>
            );
            return (
              <div key={li.id} className="inv-line-edit">
                <div className="fg">
                  <label htmlFor={`${li.id}-name`}>{li.isErrand ? 'Errand' : 'Service'}</label>
                  <input id={`${li.id}-name`} type="text" value={li.customName} placeholder="e.g. Twice-a-day Visit" onChange={e => setLine(li.id, { customName: e.target.value })} />
                </div>
                {!li.isErrand ? <>
                  <div className="inv-pair">
                    <div className="fg">
                      <label htmlFor={`${li.id}-days`}>Days</label>
                      <NumericInput
                        id={`${li.id}-days`}
                        value={li.days}
                        min={1}
                        fallbackValue="1"
                        onValueChange={(raw) => setLine(li.id, { days: Math.max(1, Number.parseInt(raw || '1', 10) || 1) })}
                      />
                    </div>
                    <div className="fg">
                      <label htmlFor={`${li.id}-rate`}>₱ per day</label>
                      <NumericInput
                        id={`${li.id}-rate`}
                        allowDecimal
                        value={li.customRate}
                        min={0}
                        fallbackValue=""
                        placeholder="0"
                        onValueChange={(raw) => setLine(li.id, { customRate: raw })}
                      />
                    </div>
                  </div>
                </> : (
                  <div className="fg">
                    <label htmlFor={`${li.id}-amount`}>Errand total (₱)</label>
                    <NumericInput
                      id={`${li.id}-amount`}
                      allowDecimal
                      value={li.amount}
                      min={0}
                      fallbackValue=""
                      placeholder="0"
                      onValueChange={(raw) => setLine(li.id, { amount: Number(raw) || 0 })}
                    />
                  </div>
                )}
                <details className="money-fold">
                  <summary>{(li.isErrand ? 'Small text' : 'Dates, small text, discount') + (lineItems.length > 1 ? ', move or remove' : '')}</summary>
                  {!li.isErrand && (
                    <div className="fg">
                      <label htmlFor={`${li.id}-note`}>Dates</label>
                      <input id={`${li.id}-note`} type="text" value={li.note} placeholder="e.g. (March 28-29)" onChange={e => setLine(li.id, { note: e.target.value })} />
                    </div>
                  )}
                  <div className="fg">
                    <label htmlFor={`${li.id}-sub`}>Small text under the name</label>
                    <input id={`${li.id}-sub`} type="text" value={li.subtitle} placeholder="e.g. (up to 2 cats)" onChange={e => setLine(li.id, { subtitle: e.target.value })} />
                  </div>
                  {!li.isErrand && <>
                    <div className="fg">
                      <label htmlFor={`${li.id}-disc`}>Discount</label>
                      <select id={`${li.id}-disc`} value={li.discountMode} onChange={e => setLine(li.id, { discountMode: e.target.value, discountValue: 0 })}>
                        {DISC_MODES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                        {li.discountMode === 'rate_percent' && <option value="rate_percent">% off per day (legacy)</option>}
                        {li.discountMode === 'total_percent' && <option value="total_percent">% off total (legacy)</option>}
                      </select>
                    </div>
                    {li.discountMode !== 'none' && <>
                      <div className="fg">
                        <label htmlFor={`${li.id}-off`}>{li.discountMode.includes('percent') ? '% off' : '₱ off'}</label>
                        <NumericInput
                          id={`${li.id}-off`}
                          allowDecimal
                          value={li.discountValue}
                          min={0}
                          max={li.discountMode.includes('percent') ? 100 : undefined}
                          fallbackValue="0"
                          onValueChange={(raw) => setLine(li.id, { discountValue: Math.round(Math.max(0, Number.parseFloat(raw) || 0) * 100) / 100 })}
                        />
                      </div>
                      <div className="fg">
                        <label htmlFor={`${li.id}-why`}>Discount name on the invoice</label>
                        <input id={`${li.id}-why`} type="text" value={li.discountLabel} placeholder="e.g. Courtesy Discount" onChange={e => setLine(li.id, { discountLabel: e.target.value })} />
                      </div>
                    </>}
                  </>}
                  {lineItems.length > 1 && (
                    <div className="inv-line-tools">
                      {idx > 0 && (
                        <button type="button" className="btn btn-ghost"
                          onClick={() => setLineItems(p => { const a = [...p]; [a[idx-1], a[idx]] = [a[idx], a[idx-1]]; return a; })}>
                          Move up
                        </button>
                      )}
                      {idx < lineItems.length - 1 && (
                        <button type="button" className="btn btn-ghost"
                          onClick={() => setLineItems(p => { const a = [...p]; [a[idx], a[idx+1]] = [a[idx+1], a[idx]]; return a; })}>
                          Move down
                        </button>
                      )}
                      <button type="button" className="btn btn-danger" onClick={() => setLineItems(p => p.filter(x => x.id !== li.id))}>
                        <Trash2 size={14} /> Remove
                      </button>
                    </div>
                  )}
                </details>
                <div className="inv-line-done">
                  <span>
                    ₱{peso(c.finalAmount)}
                    {c.discountAmount > 0 && !li.isErrand && <small> (₱{peso(c.discountAmount)} off)</small>}
                  </span>
                  <button type="button" className="btn btn-ghost" onClick={() => setOpenLines(o => ({ ...o, [li.id]: false }))}>
                    <Check size={15} /> Done
                  </button>
                </div>
              </div>
            );
          })}

          <details className="money-fold" open={servicesFold.open}>
            <summary {...servicesFold.summary}>{onlyBlank ? 'Add a service or other charge' : 'Add another service or charge'}</summary>
            <div className="inv-chips">
              {servicePresets.map((p) => (
                <button key={p.id} type="button" className="btn btn-ghost" onClick={() => handleAddPresetLine(p)}>
                  <Plus size={13} /> {p.name} ₱{peso(p.rate)}
                </button>
              ))}
              <button type="button" className="btn btn-ghost" onClick={addOwnLine}>
                <Plus size={13} /> Something else
              </button>
            </div>
          </details>

          <div className="inv-total" role="status">
            <span>Total</span>
            <strong>₱{peso(grandTotal)}</strong>
          </div>

          {/* ── STEP 3: money already received ── */}
          <details className="money-fold" open={paymentFold.open}>
            <summary {...paymentFold.summary}>
              {shownMoney.paid > 0 || shownMoney.tip > 0
                ? `Paid ₱${peso(shownMoney.paid)}${shownMoney.tip > 0 ? ` · Tip ₱${peso(shownMoney.tip)}` : ''} · ₱${peso(balance)} left`
                : 'Already paid? Add it here'}
            </summary>
            <div className="fg">
              <label htmlFor="inv-paid">Amount paid (₱)</label>
              <div className="inv-money">
                <NumericInput
                  id="inv-paid"
                  allowDecimal
                  min={0}
                  fallbackValue="0"
                  value={data.paid}
                  onValueChange={raw => setData(d => ({ ...d, paid: Math.round(Math.max(0, Number(raw) || 0) * 100) / 100 }))}
                />
                <button type="button" className="btn btn-ghost"
                  onClick={() => setData(d => ({ ...d, paid: Math.round(grandTotal * 100) / 100 }))}>
                  Paid in full
                </button>
              </div>
            </div>
            <div className="fg">
              <label htmlFor="inv-tip">Tip (₱)</label>
              <div className="inv-money">
                <NumericInput
                  id="inv-tip"
                  allowDecimal
                  min={0}
                  fallbackValue="0"
                  value={data.tip}
                  placeholder="0"
                  onValueChange={raw => setData(d => ({ ...d, tip: Math.round(Math.max(0, Number(raw) || 0) * 100) / 100 }))}
                />
                {[10, 15].map(pct => (
                  <button key={pct} type="button" className="btn btn-ghost"
                    onClick={() => setData(d => ({ ...d, tip: percentageTip(grandTotal, pct) }))}>
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          </details>
          {shownMoney.extra > 0 && (
            <p className="day-warning" role="status">Paid is more than the total. The extra ₱{peso(shownMoney.extra)} counts as a tip.</p>
          )}
          {/* Keeps the last field clear of the Save bar on phones */}
          <div className="inv-mobile-spacer" style={{ height: '80px' }} />
          </>}
        </div>

        {/* ══ RIGHT: INVOICE PREVIEW ══ */}
        <div className={'inv-live' + (started ? '' : ' waiting')} ref={liveRef} role="region" aria-label="Invoice preview" tabIndex={0}>
        <div className="inv-live-size">
        <InvoiceCard ref={invoiceRef} gcash={data.gcash} ownGcash={defaultGcash}
          toName={data.toName} pets={data.pets} lineItems={lineItems} paid={shownMoney.paid} tip={shownMoney.tip} />
        </div>
        </div>
      </div>

      {/* ── SAVE, SHARE, MORE: the only place for these on every screen size ── */}
      {started && <div className="inv-mobile-action-bar">
        <button type="button" className={`btn ${saved ? 'btn-ghost' : 'btn-lime'}`} onClick={handleSave} disabled={saving}>
          {saved && <Check size={16} />} {saving ? 'Saving…' : saved ? 'Saved' : 'Save'}
        </button>
        {saved && <button type="button" className="btn btn-lime" onClick={handleShare} disabled={exporting}>
          <Share2 size={16} /> {exporting ? 'Working…' : 'Share'}
        </button>}
        <button type="button" className="btn btn-ghost" onClick={() => setMoreOpen(true)}>Picture &amp; more</button>
      </div>}

      {moreOpen && <Sheet title="Picture, print or start over" close={() => setMoreOpen(false)}>
        <div className="inv-more">
          {!saved && <button type="button" className="btn btn-ghost" disabled={exporting} onClick={() => runMore(handleShare)}>
            <Share2 size={16} /> Share without saving
          </button>}
          <button type="button" className="btn btn-ghost" disabled={exporting} onClick={() => runMore(handleDownload)}>
            <Download size={16} /> {exporting ? 'Working…' : 'Save picture to phone'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => runMore(handlePrint)}>
            <Printer size={16} /> Print
          </button>
          <button type="button" className="btn btn-danger" disabled={saving} onClick={handleReset}>
            <RotateCcw size={16} /> Start over
          </button>
        </div>
      </Sheet>}

    </>
  );
}
