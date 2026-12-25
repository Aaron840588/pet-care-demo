import { COLLECTION_KEYS, parseBackup } from './backup.js';

export async function fingerprint(blob) {
  if (!globalThis.crypto?.subtle) return null;
  const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

// Check the actual file chosen from Downloads. No cloud reads or writes.
export async function checkDownload(file, latest) {
  const data = parseBackup(await file.text());
  const counts = Object.fromEntries(COLLECTION_KEYS.map(key => [key, data[key].length]));
  const digest = latest?.digest ? await fingerprint(file) : null;
  return {
    counts, services: data.services.length,
    total: Object.values(counts).reduce((sum, count) => sum + count, 0),
    matches: digest ? digest === latest.digest : null,
  };
}

export function reminderDue(info, now = Date.now()) {
  return !Number.isFinite(info?.exported) || info.exported <= 0 || now - info.exported >= 7 * 86400000 || now < info.exported;
}
