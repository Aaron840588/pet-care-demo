import { useState } from 'react';
import { v4 as uuid } from 'uuid';
import { Sheet } from '../../components/VisitTools';
import { useToast } from '../../components/Toast';
import { useData } from '../../store/DataContext';
import { calcSavedLine, isSavedErrandLine } from '../../utils/calculations';
import { bookingMark, savedLines, updatedInvoice } from '../../utils/invoiceCheck';
import { peso } from '../../utils/peso';
import { useBackClose } from '../../utils/useBackClose';

const cents = n => Math.round((Number(n) || 0) * 100) / 100;

const Lines = ({ title, lines, total, now }) => (
  <div className={'check-side' + (now ? ' now' : '')}>
    <div><span>{title}</span><strong>₱{peso(total)}</strong></div>
    {lines.map((line, i) => (
      <small key={line.id || i}>
        {line.customName || 'No service name'}{!isSavedErrandLine(line) && ` · ${line.days} ${Number(line.days) === 1 ? 'day' : 'days'}`}
        {` · ₱${peso(calcSavedLine(line).finalAmount)}`}
        {line.note ? ` ${line.note}` : ''}
      </small>
    ))}
  </div>
);

// The booking changed after its invoice was saved: show both amounts and let the sitter
// choose. Nothing here changes an invoice until they tap a button.
// `invoice` and `check` are the ones they opened, so they save what they saw.
export default function InvoiceCheckSheet({ invoice, check, onClose, onSend, onEdit, deleteButton }) {
  const { changePayment, isDemo, services } = useData();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // { invoice, previous } once updated
  const [next] = useState(() => (check.kind === 'changed' ? updatedInvoice(invoice, check, services) : null));
  const close = () => { if (busy) return false; onClose(); };
  useBackClose(true, close);

  const paid = cents(invoice.paid);
  const total = cents(invoice.total);
  const left = cents(Math.max(0, total - paid));
  const extra = next ? cents(paid - next.total) : 0;
  // The services do not come to the price agreed on, so no amount is offered as if it were right.
  const unsure = next?.agreed != null;
  const lines = savedLines(invoice);
  const mark = { bookingMark: bookingMark(check.booking) };

  const save = async (from, changes) => {
    if (busy) return false;
    if (!isDemo && !navigator.onLine) {
      toast('You are offline. Reconnect to change this invoice.', 'warning');
      return false;
    }
    setBusy(true);
    try {
      await changePayment(from, changes);
      return true;
    } catch (error) {
      console.error(error);
      toast('Not saved. The invoice may have changed. Close this and open it again.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const change = async changes => {
    const full = { ...mark, ...changes, paymentRevision: uuid() };
    if (!await save(invoice, full)) return;
    const previous = Object.fromEntries(Object.keys(full).filter(key => key !== 'paymentRevision')
      .map(key => [key, invoice[key] ?? '']));
    setDone({ invoice: { ...invoice, ...full }, previous });
  };
  const update = more => change({
    lineItems: next.lineItems, total: next.total, baseServiceName: next.baseServiceName, ...more,
  });
  const keep = async () => {
    if (!await save(invoice, mark)) return;
    toast('Kept as it is.');
    onClose();
  };
  const undo = async () => {
    if (!await save(done.invoice, { ...done.previous, paymentRevision: uuid() })) return;
    toast('Put back as it was.');
    onClose();
  };
  const keepButton = (label = 'Keep as it is') => (
    <button type="button" className="btn btn-ghost" disabled={busy} onClick={keep}>{label}</button>
  );
  const editButton = main => (
    <button type="button" className={`btn ${main ? 'btn-lime' : 'btn-ghost'}`} disabled={busy} onClick={onEdit}>Edit the amounts</button>
  );

  if (done) {
    const due = cents(Math.max(0, done.invoice.total - done.invoice.paid));
    return (
      <Sheet title="Invoice updated" close={close}>
        <div className="pay-due">
          <span>{invoice.toName}</span>
          <strong className={due ? '' : 'clear'}>₱{peso(due || done.invoice.total)}</strong>
          <small>{due ? 'still to pay' : 'nothing left to pay'}</small>
        </div>
        <div className="check-buttons">
          {check.kind === 'changed' && <button type="button" className="btn btn-lime" disabled={busy} onClick={() => onSend(invoice.id)}>Send to client</button>}
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={undo}>Undo</button>
        </div>
      </Sheet>
    );
  }

  if (check.kind === 'cancelled') return (
    <Sheet title="Booking cancelled" close={close}>
      <div className="pay-due">
        <span>{invoice.toName}</span>
        <strong className={left ? '' : 'clear'}>₱{peso(left || paid)}</strong>
        <small>{left ? `still counted as unpaid${paid > 0 ? ` · ₱${peso(paid)} already paid` : ''}` : 'already paid'}</small>
      </div>
      {!left && <p>If you gave money back, change it with Edit the amounts.</p>}
      <div className="check-buttons">
        {left > 0 && paid > 0 && <button type="button" className="btn btn-lime" disabled={busy} onClick={() => change({ total: paid })}>
          They owe nothing more
        </button>}
        {left > 0 && !paid && deleteButton(invoice, onClose)}
        {!left && editButton()}
        {keepButton(left ? 'Keep it, they still owe this' : undefined)}
      </div>
    </Sheet>
  );

  return (
    <Sheet title="Booking changed" close={close}>
      <p>{invoice.toName}{invoice.pets ? ` · ${invoice.pets}` : ''}</p>
      <Lines title="Invoice you saved" lines={lines} total={total} />
      {next && !unsure && <Lines title="With the booking now" lines={next.lineItems} total={next.total} now />}
      {unsure && <p className="day-warning">The booking now says ₱{peso(next.agreed)}, but its services add up to ₱{peso(next.bookingLines)}. Set the amount yourself.</p>}
      {!unsure && next?.lostDiscount > 0 && <p className="day-warning">The old invoice had ₱{peso(next.lostDiscount)} off. The booking has no discount.</p>}
      {!unsure && next?.typedTotal && <p className="day-warning">You typed the old total yourself. The new one adds up the services.</p>}
      {!next && <p>{check.others > 0 ? `This booking has ${check.others + 1} invoices, so change the right one yourself.`
        : 'This older invoice has no service list, so change the amount yourself.'}</p>}
      {!unsure && next && paid > 0 && extra <= 0 && <p>₱{peso(paid)} is already paid. ₱{peso(-extra)} will be left to pay.</p>}
      {!unsure && extra > 0 && <p className="check-ask">They already paid ₱{peso(paid)}. That is ₱{peso(extra)} more than the new total. What happened to it?</p>}
      <div className="check-buttons">
        {(!next || unsure) && editButton(true)}
        {next && !unsure && extra <= 0 && <button type="button" className="btn btn-lime" disabled={busy} onClick={() => update()}>
          {busy ? 'Saving…' : 'Update invoice'}
        </button>}
        {!unsure && extra > 0 && <>
          <button type="button" className="btn btn-lime" disabled={busy} onClick={() => update({ paid: next.total })}>I gave ₱{peso(extra)} back</button>
          <button type="button" className="btn btn-lime" disabled={busy}
            onClick={() => update({ paid: next.total, tip: cents((Number(invoice.tip) || 0) + extra) })}>It was a tip</button>
        </>}
        {keepButton()}
      </div>
    </Sheet>
  );
}
