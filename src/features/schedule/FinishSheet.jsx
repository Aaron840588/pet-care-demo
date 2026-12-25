import { useState } from 'react';
import { Check } from 'lucide-react';
import CopyButton from '../../components/CopyButton';
import { fmtShort } from '../../utils/dates';
import { needsNoInvoice, setNoInvoice, useNoInvoiceVersion } from '../../utils/useNotInvoiced';
import { useToast } from '../../components/Toast';
import { Sheet } from '../../components/VisitTools';
import { useData } from '../../store/DataContext';
import { profileOf } from '../../utils/clientNotes';
import { clientPets } from '../../utils/dailyReview';
import { getInvoiceBalance } from '../../utils/dashboardLogic';
import { bookingDates, dateList } from '../../utils/bookingMessages';
import { finishSteps, thankYouMessage } from '../../utils/finishBooking';
import { nextKeyDate } from '../../utils/keyTrackerLogic';
import { feedsCurrent } from '../../utils/liveReads';
import { QUEUED_MESSAGE, settleWrite } from '../../utils/offlineWrite';
import { peso } from '../../utils/peso';
import { useBackClose } from '../../utils/useBackClose';
import { dailyVisits } from '../../utils/visitProgress';

const Step = ({ done, title, detail, link, children }) => (
  <div className={'finish-step' + (done ? ' done' : '')}>
    <span className="finish-tick" aria-hidden="true">{done && <Check size={14} />}</span>
    <div><strong>{title}</strong>{detail && <small>{detail}</small>}{link}</div>
    {children}
  </div>
);

