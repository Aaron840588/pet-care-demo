import { useEffect } from 'react';
import { Pencil, Share2, X } from 'lucide-react';
import { fmtDate } from '../../utils/dates';
import { peso } from '../../utils/peso';
import SavedInvoiceTable from './SavedInvoiceTable';

const label = { fontSize: '11px', fontWeight: 700, color: 'var(--gray)' };
const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px', padding: '6px 0' };
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// Read-only breakdown of one saved invoice, opened by tapping its card in
// Invoice Records. It never writes anything; Edit hands over to the Edit sheet.
export default function InvoiceBreakdownSheet({ invoice, onClose, onEdit, onSend }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const total = num(invoice.total);
  const paid = num(invoice.paid);
  const tip = num(invoice.tip);
  const balance = Math.round(Math.max(0, total - paid) * 100) / 100;
  const hasLines = (invoice.lineItems || []).some(li => li && typeof li === 'object');
  return (
    <div className="overlay open" onClick={onClose}>
      <div className="modal invoice-breakdown" role="dialog" aria-modal="true" aria-label={`Invoice breakdown for ${invoice.toName || 'client'}`}
        style={{ maxWidth: '600px', borderRadius: '20px', height: 'auto', maxHeight: '90dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 0 }}
        onClick={event => event.stopPropagation()}>
        <div className="money-sheet-head">
          <div className="modal-title">Invoice details</div>
          <button type="button" aria-label="Close" onClick={onClose}><X size={20} /></button>
        </div>

        <div className="modal-content-scroller" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '16px 16px 20px' }}>
          <div style={{ marginBottom: '12px', padding: '0 4px' }}>
            <div style={{ fontWeight: 800, fontSize: '16px', overflowWrap: 'anywhere' }}>{invoice.toName || 'Client'}</div>
            {invoice.pets && <div style={{ fontSize: '12px', color: 'var(--gray)', overflowWrap: 'anywhere' }}>{invoice.pets}</div>}
            <div style={{ fontSize: '12px', color: 'var(--gray)', marginTop: '4px' }}>
              {invoice.dateSaved ? `Invoiced ${fmtDate(invoice.dateSaved)}` : 'No save date'}
            </div>
          </div>

          <div style={{ background: '#fafafa', border: '1px solid #eee', borderRadius: '12px', padding: '10px', marginBottom: '14px' }}>
            {hasLines ? <SavedInvoiceTable invoice={invoice} compact /> : (
              <>
                <div style={{ ...label, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: '6px' }}>Service</div>
                <div style={{ fontSize: '13px', lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{invoice.baseServiceName || '—'}</div>
                <p style={{ fontSize: '11px', color: 'var(--gray)', margin: '8px 0 0' }}>This older invoice was saved without its line items, so only the totals are shown.</p>
              </>
            )}
          </div>

          <div style={{ padding: '0 4px' }}>
            {!hasLines && (
              <div style={row}><span style={label}>TOTAL</span><span style={{ fontWeight: 800 }}>₱{peso(total)}</span></div>
            )}
            <div style={row}><span style={label}>PAID</span><span style={{ fontWeight: 700, color: 'var(--green-text)' }}>₱{peso(paid)}</span></div>
            {tip > 0 && (
              <div style={row}><span style={label}>TIP 💝</span><span style={{ fontWeight: 700, color: 'var(--orange-text)' }}>₱{peso(tip)}</span></div>
            )}
            <div style={{ ...row, borderTop: '1px solid #eee', marginTop: '2px', paddingTop: '8px' }}>
              <span style={label}>BALANCE</span>
              <span style={{ fontWeight: 800, color: balance > 0 ? 'var(--red-text)' : 'var(--green-text)' }}>₱{peso(balance)}</span>
            </div>
          </div>
        </div>

        <div className="modal-actions modal-action-footer" style={{ flexShrink: 0, padding: '14px 20px', borderTop: '1px solid #eee', marginTop: 0 }}>
          <button type="button" className="btn btn-ghost" onClick={onEdit}>
            <Pencil size={14} /> Edit
          </button>
          {onSend && <button type="button" className="btn btn-lime" onClick={onSend}>
            <Share2 size={15} /> Send to client
          </button>}
        </div>
      </div>
    </div>
  );
}
