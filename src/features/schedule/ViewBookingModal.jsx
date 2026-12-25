import { savedTimes, typedTime } from '../../utils/visitTimes';
import { TimeLabels } from '../../components/VisitTimes';
import React, { useEffect } from 'react';
import { Check, X } from 'lucide-react';
import { useToday } from '../../utils/useToday';
import { useData } from '../../store/DataContext';
import { needsNoInvoice, useBilled } from '../../utils/useNotInvoiced';
import { shownStatus, STATUS_TEXT } from '../../utils/bookingStatus';
import { visitBounds } from '../../utils/dailyReview';
import { fmtDate, fmtDayLabel, generateDateRange } from '../../utils/dates';
import { calcDayDiscount, calcDayTotal } from '../../utils/calculations';
import { peso } from '../../utils/peso';
import { hasSkippedVisitDates } from '../../utils/scheduleLogic';

const getDiscountTotal = (schedule = []) => schedule.reduce((sum, day) => sum + (day ? calcDayDiscount(day) : 0), 0);

export default function ViewBookingModal({ viewBooking, setViewBooking, clients, onEdit, onRepeat, onInvoice, onSeeInvoice, note, onDone }) {
  const today = useToday();
  const billed = useBilled();
  const { draftOwner } = useData();
  useEffect(() => {
    if (!viewBooking) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event) => { if (event.key === 'Escape') setViewBooking(null); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [viewBooking, setViewBooking]);

  if (!viewBooking) return null;

  const vb = viewBooking;
  const client = clients.find(c => c.id === vb.clientId);
  const clientName = client?.name || vb.clientName || 'Unknown client';
  const dayDiscountTotal = getDiscountTotal(vb.daySchedule || []);
  const hasLegacyDiscount = vb.discount?.mode && vb.discount.mode !== 'none' && Number(vb.discount.value) > 0;
  const hasDiscount = dayDiscountTotal > 0 || hasLegacyDiscount;
  const isCancelled = vb.status === 'cancelled' || vb.status === 'canceled';
  const status = shownStatus(vb, today, billed);
  const statusLabel = STATUS_TEXT[status] || 'Upcoming';
  // Offer to finish only from the last visit date, so an ongoing stay keeps its remaining visits.
  const { last } = visitBounds(vb, today);
  const canFinish = onDone && vb.clientId && last && last <= today
    && (status === 'active' || (status === 'done' && needsNoInvoice(draftOwner, vb.id))); // the only place to undo Not needed
  const statusStyle = isCancelled
    ? { background: '#f3f3f0', color: '#666', border: '1px solid #ddd' }
    : vb.status === 'tentative'
      ? { background: '#fff8d7', color: '#7c6515', border: '1px dashed #d9c166' }
      : { background: 'var(--lime)', color: 'var(--black)', border: '1px solid var(--lime)' };
  const typed = typedTime(vb, 'Times below');
  const start = vb.startDate || vb.date;
  const end = vb.endDate || start;
  // Care notes stay in view even when the days below are folded.
  const careNotes = [...new Set((vb.daySchedule || []).map(d => d?.specialNeedsNote?.trim()).filter(Boolean))];
  const visitCount = vb.daySchedule?.length || vb.days
    || generateDateRange(vb.startDate || vb.date, vb.endDate || vb.startDate || vb.date).length || 1;
  const hasQuickActions = Boolean(onEdit || onRepeat || onInvoice || onSeeInvoice);
  const services = [...new Set((vb.daySchedule || []).map(d => d?.service?.split('|')[0]).filter(Boolean))];

  return (
    <div className="overlay open" onClick={() => setViewBooking(null)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', gap: '8px' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '20px', fontWeight: 700 }}>🐾 Visit Details</div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => setViewBooking(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray)', padding: '6px' }}
          >
            <X size={22} />
          </button>
        </div>

        <div style={{ background: 'var(--black)', borderRadius: '14px', padding: '20px', marginBottom: '16px', color: '#fff', textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '26px', fontWeight: 700, color: 'var(--lime)', overflowWrap: 'anywhere' }}>
            {clientName}
          </div>
          <div style={{ fontSize: '13px', color: '#ccc', marginTop: '6px', fontWeight: 500, letterSpacing: '.03em', overflowWrap: 'anywhere' }}>
            {client?.address || 'No address saved'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '12px' }}>
            <span className="badge" style={statusStyle}>{statusLabel}</span>
          </div>
        </div>

        <div className="modal-content-scroller">
          <div className="visit-facts">
            <div className="visit-when">
              <strong>{fmtDate(start)}{end && end !== start && ' to ' + fmtDate(end)}</strong>
              <span>{visitCount} {visitCount === 1 ? 'day' : 'days'}{typed && ' · ' + typed}</span>
            </div>
            <div>
              <small>Service</small>
              <strong>{services.length > 1 ? services.join(', ') : vb.service?.split('|')[0] || '—'}</strong>
            </div>
            <div>
              <small>Total</small>
              <strong className="visit-total">₱{peso(vb.total ?? vb.finalTotal ?? 0)}</strong>
              {hasDiscount && <span>Discount included</span>}
            </div>
          </div>

          {vb.notes && (
            <div style={{ background: '#f0f4ff', borderRadius: '10px', padding: '14px', marginBottom: '14px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: '#555', marginBottom: '6px' }}>Notes</div>
              <div style={{ fontSize: '14px', lineHeight: 1.6, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{vb.notes}</div>
            </div>
          )}
          {careNotes.length > 0 && <p className="visit-care-note"><b>Special needs</b> · {careNotes.join(' · ')}</p>}
          {vb.daySchedule?.length > 0 && (
            <details className="visit-days" open={vb.daySchedule.length <= 3 || services.length > 1 || hasSkippedVisitDates(vb.daySchedule)}>
              <summary>Each day ({vb.daySchedule.length}){vb.daySchedule.some(d => d && (d.time || savedTimes(d, vb).some(Boolean))) && ' · with times'}</summary>
              <div style={{ border: '1px solid #ebebdc', borderRadius: '10px', overflow: 'hidden' }}>
                {vb.daySchedule.map((d, i) => {
                  if (!d) return null;
                  const extras = [];
                  if (Number(d.extraPets) > 0) extras.push(`+${d.extraPets} extra pet${Number(d.extraPets) === 1 ? '' : 's'}`);
                  if (Number(d.specialNeeds) > 0) extras.push(`Special needs ₱${peso(d.specialNeeds)}${d.specialNeedsNote ? ` (${d.specialNeedsNote})` : ''}`);
                  if (Number(d.distance) > 0) extras.push(`Distance ₱${peso(d.distance)}`);
                  if (Number(d.extraVisit) > 0) extras.push(`Extra visit ₱${peso(d.extraVisit)}`);
                  const disc = calcDayDiscount(d);
                  const hasDayPrice = Boolean(d.service?.includes('|')) || extras.length > 0 || disc > 0;
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', padding: '10px 14px', borderBottom: i === vb.daySchedule.length - 1 ? 'none' : '1px solid #f4f4f0', background: i % 2 === 0 ? '#fff' : '#fafaf5' }}>
                      <div style={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
                        <div style={{ fontSize: '13px', fontWeight: 600 }}>{fmtDayLabel(d.date)}</div>
                        {d.visitTimes?.length > 0 && <TimeLabels day={d} booking={vb} times={savedTimes(d, vb)} />}
                        {d.service && <div style={{ fontSize: '11px', color: '#666', marginTop: '2px' }}>{d.service.split('|')[0]}</div>}
                        {extras.length > 0 && <div style={{ fontSize: '11px', color: '#555', marginTop: '2px' }}>{extras.join(' · ')}</div>}
                        {disc > 0 && <div style={{ fontSize: '11px', color: 'var(--red-text)', fontWeight: 600, marginTop: '2px' }}>-₱{peso(disc)} discount</div>}
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                        {hasDayPrice && <div style={{ fontSize: '13px', fontWeight: 700, whiteSpace: 'nowrap' }}>₱{peso(calcDayTotal(d))}</div>}
                        {(d.time || (typed === 'Times below' && vb.timeText)) && <div className="time-chip" style={{ margin: 0 }}>{d.time || vb.timeText}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </details>
          )}
        </div>
        {note}
        <div className="modal-action-footer" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {canFinish && <button type="button" className="btn btn-ghost" style={{ flex: '1 1 100%', justifyContent: 'center' }} onClick={() => onDone(vb)}><Check size={16} /> Finish booking</button>}
          {onEdit && <button type="button" className="btn btn-ghost" style={{ flex: 1, justifyContent: 'center' }} onClick={() => onEdit(vb)}>Edit</button>}
          {onRepeat && <button type="button" className="btn btn-ghost" style={{ flex: 1, justifyContent: 'center' }} onClick={() => onRepeat(vb)}>Repeat</button>}
          {onInvoice && <button type="button" className="btn btn-lime" style={{ flex: 1, justifyContent: 'center' }} onClick={() => onInvoice(vb)}>Invoice</button>}
          {onSeeInvoice && <button type="button" className="btn btn-ghost" style={{ flex: 1, justifyContent: 'center' }} onClick={() => onSeeInvoice(vb)}>See invoice</button>}
          <button type="button" className="btn btn-ghost" style={{ flex: hasQuickActions ? '1 1 100%' : 1, justifyContent: 'center' }} onClick={() => setViewBooking(null)}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
