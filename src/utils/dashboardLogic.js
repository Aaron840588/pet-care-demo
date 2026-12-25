const toFiniteAmount = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

export const getInvoiceBalance = (invoice) => {
  const t = toFiniteAmount(invoice?.total);
  const p = toFiniteAmount(invoice?.paid);
  return Math.round(Math.max(0, t - p) * 100) / 100;
};

export const getUnpaidInvoices = (invoices = []) => (
  invoices.filter((invoice) => getInvoiceBalance(invoice) > 0)
);

export const getUnpaidInvoiceTotal = (invoices = []) => (
  Math.round(getUnpaidInvoices(invoices).reduce((sum, invoice) => sum + getInvoiceBalance(invoice), 0) * 100) / 100
);
