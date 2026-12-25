import { clientBalances, summarizeInvoices } from './earnings.js';
import { getUnpaidInvoices } from './dashboardLogic.js';
import { visitDate } from './visitDays.js';

const oldest = inv => visitDate(inv.dateSaved) || '9999-99-99';
const byDate = (a,b) => oldest(a).localeCompare(oldest(b));

export function paymentGroups(clients, invoices) {
  const due = getUnpaidInvoices(invoices);
  const assigned = new Set();
  const groups = [];
  function add(id, name, rows, unmatched = false) {
    if (!rows.length) return;
    rows.sort(byDate);
    rows.forEach(row => assigned.add(row));
    groups.push({ id, toName:name, rows, unmatched, ...summarizeInvoices(rows),
      pets:rows.map(i => i.pets).join(' '), dateSaved:rows.map(i => i.dateSaved).join(' '),
      baseServiceName:rows.map(i => i.baseServiceName).join(' ') });
  }
  for (const client of clientBalances(clients,due,true)) add(client.id,client.name,client.rows);
  for (const row of due) if (!assigned.has(row)) add('invoice/' + row.id,row.toName || 'Unknown client',[row],true);
  return groups.sort((a,b) => byDate(a.rows[0],b.rows[0]));
}

export function statements(rows) {
  const months = new Map();
  for (const row of [...rows].sort(byDate)) {
    const month = visitDate(row.dateSaved).slice(0,7) || 'Undated';
    if (!months.has(month)) months.set(month,[]);
    months.get(month).push(row);
  }
  return [...months].map(([month,items]) => ({ month, items, ...summarizeInvoices(items) }))
    .sort((a,b) => {
      if (a.month === b.month) return 0;
      if (a.month === 'Undated') return 1;
      if (b.month === 'Undated') return -1;
      return b.month.localeCompare(a.month);
    });
}