// Everything that is left when a stay ends, in one place. Each step is its own
// tap: nothing is billed, returned or marked done by opening this.
export default function FinishSheet({ booking: { id }, today, go, close }) {
  const { bookings, invoices, clients, invoicesCurrent, feeds, isDemo, draftOwner, updateBooking, updateClient } = useData();
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const [returned, setReturned] = useState(null); // the key date before it was given back here
  const [kept, setKept] = useState(false); // they just said the key stays with them
  useNoInvoiceVersion();
  const tryClose = () => { if (busy) return false; close(); };
  useBackClose(true, tryClose);
  const booking = bookings.find(row => row.id === id);
  if (!booking) return <Sheet title="Finish booking" close={tryClose}><p role="status">This booking is no longer here.</p></Sheet>;

  const { client, invoice, billed, typed, open, closed, last, keyHeld } = finishSteps(booking,
    { invoices, clients, bookings, today, noInvoice: bookingId => needsNoInvoice(draftOwner, bookingId) });
  const name = client?.name || booking.clientName || 'Client';
  const dates = bookingDates(booking);
  const unticked = open ? dailyVisits([booking], clients, today).flatMap(row => row.checks).filter(check => !check.checked).length : 0;
  const balance = invoice ? getInvoiceBalance(invoice) : 0;
  const ready = isDemo || (invoicesCurrent && feedsCurrent(feeds, ['invoices', 'bookings', 'clients']));
  // The next step to do is the yellow button.
  const main = step => 'btn ' + (step === (!billed ? 'invoice' : keyHeld ? 'key' : 'close') ? 'btn-lime' : 'btn-ghost');
  const allDone = closed && billed && !balance && !keyHeld;

  const skipInvoice = value => { if (!setNoInvoice(draftOwner, booking.id, value)) toast('This phone could not save that.', 'warning'); };
  const openBooking = () => { close(); go('schedule', { viewId: booking.id, filter: booking.status }); };
  const markDone = async () => {
    setBusy('done');
    try {
      const outcome = await settleWrite(updateBooking(booking.id, { status: 'done' }), {
        onLateError: () => toast('A queued status change could not sync. Check Schedule.', 'error'),
      });
      if (outcome === 'queued') toast(QUEUED_MESSAGE, 'info');
    } catch { toast('Status not saved. Try again.', 'error'); }
    finally { setBusy(''); }
  };
  const keepKey = async keyStays => {
    if (!isDemo && !navigator.onLine) return toast('Reconnect before updating keys.', 'warning');
    setBusy('key');
    try {
      const original = profileOf(client);
      await updateClient(client.id, { ...original, keyStays }, original);
      setKept(keyStays);
    } catch { toast('Key not updated. Check sync and the latest status.', 'error'); }
    finally { setBusy(''); }
  };
  const setKey = async (keyStatus, keyDate) => {
    if (!isDemo && !navigator.onLine) return toast('Reconnect before updating keys.', 'warning');
    setBusy('key');
    try {
      const original = profileOf(client);
      await updateClient(client.id, { ...original, keyStatus, keyDate }, original);
      setReturned(keyStatus === 'returned' ? { keyDate: original.keyDate ?? '' } : null);
    } catch { toast('Key not updated. Check sync and the latest status.', 'error'); }
    finally { setBusy(''); }
  };

  return (
    <Sheet title="Finish booking" close={tryClose}>
      <p><strong>{name}</strong>{dates.length ? ' · ' + dateList(dates) : ''}</p>
      {unticked > 0 && <p className="day-warning">{unticked === 1 ? '1 visit today is' : `${unticked} visits today are`} not ticked yet.</p>}
      <Step done={billed} title={invoice ? 'Invoice made' : billed ? 'No invoice needed' : 'Invoice'}
        detail={!ready ? 'Waiting for sync' : invoice ? balance ? `₱${peso(balance)} still to pay` : 'Paid'
          : billed ? '' : typed ? `Already billed? Invoice saved ${fmtShort(typed.dateSaved)}` : 'Not invoiced yet'}
        link={ready && !billed && <button type="button" className="finish-skip" disabled={!!busy} onClick={() => skipInvoice(true)}>Not needed</button>}>
        {ready && (invoice || !billed) && <button type="button" className={main('invoice')} disabled={!!busy} onClick={() => invoice
          ? go('records', { invoiceId: invoice.id }) : go('invoices', { bookingId: booking.id })}>{invoice ? 'See' : 'Make invoice'}</button>}
        {ready && billed && !invoice && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => skipInvoice(false)}>Undo</button>}
      </Step>
      {kept && !keyHeld && <Step done title="You keep this key" detail="The app will not ask for it again.">
        <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => keepKey(false)}>Undo</button>
      </Step>}
      {(keyHeld || returned) && <Step done={!keyHeld} title={keyHeld ? 'Key' : 'Key returned'} detail={keyHeld ? client.keyNotes || 'Still with you' : ''}
        link={keyHeld && <button type="button" className="finish-skip" disabled={!!busy} onClick={() => keepKey(true)}>I keep this key</button>}>
        {keyHeld ? <button type="button" className={main('key')} disabled={!!busy}
          onClick={() => setKey('returned', nextKeyDate(client, 'returned', today) ?? '')}>{busy === 'key' ? 'Saving…' : 'I returned it'}</button>
          : <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setKey('received', returned.keyDate)}>Undo</button>}
      </Step>}
      <Step done={closed} title={closed ? 'Booking done' : 'Booking'}
        detail={closed ? '' : last < today ? 'Done by itself once it is invoiced' : billed ? 'Done by itself after today' : 'Done by itself once it is over and invoiced'}
        link={!closed && <button type="button" className="finish-skip" disabled={!!busy} onClick={openBooking}>Change or cancel</button>}>
        {!closed && booking.clientId && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={markDone}>{busy === 'done' ? 'Saving…' : 'Mark done'}</button>}
      </Step>
      {allDone && <p className="paws-done" role="status">All finished! 🐾</p>}
      <div className="check-buttons">
        <CopyButton text={thankYouMessage(name, clientPets(client).map(pet => typeof pet === 'string' ? pet : pet.name).filter(Boolean))}>Copy thank-you message</CopyButton>
        <button type="button" className={main('close')} disabled={!!busy} onClick={tryClose}>Close</button>
      </div>
    </Sheet>
  );
}
