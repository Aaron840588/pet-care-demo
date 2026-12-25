import { useBackClose } from '../utils/useBackClose';
import { useMemo, useState } from 'react';
import { filterChoices } from '../utils/billingLookup';
import { Search } from 'lucide-react';
import { Sheet } from './VisitTools';

export default function BillingPicker({ bookings = false, main = false, rows, selected, choose }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [date, setDate] = useState('');
  const [count, setCount] = useState(12);
  const item = useMemo(() => rows.find(r => r.id === selected), [rows, selected]);
  const matches = useMemo(() => open ? filterChoices(rows, query, date) : [], [rows, query, date, open]);
  const title = bookings ? 'Find a booking' : 'Find a client';
  const close = () => { setOpen(false); setQuery(''); setDate(''); setCount(12); };
  useBackClose(open, close);
  return <div className="billing-picker">
    {item || selected ? <button type="button" className="pick-row picked" onClick={() => setOpen(true)}>
      <strong>{item?.label || title}</strong>
      {bookings && item && <small>{item.detail}</small>}
      <span>Change</span>
    </button> : <button type="button" className={'btn ' + (main ? 'btn-lime' : 'btn-ghost')} onClick={() => setOpen(true)}>
      <Search size={16} /> {title}
    </button>}
    {open && <Sheet title={title} close={close}>
      <div className="billing-search">
        <input type="search" aria-label="Find by client or pet" placeholder="Client or pet name"
          value={query} onChange={e => { setQuery(e.target.value); setCount(12); }} />
        {bookings && <label>Visit date <input type="date" value={date}
          onChange={e => { setDate(e.target.value); setCount(12); }} /></label>}
        <small role="status">{matches.length} {matches.length === 1 ? 'match' : 'matches'}</small>
      </div>
      {selected && <button type="button" className="btn btn-ghost pick-clear" onClick={() => { if (choose('') !== false) close(); }}>
        {bookings ? 'Unlink this booking' : 'Clear client'}
      </button>}
      {matches.slice(0, count).map(row => <button type="button" className={'pick-row' + (row.linked ? ' linked' : '')}
        key={row.id} onClick={() => { if (choose(row.id) !== false) close(); }}>
        <strong>{row.label}</strong><small>{row.detail}</small>
      </button>)}
      {matches.length > count && <button type="button" className="btn btn-ghost" onClick={() => setCount(n => n + 12)}>Show more</button>}
    </Sheet>}
  </div>;
}
