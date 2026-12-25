// Peso amount for invoices: whole pesos as before (1,250), centavos as 1,250.50.
export const peso = n => {
  const num = Number(n);
  const value = Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
  const clean = Object.is(value, -0) ? 0 : value;
  const digits = Number.isInteger(clean) ? 0 : 2;
  return clean.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

// Same, but a blank or broken amount (an old record missing its rate) shows a dash, never NaN or 0.
export const pesoOrDash = n => (n === '' || n == null || !Number.isFinite(Number(n)) ? '—' : peso(n));

export const percentageTip = (amount, pct) => Math.round(Math.round(amount * 100) * pct / 100) / 100;
