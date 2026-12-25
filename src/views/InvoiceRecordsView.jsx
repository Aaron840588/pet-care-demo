import { getBookingCreatedSortValue } from '../utils/bookingOrdering.mjs';
import { reveal } from '../utils/reveal';
import { billingStatus } from '../utils/billingLookup';
import InvoiceList from '../components/InvoiceList';
import PaymentModal from '../components/PaymentModal';
import { useBackClose } from '../utils/useBackClose';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../store/DataContext';
import TapAgainButton from '../components/TapAgainButton';
import { useTapAgain } from '../utils/useTapAgain';
import NumericInput from '../components/NumericInput';
import { v4 as uuid } from 'uuid';
import { invoiceChanges, invoiceForm } from '../utils/earnings';
import { getInvoiceBalance } from '../utils/dashboardLogic';
import { useToast } from '../components/Toast';
import { CheckCircle, CircleDollarSign, Pencil, Share2, X, Check } from 'lucide-react';
import { dateSortValue, fmtDate, getDateParts } from '../utils/dates';
import { peso } from '../utils/peso';
import SavedInvoiceTable from '../features/invoices/SavedInvoiceTable';
import InvoiceBreakdownSheet from '../features/invoices/InvoiceBreakdownSheet';
import InvoiceCheckSheet from '../features/invoices/InvoiceCheckSheet';
import SendInvoiceSheet from '../features/invoices/SendInvoiceSheet';
import { bookingMark, savedLines } from '../utils/invoiceCheck';
import { checkText, useInvoiceChecks } from '../utils/useInvoiceChecks';
import { errandsToUnbill } from '../utils/errandBilling';

