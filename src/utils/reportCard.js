// Report card Visit Date is free text ("Dec 20-27") or a single YYYY-MM-DD.
// Format a valid single date; otherwise show exactly what the sitter typed.
export function reportDateLabel(value) {
  const text = String(value ?? '').trim();
  if (!text) return '—';
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (match) {
    const [y, m, d] = match.slice(1).map(Number);
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d) {
      return date.toLocaleDateString('en-PH', { dateStyle: 'medium' });
    }
  }
  return text;
}

// Keep the shared/saved PNG name safe for Android and Windows file systems.
export function reportFileName(name, visitDate) {
  const clean = value => [...String(value ?? '')].map(ch => ch < ' ' ? ' ' : ch).join('')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ').trim().replace(/^[.\s-]+|[.\s-]+$/g, '').slice(0, 60);
  const parts = ['ReportCard', clean(name) || 'Visit', clean(visitDate)].filter(Boolean);
  return parts.join('_') + '.png';
}
