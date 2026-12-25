import Statement from './Statement';
import { useEffect, useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { useBackClose } from '../utils/useBackClose';
import { usageInner } from '../utils/usageWatch';
import { fmtDate } from '../utils/dates';
import { peso } from '../utils/peso';
import { extractPhone, petMeds } from '../utils/phone';
import { fmtKeyDate } from '../utils/keyTrackerLogic';
import { clientPets } from '../utils/dailyReview';
import { getInvoiceBalance } from '../utils/dashboardLogic';
import ClientHistory from './ClientHistory';
import { NotesButton } from './VisitTools';
import { useToast } from './Toast';
import ClientPayment from './ClientPayment';

// Pad old unpadded dates ('2026-9-1') so they sort before October.
const billDate = inv => {
  const text = String(inv.dateSaved || '');
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') + text.slice(m[0].length) : text;
};
const money = n => '₱' + peso(n);
const KEY_TEXT = { pending: 'To pick up', received: 'With you', returned: 'Returned to owner' };
const displayDate = value => {
  if (!value) return 'Undated';
  const formatted = fmtDate(value);
  return formatted !== '—' ? formatted : value;
};

export default function ClientPage({ card, go, close, edit, bios, ready, onRepeat, backLabel = '← Clients' }) {
  useBackClose(true, close);
  useEffect(() => usageInner('client'), []);
  const toast = useToast();
  const [limit, setLimit] = useState(8);
  // The payment is checked against the balance shown when the sitter tapped Record payment.
  const [paying, setPaying] = useState(null);
  const bills = useMemo(() => [...(card?.balance.rows || [])]
    .sort((a,b) => billDate(b).localeCompare(billDate(a))), [card]);
  const unpaid = useMemo(() => bills.filter(i => getInvoiceBalance(i) > 0), [bills]);
  const settled = useMemo(() => bills.filter(i => !(getInvoiceBalance(i) > 0)), [bills]);
  const [unpaidLimit, setUnpaidLimit] = useState(5);
  if (!card) return <button className="btn btn-ghost" onClick={close}>Client unavailable · Back</button>;
  const c = card.client;
  const contact = c.contact || c.phone || '';
  const phone = extractPhone(contact);
  const address = String(c.address || '').trim();
  const copyPhone = async () => {
    try {
      await navigator.clipboard.writeText(phone);
      toast('Phone copied.');
    } catch {
      toast('Clipboard unavailable. Copy the phone number manually.', 'warning');
    }
  };
  const keyDate = c.keyDate ? fmtKeyDate(c.keyDate) || fmtDate(c.keyDate) : '';
  const keyHistory = Array.isArray(c.keyStatusHistory) ? [...c.keyStatusHistory].reverse() : [];
  const billRow = inv => {
    const due = getInvoiceBalance(inv);
    const paid = Number(inv.paid) > 0, tip = Number(inv.tip) > 0;
    const extra = [due > 0 && money(due) + ' unpaid', (due <= 0 || paid || tip) && 'Total ' + money(inv.total),
      paid && 'Paid ' + money(inv.paid), tip && 'Tip ' + money(inv.tip)].filter(Boolean).join(' · ');
    return <div className="review-row bill-row" key={inv.id}>
      <span>{displayDate(inv.dateSaved)}{extra && <><br />{extra}</>}</span>
      {due > 0 ? <button className="btn btn-ghost" disabled={!ready}
        onClick={() => setPaying(inv)}>Record payment</button> : <strong>Paid</strong>}
    </div>;
  };
  return <section className="client-page">
    <div className="review-row">
      <button className="btn btn-ghost" onClick={close}>{backLabel}</button>
      <button className="btn btn-ghost" onClick={() => edit(c)}>Edit profile</button>
    </div>
    <article className="card">
      <h1>{c.name}</h1>
      {contact && <p className="client-phone">{contact}
        {phone && <button type="button" aria-label="Copy phone" onClick={copyPhone}><Copy size={16} /></button>}</p>}
      <p>{address || 'No address saved'}</p>
      {(phone || address) && <div className="client-contact">
        {phone && <a className="btn btn-ghost" href={'tel:' + phone}>Call</a>}
        {phone && <a className="btn btn-ghost" href={'sms:' + phone}>Text</a>}
        {address && <a
          className="btn btn-ghost"
          target="_blank"
          rel="noopener noreferrer"
          href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)}
        >Map</a>}
      </div>}
    </article>
    <article className="card">
      <div className="review-row"><h2>Pets & care</h2><button className="btn btn-ghost" onClick={() => bios(c)}>Edit pet bios</button></div>
      {clientPets(c).length ? clientPets(c).map((p, i) => typeof p === 'string' ? <h3 key={i}>{p}</h3> : (() => {
        const meds = petMeds(p);
        const vetPhone = extractPhone(p?.vetPhone);
        const feeding = [p?.feedingTime, p?.portionSize].filter(Boolean).join(' · ');
        return <div key={i} className="pet-summary">
          <h3>{p?.name || 'Check name'}</h3>
          {p?.allergies && <p className="day-warning">Allergies · {p.allergies}</p>}
          {meds.map((m, j) =>
            <p className="day-warning" key={j}>Medication · {[m.name, m.dose, m.frequency, m.instructions].filter(Boolean).join(' · ')}</p>)}
          {p?.medicationSequence && <p>Order to give · {p.medicationSequence}</p>}
          {feeding && <p>Feeding · {feeding}</p>}
          {p?.notes && <p>{p.notes}</p>}
          {vetPhone
            ? <a className="btn btn-ghost" href={'tel:' + vetPhone}>Call vet · {p.vetName || p.vetPhone}</a>
            : (p?.vetName || p?.vetPhone) ? <p>Vet · {[p.vetName, p.vetPhone].filter(Boolean).join(' · ')}</p> : null}
        </div>;
      })()) : <p>No pets saved.</p>}
      <div className="client-notes">
        {c.notes && <p>{c.notes}</p>}
        {c.quickNotes?.entry && <p><b>Gate &amp; entry</b> · {c.quickNotes.entry}</p>}
        {c.quickNotes?.behavior && <p><b>Pet behavior</b> · {c.quickNotes.behavior}</p>}
        {c.quickNotes?.care && <p><b>Care instructions</b> · {c.quickNotes.care}</p>}
        <NotesButton client={c} />
      </div>
    </article>
    <article className="card">
      <h2>Payments</h2>
      {!ready && <p className="day-warning">Waiting for sync. Balances and records may be incomplete.</p>}
      {ready && <p className={unpaid.length ? 'client-due' : ''}>{unpaid.length ? money(card.balance.outstanding) + ' unpaid' : 'Nothing unpaid'}</p>}
      {card.balance.ambiguous && <p className="day-warning">Another client has the same name. Check Invoice Records for invoices not linked to either one.</p>}
      {unpaid.slice(0, unpaidLimit).map(billRow)}
      {unpaidLimit < unpaid.length && <button className="btn btn-ghost" onClick={() => setUnpaidLimit(n => n + 12)}>Show more unpaid ({unpaid.length - unpaidLimit} left)</button>}
      <button className="btn btn-lime client-main" onClick={() => go('invoices', { clientId: c.id, returnToClient: c.id, returnClientName: c.name })}>New invoice</button>
      <details className="calm-more">
        <summary>Paid invoices & statement</summary>
        <ClientHistory card={card} ready={ready} part="money" />
        <Statement key={c.id} balance={card.balance} ready={ready} />
        {!settled.length && ready && <p>No paid invoices yet.</p>}
        {settled.slice(0, limit).map(billRow)}
        {limit < settled.length && <button className="btn btn-ghost" onClick={() => setLimit(n => n + 12)}>Show more invoices</button>}
      </details>
    </article>
    <article className="card">
      <h2>Visits & key</h2>
      {card.upcoming.length || card.history.length
        ? <ClientHistory card={card} ready={ready} onRepeat={onRepeat} part="visits" />
        : <p>No bookings yet.</p>}
      <div className="review-row client-key">
        <span><b>Key</b> · {KEY_TEXT[c.keyStatus] || 'No key'}{c.keyStatus === 'received' && c.keyStays && ' · you keep this one'}
          {c.keyNotes && <><br />{c.keyNotes}</>}</span>
        <button className="btn btn-ghost" onClick={() => go('keys', { clientId: c.id, returnToClient: c.id, returnClientName: c.name })}>Update key</button>
      </div>
      {(keyDate || keyHistory.length > 0) && <details className="calm-more"><summary>Key history</summary>
        {keyDate && <p>Received · {keyDate}</p>}
        {keyHistory.map((item,i) => <p key={i}>{KEY_TEXT[item.status] || 'No key'} · {fmtKeyDate(item.changedAt) || '—'}</p>)}
      </details>}
    </article>
    <ClientPayment key={c.id} invoice={paying} onClose={() => setPaying(null)} />
  </section>;
}
