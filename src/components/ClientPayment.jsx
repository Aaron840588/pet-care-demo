import { useState } from 'react';
import { v4 as uuid } from 'uuid';
import { X } from 'lucide-react';
import { useData } from '../store/DataContext';
import PaymentModal from './PaymentModal';
import { useToast } from './Toast';

// Record a payment without leaving the client's profile. Same payment sheet and
// checked transaction as Today, with the same Undo.
export default function ClientPayment({ invoice, onClose }) {
  const { invoicesCurrent, isDemo, changePayment } = useData();
  const toast = useToast();
  const [undo, setUndo] = useState(null);
  const [busy, setBusy] = useState(false);
  const undoPayment = async () => {
    if (!undo || busy) return;
    if (!isDemo && !navigator.onLine) {
      toast('You are offline. Reconnect to undo payments.', 'warning');
      return;
    }
    setBusy(true);
    try {
      await changePayment(undo.expected, { ...undo.previous, paymentRevision: uuid() });
      setUndo(null);
      toast('Payment reversed.');
    } catch {
      toast('Could not undo. Check the connection and invoice for changes.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return <>
    {undo && <div className="payment-undo" role="status">
      <span><b key={undo.expected.paymentRevision} className="payment-tick" aria-hidden="true">✓</b> Payment recorded · {undo.expected.toName}</span>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={undoPayment}>Undo</button>
      <button type="button" aria-label="Dismiss payment notice" onClick={() => setUndo(null)}><X size={18} /></button>
    </div>}
    {invoice && <PaymentModal invoice={invoice} invoicesCurrent={invoicesCurrent} isDemo={isDemo}
      onPaid={setUndo} onClose={onClose} />}
  </>;
}
