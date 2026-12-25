import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import CopyButton from './CopyButton';
import { confirmationMessage } from '../utils/bookingMessages';

// After a request is confirmed: the ready message, one tap to copy. It leaves by itself once copied.
// The message is always about the booking as it is now, also when they edit it before copying.
export default function ConfirmedNote({ booking, bookings, queued, close }) {
  const timer = useRef(null);
  const now = bookings.find(row => row.id === booking.id);
  const booked = ['active', 'pending'].includes(now?.status);
  const [seen, setSeen] = useState(false); // on slow signal the list still says "To confirm" for a moment
  if (booked && !seen) setSeen(true);
  useEffect(() => () => clearTimeout(timer.current), []);
  const leave = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(close, 6000);
  };
  if (!now || (!booked && (seen || now.status !== 'tentative'))) return null;
  return <div className="payment-undo confirmed-note" role="status">
    <span><b className="payment-tick" aria-hidden="true"><Check size={15} /></b> {booking.clientName} is confirmed{queued && ' · syncs later'}</span>
    <button type="button" aria-label="Dismiss confirmation message" onClick={close}><X size={18} /></button>
    <CopyButton className="btn btn-lime" onCopied={leave} text={confirmationMessage({ ...now, clientName: booking.clientName })}>Copy message</CopyButton>
  </div>;
}
