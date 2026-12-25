import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { v4 as uuid } from 'uuid';
import { useData } from '../store/DataContext';
import { useToast } from './Toast';
import NumericInput from './NumericInput';
import { paymentMatches } from '../utils/visitProgress';
import { peekPal } from './PalPeek';
import { peso } from '../utils/peso';
import { getInvoiceBalance } from '../utils/dashboardLogic';
import { useBackClose } from '../utils/useBackClose';
import { useTapAgain } from '../utils/useTapAgain';
import { checkText, useInvoiceChecks } from '../utils/useInvoiceChecks';

const fmtMoney = (v) => `₱${peso(v)}`;
const cents = (n) => Math.round(n * 100) / 100;

export default function PaymentModal({ invoice, invoicesCurrent, isDemo, onPaid, onClose }) {
  const check = useInvoiceChecks().get(invoice.id);
  const { changePayment, invoices } = useData();
  const toast = useToast();
  const tapAgain = useTapAgain();
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const mountedRef = useRef(true);
  const slowTimerRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (slowTimerRef.current !== null) {
        clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const close = () => {
    if (paymentBusy && !slow) return false;
    if (paymentBusy && slow) {
      if (!tapAgain('busy', 'Still saving. Tap Close again to leave, then check the balance before trying again.')) return false;
    } else if (paymentAmount && !tapAgain('close', 'Not saved yet. Tap Close again to leave.')) {
      return false;
    }
    onClose?.();
  };

  useBackClose(!!invoice, close);

  useEffect(() => {
    if (!invoice) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!invoice) return null;

  const changed = !paymentMatches(invoices.find(row => row.id === invoice.id), invoice);
  const paid = cents(Number(invoice.paid || 0));
  const total = cents(Number(invoice.total || 0));
  const prevTip = cents(Number(invoice.tip || 0));
  const balance = getInvoiceBalance(invoice);
  const entered = cents(parseFloat(paymentAmount) || 0);
  const towardBalance = Math.min(entered, balance);
  const remaining = cents(Math.max(balance - entered, 0));
  const tipAmount = cents(Math.max(entered - balance, 0));

  const handleConfirm = async () => {
    if (paymentBusy || changed || !invoicesCurrent) return;
    if (!isDemo && !navigator.onLine) {
      toast('You are offline. Reconnect to record payments.', 'warning');
      return;
    }
    if (entered <= 0) {
      toast('Enter a valid amount.', 'error');
      return;
    }
    const newPaid = cents(paid + towardBalance);
    const newTip = cents(prevTip + tipAmount);
    const updates = { paid: newPaid, paymentRevision: uuid() };
    if (tipAmount > 0) updates.tip = newTip;
    const isFull = newPaid >= total;
    const message = tipAmount > 0
      ? `✅ ${invoice.toName} paid! 🎉 Tip: ${fmtMoney(tipAmount)}`
      : isFull
        ? `✅ ${invoice.toName} fully paid!`
        : `Recorded ${fmtMoney(entered)} payment for ${invoice.toName}.`;

    setPaymentBusy(true);
    setSlow(false);
    slowTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setSlow(true);
    }, 12000);

    try {
      await changePayment(invoice, updates);
      if (slowTimerRef.current !== null) {
        clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
      if (!mountedRef.current) {
        toast(message);
        return;
      }
      onPaid?.({
        expected: { ...invoice, ...updates },
        previous: { paid, tip: prevTip },
        message,
      });
      toast(message);
      if (isFull) peekPal('mango');
      onClose?.();
    } catch {
      if (slowTimerRef.current !== null) {
        clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
      if (mountedRef.current) {
        toast('Payment not saved. Check the connection and current balance.', 'error');
        setPaymentBusy(false);
        setSlow(false);
      } else {
        toast('A slow payment was not saved. Check the invoice balance before trying again.', 'error');
      }
    }
  };

  return (
    <div className="overlay open" onClick={close}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Record payment"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: '400px',
          width: '100%',
          maxHeight: '90dvh',
          overflowY: 'auto',
          padding: '18px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', gap: '8px' }}>
          <div className="modal-title" style={{ margin: 0 }}>Record payment</div>
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray)', padding: '6px', display: 'grid', placeItems: 'center' }}
          >
            <X size={20} />
          </button>
        </div>

        <div className="pay-due">
          <span>{invoice.toName}</span>
          <strong>{fmtMoney(balance)}</strong>
          <small>{paid > 0 ? `still to pay · ${fmtMoney(paid)} of ${fmtMoney(total)} already paid` : 'still to pay'}</small>
        </div>

        {check && <p className="day-warning">{checkText(check.kind)} Check the amount in saved invoices.</p>}

        <div className="fg" style={{ marginBottom: '6px' }}>
          <label htmlFor="payment-amount-input">How much did you receive? (₱)</label>
          <NumericInput
            id="payment-amount-input"
            min={0}
            allowDecimal
            disabled={paymentBusy}
            value={paymentAmount}
            onValueChange={(val) => setPaymentAmount(val)}
            placeholder={`e.g. ${peso(balance)}`}
            inputStyle={{ fontSize: '20px', fontWeight: 700 }}
            autoFocus
          />
        </div>

        <div className="pay-quick">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={paymentBusy}
            onClick={() => setPaymentAmount(String(balance))}
          >
            All of it
          </button>
          {[1000, 2000, 3000, 5000].filter((v) => v < balance).map((v) => (
            <button
              key={v}
              type="button"
              className="btn btn-ghost"
              disabled={paymentBusy}
              onClick={() => setPaymentAmount(String(v))}
            >
              ₱{v.toLocaleString('en-US')}
            </button>
          ))}
        </div>
        <p className="pay-hint">Anything over {fmtMoney(balance)} is saved as a tip.</p>

        {entered > 0 && (
          <div style={{
            background: tipAmount > 0 ? '#fffbf0' : '#f9fcf4',
            border: `1.5px solid ${tipAmount > 0 ? '#f5d88a' : '#e0ecd0'}`,
            borderRadius: '10px',
            padding: '12px 14px',
            marginBottom: '14px',
            fontSize: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}>
            {tipAmount > 0 ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ color: '#555' }}>Towards invoice</span>
                  <strong style={{ color: 'var(--green-text)' }}>{fmtMoney(towardBalance)} ✅ Fully paid!</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ color: '#555' }}>🎉 Tip</span>
                  <strong style={{ color: 'var(--orange-text)' }}>{fmtMoney(tipAmount)}</strong>
                </div>
              </>
            ) : (
              <div>
                After this payment:{' '}
                <strong style={{ color: remaining === 0 ? 'var(--green-text)' : 'var(--red-text)' }}>
                  {remaining === 0 ? '✅ Fully paid!' : `${fmtMoney(remaining)} still owed`}
                </strong>
              </div>
            )}
          </div>
        )}

        {changed && !paymentBusy && <p role="alert">Invoice changed. Close and open Record payment again to check the latest balance.</p>}
        {!invoicesCurrent && <p role="status" style={{ fontSize: '12px', marginBottom: '10px' }}>Reconnect and sync invoices before confirming payment.</p>}

        {paymentBusy && slow && (
          <div role="status" style={{ background: '#fff8e6', border: '1px solid #edd082', borderRadius: '10px', padding: '10px 12px', marginBottom: '12px', fontSize: '12px', color: '#6b4700' }}>
            <div style={{ marginBottom: '8px' }}>
              Taking longer than usual on this connection. You can keep waiting or close and check the invoice balance later.
            </div>
            <button type="button" className="btn btn-ghost" onClick={close}>
              Close anyway
            </button>
          </div>
        )}

        <button
          type="button"
          className="btn btn-lime"
          style={{ width: '100%', justifyContent: 'center', minHeight: '48px' }}
          onClick={handleConfirm}
          disabled={changed || entered <= 0 || paymentBusy || !invoicesCurrent}
        >
          <Check size={16} />
          {paymentBusy
            ? 'Saving…'
            : tipAmount > 0
              ? `Record ${fmtMoney(towardBalance)} + ${fmtMoney(tipAmount)} tip`
              : entered > 0 ? `Record ${fmtMoney(entered)}` : 'Record payment'}
        </button>
      </div>
    </div>
  );
}
