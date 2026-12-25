import { doc, runTransaction, serverTimestamp } from '../firebase.js';
import { createClientOnce } from '../utils/clientNotes.js';
import { sameRequest, sameBookingEdit } from '../utils/daySafety.js';

// A first link is online-only. If another device edited the request or
// removed the client, neither the booking nor a new profile should be saved.
export function linkBooking(db, original, patch, profile) {
  const booking = doc(db, 'bookings', original.id);
  const client = doc(db, 'clients', patch.clientId);
  return runTransaction(db, async tx => {
    const current = (await tx.get(booking)).data();
    if (!sameRequest(original, current)) throw new Error('Request changed');
    if (profile) {
      if (!profile.sourceDraftId || client.id !== 'draft-' + profile.sourceDraftId || profile.name !== patch.clientName) {
        throw new Error('Invalid client draft');
      }
      await createClientOnce(tx, client, { ...profile, createdAt: serverTimestamp() });
    } else {
      const selected = (await tx.get(client)).data();
      if (!selected || selected.name !== patch.clientName) throw new Error('Client changed');
    }
    tx.update(booking, patch);
  });
}

// Do not queue a blind overwrite. Compare the fields this form can replace
// inside the same transaction as the edit. Visit ticks are independent.
export function editBooking(db, original, patch) {
  const ref = doc(db, 'bookings', original.id);
  return runTransaction(db, async tx => {
    const current = (await tx.get(ref)).data();
    if (!sameBookingEdit(original, current, patch)) throw new Error('Booking changed');
    tx.update(ref, patch);
  });
}
