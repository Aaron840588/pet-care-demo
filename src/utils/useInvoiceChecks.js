import { useMemo } from 'react';
import { useData } from '../store/DataContext';
import { invoicesToCheck } from './invoiceCheck';
import { feedsCurrent } from './liveReads';

const NONE = new Map();

// Invoices whose booking changed after they were saved, by invoice ID. Stays
// empty until both lists are current, so an old copy never raises a false alarm.
export function useInvoiceChecks() {
  const { invoices, bookings, invoicesCurrent, feeds, isDemo } = useData();
  const ready = isDemo || (invoicesCurrent && feedsCurrent(feeds, ['invoices', 'bookings']));
  return useMemo(() => (ready ? invoicesToCheck(invoices, bookings) : NONE), [ready, invoices, bookings]);
}

export const checkText = kind => kind === 'cancelled'
  ? 'This booking was cancelled.' : 'The booking changed after this invoice.';
