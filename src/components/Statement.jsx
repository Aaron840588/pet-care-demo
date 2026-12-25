import { fmtDate } from '../utils/dates';
import { statementMonth } from '../utils/statementPages';
import StatementImage from './StatementImage';
import { useMemo, useState } from 'react';
import { Sheet } from './VisitTools';
import { useBackClose } from '../utils/useBackClose';
import { statements } from '../utils/paymentInbox';
import { visitDate } from '../utils/visitDays';
import { getInvoiceBalance } from '../utils/dashboardLogic';
import { peso } from '../utils/peso';

const safeClientName = (name) =>
  String(name || 'client')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'client';

function Preview({ balance, ready }) {
  const months = useMemo(() => statements(balance.rows),[balance]);
  const [month,setMonth] = useState(() => months[0]?.month);
  const [limit,setLimit] = useState(8);
  const [notice,setNotice] = useState('');
  const bill = months.find(m => m.month === month);
  if (!ready) return <p role="status">Reconnect to verify invoices.</p>;
  if (!bill) return <p role="status">This month changed. Reopen the statement to review the latest invoices.</p>;
  const line = i => (visitDate(i.dateSaved) ? fmtDate(visitDate(i.dateSaved)) : 'Undated') + ' · ₱' + peso(i.total) + ' · Paid ₱' + peso(i.paid) +
    ' · Tip ₱' + peso(i.tip) + ' · Due ₱' + peso(getInvoiceBalance(i));
  const heading = balance.name + ' · ' + statementMonth(bill.month) + ' · ' + bill.count + (bill.count === 1 ? ' invoice' : ' invoices');
  const totals = 'Total ₱' + peso(bill.total) + ' · Paid to date ₱' + peso(bill.paid) +
    ' · Tips ₱' + peso(bill.tip) + ' · Balance ₱' + peso(bill.outstanding);
  const note = 'Grouped by invoice date. Payments reflect amounts recorded so far.';
  const text = () => [heading,note,...bill.items.map(line),totals].join('\n');
  function download() {
    const url = URL.createObjectURL(new Blob([text()], { type:'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `statement-${safeClientName(balance.name)}-${bill.month}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      setNotice('Statement copied. Check the recipient before pasting.');
    } catch { setNotice('Copy unavailable. Select the text below.'); }
  }
  return <>
    <select aria-label="Invoice month" value={bill.month} onChange={e => {
      setMonth(e.target.value); setLimit(8); setNotice('');
    }}>{months.map(m => <option key={m.month} value={m.month}>{statementMonth(m.month)}</option>)}</select>
    {balance.ambiguous && <p>Unlinked invoices with a shared name are excluded.</p>}
    <p>Check that older invoices really belong to this client.</p>
    <StatementImage key={bill.month} name={balance.name} bill={bill} />
    <details className="calm-more">
      <summary>Copy or save as text</summary>
      <strong>{heading}</strong>
      <p>{totals}</p>
      <p>{note}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '10px 0' }}>
        <button type="button" className="btn btn-ghost" onClick={copy}>Copy full statement</button>
        <button type="button" className="btn btn-ghost" onClick={download}>Save text file</button>
      </div>
      <p role="status">{notice}</p>
      {bill.items.slice(0,limit).map(i => <div key={i.id} className="payment-line">{line(i)}</div>)}
      {limit < bill.count && <button type="button" className="btn btn-ghost" onClick={() => setLimit(limit + 12)}>Show more</button>}
    </details>
  </>;
}

export default function Statement({ balance, ready }) {
  const [open,setOpen] = useState(false);
  const close = () => setOpen(false);
  useBackClose(open,close);
  return <>
    <button className="btn btn-ghost" disabled={!ready || !balance.count} onClick={() => setOpen(true)}>Monthly statement</button>
    {open && <Sheet title="Monthly statement" close={close}>
      <Preview balance={balance} ready={ready} />
    </Sheet>}
  </>;
}
