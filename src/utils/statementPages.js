import { getInvoiceBalance } from './dashboardLogic.js';
import { visitDate } from './visitDays.js';
import { fmtShort } from './dates.js';
import { peso } from './peso.js';

export const statementMonth = month => /^\d{4}-\d{2}$/.test(month)
  ? new Date(month + '-01T12:00:00').toLocaleDateString('en', { month: 'long', year: 'numeric' }) : 'Undated';

export const pageCount = bill => Math.ceil(bill.items.length/10);
export function statementPage(bill,index) {
  const start=index*10;
  const row=(date,i,due)=>[date,...[i.total,i.paid,i.tip,due].map(value=>'₱'+peso(value))];
  return [
      ['Date','Total','Paid','Tips','Balance'],
      ...bill.items.slice(start,start+10).map(i=>row(fmtShort(visitDate(i.dateSaved))||'Undated',i,getInvoiceBalance(i))),
      row('All invoices',bill,bill.outstanding)
  ];
}
