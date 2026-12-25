import { collection, doc, runTransaction, serverTimestamp, writeBatch } from '../firebase.js';
import { errandsToUnbill } from '../utils/errandBilling.js';
import { paymentMatches } from '../utils/visitProgress.js';

// A draft can reappear after a queued write synced while the app was closed.
// A cached list cannot prove absence. Read the fixed ID in the same transaction
// as the create, and never re-bill a deleted or already billed errand.
// `billed`: each errand as it is on the invoice, so one given to another client or changed in
// price meanwhile is not marked billed.
export function createRecovered(db, kind, record, errandIds = [], billed = []) {
  const { id: _id, ...data } = record;
  if (!data.sourceDraftId || !['bookings', 'invoices'].includes(kind)) throw new Error('Invalid draft');
  const ref = doc(db, kind, 'draft-' + data.sourceDraftId);
  const linked = [...new Set(errandIds.filter(Boolean))].map(id => doc(db, 'errands', id));
  const known = new Map(billed.map(row => [row.id, row]));
  const other = snap => {
    const row = known.get(snap.id), now = snap.data();
    return !!row && ((now.clientId || '') !== (row.clientId || '') || Math.abs((Number(now.amount) || 0) - (Number(row.amount) || 0)) >= 0.01);
  };
  return runTransaction(db, async tx => {
    if ((await tx.get(ref)).exists()) throw new Error('Draft already saved');
    const errands = await Promise.all(linked.map(item => tx.get(item)));
    if (errands.some(item => !item.exists() || item.data().isBilled || other(item))) throw new Error('Errand changed');
    tx.set(ref, { ...data, createdAt: serverTimestamp() });
    for (const item of linked) tx.update(item, { isBilled: true });
  });
}

// Save a new invoice and mark its errands billed.
// A retried save of the same draft lands on the same document (draft-<id>).
// An invoice already saved under that ID (it may have payments recorded since)
// is never overwritten: a later save gets a new ID instead.
export function saveInvoiceWithErrands(db, existingInvoices, invoice, errandIds = []) {
  const ids = [...new Set(errandIds.filter(Boolean))];
  const { id: _id, ...data } = invoice;
  const fixedId = data.sourceDraftId && 'draft-' + data.sourceDraftId;
  const ref = fixedId && !existingInvoices.some(row => row.id === fixedId)
    ? doc(db, 'invoices', fixedId)
    : doc(collection(db, 'invoices'));
  const batch = writeBatch(db);
  batch.set(ref, { ...data, createdAt: serverTimestamp() });
  for (const id of ids) batch.update(doc(db, 'errands', id), { isBilled: true });
  return { id: ref.id, done: batch.commit() };
}

// Compare stored fields, excluding the ID supplied by the document path.
// Firestore can return object keys in a different order on a later read.
function sameInvoice(expected, current) {
  const { id: _expectedId, ...a } = expected;
  const { id: _currentId, ...b } = current;
  const ordered = (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([x],[y]) => x < y ? -1 : x > y ? 1 : 0))
    : value;
  return JSON.stringify(a, ordered) === JSON.stringify(b, ordered);
}

// Delete an invoice and put the errands it billed back to unbilled, so they
// can be billed again instead of staying "Billed" for an invoice that is gone.
export function deleteInvoiceAndUnbill(db, invoice, invoices, errands) {
  const ids = errandsToUnbill(invoice, invoices, errands);
  const ref = doc(db, 'invoices', invoice.id);
  const done = runTransaction(db, async tx => {
    const current = await tx.get(ref);
    if (!current.exists() || !sameInvoice(invoice, current.data())) {
      throw new Error('Invoice changed');
    }
    const errandSnaps = await Promise.all(ids.map(async id => {
      const errandRef = doc(db, 'errands', id);
      return { ref: errandRef, snap: await tx.get(errandRef) };
    }));
    tx.delete(ref);
    for (const { ref: errandRef, snap } of errandSnaps) {
      if (snap.exists()) tx.update(errandRef, { isBilled: false });
    }
  });
  return { unbilled: ids, done };
}

// Change a saved invoice (payment, edit, or update from its booking) only while
// its money is still what the sitter saw on screen.
export function changeSavedInvoice(db, expected, changes) {
  const ref = doc(db, 'invoices', expected.id);
  return runTransaction(db, async tx => {
    const snapshot = await tx.get(ref);
    if (!paymentMatches(snapshot.data(), expected, changes)) {
      throw new Error('Payment changed. Reopen the invoice.');
    }
    tx.update(ref, changes);
  });
}
