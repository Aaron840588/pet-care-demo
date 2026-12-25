const moneyFields = ['total', 'paid', 'tip'];
const textFields = ['toName', 'pets', 'baseServiceName', 'dateSaved'];

export function invoiceForm(invoice) {
  return Object.fromEntries([...moneyFields, ...textFields].map(key =>
    [key, String(invoice[key] ?? (moneyFields.includes(key) ? 0 : ''))]));
}

// Only write fields the user edited. Older records can have no date, more
// precision than the editor allows, or payments above the invoice total.
export function invoiceChanges(invoice, form) {
  const original = invoiceForm(invoice);
  const changes = {};
  for (const key of textFields) {
    if (original[key] !== form[key]) changes[key] = form[key].trim();
  }
  if (changes.toName === '') throw new Error('Enter a client name.');
  for (const key of moneyFields) {
    if (original[key] === form[key]) continue;
    if (!/^\d+(?:\.\d{1,2})?$/.test(form[key]) || !Number.isFinite(Number(form[key]))) {
      throw new Error('Enter a nonnegative amount with up to two decimal places.');
    }
    changes[key] = Number(form[key]);
  }
  if (('total' in changes || 'paid' in changes) && Number(form.paid) > Number(form.total)) {
    throw new Error('Paid exceeds the total. Check the amounts and record any extra as a tip.');
  }
  return changes;
}

const roundCents = n => Math.round((Number(n) || 0) * 100) / 100;

// Historical imports may contain numeric strings. Tips are separate from payments.
export function summarizeInvoices(invoices) {
  let total = 0;
  let paid = 0;
  let tip = 0;
  let outstanding = 0;
  for (const invoice of invoices) {
    const amount = Number(invoice.total) || 0;
    const payment = Number(invoice.paid) || 0;
    total += amount;
    paid += payment;
    tip += Number(invoice.tip) || 0;
    outstanding += Math.max(0, amount - payment);
  }
  const roundedTotal = roundCents(total);
  const roundedPaid = roundCents(paid);
  const roundedTip = roundCents(tip);
  const roundedOutstanding = roundCents(outstanding);
  return {
    total: roundedTotal,
    paid: roundedPaid,
    tip: roundedTip,
    outstanding: roundedOutstanding,
    collected: roundCents(roundedPaid + roundedTip),
    count: invoices.length,
  };
}

// Index once per snapshot instead of scanning the entire history per client.
export function clientBalances(clients, invoices, includeRows = false) {
  const byId = new Map();
  const byName = new Map();
  const normalize = name => String(name || '').trim().toLowerCase();
  const counts = new Map();
  for (const c of clients) {
    const key = normalize(c.name);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const invoice of invoices) {
    const index = invoice.clientId ? byId : byName;
    const key = invoice.clientId || normalize(invoice.toName);
    if (!key) continue;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(invoice);
  }
  return clients.map(({ id, name }) => {
    const legacy = byName.get(normalize(name)) || [];
    const ambiguous = legacy.length > 0 && counts.get(normalize(name)) > 1;
    const rows = [...(byId.get(id) || []), ...(ambiguous ? [] : legacy)];
    return { id, name, ...summarizeInvoices(rows), ...(includeRows ? { rows } : {}), ...(ambiguous ? { ambiguous } : {}) };
  });
}

export function topClients(clients, invoices) {
  return clientBalances(clients, invoices).filter(c => c.count)
    .sort((a, b) => b.total - a.total).slice(0, 5);
}

export function groupByMonth(invoices) {
  const groups = new Map();
  for (const invoice of invoices) {
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/.exec(String(invoice.dateSaved || '').trim());
    const [, year, month, day] = match || [];
    const period = month >= 1 && month <= 12 && day >= 1 && day <= new Date(year, month, 0).getDate()
      ? Number(year) * 12 + Number(month) - 1 : -1;
    if (!groups.has(period)) groups.set(period, []);
    groups.get(period).push(invoice);
  }
  return groups;
}
