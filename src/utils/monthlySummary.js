import { peso as fmtPeso } from './peso.js';

// Plain-text month summary the sitter can copy or share. Read-only.

const peso = n => '₱' + fmtPeso(n);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function monthChange(current, previous) {
  if (!(previous?.total > 0)) return null;
  return Math.round((current.total - previous.total) / previous.total * 100);
}

export function topServices(summary, limit = 2) {
  return summary.services.slice(0, limit).map(s => `${s.name} (${plural(s.count, 'day')})`).join(', ');
}

export function monthSummaryText(label, summary, previousLabel, previous) {
  const lines = [
    `🐾 Pet Care Operations · ${label}`,
    `Invoiced: ${peso(summary.total)} (${plural(summary.count, 'invoice')})`,
    `Collected: ${peso(summary.collected)}${summary.tip > 0 ? ` (incl. ${peso(summary.tip)} tips)` : ''}`,
    `Still to collect: ${peso(summary.outstanding)}`,
    `Bookings: ${summary.bookings} · Visit days: ${summary.visitDays} · Clients: ${summary.clients}`,
  ];
  if (summary.services.length) lines.push(`Top services: ${topServices(summary)}`);
  if (summary.tentative) lines.push(`To confirm: ${summary.tentative}`);
  const change = monthChange(summary, previous);
  if (change !== null) {
    lines.push(`Compared with ${previousLabel}: invoiced ${change === 0 ? 'the same' : `${change > 0 ? 'up' : 'down'} ${Math.abs(change)}%`}`);
  }
  return lines.join('\n');
}
