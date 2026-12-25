import { useEffect, useState } from 'react';
import { useData } from '../store/DataContext';
import { localDrafts } from '../utils/useDraft';
import { useBackClose } from '../utils/useBackClose';
import { fmtDate } from '../utils/dates';
import { Sheet } from './VisitTools';

const tabs = { keyNote:'keys', request: 'schedule', ownPet:'own-pets', donation:'own-pets', booking: 'schedule', client: 'clients', pet: 'clients', report: 'report-card', invoice: 'invoices', errand: 'errands' };
const KIND_LABELS = {
  keyNote: 'Key notes',
  request: 'Booking request',
  booking: 'Booking',
  invoice: 'Invoice',
  client: 'Client',
  pet: 'Pet bio',
  report: 'Report card',
  ownPet: 'Own pet',
  donation: 'Donation',
  errand: 'Errand',
};

const localDateStr = (ms) => {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function DraftHub({ go }) {
  const { draftOwner } = useData();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);
  const [count, setCount] = useState(null);
  const close = () => setOpen(false);
  useBackClose(open, close);
  useEffect(() => {
    let active = true;
    const refresh = () => localDrafts(draftOwner)
      .then(list => { if (active) { setCount(list.length); setRows(list); } })
      .catch(() => { if (active) setCount(null); });
    refresh();
    window.addEventListener('drafts-synced', refresh);
    return () => { active = false; window.removeEventListener('drafts-synced', refresh); };
  }, [draftOwner]);
  async function show() {
    setRows(null);
    setOpen(true);
    try {
      const list = await localDrafts(draftOwner);
      setRows(list);
      setCount(list.length);
    } catch { setRows(false); }
  }
  if (count === 0 && !open) return null;
  return <div className="draft-hub">
    <button className="pick-row" onClick={show}>
      <strong>{count !== null ? `Unfinished drafts (${count}) →` : 'Unfinished drafts →'}</strong>
      <small>Saved on this device only</small>
    </button>
    {open && <Sheet title="Unfinished drafts" close={close}>
      <p>Tap one to open it. Drafts stay on this phone only and are not in your backups.</p>
      {rows === null ? 'Checking…' : !rows ? 'Cannot read local storage.' : !rows.length ? 'No unfinished drafts here.' :
        rows.map(row => <button key={row.id} className="pick-row" disabled={!Object.hasOwn(tabs,row.kind)}
          onClick={() => go(tabs[row.kind], { draftId: row.id, openDraft: true, request: row.kind === 'request' })}>
          <strong>{row.label || 'Untitled'}</strong>
          <small>{KIND_LABELS[row.kind] || row.kind} · {fmtDate(localDateStr(row.updated))}</small>
        </button>)}
    </Sheet>}
  </div>;
}
