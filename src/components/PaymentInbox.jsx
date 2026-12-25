import { useMemo } from 'react';
import InvoiceList from './InvoiceList';
import { paymentGroups } from '../utils/paymentInbox';
import { peso } from '../utils/peso';
import { getInvoiceBalance } from '../utils/dashboardLogic';
import { visitDate } from '../utils/visitDays';
import { fmtDate } from '../utils/dates';
import { useReminded } from '../utils/reminded';
import { useToday } from '../utils/useToday';
import { useData } from '../store/DataContext';
import { checkText, useInvoiceChecks } from '../utils/useInvoiceChecks';

export default function PaymentInbox({ clients, invoices, ready, pay, remind, profile, openCheck }) {
  const groups = useMemo(() => paymentGroups(clients, invoices), [clients,invoices]);
  const checks = useInvoiceChecks();
  const { draftOwner } = useData();
  const reminded = useReminded(draftOwner);
  const today = useToday();
  const when = date => date === today ? 'Reminded today' : 'Reminded ' + fmtDate(date);
  if (!ready) return <p role="status">Reconnect to verify clients and balances before collecting.</p>;
  return <InvoiceList items={groups} size={8} label="unpaid clients">{page => page.map(group => {
    const last = group.rows.map(row => reminded[row.id]).filter(Boolean).sort().at(-1);
    return <details className="review-group" key={group.id}>
      <summary>{group.toName} · ₱{peso(group.outstanding)} · {group.count} due{last && <small className="reminded-note">{when(last)}</small>}</summary>
      {group.unmatched && <p>Client link unclear. Check the invoice before contacting anyone.</p>}
      <InvoiceList items={group.rows} size={6} label="client invoices">{rows => rows.map(inv => {
        const savedDate = visitDate(inv.dateSaved);
        const paid = Number(inv.paid);
        const total = Number(inv.total);
        return <div className="payment-line" key={inv.id}>
          <strong>₱{peso(getInvoiceBalance(inv))} due</strong>
          <div>{savedDate ? fmtDate(savedDate) : 'Undated'}{inv.toName !== group.toName ? ` · ${inv.toName}` : ''}
            {paid > 0 ? ` · ₱${peso(inv.paid)} of ₱${peso(inv.total)} paid` : ''}
            {group.count > 1 && reminded[inv.id] ? ' · ' + when(reminded[inv.id]) : ''}</div>
          {Number.isFinite(paid) && Number.isFinite(total) && paid>0 && total>0 &&
            <progress className="phase-paid" aria-label={`Invoice paid for ${inv.toName || 'client'}`} value={Math.min(paid,total)} max={total} />}
          {checks.has(inv.id) && <div className="check-note">
            <span>{checkText(checks.get(inv.id).kind)}</span>
            <button className="btn btn-ghost" onClick={() => openCheck(inv.id)}>Check</button>
          </div>}
          <button className="btn btn-lime" onClick={() => pay(inv)}>Record payment</button>
          <button className="btn btn-ghost" onClick={() => remind(inv)}>Remind</button>
        </div>;
      })}</InvoiceList>
      {!group.unmatched && <button className="btn btn-ghost" onClick={() => profile(group.id)}>Open client and statements</button>}
    </details>;
  })}</InvoiceList>;
}
