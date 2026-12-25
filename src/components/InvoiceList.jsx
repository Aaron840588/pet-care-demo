import { useRef, useState } from 'react';
import { fmtDate } from '../utils/dates';

// Only the rendered rows are paged. Calculations and exports use the full feed.
export default function InvoiceList({ items, size = 20, label, filter, children }) {
  const [page, setPage] = useState(0);
  const [lastFilter, setLastFilter] = useState(filter);
  if (lastFilter !== filter) {
    setLastFilter(filter);
    setPage(0);
  }
  const [search, setSearch] = useState('');
  const top = useRef(null);
  const query = search.trim().toLowerCase();
  const matches = query ? items.filter(row => {
    const lineNames = Array.isArray(row.lineItems)
      ? row.lineItems.map(li => li?.customName).filter(Boolean)
      : [];
    const formattedDate = row.dateSaved ? fmtDate(row.dateSaved) : '';
    return [row.toName, row.pets, row.dateSaved, formattedDate, row.baseServiceName, row.clientName,
      row.b?.clientName, row.next, row.startDate, row.endDate, row.date, row.service, row.b?.service,
      row.searchText, ...lineNames]
      .some(value => String(value ?? '').toLowerCase().includes(query));
  }) : items;
  const last = Math.max(0, Math.ceil(matches.length / size) - 1);
  const current = Math.min(page, last);
  const start = current * size;
  const move = next => {
    setPage(next);
    top.current?.scrollIntoView({ block: 'start' });
  };
  return (
    <div ref={top} className="invoice-pages">
      {(items.length > 5 || search) && (
        <input type="search" value={search} aria-label={'Search ' + label}
          placeholder="Search client, pet, date or service"
          onChange={event => { setSearch(event.target.value); setPage(0); }} />
      )}
      {query && (
        <p className="local-note" role="status">
          {matches.length} matching {label}
        </p>
      )}
      {query && !matches.length ? <p role="status">No matching {label || 'invoices'}.</p>
        : children(matches.slice(start, start + size))}
      {(last > 0 || (query && matches.length > 0)) && (
        <div className="invoice-pager">
          <button className="btn btn-ghost" disabled={!current} onClick={() => move(current - 1)}>Back</button>
          <span role="status">{start + 1}–{Math.min(start + size, matches.length)} of {matches.length}</span>
          <button className="btn btn-lime" disabled={current >= last} onClick={() => move(current + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
