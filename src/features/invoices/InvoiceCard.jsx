import React from 'react';
import PayCodes from './PayCodes.jsx';
import { PREVIEW_CARD_WIDTH } from './invoicePicture';
import { calcLine, calcSavedLine, isErrandLine, isSavedErrandLine, otherCharges } from '../../utils/calculations';
import { fmtGcash } from '../../utils/dates';
import { peso } from '../../utils/peso';

const hasExactDisplayRate = (li, c) =>
  Number.isFinite(c.displayRate) &&
  Math.round(c.displayRate * 100) * Math.max(1, Number(li.days) || 1) === Math.round(c.finalAmount * 100);

// Struck: renders a strikethrough that html-to-image can capture
const Struck = ({ children, style }) => (
  <span style={{ position: 'relative', display: 'inline-block', color: '#626262', fontSize: '10px', ...style }}>
    {children}
    <span style={{
      position: 'absolute', left: '0px', right: '0px', top: '50%',
      height: '1.5px', background: '#888', display: 'block',
      transform: 'translateY(-50%)',
    }} />
  </span>
);

const cents = n => Math.round(n * 100) / 100;

// The invoice a client receives. Invoice Builder shows it while the sitter types, and a
// saved invoice is drawn with the same card so it can be sent again.
// `total` is the stored total of a saved invoice, which they may have typed themselves.
export default function InvoiceCard({ ref, gcash, ownGcash, toName, pets, lineItems, paid = 0, tip = 0, total }) {
  const isSaved = total !== undefined;
  const calcs = lineItems.map(isSaved ? calcSavedLine : calcLine);
  const isErrandRow = isSaved ? isSavedErrandLine : isErrandLine;
  const sum = key => cents(calcs.reduce((s, c) => s + (Number.isFinite(c[key]) ? c[key] : 0), 0));
  const grandTotal = isSaved ? cents(Number(total) || 0) : sum('finalAmount');
  const fullTotal = sum('baseAmount');
  // The lines must still add up for the client.
  const added = isSaved ? otherCharges(total, lineItems) : 0;
  const wideAmounts = calcs.some(line => Math.max(line.rate || 0, line.baseAmount || 0, line.finalAmount || 0) >= 10000);
  const balance = cents(Math.max(0, grandTotal - paid));
  return (
    <>
      <style>{CARD_CSS}</style>
      <div className="inv-preview-outer" ref={ref}>
        <div className={'inv-white-card' + (wideAmounts ? ' inv-wide-amounts' : '') + (lineItems.length > 4 ? ' inv-many' : '')}>

          {/* HEADER */}
          <div style={{ textAlign: 'center' }}>
            <div className="inv-h1">INVOICE</div>
            <div className="inv-sub">Pet Care Operations</div>
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: '6px' }}>
              <div className="inv-gcash-pill">Gcash: {fmtGcash(gcash)}</div>
            </div>
          </div>

          {/* INVOICE TO */}
          <div className="inv-to-label">Invoice To:</div>
          <div className="inv-to-name">{toName || 'Client Name'}</div>
          <div className="inv-to-pets">{pets || ''}</div>

          {/* TABLE */}
          <table className="inv-tbl">
            <tbody>
              <tr className="inv-tbl-head">
                <td className="inv-col-service">Service</td>
                <td className="inv-col-days">Days</td>
                <td className="inv-col-rate">Rate</td>
                <td className="inv-col-amount">Amount</td>
              </tr>

              {lineItems.map((li, idx) => {
                const c        = calcs[idx];
                if (!c) return null;
                const hasDisc  = c.discountAmount > 0;
                const isErrand = isErrandRow(li);

                const autoDiscLabel = (() => {
                  if (!hasDisc) return '';
                  const val = li.discountValue || 0;
                  const mode = li.discountMode || '';
                  if (mode === 'total_flat')    return `₱${peso(c.discountAmount)} Off`;
                  if (mode === 'total_percent') return `${val}% Off`;
                  if (mode === 'rate_flat')     return `₱${peso(val)}/day Off`;
                  if (mode === 'rate_percent')  return `${val}% Rate Off`;
                  return 'Discount';
                })();
                const discLabel = li.discountLabel?.trim() || autoDiscLabel;

                return (
                  <React.Fragment key={li.id}>
                    {/* Parent row — errand items shown inline like subtitle/date notes */}
                    <tr className="inv-tbl-row" style={isErrand ? { background: '#F5F882' } : {}}>
                      <td className="inv-col-service">
                        <div className="inv-svc-name">{li.customName || '—'}</div>
                        {li.subtitle && <div className="inv-svc-sub">{li.subtitle}</div>}
                        {li.note && <div className="inv-day-note">{li.note}</div>}
                        {/* Inline sub-items for errands — no separate rows */}
                        {isErrand && Array.isArray(li.items) && li.items.filter(Boolean).map((sub, i) => (
                          <React.Fragment key={i}>
                            <div className="inv-svc-sub">• {sub.title}</div>
                            {sub.note && <div className="inv-day-note" style={{ paddingLeft: '10px' }}>{sub.note}</div>}
                          </React.Fragment>
                        ))}
                      </td>
                      <td className="inv-col-days">
                        {!isErrand && <span className="inv-day-count">{li.days}</span>}
                      </td>
                      <td className="inv-col-rate">
                        {!isErrand && (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                            {hasDisc && hasExactDisplayRate(li, c) ? (
                              <>
                                <Struck>{peso(c.rate)}</Struck>
                                <span>{peso(c.displayRate)}</span>
                              </>
                            ) : (
                              <span>{peso(c.rate)}</span>
                            )}
                            {hasDisc && <span className="inv-disc-lbl" style={{ margin: '2px 0 0 0' }}>{discLabel}</span>}
                          </div>
                        )}
                      </td>
                      <td className="inv-col-amount">
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                          {hasDisc && !isErrand ? (
                            <>
                              <Struck>{peso(c.baseAmount)}</Struck>
                              <span className="inv-final-amt">{peso(c.finalAmount)}</span>
                            </>
                          ) : (
                            <span className="inv-final-amt">{peso(c.finalAmount)}</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
              {added > 0 && <tr className="inv-tbl-row">
                <td className="inv-col-service"><div className="inv-svc-name">Other charges</div></td>
                <td className="inv-col-days" />
                <td className="inv-col-rate" />
                <td className="inv-col-amount"><span className="inv-final-amt">{peso(added)}</span></td>
              </tr>}
            </tbody>
          </table>

          {/* TOTAL */}
          <div className="inv-total-line">
            {fullTotal - grandTotal >= 0.01 ? (
              <>
                <Struck style={{ fontSize: '16px', marginRight: '8px', fontWeight: 700 }}>₱{peso(fullTotal)}</Struck>
                Total: ₱{peso(grandTotal)}
              </>
            ) : (
              <>Total: ₱{peso(grandTotal)}</>
            )}
          </div>

          {/* PAID / TIP / BALANCE */}
          <div className="inv-summary-boxes">
            {tip > 0 && (
              <div className="inv-tip-row">
                <span>💝 Tip</span>
                <span>₱{peso(tip)}</span>
              </div>
            )}
            <div className="inv-paid-row">
              <span>Paid</span>
              <span>₱{peso(paid)}</span>
            </div>
            <div className="inv-balance-row">
              <span>Balance</span>
              {/* B5/BL2: balance clamped to ≥ 0 */}
              <span>₱{peso(balance)}</span>
            </div>
          </div>

          {/* SCAN TO PAY: not on a fully paid invoice */}
          {!(grandTotal > 0 && balance <= 0) && (
            <PayCodes gcash={gcash} ownGcash={ownGcash} />
          )}
        </div>
      </div>
    </>
  );
}

const CARD_CSS = `
/* ── INVOICE OUTER WRAPPER ─────────────────────────────────────────── */
.inv-preview-outer {
  width: min(100%, ${PREVIEW_CARD_WIDTH}px);
  max-width: ${PREVIEW_CARD_WIDTH}px;
  min-height: 520px;
  background-color: #eef0d8;
  background-image: url('/invoice-bg.webp');
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 28px 14px;
  border-radius: 16px;
  box-sizing: border-box;
  margin: 0 auto;
  overflow-x: hidden;
  overflow-y: visible;
}

.inv-white-card {
  background: #ffffff;
  border-radius: 16px;
  width: 100%;
  max-width: ${PREVIEW_CARD_WIDTH}px;
  padding: 36px 28px 32px;
  box-shadow: 0 4px 24px rgba(0,0,0,0.10);
  box-sizing: border-box;
  flex: 0 0 auto;
}

/* ── HEADER TYPOGRAPHY ─────────────────────────────────────────────── */
.inv-h1 {
  font-family: 'Playfair Display', Georgia, serif;
  font-size: 44px; font-weight: 900; text-align: center;
  margin: 0; color: #111; line-height: 1.05; letter-spacing: -0.5px;
}
.inv-sub {
  font-family: 'Playfair Display', Georgia, serif;
  font-size: 18px; font-style: italic; text-align: center;
  color: #555; margin: 5px 0 16px;
}

/* GCash pill — clean yellow, subtle */
.inv-gcash-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #fcff63;
  border-radius: 100px;
  padding: 7px 18px;
  line-height: 1;
  font-weight: 700; font-size: 14px;
  color: #111; font-family: Inter, sans-serif;
  box-shadow: 0 1px 4px rgba(0,0,0,0.10);
  letter-spacing: 0.01em;
  box-sizing: border-box;
}

/* ── INVOICE TO ────────────────────────────────────────────────────── */
.inv-to-label {
  font-size: 10.5px; font-weight: 800; font-family: Inter, sans-serif;
  letter-spacing: 1.8px; text-transform: uppercase;
  color: #666; margin: 24px 0 6px;
  padding-bottom: 6px; border-bottom: 1px solid #efefef;
}
.inv-to-name {
  font-family: 'Playfair Display', Georgia, serif;
  font-size: 17px; color: #111; margin-bottom: 3px; font-weight: 700;
}
.inv-to-pets {
  font-family: Inter, sans-serif;
  font-size: 13px; color: #5f5f5f; margin-bottom: 20px; line-height: 1.5;
}

/* ── TABLE ─────────────────────────────────────────────────────────── */
.inv-tbl {
  width: 100%; border-collapse: collapse;
  font-family: Inter, sans-serif; table-layout: fixed;
}

/* Lighter header — text-based, not heavy block */
.inv-tbl-head td {
  background: #f5f5f3;
  color: #666;
  font-weight: 700; font-size: 11px; letter-spacing: 1.6px;
  text-transform: uppercase; padding: 9px 8px;
  text-align: left;
  border-bottom: 1.5px solid #ddd;
}

/* Rows with subtle separators */
.inv-tbl-row td {
  padding: 14px 8px; text-align: left;
  border-bottom: 1px solid #f2f2f0;
  font-size: 14px; color: #333; vertical-align: top;
}
.inv-tbl-row:last-child td { border-bottom: none; }

/* Columns */
.inv-col-service { width: 50%; }
.inv-col-days    { width: 12%; text-align: center !important; }
.inv-col-rate    { width: 18%; text-align: right !important; }
.inv-col-amount  { width: 20%; text-align: right !important; }

/* Service text hierarchy */
.inv-svc-name { font-size: 14px; font-weight: 600; line-height: 1.35; color: #111; }
.inv-svc-sub  { font-size: 11px; color: #666; margin-top: 2px; font-style: italic; }
.inv-day-note { font-size: 10.5px; color: #626262; margin-top: 4px; line-height: 1.4; }
.inv-svc-name, .inv-svc-sub, .inv-day-note, .inv-disc-lbl { overflow-wrap: anywhere; }
.inv-day-count { font-weight: 700; color: #111; font-variant-numeric: tabular-nums; }
.inv-col-rate, .inv-col-amount { white-space: nowrap; font-variant-numeric: tabular-nums; }

/* Discount — de-emphasized */
.inv-price-del {
  display: block; text-decoration: line-through;
  color: #707070; font-size: 10px; margin-bottom: 1px;
}
.inv-disc-lbl {
  font-size: 10px; color: #b04545; font-style: italic;
  font-weight: 600; display: block; margin-top: 3px;
}
.inv-amt-del {
  display: block; text-decoration: line-through;
  color: #707070; font-size: 10px; margin-bottom: 1px;
}
/* Final amounts are always bold and clearly visible */
.inv-final-amt { font-weight: 700; color: #111; }

/* ── TOTALS ─────────────────────────────────────────────────────────── */
.inv-total-line {
  text-align: right; font-family: 'Playfair Display', Georgia, serif;
  font-size: 24px; font-weight: 900; color: #111;
  padding: 18px 0 14px; margin-top: 4px;
  border-top: 1.5px solid #111;
}

.inv-summary-boxes { display: flex; flex-direction: column; align-items: flex-end; gap: 7px; }

.inv-paid-row {
  display: inline-flex; justify-content: space-between; align-items: center;
  background: #fafafa; border: 1px solid #eee;
  padding: 9px 14px; border-radius: 7px; width: 190px; box-sizing: border-box;
  font-family: Inter, sans-serif; font-weight: 600; font-size: 13px; color: #555;
}
.inv-balance-row {
  display: inline-flex; justify-content: space-between; align-items: center;
  background: #111; padding: 10px 14px; border-radius: 7px; width: 190px; box-sizing: border-box;
  font-family: Inter, sans-serif; font-weight: 700; font-size: 14px; color: #fff;
}
.inv-tip-row {
  display: inline-flex; justify-content: space-between; align-items: center;
  background: #fffce8; border: 1px solid #e8d800;
  padding: 8px 14px; border-radius: 7px; width: 190px; box-sizing: border-box;
  font-family: Inter, sans-serif; font-weight: 600; font-size: 13px; color: #666;
}

/* ── MOBILE ─────────────────────────────────────────────────────────── */
@media (max-width: 768px) {
  .inv-preview-outer { padding: 16px 10px; }
  .inv-white-card { padding: 26px 16px 24px; border-radius: 14px; }
  .inv-h1 { font-size: 36px; }
  .inv-sub { font-size: 16px; }
  .inv-gcash-pill { font-size: 12px; padding: 5px 14px; }
  .inv-to-label { margin: 18px 0 4px; }
  .inv-to-name { font-size: 15px; }
  .inv-to-pets { font-size: 12.5px; margin-bottom: 14px; }
  .inv-col-service { width: 46%; }
  .inv-col-days { width: 12%; }
  .inv-col-rate { width: 20%; }
  .inv-col-amount { width: 22%; }
  .inv-tbl-row td { padding: 10px 6px; font-size: 12.5px; }
  .inv-tbl-head td { padding: 8px 6px; font-size: 9.5px; letter-spacing: 1.1px; }
  .inv-svc-name { font-size: 13px; }
  .inv-svc-sub { font-size: 10.5px; }
  .inv-day-note { font-size: 10px; }
  .inv-total-line { font-size: 20px; padding: 14px 0 10px; }
  .inv-summary-boxes { align-items: stretch; }
  .inv-tip-row, .inv-paid-row, .inv-balance-row { width: 100%; }
}

/* ── SCAN TO PAY ───────────────────────────────────────────────────── */
.inv-pay { margin-top: 20px; padding-top: 16px; border-top: 1px solid #ececec; text-align: center; }
.inv-pay-title { font-size: 13px; font-weight: 700; color: #555; margin-bottom: 10px; }
.inv-pay-codes { display: flex; justify-content: center; gap: 14px; }
.inv-pay-code { flex: 0 1 170px; min-width: 0; display: grid; justify-items: center; gap: 3px; font-size: 13px; color: #333; }
.inv-pay-code svg { display: block; width: 100%; height: auto; }
.inv-pay-code strong { font-size: 14px; color: #111; }

/* ── MANY LINES: same look, tighter, so the picture stays easy to read in a chat ── */
.inv-many .inv-h1 { font-size: 30px; }
.inv-many .inv-sub { font-size: 14px; margin: 2px 0 8px; }
.inv-many .inv-to-label { margin-top: 12px; }
.inv-many .inv-to-pets { margin-bottom: 10px; }
.inv-many .inv-col-service { width: 55%; }
.inv-many .inv-col-days { width: 11%; }
.inv-many .inv-col-rate { width: 16%; }
.inv-many .inv-col-amount { width: 18%; }
.inv-many .inv-tbl-head td { padding: 7px 4px; letter-spacing: 0.6px; }
.inv-many .inv-tbl-row td { padding: 7px 4px; line-height: 1.35; }
.inv-many .inv-svc-name, .inv-many .inv-svc-name + .inv-svc-sub { display: inline; }
.inv-many .inv-svc-name + .inv-svc-sub { margin-left: 5px; }
.inv-many .inv-day-note { margin-top: 1px; line-height: 1.35; }
.inv-many .inv-total-line { padding: 10px 0 8px; }
.inv-wide-amounts .inv-col-service { width: 34%; }
.inv-wide-amounts .inv-col-days { width: 11%; }
.inv-wide-amounts .inv-col-rate { width: 26%; }
.inv-wide-amounts .inv-col-amount { width: 29%; }
.inv-wide-amounts .inv-tbl-row :is(.inv-col-rate,.inv-col-amount) span {
  max-width:100%; white-space:normal; overflow-wrap:anywhere;
}
.inv-many .inv-pay { margin-top: 14px; padding-top: 12px; }
`;
