import React from 'react';
import { calcSavedLine, isSavedErrandLine, otherCharges } from '../../utils/calculations';
import { peso, pesoOrDash as money } from '../../utils/peso';

// On-screen only: the picture sent to clients is drawn by Invoice Builder, not here.
const Struck = ({ children, style }) => (
  <span style={{ position: 'relative', display: 'inline-block', color: '#666', fontSize: '11px', ...style }}>
    {children}
    <span style={{
      position: 'absolute', left: '0px', right: '0px', top: '50%',
      height: '1.5px', background: '#666', display: 'block',
      transform: 'translateY(-50%)',
    }} />
  </span>
);

const hasExactDisplayRate = (li, c) =>
  Number.isFinite(c.displayRate) &&
  Math.round(c.displayRate * 100) * Math.max(1, Number(li.days) || 1) === Math.round(c.finalAmount * 100);

const discountLabel = (li, c) => {
  if (li.discountLabel?.trim()) return li.discountLabel.trim();
  const val = li.discountValue || 0;
  const mode = li.discountMode || '';
  if (mode === 'total_flat')    return `₱${peso(c.discountAmount)} Off`;
  if (mode === 'total_percent') return `${val}% Off`;
  if (mode === 'rate_flat')     return `₱${peso(val)}/day Off`;
  if (mode === 'rate_percent')  return `${val}% Rate Off`;
  return 'Discount';
};

const head = { padding: '7px 8px', fontWeight: 700, color: '#666', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', borderBottom: '1.5px solid #ddd' };

// Read-only table of a saved invoice's line items (service, days, rate,
// discount, amount, errands) plus its total. Used by the Edit sheet and the
// tap-to-view breakdown in Invoice Records. `compact` fits a 360px phone
// without sideways scrolling.
export default function SavedInvoiceTable({ invoice, compact = false }) {
  const lines = (invoice.lineItems || []).filter(li => li && typeof li === 'object');
  if (!lines.length) return null;
  const pad = compact ? '9px 5px' : '10px 8px';
  const headCell = compact ? { ...head, padding: '7px 5px', letterSpacing: 0 } : head;
  const computed = lines.map(li => ({ li, c: calcSavedLine(li), isErrand: isSavedErrandLine(li) }));
  const fullTotal = Math.round(computed.reduce((sum, item) => sum + (Number(item.c.baseAmount) || 0), 0) * 100) / 100;
  const added = otherCharges(invoice.total, lines); // as on the picture
  const grandTotal = Math.round((Number.isFinite(Number(invoice.total)) ? Number(invoice.total) : 0) * 100) / 100;
  return (
    <>
      <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', minWidth: compact ? 0 : '400px' }}>
          <thead>
            <tr style={{ background: '#f5f5f3' }}>
              <td style={headCell}>Service</td>
              <td style={{ ...headCell, textAlign: 'center' }}>Days</td>
              <td style={{ ...headCell, textAlign: 'right' }}>Rate</td>
              <td style={{ ...headCell, textAlign: 'right' }}>Amount</td>
            </tr>
          </thead>
          <tbody>
            {computed.map(({ li, c, isErrand }, i) => {
              const hasDisc = c.discountAmount > 0;
              return (
                <tr key={li.id || i} style={{ borderBottom: '1px solid #f2f2f0', background: isErrand ? '#F5F882' : 'transparent' }}>
                  <td style={{ padding: pad, verticalAlign: 'top', overflowWrap: 'anywhere' }}>
                    <div style={{ fontWeight: 600, color: '#111' }}>{li.customName || '—'}</div>
                    {li.subtitle && <div style={{ fontSize: '11px', color: '#666', fontStyle: 'italic' }}>{li.subtitle}</div>}
                    {li.note && <div style={{ fontSize: '11px', color: '#666', marginTop: '2px' }}>{li.note}</div>}
                    {isErrand && Array.isArray(li.items) && li.items.filter(Boolean).map((sub, j) => (
                      <React.Fragment key={j}>
                        <div style={{ fontSize: '11px', color: '#666', fontStyle: 'italic' }}>• {sub?.title}</div>
                        {sub?.note && <div style={{ fontSize: '11px', color: '#666', marginTop: '2px', paddingLeft: '10px' }}>{sub.note}</div>}
                      </React.Fragment>
                    ))}
                  </td>
                  <td style={{ padding: pad, textAlign: 'center', fontWeight: 700, verticalAlign: compact ? 'top' : undefined }}>{!isErrand && li.days}</td>
                  <td style={{ padding: pad, textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: compact ? 'top' : undefined }}>
                    {!isErrand && (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                        {hasDisc && hasExactDisplayRate(li, c) ? (
                          <div style={{ whiteSpace: 'nowrap' }}>
                            <Struck style={{ marginRight: '4px' }}>{money(c.rate)}</Struck>
                            <span>{peso(c.displayRate)}</span>
                          </div>
                        ) : (
                          <span>{money(c.rate)}</span>
                        )}
                        {hasDisc && <span style={{ fontSize: '11px', color: 'var(--red-text)', fontStyle: 'italic', fontWeight: 600, marginTop: '3px', display: 'block', whiteSpace: compact ? 'normal' : undefined }}>{discountLabel(li, c)}</span>}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: pad, textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, verticalAlign: compact ? 'top' : undefined }}>
                    {hasDisc && !isErrand ? (
                      <div style={{ display: 'flex', flexDirection: compact ? 'column' : 'row', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
                        <Struck style={{ marginRight: compact ? 0 : '4px' }}>{money(c.baseAmount)}</Struck>
                        <span>{money(c.finalAmount)}</span>
                      </div>
                    ) : (
                      <span>{money(c.finalAmount)}</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {added > 0 && <tr>
              <td colSpan={3} style={{ padding: pad, fontWeight: 600, color: '#111' }}>Other charges</td>
              <td style={{ padding: pad, textAlign: 'right', fontWeight: 700 }}>{money(added)}</td>
            </tr>}
          </tbody>
        </table>
      </div>
      <div style={{ textAlign: 'right', marginTop: '10px', paddingTop: '8px', borderTop: '1.5px solid #ddd' }}>
        <span style={{ fontSize: '14px', fontWeight: 800 }}>
          {fullTotal - grandTotal >= 0.01 && (
            <Struck style={{ marginRight: '8px', fontSize: '12px', fontWeight: 700 }}>₱{peso(fullTotal)}</Struck>
          )}
          Total: ₱{peso(grandTotal)}
        </span>
      </div>
    </>
  );
}
