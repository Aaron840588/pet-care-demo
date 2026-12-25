// Ask the browser not to clear this app's storage when the phone runs low on
// space. Drafts, waiting offline changes, report ticks and service prices live
// there. Reads and asks only: never writes or clears anything.
// true = protected, false = the browser declined, null = unknown or unsupported.
export async function protectStorage(storage = globalThis.navigator?.storage) {
  try {
    if (typeof storage?.persist !== 'function') return null;
    if (await storage.persisted?.()) return true;
    return Boolean(await storage.persist());
  } catch {
    return null;
  }
}

export async function storageProtected(storage = globalThis.navigator?.storage) {
  try {
    return typeof storage?.persisted === 'function' ? Boolean(await storage.persisted()) : null;
  } catch {
    return null;
  }
}
