import { useState } from 'react';
import { LATEST, linesSince } from '../utils/whatsNew';

// One short, dismissible note about the latest update. Add the next one in src/utils/whatsNew.js.
const KEY = 'pc-whats-new';

const seenId = () => {
  try { return localStorage.getItem(KEY); } catch { return null; }
};

export default function WhatsNew() {
  const [seen, setSeen] = useState(seenId);
  const lines = linesSince(seen);
  if (!lines.length) return null;
  const dismiss = () => {
    try { localStorage.setItem(KEY, LATEST); } catch { /* hide for now only */ }
    setSeen(LATEST);
  };
  return (
    <div className="backup-status whats-new" role="note">
      <strong>Things to try</strong>
      <ul>
        {lines.map(line => <li key={line}>{line}</li>)}
      </ul>
      <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss}>Got it</button>
    </div>
  );
}