function EditInvoiceModal({ invoice, check, isDemo, changePayment, onClose }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState(() => invoiceForm(invoice));
  const tapAgain = useTapAgain();

  const tryCancelEdit = () => {
    if (saving) return false;
    const changed = JSON.stringify(editForm) !== JSON.stringify(invoiceForm(invoice));
    if (changed && !tapAgain('close', 'Not saved yet. Tap Close again to leave.')) return false;
    onClose();
  };
  useBackClose(true, tryCancelEdit);
  const tryCancelEditRef = useRef(tryCancelEdit);
  useEffect(() => { tryCancelEditRef.current = tryCancelEdit; });
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') tryCancelEditRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const setEdit = (patch) => setEditForm((current) => ({ ...current, ...patch }));
  const editBalance = Math.round(Math.max(0, (Number(editForm.total) || 0) - (Number(editForm.paid) || 0)) * 100) / 100;

  const saveEdit = async () => {
    if (saving) return;
    let changes;
    try {
      changes = invoiceChanges(invoice, editForm);
    } catch (error) {
      toast(error.message, 'error');
      return;
    }
    if (!Object.keys(changes).length) { onClose(); return; }
    if (!isDemo && !navigator.onLine) {
      toast('You are offline. Reconnect to save invoice edits.', 'warning');
      return;
    }
    if (['total', 'paid', 'tip'].some(key => key in changes)) changes.paymentRevision = uuid();
    // A new amount typed here answers the "booking changed" question too.
    if (check && 'total' in changes) changes.bookingMark = bookingMark(check.booking);
    setSaving(true);
    try {
      await changePayment(invoice, changes);
      toast(`Updated invoice record for ${editForm.toName.trim() || 'client'}.`, 'success');
      onClose();
    } catch {
      toast('Invoice not saved. Check your connection and reopen the latest record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="overlay open" onClick={tryCancelEdit}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Edit invoice" style={{ maxWidth: '600px', borderRadius: '20px', maxHeight: '90dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 0 }} onClick={(event) => event.stopPropagation()}>
        <div className="money-sheet-head">
          <div className="modal-title">Edit invoice</div>
          <button type="button" aria-label="Close" disabled={saving} onClick={tryCancelEdit}><X size={20} /></button>
        </div>

        <div className="modal-content-scroller" style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          <div className="form-row">
            <div className="fg" style={{ flex: 2 }}>
              <label htmlFor="invoice-records-client-name">Client name</label>
              <input id="invoice-records-client-name"
                type="text"
                value={editForm.toName}
                onChange={(event) => setEdit({ toName: event.target.value })}
              />
            </div>
            <div className="fg" style={{ flex: 1.5 }}>
              <label htmlFor="invoice-records-invoice-date">Invoice date</label>
              <input id="invoice-records-invoice-date"
                type="date"
                value={editForm.dateSaved}
                onChange={(event) => setEdit({ dateSaved: event.target.value })}
              />
            </div>
          </div>

          <div className="fg">
            <label htmlFor="invoice-records-pets">Pets</label>
            <input id="invoice-records-pets"
              type="text"
              value={editForm.pets}
              onChange={(event) => setEdit({ pets: event.target.value })}
            />
          </div>

          <div className="fg">
            <label>Services{savedLines(invoice).length > 0 ? ' · summary in Records only' : ''}</label>
            {savedLines(invoice).length > 0 && <small>The picture keeps the saved service lines.</small>}
            <textarea
              value={editForm.baseServiceName}
              onChange={(event) => setEdit({ baseServiceName: event.target.value })}
              style={{ minHeight: '86px' }}
            />
          </div>

          <div className="form-row">
            <div className="fg">
              <label htmlFor="invoice-records-total">Total (₱)</label>
              <NumericInput id="invoice-records-total" allowDecimal min={0} fallbackValue="0" aria-label="total (₱)"
                value={editForm.total}
                onValueChange={val => setEdit({ total: val })}
              />
            </div>
            <div className="fg">
              <label htmlFor="invoice-records-paid">Paid (₱)</label>
              <NumericInput id="invoice-records-paid" allowDecimal min={0} fallbackValue="0" aria-label="paid (₱)"
                value={editForm.paid}
                onValueChange={val => setEdit({ paid: val })}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="fg">
              <label htmlFor="invoice-records-tip">Tip (₱)</label>
              <NumericInput id="invoice-records-tip" allowDecimal min={0} fallbackValue="0" aria-label="tip (₱)"
                value={editForm.tip}
                onValueChange={val => setEdit({ tip: val })}
              />
            </div>
            <div className="fg" style={{ marginBottom: 0 }}>
              <label>Balance</label>
              <div style={{ width: '100%', padding: '11px 13px', borderRadius: '10px', border: '1.5px solid #ddd', background: '#fafafa', fontWeight: 800, fontSize: '16px', color: editBalance > 0 ? 'var(--red-text)' : 'var(--green-text)' }}>
                ₱{peso(editBalance)}
              </div>
            </div>
          </div>

          {invoice.lineItems?.length > 0 && (
            <details className="money-fold">
              <summary>What was on this invoice</summary>
              <SavedInvoiceTable invoice={invoice} compact />
            </details>
          )}
        </div>

        <div className="modal-actions modal-action-footer" style={{ flexShrink: 0, padding: '16px 24px', borderTop: '1px solid #eee', marginTop: 0 }}>
          <button type="button" className="btn btn-ghost" disabled={saving} onClick={tryCancelEdit}>
            <X size={14} /> Cancel
          </button>
          <button type="button" className="btn btn-lime" disabled={saving} onClick={saveEdit}>
            <Check size={14} /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function InvoiceRecordsView({ target }) {
  const { invoices, errands = [], invoicesCurrent, removeInvoice, changePayment, isDemo, feeds } = useData();
  const [status, setStatus] = useState('All');
  const [deletingId, setDeletingId] = useState(null);
  const [undoPayment, setUndoPayment] = useState(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const undoTimerRef = useRef(null);
  const toast = useToast();

  const [editingInvoice, setEditingInvoice] = useState(null);
  // The payment transaction must compare against what the sitter saw when they opened Pay.
  const [payingInvoice, setPayingInvoice] = useState(null);
  const [moreId, setMoreId] = useState(null); // card with Details, Edit and Delete shown
  // Tap-to-view breakdown (read-only). Keep the id so a synced change shows the latest record.
  const [viewingId, setViewingId] = useState(null);
  const viewing = viewingId ? invoices.find(row => row.id === viewingId) : null;
  const closeView = () => setViewingId(null);
  const checks = useInvoiceChecks();
  // Keep the invoice and the change as opened, so they save what they saw.
  const [checking, setChecking] = useState(null);
  // Open what another screen asked for after this screen's own Back step is in
  // place, so Back closes the sheet first and then leaves the list.
  /* eslint-disable react-hooks/set-state-in-effect -- the later render is the point */
  useEffect(() => {
    if (target?.invoiceId) {
      const edit = target.edit && invoices.find(row => row.id === target.invoiceId);
      if (edit) setEditingInvoice(edit);
      else setViewingId(target.invoiceId);
    }
    const invoice = target?.checkId && invoices.find(row => row.id === target.checkId);
    if (invoice && checks.has(invoice.id)) setChecking({ invoice, check: checks.get(invoice.id) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  /* eslint-enable react-hooks/set-state-in-effect */
  const openCheck = invoice => { setViewingId(null); setSendingId(null); setChecking({ invoice, check: checks.get(invoice.id) }); };
  const [sendingId, setSendingId] = useState(null);
  const sending = sendingId ? invoices.find(row => row.id === sendingId) : null;
  useBackClose(!!viewing, closeView);
  // A tap on the card body opens the breakdown; taps on Pay/Edit/Delete keep their own action.
  const openView = (event, invoice) => {
    if (event.target.closest('button, a, input, select, textarea')) return;
    setViewingId(invoice.id);
  };

  useEffect(() => () => {
    if (undoTimerRef.current !== null) clearTimeout(undoTimerRef.current);
  }, []);

  const handlePaid = (payload) => {
    if (undoTimerRef.current !== null) clearTimeout(undoTimerRef.current);
    setUndoPayment(payload);
    undoTimerRef.current = setTimeout(() => {
      setUndoPayment(null);
      undoTimerRef.current = null;
    }, 8000);
  };

  const handleUndoPayment = async () => {
    if (!undoPayment || undoBusy) return;
    if (!isDemo && !navigator.onLine) {
      toast('You are offline. Reconnect to undo this payment.', 'warning');
      return;
    }
    setUndoBusy(true);
    try {
      await changePayment(undoPayment.expected, {
        paid: undoPayment.previous.paid,
        tip: undoPayment.previous.tip,
        paymentRevision: uuid(),
      });
      if (undoTimerRef.current !== null) {
        clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
      setUndoPayment(null);
      toast('Payment undone.');
    } catch {
      toast('Could not undo payment. Check the latest invoice balance.', 'error');
    } finally {
      setUndoBusy(false);
    }
  };

  const sortedInvoices = useMemo(() =>
    invoices
      .map((invoice) => ({
        invoice,
        sortValue: invoice.dateSaved
          ? dateSortValue(invoice.dateSaved)
          : typeof invoice.createdAt?.toMillis === 'function'
            ? invoice.createdAt.toMillis()
            : 0,
        id: String(invoice.id || ''),
      }))
      .sort((a, b) => (b.sortValue - a.sortValue) || getBookingCreatedSortValue(b.invoice) - getBookingCreatedSortValue(a.invoice) || b.id.localeCompare(a.id))
      .map((entry) => entry.invoice),
  [invoices]);

  // The last one checked leaves an empty list behind: go back to all of them.
  const shown = status === 'To check' && !checks.size ? 'All' : status;
  const filtered = useMemo(() => shown === 'All' ? sortedInvoices : shown === 'To check' ? sortedInvoices.filter(row => checks.has(row.id))
    : sortedInvoices.filter(row => billingStatus(row) === shown), [shown, sortedInvoices, checks]);

  const groupPage = rows => {
    const groups = [];
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    
    rows.forEach(inv => {
      let label = 'Unknown Date';
      if (inv.dateSaved) {
        const parts = getDateParts(inv.dateSaved);
        if (parts) {
          label = `${MONTHS[parts.m - 1]} ${parts.y}`;
        } else {
          label = inv.dateSaved;
        }
      }
      let group = groups.find(g => g.label === label);
      if (!group) {
        group = { label, invoices: [] };
        groups.push(group);
      }
      group.invoices.push(inv);
    });
    return groups;
  };

  const readyToDelete = isDemo || (invoicesCurrent && feeds.invoices === 'live' && feeds.errands === 'live');
  const handleDelete = async (invoice) => {
    if (deletingId) return;
    if (!readyToDelete) return toast('Wait for invoices and errands to sync before deleting.', 'warning');
    setDeletingId(invoice.id);
    try {
      await removeInvoice(invoice);
      toast(`Deleted invoice for ${invoice.toName}.`, 'info');
    } catch (error) {
      console.error(error);
      toast(error.message === 'Invoice changed' ? 'Invoice changed. Review it again before deleting.'
        : 'Unable to delete. Check your connection and try again.', 'error');
    } finally {
      setDeletingId(null);
    }
  };
  const deleteNote = invoice => {
    const count = errandsToUnbill(invoice, invoices, errands).length;
    return count ? `Cannot be undone. ${count} linked ${count === 1 ? 'errand becomes' : 'errands become'} not billed again.`
      : 'The saved invoice will be gone. Cannot be undone.';
  };
  const deleteButton = (invoice, small = '', label = 'Delete', after) => (
    <TapAgainButton className={`btn ${small}btn-danger`} item={invoice} onConfirm={row => { after?.(); handleDelete(row); }} note={() => deleteNote(invoice)}
      disabled={!readyToDelete || !!deletingId} busy={deletingId === invoice.id}>
      {readyToDelete ? label : 'Waiting for sync'}
    </TapAgainButton>
  );

  const checkNote = invoice => checks.has(invoice.id) && (
    <div className="check-note">
      <span>{checkText(checks.get(invoice.id).kind)}</span>
      <button type="button" className="btn btn-ghost" onClick={() => openCheck(invoice)}>Check</button>
    </div>
  );

  const emptyMessage = sortedInvoices.length === 0
    ? 'No saved invoices yet. Go to Invoice Builder and save one first.'
    : 'No matching invoices for this filter.';

  return (
    <>
      <div className="ph">
        <div>
          <h1>Invoice Records</h1>
          <p>Your saved invoices. Tap one to see what was on it.</p>
        </div>
      </div>

      {!invoicesCurrent && <p role="status">Invoice sync is incomplete. This list may be out of date.</p>}
      <div className="touch-filters" role="group" aria-label="Payment status">
        {['All', 'Unpaid', 'Partial', 'Paid'].map(filter =>
          <button key={filter} aria-pressed={shown === filter} onClick={() => setStatus(filter)}>{filter}</button>)}
      </div>
      {checks.size > 0 && (
        <div className="check-note check-top">
          <span>{checks.size === 1 ? '1 invoice needs a check. Its booking changed.' : `${checks.size} invoices need a check. Their bookings changed.`}</span>
          <button type="button" className="btn btn-ghost" onClick={() => setStatus(shown === 'To check' ? 'All' : 'To check')}>
            {shown === 'To check' ? 'Show all' : 'Show'}
          </button>
        </div>
      )}
      {undoPayment && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', background: '#1a1a1a', color: '#fff', padding: '10px 14px', borderRadius: '12px', margin: '10px 0' }}>
          <span style={{ fontSize: '13px', fontWeight: 600 }}>{undoPayment.message}</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button type="button" className="btn btn-xs btn-lime" disabled={undoBusy} onClick={handleUndoPayment}>
              {undoBusy ? 'Undoing…' : 'Undo'}
            </button>
            <button type="button" aria-label="Dismiss payment notice" className="btn btn-xs btn-ghost" style={{ background: 'transparent', color: '#fff', borderColor: '#555' }} onClick={() => setUndoPayment(null)}>
              <X size={13} />
            </button>
          </div>
        </div>
      )}
      <p className="local-note">{filtered.length} {shown === 'All' || shown === 'To check' ? '' : `${shown.toLowerCase()} `}{filtered.length === 1 ? 'invoice' : 'invoices'}{shown === 'To check' && ' to check'}</p>
      <InvoiceList filter={shown} items={filtered} label="invoice records">{rows => {
        const groupedInvoices = groupPage(rows);
        return <>
      <div className="inv-records-mobile" style={{ display: 'none' }}>
        {groupedInvoices.map((group) => (
          <React.Fragment key={group.label}>
            <div style={{ padding: '4px 8px', margin: '14px 0 8px', fontWeight: 800, fontSize: '13px', color: 'var(--gray)', textTransform: 'uppercase', letterSpacing: '.05em', borderBottom: '1px solid #eee' }}>
              {group.label}
            </div>
            {group.invoices.map((invoice) => {
            const balance = getInvoiceBalance(invoice);
            const isPaid = balance <= 0;

            const more = moreId === invoice.id;
            const moreName = savedLines(invoice).length > 0 ? 'Send or edit' : 'Edit or delete';
            const moreButton = (
              <button type="button" className="btn btn-ghost" aria-expanded={more} aria-label={`${more ? 'Less' : moreName} for ${invoice.toName}`}
                onClick={() => setMoreId(more ? null : invoice.id)}>{more ? 'Less' : moreName}</button>
            );

            return (
              <div key={invoice.id} className="card invoice-record-card" title="Show invoice breakdown"
                onClick={event => openView(event, invoice)}
                style={{ borderLeft: `4px solid ${isPaid ? 'var(--green)' : 'var(--orange)'}` }}>
                <div className="record-top">
                  <strong>{invoice.toName}</strong>
                  <span className={isPaid ? 'record-chip paid' : 'record-chip'}>
                    {isPaid ? <><CheckCircle size={12} /> Paid</> : billingStatus(invoice)}
                  </span>
                </div>
                <p>{invoice.dateSaved ? fmtDate(invoice.dateSaved) : 'No save date'} · {invoice.baseServiceName}</p>
                <div className="record-money">
                  <div>
                    {isPaid ? <strong>₱{peso(invoice.total)}</strong>
                      : <><strong className="due">₱{peso(balance)}</strong> {Number(invoice.paid) > 0 ? `left of ₱${peso(invoice.total)}` : 'to collect'}</>}
                    {Number(invoice.tip || 0) > 0 && <small>+ ₱{peso(invoice.tip)} tip 💝</small>}
                  </div>
                  {isPaid && moreButton}
                </div>
                {checkNote(invoice)}
                {!isPaid && (
                  <div className="record-actions">
                    <button type="button" className="btn btn-lime" onClick={() => setPayingInvoice(invoice)}>Record payment</button>
                    {moreButton}
                  </div>
                )}
                {more && savedLines(invoice).length > 0 && (
                  <div className="record-actions">
                    <button type="button" className="btn btn-ghost" onClick={() => setSendingId(invoice.id)}><Share2 size={15} /> Send to client</button>
                  </div>
                )}
                {more && (
                  <div className="record-actions" data-reveal ref={reveal}>
                    <button type="button" className="btn btn-ghost" onClick={() => setViewingId(invoice.id)}>Details</button>
                    <button type="button" className="btn btn-ghost" onClick={() => setEditingInvoice(invoice)}>
                      <Pencil size={13} /> Edit
                    </button>
                    {deleteButton(invoice)}
                  </div>
                )}
              </div>
            );
          })}
          </React.Fragment>
        ))}

        {groupedInvoices.length === 0 && (
          <div style={{ textAlign: 'center', padding: '50px 20px', background: '#fff', borderRadius: '14px', color: 'var(--gray)' }}>
            <CircleDollarSign size={40} style={{ margin: '0 auto 16px', color: 'var(--lime-dark)' }} />
            <p>{emptyMessage}</p>
          </div>
        )}
      </div>

      <div className="inv-records-desktop">
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Date Saved</th>
                  <th>Invoice To</th>
                  <th>Pets</th>
                  <th>Service</th>
                  <th>Total</th>
                  <th>Paid</th>
                  <th>Tip 💝</th>
                  <th>Balance</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {groupedInvoices.length === 0 ? (
                  <tr className="empty-row"><td colSpan="10">{emptyMessage}</td></tr>
                ) : groupedInvoices.map((group) => (
                  <React.Fragment key={group.label}>
                    <tr style={{ background: '#f8f8f8' }}>
                      <td colSpan="10" style={{ padding: '8px 12px', fontWeight: 800, fontSize: '11px', color: 'var(--gray)', textTransform: 'uppercase', letterSpacing: '.06em', borderTop: '2px solid #eaeaea', borderBottom: '1px solid #eaeaea' }}>
                        {group.label}
                      </td>
                    </tr>
                    {group.invoices.map((invoice) => {
                      const balance = getInvoiceBalance(invoice);
                      const isPaid = balance <= 0;

                      return (
                        <tr key={invoice.id} onClick={event => openView(event, invoice)} title="Show invoice breakdown" style={{ cursor: 'pointer', background: isPaid ? '#fffffe' : '#fff9f0' }}>
                          <td style={{ fontSize: '12px', color: 'var(--gray)' }}>{invoice.dateSaved ? fmtDate(invoice.dateSaved) : 'No save date'}</td>
                          <td style={{ fontWeight: 'bold' }}>{invoice.toName}</td>
                          <td style={{ fontSize: '12px', color: 'var(--gray)', maxWidth: '140px' }}>{invoice.pets}</td>
                          <td style={{ fontSize: '12px', maxWidth: '280px', lineHeight: 1.45 }}>{invoice.baseServiceName}{checkNote(invoice)}</td>
                          <td style={{ fontWeight: 700 }}>₱{peso(invoice.total)}</td>
                          <td><span style={{ fontWeight: 600, color: invoice.paid > 0 ? 'var(--green-text)' : 'var(--gray)' }}>₱{peso(invoice.paid)}</span></td>
                          <td>
                            {Number(invoice.tip || 0) > 0
                              ? <span style={{ fontWeight: 700, color: 'var(--orange-text)' }}>₱{peso(invoice.tip)}</span>
                              : <span style={{ color: '#ddd' }}>—</span>}
                          </td>
                          <td style={{ fontWeight: 800, color: isPaid ? 'var(--green-text)' : 'var(--red-text)' }}>₱{peso(balance)}</td>
                          <td>
                            {isPaid
                              ? <span className="badge b-active" style={{ display: 'inline-flex', gap: '4px' }}><CheckCircle size={11} /> Paid</span>
                              : <span className="badge b-pending">{billingStatus(invoice)}</span>
                            }
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              {!isPaid && (
                                <button type="button" className="btn btn-xs btn-lime" onClick={() => setPayingInvoice(invoice)}>
                                  Record payment
                                </button>
                              )}
                              <button type="button" className="btn btn-xs btn-ghost" onClick={() => setEditingInvoice(invoice)} title="Edit invoice record">
                                <Pencil size={12} /> Edit
                              </button>
                              {deleteButton(invoice, 'btn-xs ')}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

        </>;
      }}</InvoiceList>
      <style>{`
        @media (max-width: 768px) {
          .inv-records-mobile { display: block !important; }
          .inv-records-desktop { display: none; }
        }
      `}</style>

      {viewing && !editingInvoice && !payingInvoice && (
        <InvoiceBreakdownSheet invoice={viewing} onClose={closeView}
          onSend={savedLines(viewing).length ? () => { closeView(); setSendingId(viewing.id); } : undefined}
          onEdit={() => { const invoice = viewing; closeView(); setEditingInvoice(invoice); }} />
      )}

      {sending && !editingInvoice && (
        <SendInvoiceSheet invoice={sending} check={checks.get(sending.id)}
          onCheck={() => openCheck(sending)} onClose={() => setSendingId(null)} />
      )}

      {checking && (
        <InvoiceCheckSheet invoice={checking.invoice} check={checking.check} onClose={() => setChecking(null)}
          onSend={id => { setChecking(null); setSendingId(id); }}
          onEdit={() => { setChecking(null); setEditingInvoice(checking.invoice); }}
          deleteButton={(invoice, after) => deleteButton(invoice, '', 'Delete invoice', after)} />
      )}

      {payingInvoice && (
        <PaymentModal
          invoice={payingInvoice}
          invoicesCurrent={invoicesCurrent}
          isDemo={isDemo}
          onPaid={handlePaid}
          onClose={() => setPayingInvoice(null)}
        />
      )}

      {editingInvoice && (
        <EditInvoiceModal
          key={editingInvoice.id}
          invoice={editingInvoice}
          check={checks.get(editingInvoice.id)}
          isDemo={isDemo}
          changePayment={changePayment}
          onClose={() => setEditingInvoice(null)}
        />
      )}

    </>
  );
}
