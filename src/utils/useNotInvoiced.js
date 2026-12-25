import { useEffect, useMemo, useState } from 'react';
import { useData } from '../store/DataContext';
import { notInvoiced } from './finishBooking';
import { feedsCurrent } from './liveReads';
import { useToday } from './useToday';

// Kept from the old Needs attention list, so what the sitter hid there stays hidden.
const hiddenKey = (owner, id) => JSON.stringify(['pc-attention', owner]) + '/invoice/' + id;
export const needsNoInvoice = (owner, id) => {
  try { return localStorage.getItem(hiddenKey(owner, id)) === 'dismissed'; } catch { return false; }
};
// Lists on other screens listen, so a stay hidden in one place is gone in all.
const CHANGED = 'pc-no-invoice';
export const noInvoiceChanged = () => window.dispatchEvent(new Event(CHANGED));
export const setNoInvoice = (owner, id, value = true) => {
  try {
    if (value) localStorage.setItem(hiddenKey(owner, id), 'dismissed');
    else localStorage.removeItem(hiddenKey(owner, id));
  } catch { return false; }
  noInvoiceChanged();
  return true;
};

// Counts up on every change, to use as a dependency.
export function useNoInvoiceVersion() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const update = () => setVersion(n => n + 1);
    window.addEventListener(CHANGED, update);
    return () => window.removeEventListener(CHANGED, update);
  }, []);
  return version;
}

export function useNotInvoiced() {
  const { bookings, invoices, invoicesCurrent, feeds, isDemo, draftOwner } = useData();
  const today = useToday();
  const version = useNoInvoiceVersion();
  const ready = isDemo || (invoicesCurrent && feedsCurrent(feeds, ['invoices', 'bookings']));
  const rows = useMemo(() => (ready && version >= 0 ? notInvoiced(bookings, invoices, today) : [])
    .filter(row => !needsNoInvoice(draftOwner, row.booking.id)), [ready, version, bookings, invoices, today, draftOwner]);
  return { rows: rows.filter(row => row.recent), older: rows.filter(row => !row.recent), dismiss: id => setNoInvoice(draftOwner, id) };
}

// Ids of the bookings that are invoiced or need no invoice, for shownStatus.
export function useBilled() {
  const { bookings, invoices, draftOwner } = useData();
  const version = useNoInvoiceVersion();
  return useMemo(() => new Set([...invoices.map(row => row.bookingId).filter(Boolean),
    ...bookings.filter(row => version >= 0 && ['active', 'pending'].includes(row.status) && needsNoInvoice(draftOwner, row.id)).map(row => row.id)]),
  [bookings, invoices, draftOwner, version]);
}
