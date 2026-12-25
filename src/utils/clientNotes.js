import { todayLocalStr } from './dates.js';
export const noteFields = { entry: 'Gate & entry', behavior: 'Pet behavior', care: 'Care instructions' };

// Compare the version opened on this phone with the latest server copy.
export function notesPatch(row, original, values) {
  const current = row?.quickNotes;
  if (!row || (current != null && (typeof current !== 'object' || Array.isArray(current)))
    || Object.keys(noteFields).some(key => (current?.[key] ?? '') !== (original?.[key] ?? ''))) {
    throw new Error('Notes changed.');
  }
  return { quickNotes: { ...current, ...values } };
}

// Compare only fields the profile editor can change. Never replay a whole
// stored client, including newer care notes, timestamps or key changes.
export const profileFields = ['name', 'contact', 'address', 'area', 'notes', 'pets', 'keyStatus', 'keyDate', 'keyNotes', 'keyStays'];
export function profileOf(client) {
  return Object.fromEntries(profileFields.map(field => [
    field,
    field === 'contact'
      ? (client.contact || client.phone || '')
      : (client[field] ?? (field === 'pets' ? [] : '')),
  ]));
}
export function profilePatch(original, edited, current) {
  if (!current) throw new Error('Profile unavailable');
  const latest = profileOf(current);
  const patch = {};
  for (const field of profileFields) {
    const before = JSON.stringify(original[field]);
    if (before === JSON.stringify(edited[field])) continue;
    if (before !== JSON.stringify(latest[field])) throw new Error('Profile changed');
    patch[field] = edited[field];
  }
  if ('keyStatus' in patch) {
    if (current.keyStatusHistory != null && !Array.isArray(current.keyStatusHistory)) throw new Error('Profile changed');
    patch.keyStatusHistory = [...(current.keyStatusHistory || []), { status: patch.keyStatus, changedAt: todayLocalStr() }];
  }
  return patch;
}

// A retried submission or a second tab must never replace the first profile.
export async function createClientOnce(tx, ref, profile) {
  const snapshot = await tx.get(ref);
  if (snapshot.data() !== undefined) throw new Error('Client already saved');
  tx.set(ref, profile);
}
