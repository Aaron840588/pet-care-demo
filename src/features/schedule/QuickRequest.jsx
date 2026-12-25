import DraftBar from '../../components/DraftBar';
import { useDraft } from '../../utils/useDraft';
import CapacityHelp from './CapacityHelp';
import { sameRequest } from '../../utils/daySafety';
import { useMemo, useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { Sheet } from '../../components/VisitTools';
import { useToast } from '../../components/Toast';
import { useData } from '../../store/DataContext';
import { useBackClose } from '../../utils/useBackClose';
import { useTapAgain } from '../../utils/useTapAgain';
import { fmtDate, fmtDayLabel, generateDateRange } from '../../utils/dates';
import { useToday } from '../../utils/useToday';
import { dailyLimit } from '../../utils/visitPlanning';
import { reviewSchedule } from '../../utils/workload';
import { calcDaySubtotal, emptyDiscount } from '../../utils/calculations';
import { getVisitDateBounds, getServiceLabel, makeDay } from '../../utils/scheduleLogic';
import { requestBooking, requestContact, sameName } from '../../utils/tentativeRequests';
import { groupPost, messengerForm, otherNumber, parseReply } from '../../utils/messengerForm';
import CopyButton from '../../components/CopyButton';
import { confirmationMessage, priceMessage } from '../../utils/bookingMessages';
import { noteField, petsFromText, petsLine } from '../../utils/petsFromText';
import { extractPhone } from '../../utils/phone';
import { feedsCurrent } from '../../utils/liveReads';
import { QUEUED_MESSAGE, settleWrite } from '../../utils/offlineWrite';
import { peso } from '../../utils/peso';

const NEW = 'new';
const serviceKey = service => service.name + '|' + service.price;

// Quick capture of an inquiry as a tentative, date-only booking.
// Someone new is saved by name only; a client profile is made when confirming.
export function RequestSheet({ close, onSaved, days: initialDays, clientId: initialClient = '' }) {
  const { bookings, clients, services, addBooking, isDemo, feeds, draftOwner } = useData();
  const toast = useToast();
  const today = useToday();
  const [planned,setPlanned] = useState(initialDays);
  const firstService = planned?.[0]?.service;
  const [initial] = useState(() => ({
    who: initialClient,
    start: planned?.[0]?.date || today,
    end: planned?.at(-1)?.date || today,
    service: firstService || (services[0] ? serviceKey(services[0]) : ''),
  }));
  const [who, setWho] = useState(initial.who);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [service, setService] = useState(initial.service);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  // Messenger helper: only for a request opened without chosen days or client.
  const messenger = !initialDays && !initialClient;
  const [paste, setPaste] = useState('');
  const [filled, setFilled] = useState(null); // what a reply left for the sitter to check
  const [manual, setManual] = useState('');
  const pasteBox = useRef(null);
  const filledBox = useRef(null);
  const filledAt = useRef(0);
  const draft = useDraft('request',{ who,name,contact,start,end,service,note,planned,paste,filled },
    name || clients.find(c=>c.id===who)?.name || 'Booking request');
  const requestId = draft.id;
  function resume(row) {
    setWho(row.who); setName(row.name); setContact(row.contact);
    setStart(row.start); setEnd(row.end); setService(row.service);
    setNote(row.note); setPlanned(row.planned);
    // Drafts saved before the Messenger helper have neither field.
    setPaste(row.paste || ''); setFilled(row.filled || null);
  }

  async function copyText(text, done) {
    try {
      await navigator.clipboard.writeText(text);
      setManual('');
      toast(done);
    } catch { setManual(text); }
  }
  function fill(event) {
    if (saving || !paste.trim()) return;
    const reply = parseReply(paste, { today, clients, services });
    // A second reply may be from someone else: never mix it with the first one.
    const again = !!filled;
    const nextWho = reply.clientId || (reply.name ? NEW : again ? '' : who);
    // On a first fill, anything the reply lacks stays as the sitter left it.
    setWho(nextWho);
    if (reply.name || again) setName(reply.name);
    if (reply.contact || again) setContact(reply.contact);
    if (reply.note || again) setNote(reply.note);
    // What the reply does not clearly give, the sitter chooses: a default or the last
    // reply's dates or price must not be saved by accident. On a first fill,
    // a service or dates they already picked stay.
    const nextService = reply.service || (!again && service !== initial.service ? service : '');
    setService(nextService);
    const picked = !again && (planned || (start >= today && (start !== initial.start || end !== initial.end)));
    let gaps = !!planned;
    if (!reply.dates.length && !picked) {
      gaps = false;
      setStart('');
      setEnd('');
      setPlanned(undefined);
    }
    if (reply.dates.length) {
      const first = reply.dates[0], last = reply.dates.at(-1);
      gaps = generateDateRange(first, last, 121).length !== reply.dates.length;
      setStart(first);
      setEnd(last);
      setPlanned(gaps ? reply.dates.map(date => makeDay(date, nextService)) : undefined);
    }
    // A saved client's contact is not part of a request, so point it out.
    const match = clients.find(c => c.id === reply.clientId);
    const unsaved = match && reply.contact && !match.contact && !match.phone;
    const nextName = reply.name || (again ? '' : name.trim());
    const noWho = !(nextWho === NEW ? nextName : nextWho), noDates = !reply.dates.length && !picked, noService = !nextService;
    setFilled({ planned: gaps, noWho, noDates, noService, checks: [noWho && 'Name not found. Choose who is asking.', ...reply.checks,
      noService && !reply.serviceText && 'No service found. Choose it below.',
      unsaved && `${match.name} has no saved number. Add ${reply.contact} in Clients.`].filter(Boolean) });
    filledAt.current = event.timeStamp;
    pasteBox.current.open = false;
    requestAnimationFrame(() => {
      filledBox.current?.focus({ preventScroll: true });
      pasteBox.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function changeDates(event) {
    // Ignore the second tap of a double tap on "Fill in details".
    if (event.timeStamp - filledAt.current < 600) return;
    setStart(planned[0].date);
    setEnd(planned.at(-1).date);
    setPlanned(undefined);
    setFilled({ ...filled, planned: false, everyDay: true });
  }
  const synced = isDemo || (navigator.onLine && feedsCurrent(feeds, ['bookings']));

  const dates = useMemo(() => planned ? planned.map(day => day.date)
    : end >= start ? generateDateRange(start, end, 121) : [], [planned, start, end]);
  const days = useMemo(() => dates.map(date => {
    const day = makeDay(date, service);
    delete day.time;
    return day;
  }), [dates, service]);
  const client = clients.find(c => c.id === who);
  const review = useMemo(() => reviewSchedule(bookings, days, today, null, client?.id || '',
    dailyLimit(draftOwner), synced), [bookings, days, today, client, draftOwner, synced]);
  const warnings = review.filter(row => !row.fits);
  const total = days.reduce((sum, day) => sum + calcDaySubtotal(day), 0);
  const known = who === NEW ? clients.find(c => sameName(c.name, name)) : null;
  const tooMany = dates.length > 120;
  const ready = synced && !saving && days.length && !tooMany && service &&
    (who === NEW ? name.trim() : client);

  // Hide a "Choose ..." line once the sitter has chosen what the reply left blank.
  const checks = (filled?.checks || []).filter(line => !(
    (filled.noWho && (who === NEW ? name.trim() : who) && line.endsWith('Choose who is asking.'))
    || (filled.noDates && days.length && line.endsWith('Choose them below.'))
    || (filled.noService && service && line.endsWith('Choose it below.'))));

  // Closing keeps the draft. Ask for a second tap only while it is not on the phone.
  const tapAgain = useTapAgain();
  const tryClose = () => {
    if (saving) return false;
    const dirty = name.trim() || contact.trim() || note.trim() || paste.trim()
      || who !== initial.who || planned !== initialDays
      || (!planned && (start !== initial.start || end !== initial.end))
      || service !== initial.service;
    if (dirty || draft.resumed) {
      if (!draft.safeToLeave()) {
        if (!tapAgain('close', 'Not saved yet. Tap Close again to leave.')) return false;
      } else toast('Kept in Unfinished drafts.', 'info');
    }
    close();
  };
  useBackClose(true, tryClose);

  const save = async () => {
    if (!ready) return;
    if (bookings.some(b => b.sourceDraftId === requestId || b.id === 'draft-' + requestId)) {
      toast('This request is already saved. Check Schedule.', 'info');
      close();
      return;
    }
    // A saved client's request has no contact field. Keep a pasted number that is new.
    const digits = value => extractPhone(value).slice(-10);
    const newContact = filled && client && contact.trim() && !note.includes(contact.trim())
      && !(digits(contact) && [client.contact, client.phone].some(saved => digits(saved) === digits(contact)));
    const noteToSave = newContact ? [note.trim(), 'Other contact: ' + contact.trim()].filter(Boolean).join('\n') : note;
    setSaving(true);
    try {
      // On weak signal Firestore waits for the server; the booking is already
      // kept on the phone, so close instead of sitting on "Saving…".
      const finish = draft.startSave();
      const verify = await draft.requiresCheck();
      if (verify && !isDemo && !navigator.onLine) {
        setSaving(false);
        return toast('Reconnect to verify this request. Your draft stays here.', 'warning');
      }
      const write = addBooking(requestBooking({
        client, name, contact, note: noteToSave, days, requestId,
        ...getVisitDateBounds(days), total, discount: emptyDiscount,
      }), verify);
      const outcome = verify ? await write.then(()=>'synced') : await settleWrite(write, {
        onLateError: () => toast('A queued request could not sync. Check Schedule.', 'error', 8000),
      });
      finish(outcome === 'queued' ? write : null);
      toast(outcome === 'queued' ? QUEUED_MESSAGE : `Saved. ${client?.name || name.trim()} is under To confirm.`,
        outcome === 'queued' ? 'info' : undefined);
      onSaved?.();
      close();
    } catch (error) {
      console.error(error);
      if (/Draft already saved/i.test(error?.message || '')) {
        toast('This request was already saved. Check Schedule before trying again.', 'warning');
      } else {
        toast('Could not save. Check your connection and try again.', 'error');
      }
      setSaving(false);
    }
  };

  return (
    <Sheet title="Booking request" close={tryClose}>
      <DraftBar draft={draft} resume={resume} busy={saving} />
      {messenger && <details className="messenger-fill" ref={pasteBox}>
        <summary>Fill from Messenger, or copy the form</summary>
        <div className="messenger-copy">
          <button type="button" className="btn btn-ghost" disabled={saving}
            onClick={() => copyText(messengerForm(services), 'Form copied. Paste it in Messenger.')}>Copy booking form</button>
          <button type="button" className="btn btn-ghost" disabled={saving}
            onClick={() => copyText(groupPost(services), 'Post copied. Review it before posting.')}>Copy group post</button>
        </div>
        {manual && <textarea aria-label="Text to copy" readOnly rows={5} value={manual} onFocus={e => e.target.select()} />}
        <label>Paste their reply<textarea aria-label="Paste their reply" disabled={saving} rows={4} value={paste}
          autoComplete="off" onChange={e => setPaste(e.target.value)} /></label>
        <button type="button" className="btn btn-lime messenger-use" disabled={saving || !paste.trim()} onClick={fill}>Fill in details</button>
      </details>}
      {filled && <div className="messenger-check" role="status" tabIndex={-1} ref={filledBox}>
        {checks.length
          ? <><strong>Check before saving</strong><ul>{checks.map((line, i) => <li key={i}>{line}</li>)}</ul></>
          : 'Filled in. Check the details before saving.'}
      </div>}
      <p>Hold the dates while you wait for their answer. Nothing is sent to the client.</p>
      <label>Who is asking?
        <select disabled={saving} value={who} onChange={e => setWho(e.target.value)}>
          <option value="">Choose a client</option>
          <option value={NEW}>Someone new (not a client yet)</option>
          {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {who === NEW && <>
        <label>Name<input disabled={saving} value={name} maxLength={80} autoComplete="off"
          onChange={e => setName(e.target.value)} /></label>
        {known && <p role="status">{known.name} is already a client. You can pick them above.</p>}
        <label>Contact (optional)<input disabled={saving} value={contact} maxLength={80} inputMode="tel"
          autoComplete="off" onChange={e => setContact(e.target.value)} /></label>
      </>}
      {planned
        ? <>
            <p>{dates.map(fmtDayLabel).join(' · ')}</p>
            {filled?.planned && <button type="button" className="btn btn-ghost" disabled={saving} onClick={changeDates}>Change dates</button>}
          </>
        : <div className="wl-range">
            <label>From<input disabled={saving} type="date" value={start} onChange={e => {
              const value = e.target.value;
              setStart(value);
              if (!end || end < value || start === end) setEnd(value);
            }} /></label>
            <label>Through<input disabled={saving} type="date" value={end} min={start} onChange={e => setEnd(e.target.value)} /></label>
          </div>}
      {filled?.everyDay && <p role="status">Every day between these dates is now included.</p>}
      <label>Service<select disabled={saving} value={service} onChange={e => setService(e.target.value)}>
        {!service && <option value="">Choose a service</option>}
        {service && !services.some(s => serviceKey(s) === service) &&
          <option value={service}>{service.split('|')[0]} · saved rate</option>}
        {services.map(s => <option key={s.id} value={serviceKey(s)}>{s.name} · ₱{peso(s.price)}</option>)}
      </select></label>
      <label>Note (optional)<textarea disabled={saving} rows={filled ? 4 : 2} value={note} maxLength={filled ? 4500 : 500}
        placeholder="e.g. Asked on Messenger, 2 cats" onChange={e => setNote(e.target.value)} /></label>
      {!days.length ? <p role="alert">Choose the dates.</p>
        : tooMany ? <p role="alert">Choose up to 120 dates per request.</p>
        : !service ? <p role="alert">Choose a service.</p>
        : <p role="status"><strong>{days.length} {days.length === 1 ? 'date' : 'dates'} · ₱{peso(total)} before discounts</strong>
          {'\n'}{!synced ? 'Reconnect to check availability and save.'
            : warnings.length ? warnings.slice(0, 3).map(row => fmtDate(row.date) + ': ' + row.reasons.join(', ')).join('\n')
              + (warnings.length > 3 ? `\nAnd ${warnings.length - 3} more dates` : '')
            : 'All dates fit your daily limit.'}</p>}
      {!!days.length && !tooMany && service && total > 0 && <CopyButton className="btn btn-ghost sheet-copy"
        text={priceMessage({ name: client?.name || name, dates, service, total })}>Copy price message</CopyButton>}
      {!!warnings.length && service && <CapacityHelp {...{bookings,days,today,warnings,synced}} limit={dailyLimit(draftOwner)} clientId={client?.id} />}
      <div className="pc-buttons phase-save">
        <button type="button" className="btn btn-ghost" disabled={saving} onClick={tryClose}>Close</button>
        <button type="button" className="btn btn-lime" disabled={!ready} onClick={save}>
          {saving ? 'Saving…' : 'Save request'}
        </button>
      </div>
    </Sheet>
  );
}

// Confirming links the request to a client. Existing bookings keep their client.
export function ConfirmRequestSheet({ booking, close }) {
  const { clients, updateBooking, bookings, isDemo, feeds } = useData();
  const toast = useToast();
  const matches = clients.filter(c => sameName(c.name, booking.clientName));
  const initialContact = useMemo(() => requestContact(booking.notes), [booking.notes]);
  // The same name with another number can be another home: then they choose.
  const [differs] = useState(() => matches.length === 1 && otherNumber(matches[0], initialContact));
  const match = matches.length === 1 && !differs ? matches[0] : null;
  const [who, setWho] = useState(match?.id || (matches.length ? '' : NEW));
  const [name, setName] = useState(booking.clientName || '');
  const [contact, setContact] = useState(initialContact);
  // What the client wrote in the form, so the sitter does not type it again.
  const [initialPets] = useState(() => petsLine(petsFromText(noteField(booking.notes, 'Pets'), true)));
  const [initialAddress] = useState(() => noteField(booking.notes, 'Address'));
  const [pets, setPets] = useState(initialPets);
  const [address, setAddress] = useState(initialAddress);
  const petRows = petsFromText(pets);
  const [saving, setSaving] = useState(false);
  const [clientDraft] = useState(uuid);
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const synced = isDemo || (navigator.onLine && ['bookings', 'clients', 'invoices'].every(key => feeds[key] === 'live'));
  const client = clients.find(c => c.id === who);
  const known = who === NEW ? clients.find(c => sameName(c.name, name)) : null;
  const current = bookings.find(b => b.id === booking.id);
  const changed = !sameRequest(booking, current) || current.status !== 'tentative';
  const ready = synced && !saving && !pending && !changed && (who === NEW ? name.trim() : client);

  const tapAgain = useTapAgain();
  const tryClose = () => {
    if (saving) return false;
    if (!confirmed && (name !== (booking.clientName || '') || contact !== initialContact || pets !== initialPets || address !== initialAddress)
      && !tapAgain('close', 'Not saved yet. Tap Close again to leave.')) return false;
    close();
  };
  useBackClose(true, tryClose);

  const confirm = async () => {
    if (!ready) return;
    setSaving(true);
    try {
      const id = client?.id || 'draft-' + clientDraft;
      const clientName = client?.name || name.trim();
      const profile = client ? null : { name: clientName, contact: contact.trim(), address: address.trim(), pets: petRows, notes: '',
        keyStatus: 'none', keyDate: '', keyNotes: '', sourceDraftId: clientDraft };
      const confirmation = updateBooking(booking.id, { clientId: id, clientName, status: 'pending' }, profile);
      // Transactions need a connection. Keep the form available on failure.
      if (await settleWrite(confirmation) === 'queued') {
        setPending(true);
        setSaving(false);
        await confirmation;
        setPending(false);
      }
      setSaving(false);
      setConfirmed(clientName);
      toast(clientName + ' confirmed!');
    } catch (error) {
      console.error(error);
      setPending(false);
      toast(error.message === 'Booking has history' ? 'Keep the existing history. Start a separate booking.'
        : 'Could not confirm. Check sync and reopen the latest request.', 'error');
      setSaving(false);
    }
  };

  const message = confirmed && confirmationMessage({ ...booking, clientName: confirmed });
  if (confirmed) return <Sheet title="Booking confirmed" close={tryClose}>
    <p role="status">Tell {confirmed} it is booked:</p>
    <p className="message-shown">{message}</p>
    <div className="check-buttons">
      <CopyButton className="btn btn-lime" text={message}>Copy message</CopyButton>
      <button type="button" className="btn btn-ghost" onClick={tryClose}>Done</button>
    </div>
  </Sheet>;
  const startDate = booking.startDate || booking.date || booking.next;
  const endDate = booking.endDate || startDate;
  // The whole stay, also from Today, where next is only the next visit.
  const range = endDate && endDate !== startDate
    ? `${fmtDate(startDate)} to ${fmtDate(endDate)}` : fmtDate(startDate);
  const dayCount = booking.daySchedule?.length || booking.days
    || (startDate ? generateDateRange(startDate, endDate || startDate).length : 0) || 1;
  const serviceLabel = getServiceLabel(booking);
  return (
    <Sheet title="Confirm request" close={tryClose}>
      <strong>{booking.clientName || 'Request'} · {range}</strong>
      <p style={{ margin: '4px 0 8px', fontSize: '13px', color: '#555' }}>
        {dayCount} {dayCount === 1 ? 'day' : 'days'} · {serviceLabel}
        {booking.notes ? <><br /><span style={{ whiteSpace: 'pre-line' }}>Notes: {booking.notes}</span></> : null}
      </p>
      <p>Who is this booking for?</p>
      <label>Client
        <select value={who} disabled={saving || pending} onChange={e => setWho(e.target.value)}>
          {!who && <option value="" disabled>Choose the correct client</option>}
          <option value={NEW}>Add as a new client</option>
          {clients.map(c => <option key={c.id} value={c.id}>{c.name}{(matches.length > 1 || differs) && sameName(c.name, booking.clientName) && (c.contact || c.address) ? ' · ' + (c.contact || c.address) : ''}</option>)}
        </select>
      </label>
      {differs && !who && <p role="status">{booking.clientName} is saved with another number. Is it the same person?</p>}
      {who === NEW && <>
        <label>Name<input value={name} maxLength={80} disabled={saving || pending}
          onChange={e => setName(e.target.value)} /></label>
        {known && !(differs && known.id === matches[0]?.id) && <p role="status">{known.name} is already a client. Pick them above to avoid a duplicate.</p>}
        <label>Contact (optional)<input value={contact} maxLength={80} inputMode="tel"
          disabled={saving || pending} onChange={e => setContact(e.target.value)} /></label>
        <label>Pets (optional)<input value={pets} maxLength={300} autoComplete="off" placeholder="e.g. Mochi (cat), Luna (dog)"
          disabled={saving || pending} onChange={e => setPets(e.target.value)} /></label>
        {petRows.length > 0 && petsLine(petRows) !== pets.trim() && <p role="status">{petRows.length === 1 ? '1 pet' : `${petRows.length} pets`}: {petsLine(petRows)}</p>}
        <label>Address (optional)<input value={address} maxLength={200} autoComplete="off"
          disabled={saving || pending} onChange={e => setAddress(e.target.value)} /></label>
      </>}
      {pending && <p role="status">Still confirming. Keep this open to retry if the connection drops.</p>}
      {!pending && changed && <p role="alert">This request changed elsewhere. Close and check Schedule.</p>}
      {!synced && <p role="status">Reconnect to confirm.</p>}
      <div className="pc-buttons">
        <button type="button" className="btn btn-ghost" disabled={saving} onClick={tryClose}>{pending ? 'Close' : 'Cancel'}</button>
        <button type="button" className="btn btn-lime" disabled={!ready} onClick={confirm}>
          {saving ? 'Saving…' : 'Confirm booking'}
        </button>
      </div>
    </Sheet>
  );
}
