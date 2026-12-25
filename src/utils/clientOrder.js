// Firestore returns clients in random id order. Every list and picker shows them A–Z.
export const byClientName = (a, b) =>
  String(a?.name || '').localeCompare(String(b?.name || ''), 'en', { sensitivity: 'base' });
