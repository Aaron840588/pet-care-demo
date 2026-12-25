import BusinessWeek from '../features/earnings/BusinessWeek';
import { feedsCurrent } from '../utils/liveReads';
import InvoiceList from '../components/InvoiceList';
import YearReview from '../features/earnings/YearReview';
import InvoiceBreakdownSheet from '../features/invoices/InvoiceBreakdownSheet';
import React, { useState, useMemo } from 'react';
import { useData } from '../store/DataContext';
import { CheckCircle } from 'lucide-react';
import { groupByMonth, summarizeInvoices, topClients } from '../utils/earnings';
import { getInvoiceBalance } from '../utils/dashboardLogic';
import { monthBounds, summarizePeriod } from '../utils/periodSummary';
import { monthChange, monthSummaryText, topServices } from '../utils/monthlySummary';
import { useToast } from '../components/Toast';
import { useBackClose } from '../utils/useBackClose';
import { peso } from '../utils/peso';


const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const fmtMoney = (n) => `₱${peso(n)}`;
const fmtBar = (n) => {
  if (!(n > 0)) return '—';
  if (n >= 100000) return `₱${Math.round(n / 1000)}k`;
  if (n >= 1000) {
    const k = n / 1000;
    return `₱${Number.isInteger(k) ? k : k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  return fmtMoney(n);
};

export default function EarningsView({go}) {
  const { invoices, clients, bookings, invoicesCurrent, feeds, isDemo } = useData();
  const ready = isDemo || (invoicesCurrent && feedsCurrent(feeds, ['bookings', 'clients']));
  const toast = useToast();

  const now = new Date();
  const current = now.getFullYear() * 12 + now.getMonth();
  const [selected, setSelected] = useState(current);
  const [viewingId, setViewingId] = useState(null);
  const viewing = viewingId ? invoices.find(row => row.id === viewingId) : null;
  const closeView = () => setViewingId(null);
  useBackClose(!!viewing, closeView);

  const groups = useMemo(() => groupByMonth(invoices), [invoices]);
  const periodLabel = period => period === -1 ? 'Undated' : `${MONTHS[period % 12]} ${Math.floor(period / 12)}`;
  const monthlyData = Array.from({ length: 6 }, (_, i) => {
    const period = current - 5 + i;
    return { period, label: MONTHS[period % 12], year: Math.floor(period / 12),
      ...summarizeInvoices(groups.get(period) || []) };
  });
  const periods = [...new Set([...groups.keys(), ...monthlyData.map(m => m.period), selected])]
    .sort((a, b) => b - a);
  const maxTotal = Math.max(...monthlyData.map(m => Math.max(m.total, m.collected)), 1);

  // Selected month detail
  const selInvoices = groups.get(selected) || [];
  const glance = useMemo(() => {
    if (selected < 0) return null;
    const range = period => monthBounds(Math.floor(period / 12), period % 12);
    return { month: summarizePeriod({ invoices, bookings }, ...range(selected)),
      previous: summarizePeriod({ invoices, bookings }, ...range(selected - 1)) };
  }, [invoices, bookings, selected]);
  const glanceChange = glance && monthChange(glance.month, glance.previous);
  const shareMonth = async () => {
    const text = monthSummaryText(periodLabel(selected), glance.month, periodLabel(selected - 1), glance.previous);
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast('Summary copied.');
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(text);
        toast('Summary copied.');
      } catch {
        toast('Sharing unavailable on this device.', 'error');
      }
    }
  };
  const { total: selTotal, tip: selTip, collected: selCollected,
    outstanding: selOutstanding } = summarizeInvoices(selInvoices);
  const { total: allTotal, tip: allTip, collected: allCollected,
    outstanding: allOutstanding } = useMemo(() => summarizeInvoices(invoices), [invoices]);

  const clientTotals = useMemo(() => topClients(clients, invoices), [clients, invoices]);
  const topClientTotal = Math.max(clientTotals[0]?.total || 0, 1);

  // Month-over-month change
  const curr = monthlyData[5];
  const prev = monthlyData[4];
  const change = prev.total > 0 ? ((curr.total - prev.total) / prev.total * 100).toFixed(0) : null;

  const glanceBlock = glance && (
    <details className="money-fold">
      <summary>Visits, clients &amp; share</summary>
      {[
        { label: 'Bookings · visit days', val: `${glance.month.bookings} · ${glance.month.visitDays}` },
        { label: 'Clients served', val: glance.month.clients },
        glance.month.services.length > 0 && { label: 'Top service', val: topServices(glance.month, 1) },
        glance.month.tentative > 0 && { label: 'To confirm', val: glance.month.tentative },
        glanceChange !== null && { label: `Invoiced vs ${MONTHS[(selected + 11) % 12]}`,
          val: glanceChange === 0 ? 'Same' : `${glanceChange > 0 ? '▲' : '▼'} ${Math.abs(glanceChange)}%`,
          color: glanceChange >= 0 ? 'var(--green-text)' : 'var(--red-text)' },
      ].filter(Boolean).map(row => (
        <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '8px 0', borderBottom: '1px solid #f4f4f0' }}>
          <span style={{ fontSize: '13px', color: 'var(--gray)', fontWeight: 600 }}>{row.label}</span>
          <span style={{ fontWeight: 700, fontSize: '13px', textAlign: 'right', overflowWrap: 'anywhere', color: row.color || 'var(--black)' }}>{row.val}</span>
        </div>
      ))}
      <button type="button" className="btn btn-ghost" style={{ width: '100%', justifyContent: 'center', marginTop: '10px', minHeight: '44px' }}
        disabled={!ready} onClick={shareMonth}>Share month summary</button>
    </details>
  );

  return (
    <>
      <style>{`
        .earnings-bar-btn {
          flex: 1; min-width: 0; display: flex; flex-direction: column;
          align-items: center; justify-content: flex-end; height: 100%;
          cursor: pointer; user-select: none; background: none; border: none;
          padding: 0; font: inherit; color: inherit; touch-action: manipulation;
        }
        .earnings-bar-btn:focus-visible { outline: 2px solid var(--black); outline-offset: 2px; border-radius: 8px; }
        .earnings-invoice-row {
          width: 100%; display: flex; justify-content: space-between; align-items: center;
          gap: 10px; padding: 8px 4px; font-size: 12px; border: none;
          border-bottom: 1px solid #f8f8f8; background: none; text-align: left;
          cursor: pointer; font-family: inherit; color: inherit; min-height: 44px;
        }
        .earnings-invoice-row:hover { background: #fafafa; }
      `}</style>
      <div className="ph">
        <div>
          <h1>Earnings</h1>
        </div>
      </div>

      {!ready && (
        <p role="status">Sync is incomplete. Reconnect to verify totals before sharing.</p>
      )}

      {/* The money the sitter still has to ask for comes first */}
      <div className={`card earn-due${allOutstanding > 0 ? '' : ' none'}`}>
        <span>Still to collect from all clients</span>
        <strong>{fmtMoney(allOutstanding)}</strong>
      </div>

      <div className="earn-grid">
        {/* ── SELECTED MONTH DETAIL ── */}
        <div className="card earn-month">
            <select aria-label="Invoice month" value={selected} onChange={e => setSelected(Number(e.target.value))}
              className="month-select">
              {periods.map(period => <option key={period} value={period}>{periodLabel(period)}</option>)}
            </select>
            {selInvoices.length === 0 ? (
              <>
                <p style={{ color: 'var(--gray)', fontSize: '13px', fontStyle: 'italic' }}>No invoices this month.</p>
                {glanceBlock}
              </>
            ) : (
              <>
                <div className="earn-main">
                  <span>Collected</span>
                  <strong>{fmtMoney(selCollected)}</strong>
                  {selTip > 0 && <small>including {fmtMoney(selTip)} tips 💝</small>}
                </div>
                <div className="earn-row"><span>Invoiced</span><b>{fmtMoney(selTotal)}</b></div>
                <div className="earn-row"><span>Still to collect from this month</span><b className={selOutstanding > 0 ? 'due' : 'clear'}>{fmtMoney(selOutstanding)}</b></div>
                {glanceBlock}
                <details className="money-fold">
                  <summary>Invoices this month ({selInvoices.length})</summary>
                  <InvoiceList items={selInvoices} key={selected} label="monthly invoices">{rows => rows.map(inv => {
                    const bal = getInvoiceBalance(inv);
                    return (
                      <button
                        type="button"
                        key={inv.id}
                        className="earnings-invoice-row"
                        onClick={() => setViewingId(inv.id)}
                        title="Show invoice breakdown"
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{inv.toName}</div>
                          <div style={{ color: 'var(--gray)', fontSize: '11px', overflowWrap: 'anywhere' }}>{inv.baseServiceName || '—'}</div>
                        </div>
                        <div style={{ textAlign: 'right', whiteSpace: 'nowrap', flexShrink: 0 }}>
                          <div style={{ fontWeight: 700 }}>{fmtMoney(inv.total)}</div>
                          {Number(inv.tip) > 0 && <div style={{ color: 'var(--orange-text)', fontSize: '11px', fontWeight: 600 }}>+ {fmtMoney(inv.tip)} tip</div>}
                          {bal > 0 && <div style={{ color: 'var(--red-text)', fontSize: '11px' }}>-{fmtMoney(bal)} unpaid</div>}
                          {bal <= 0 && <div style={{ color: 'var(--green-text)', fontSize: '11px' }}>✓ Paid</div>}
                        </div>
                      </button>
                    );
                  })}</InvoiceList>
                </details>
              </>
            )}
          </div>


        <div className="earn-more">
        {ready && <BusinessWeek {...{bookings,clients,invoices,go}} />}
        {/* ── LAST 6 MONTHS ── */}
        <details className="card money-card">
          <summary>Last 6 months</summary>
          {change !== null && (
            <p className={Number(change) >= 0 ? 'clear' : 'due'}>
              {Number(change) >= 0 ? '▲' : '▼'} {Math.abs(change)}% invoiced vs last month
            </p>
          )}

          {/* Bar chart */}
          <div role="group" aria-label="Last 6 months revenue" style={{ display: 'flex', gap: '6px', alignItems: 'flex-end', height: '165px', marginBottom: '16px', paddingTop: '10px' }}>
            {monthlyData.map((m, i) => {
              const maxBarHeight = 105;
              const totalH = Math.round((m.total / maxTotal) * maxBarHeight);
              const collH = Math.round((m.collected / maxTotal) * maxBarHeight);
              const isSelected = m.period === selected;
              return (
                <button
                  type="button"
                  key={i}
                  className="earnings-bar-btn"
                  aria-pressed={isSelected}
                  aria-label={`${m.label} ${m.year}: Invoiced ${fmtMoney(m.total)}, Collected ${fmtMoney(m.collected)}`}
                  onClick={() => setSelected(m.period)}
                  title={`${m.label} ${m.year}: Invoiced ${fmtMoney(m.total)} | Collected ${fmtMoney(m.collected)}`}
                >
                  <div style={{
                    height: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '11px', fontWeight: 700, whiteSpace: 'nowrap', maxWidth: '100%', overflow: 'hidden',
                    color: isSelected ? 'var(--black)' : 'var(--gray)', marginBottom: '4px', fontVariantNumeric: 'tabular-nums'
                  }}>
                    {fmtBar(m.total)}
                  </div>

                  <div style={{ width: '100%', display: 'flex', gap: '3px', alignItems: 'flex-end', justifyContent: 'center', height: `${maxBarHeight}px` }}>
                    {/* Total bar */}
                    <div style={{
                      flex: 1, maxWidth: '22px', height: `${totalH}px`, borderRadius: '4px 4px 0 0',
                      background: isSelected ? 'var(--lime-dark)' : 'var(--lime-pale)',
                      transition: 'all .2s', minHeight: m.total > 0 ? '4px' : '0'
                    }} />
                    {/* Collected bar */}
                    {m.collected > 0 && (
                      <div style={{
                        flex: 1, maxWidth: '22px', height: `${collH}px`, borderRadius: '4px 4px 0 0',
                        background: isSelected ? 'var(--green)' : '#b5e6c5',
                        transition: 'all .2s', minHeight: '4px'
                      }} />
                    )}
                  </div>

                  <div style={{
                    marginTop: '8px', fontSize: '11px', fontWeight: isSelected ? 800 : 500,
                    color: isSelected ? 'var(--black)' : 'var(--gray)',
                    background: isSelected ? 'var(--lime)' : 'transparent',
                    padding: '2px 6px', borderRadius: '6px', whiteSpace: 'nowrap'
                  }}>{m.label}</div>
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div style={{ display: 'flex', gap: '16px', fontSize: '11px', color: 'var(--gray)', paddingTop: '4px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '12px', height: '12px', background: 'var(--lime-dark)', borderRadius: '3px', display: 'inline-block' }} />
              Invoiced
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '12px', height: '12px', background: 'var(--green)', borderRadius: '3px', display: 'inline-block' }} />
              Collected
            </span>
          </div>
        </details>

        {/* ── ALL-TIME TOTALS: every record, no cut-off ── */}
        <details className="card money-card">
          <summary>All-time totals</summary>
          <div className="earn-row"><span>Invoiced</span><b>{fmtMoney(allTotal)}</b></div>
          <div className="earn-row"><span>Collected, with tips</span><b>{fmtMoney(allCollected)}</b></div>
          <div className="earn-row"><span>Tips 💝</span><b>{fmtMoney(allTip)}</b></div>
          <div className="earn-row"><span>Still to collect</span><b>{fmtMoney(allOutstanding)}</b></div>
        </details>

        {/* ── TOP CLIENTS ── */}
        {clientTotals.length > 0 && (
        <details className="card money-card">
          <summary>Top clients</summary>
          {clientTotals.map((c, i) => (
            <div key={c.id} className="top-client-row" style={{ borderBottom: i < clientTotals.length - 1 ? '1px solid #f4f4f0' : 'none' }}>
              <div className="top-client-rank">{i + 1}</div>
              <div className="top-client-info">
                <div className="top-client-name">{c.name}</div>
                <div style={{ fontSize: '11px', color: 'var(--gray)' }}>
                  {c.count} invoice{c.count !== 1 ? 's' : ''}
                  {Number(c.tip) > 0 && <span style={{ color: 'var(--orange-text)', fontWeight: 600 }}> • 💝 {fmtMoney(c.tip)} tip</span>}
                </div>
              </div>
              <div className="top-client-metrics">
                <div className="top-client-bar">
                  <div style={{ height: '100%', width: `${(c.total / topClientTotal) * 100}%`, background: 'var(--lime-dark)', borderRadius: '4px', transition: 'width .5s' }} />
                </div>
                <div className="top-client-amount">{fmtMoney(c.total)}</div>
              </div>
              <div className="top-client-status">
                {c.outstanding === 0
                  ? <CheckCircle size={16} color="var(--green)" />
                  : <span style={{ fontSize: '11px', color: 'var(--orange-text)', fontWeight: 700 }}>-{fmtMoney(c.outstanding)}</span>
                }
              </div>
            </div>
          ))}
        </details>
        )}

        <YearReview />
        </div>
      </div>

      {viewing && (
        <InvoiceBreakdownSheet
          invoice={viewing}
          onClose={closeView}
          onEdit={() => {
            closeView();
            go('records', { invoiceId: viewing.id, edit: true });
          }}
        />
      )}
    </>
  );
}

