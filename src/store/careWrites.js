import { doc, runTransaction, serverTimestamp, setDoc } from '../firebase.js';
import { digits } from '../utils/dailyCare.js';

// Use an opaque, stable ID for a numbered receipt. Historical IDs remain unchanged.
export async function createCareRecord(db,kind,record,verify) {
  const { sourceDraftId } = record;
  if (!sourceDraftId || !['ownPets','donations','errands'].includes(kind)) throw new Error('Invalid care draft');
  const receipt = kind === 'donations' && digits(record.referenceNumber);
  let id = 'draft-' + sourceDraftId;
  if (receipt) {
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(receipt));
    id = 'gcash-' + Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('');
  }
  const ref = doc(db,kind,id);
  const data = {...record,createdAt:serverTimestamp()};
  if (!verify && !receipt) return setDoc(ref,data);
  return runTransaction(db,async tx=>{
    if ((await tx.get(ref)).exists()) throw new Error('Already recorded');
    tx.set(ref,data);
  });
}

// Keep the document identity stable. An edit cannot acquire or release a receipt ID.
export function donationPatch(current, original, changes) {
  if (!current || !original || 'referenceNumber' in changes ||
      digits(current.referenceNumber) !== digits(original.referenceNumber)) {
    throw new Error('Donation changed');
  }
  const patch = {};
  for (const [field,value] of Object.entries(changes)) {
    if (!Object.hasOwn(original,field) || ['id','createdAt','sourceDraftId'].includes(field) ||
        String(current[field] ?? (field === 'channel' ? 'GCash' : '')) !== String(original[field] ?? '')) {
      throw new Error('Donation changed');
    }
    patch[field] = value;
  }
  return patch;
}

export function editDonation(db, id, original, changes) {
  const ref = doc(db, 'donations', id);
  return runTransaction(db, async tx => {
    const current = (await tx.get(ref)).data();
    tx.update(ref, donationPatch(current, original, changes));
  });
}

// Compare the editable fields, ignoring generated form row IDs and object key order.
export const errandVersion = row => row && JSON.stringify([
  row.title, row.clientId, row.amount, !!row.isBilled,
  Array.isArray(row.items) ? row.items.map(item => [item?.title, item?.note, item?.amount]) : row.items,
]);

export function editRecoveredErrand(db, id, expected, changes) {
  const ref = doc(db, 'errands', id);
  return runTransaction(db, async tx => {
    const row = (await tx.get(ref)).data();
    if (!row || errandVersion(row) !== expected) throw new Error('Errand changed');
    tx.update(ref, changes);
  });
}
