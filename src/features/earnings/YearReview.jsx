import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Share2 } from 'lucide-react';
import { useData } from '../../store/DataContext';
import { useToast } from '../../components/Toast';
import { defaultReviewYear, reviewYear, reviewYears } from '../../utils/yearReview';
import { feedsCurrent } from '../../utils/liveReads';
import { shareImageFile, downloadImage } from '../../utils/share';
import { assertPngDataUrlHasVisibleContent, waitForCaptureReady } from '../../utils/imageExport';
import { peso } from '../../utils/peso';
import './yearReview.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];
const money = n => `₱${peso(n)}`;
const plural = (n, word) => `${n.toLocaleString('en-PH')} ${word}${n === 1 ? '' : 's'}`;
const CAPTURE_WIDTH = 480;

// Read-only: totals come from records already loaded on the phone.
export default function YearReview() {
  const { invoices, bookings, clients, invoicesCurrent, feeds, isDemo } = useData();
  const toast = useToast();
  const sheetRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [year, setYear] = useState(() => defaultReviewYear());
  const years = useMemo(() => (open ? reviewYears({ invoices, bookings }) : [year]), [open, invoices, bookings, year]);
  const r = useMemo(
    () => (open ? reviewYear({ invoices, bookings, clients }, year) : null),
    [open, invoices, bookings, clients, year],
  );
  const ready = isDemo || (invoicesCurrent && feedsCurrent(feeds, ['bookings', 'clients']));
  const empty = !r || (r.count === 0 && r.bookings === 0);
  const fileName = `Year-in-Review-${year}.png`;

  const renderPng = useCallback(async () => {
    const source = sheetRef.current;
    if (!source) return null;
    const { toPng } = await import('html-to-image');
    const node = source.cloneNode(true);
    node.setAttribute('aria-hidden', 'true');
    node.classList.add('yr-capture');
    node.style.width = `${CAPTURE_WIDTH}px`;
    document.body.appendChild(node);
    try {
      await waitForCaptureReady();
      const dataUrl = await toPng(node, {
        pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: true, skipFonts: true,
        width: CAPTURE_WIDTH, height: Math.ceil(node.scrollHeight),
      });
      return assertPngDataUrlHasVisibleContent(dataUrl, 'Year in review image');
    } finally {
      node.remove();
    }
  }, []);

  const save = useCallback(async share => {
    if (busy) return;
    setBusy(true);
    try {
      const dataUrl = await renderPng();
      if (!dataUrl) return;
      if (!share) {
        downloadImage(dataUrl, fileName);
        toast('✅ Year in review saved!');
        return;
      }
      const result = await shareImageFile(dataUrl, fileName);
      if (result === 'shared') toast('✅ Shared!');
      else if (result !== 'cancelled') { downloadImage(dataUrl, fileName); toast('Saved instead.'); }
    } catch (error) {
      toast(error?.message || 'Image failed. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  }, [busy, renderPng, fileName, toast]);

  const best = r && r.bestMonth !== null ? r.months[r.bestMonth] : null;
  const maxMonth = r ? Math.max(1, ...r.months.map(m => Math.max(m.total, m.collected))) : 1;

  return (
    <section className="card yr-card" aria-label={`${year} year in review`}>
      <button type="button" className="yr-toggle" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <span className="yr-toggle-text">
          <strong>{year} Year in Review</strong>
          <small>
            {!ready
              ? 'Waiting for sync…'
              : r
                ? `${money(r.collected)} collected · ${plural(r.visitDays, 'visit day')}`
                : 'Yearly totals, top services and pets'}
          </small>
        </span>
        {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
      </button>

      {open && r && (
        <div className="yr-body">
          <div className="yr-controls">
            {years.length > 1 && (
              <select aria-label="Review year" value={year} onChange={e => setYear(Number(e.target.value))}>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            )}
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !ready || empty} onClick={() => save(false)}>
              <Download size={14} /> Save image
            </button>
            <button type="button" className="btn btn-lime btn-sm" disabled={busy || !ready || empty} onClick={() => save(true)}>
              <Share2 size={14} /> {busy ? 'Working…' : 'Share'}
            </button>
          </div>
          {!ready && (
            <p className="day-warning" role="status">Waiting for invoices, bookings, and clients to sync. Totals may change, so saving is paused.</p>
          )}

          {empty ? (
            <p className="yr-empty">No invoices or visits in {year} yet.</p>
          ) : (
            <div className="yr-sheet" ref={sheetRef}>
              <div className="yr-head">
                <span>Pet Care Operations 🐾</span>
                <h2>{year} Year in Review</h2>
              </div>

              <div className="yr-hero">
                <small>Collected</small>
                <strong>{money(r.collected)}</strong>
                <span>{money(r.paid)} payments + {money(r.tip)} tips</span>
              </div>

              <div className="yr-tiles">
                <div><small>Invoiced</small><b>{money(r.total)}</b></div>
                <div><small>Tips 💝</small><b>{money(r.tip)}</b></div>
                <div><small>Outstanding</small><b className={r.outstanding > 0 ? 'yr-red' : 'yr-green'}>{money(r.outstanding)}</b></div>
                <div><small>Invoices</small><b>{r.count.toLocaleString('en-PH')}</b></div>
                <div><small>Visit days</small><b>{r.visitDays.toLocaleString('en-PH')}</b></div>
                <div><small>Bookings</small><b>{r.bookings.toLocaleString('en-PH')}</b></div>
                <div><small>Clients</small><b>{r.clientsServed.toLocaleString('en-PH')}</b></div>
                <div><small>Pets cared for</small><b>{r.pets.length.toLocaleString('en-PH')}</b></div>
              </div>

              {best && <p className="yr-best">🏆 Best month: <b>{FULL_MONTHS[best.month]}</b> · {money(best.collected)} collected</p>}

              <h3>Month by month</h3>
              <div className="yr-table-wrap table-responsive">
                <table className="yr-months">
                  <thead>
                    <tr><th>Month</th><th>Invoiced</th><th>Collected</th><th>Unpaid</th></tr>
                  </thead>
                  <tbody>
                    {r.months.map(m => (
                      <tr key={m.month} className={m.count ? undefined : 'yr-quiet'}>
                        <td>
                          {MONTHS[m.month]}
                          <i className="yr-bar" style={{ width: `${Math.round((m.collected / maxMonth) * 100)}%` }} aria-hidden="true" />
                        </td>
                        <td>{m.count ? money(m.total) : '—'}</td>
                        <td>{m.count ? money(m.collected) : '—'}</td>
                        <td className={m.outstanding > 0 ? 'yr-red' : undefined}>{m.outstanding > 0 ? money(m.outstanding) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr><td>Total</td><td>{money(r.total)}</td><td>{money(r.collected)}</td><td>{money(r.outstanding)}</td></tr>
                  </tfoot>
                </table>
              </div>

              {r.services.length > 0 && (
                <>
                  <h3>Top services</h3>
                  <ol className="yr-list">
                    {r.services.map(s => (
                      <li key={s.name}>
                        <span>{s.name}</span>
                        <span>{s.days ? plural(s.days, 'day') : ''}{s.days && s.amount !== null ? ' · ' : ''}{s.amount !== null ? money(s.amount) : ''}</span>
                      </li>
                    ))}
                  </ol>
                </>
              )}

              {r.topClients.length > 0 && (
                <>
                  <h3>Top clients</h3>
                  <ol className="yr-list">
                    {r.topClients.map(c => (
                      <li key={c.id}><span>{c.name}</span><span>{money(c.total)}</span></li>
                    ))}
                  </ol>
                </>
              )}

              {r.pets.length > 0 && (
                <>
                  <h3>Pets cared for</h3>
                  <p className="yr-pets">{r.pets.join(' · ')}</p>
                </>
              )}

              <p className="yr-foot">Money by invoice date · visits by booking date{r.tentative > 0 ? ` · ${plural(r.tentative, 'booking')} to confirm excluded` : ''}</p>
            </div>
          )}

          {r.undated > 0 && (
            <p className="yr-note">{plural(r.undated, 'invoice')} {r.undated === 1 ? 'has' : 'have'} no saved date, so {r.undated === 1 ? 'it isn’t' : 'they aren’t'} in any year. Add a date in Invoice Records to include {r.undated === 1 ? 'it' : 'them'}.</p>
          )}
        </div>
      )}
    </section>
  );
}
