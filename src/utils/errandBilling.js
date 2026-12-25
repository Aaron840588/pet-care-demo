// Which errands go back to unbilled when this invoice is deleted.
// Only errands that still exist, are marked billed, and are not billed on any
// other saved invoice. A missing errand is skipped: updating it would make the
// whole delete fail.
export function errandsToUnbill(invoice, invoices = [], errands = []) {
  const own = new Set((invoice?.lineItems || []).map(li => li?._errandId).filter(Boolean));
  if (!own.size) return [];
  const elsewhere = new Set(invoices
    .filter(row => row.id !== invoice.id)
    .flatMap(row => (row.lineItems || []).map(li => li?._errandId))
    .filter(Boolean));
  return errands
    .filter(e => own.has(e.id) && e.isBilled && !elsewhere.has(e.id))
    .map(e => e.id);
}

// What the sitter still has to get for each client, as one line per client id. Shown
// beside the client, so they pack it without opening Errands.
export function thingsToBring(errands) {
  const byClient = new Map();
  for (const errand of errands) {
    if (errand.status !== 'pending' || !errand.clientId) continue;
    const items = (Array.isArray(errand.items) ? errand.items : []).map(item => String(item?.title || '').trim()).filter(title => title && title !== 'Untitled Item');
    const names = (items.length ? items : [String(errand.title || '').trim()])
      .map(name => name.replace(/^(buy|bili|bilhin|bumili)( ng| ang)?\s+/i, '')).filter(Boolean);
    byClient.set(errand.clientId, [...(byClient.get(errand.clientId) || []), ...names]);
  }
  return new Map([...byClient].map(([id, names]) => {
    const all = [...new Set(names)];
    return [id, 'To bring: ' + all.slice(0, 3).join(', ') + (all.length > 3 ? ` + ${all.length - 3} more` : '')];
  }).filter(([, text]) => text !== 'To bring: '));
}
