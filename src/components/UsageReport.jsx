import { useState } from 'react';
import TapAgainButton from './TapAgainButton';
import { useToast } from './Toast';
import { removeUsage, startUsage, stopUsage, usage } from '../utils/usageWatch';

// Counts which screens and buttons are used on this phone for seven days.
// Off until the sitter starts it. The summary leaves the phone only when they share it.
export default function UsageReport() {
  const toast = useToast();
  const [status, setStatus] = useState(() => usage.status());
  const refresh = () => setStatus(usage.status());
  const start = () => {
    if (!startUsage()) toast('Could not start. This phone’s storage may be full.', 'warning');
    refresh();
  };
  const share = async () => {
    const text = usage.text();
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch (error) { if (error?.name === 'AbortError') return; }
    try {
      await navigator.clipboard.writeText(text);
      toast('Summary copied.');
    } catch { toast('Sharing unavailable on this device.', 'error'); }
  };
  const { state, day, some } = status;
  return <section className={`use-report${some ? ' use-ready' : ''}`} aria-label="App use report" data-not-counted>
    <p>
      <span role="status">{state === 'on' ? `App use report: Day ${day} of 7` : state === 'done' ? 'App use report: ready' : 'App use report'}</span>
      <small>{state === 'on' ? 'Counting on this phone. It stops by itself after 7 days.'
        : state === 'done' ? 'Counting has stopped. Nothing leaves this phone until you share it.'
        : 'Counts which screens and buttons are used on this phone for 7 days. No client names or anything you type. Nothing is sent.'}</small>
    </p>
    {some && <button type="button" className="btn btn-lime" onClick={share}>Share summary</button>}
    {state === 'off' && <button type="button" className="btn btn-ghost" onClick={start}>Start</button>}
    {state === 'on' && <button type="button" className="btn btn-ghost" onClick={() => { stopUsage(); refresh(); }}>Stop</button>}
    {state === 'done' && <TapAgainButton className="btn btn-ghost" note="The counts are removed from this phone. Your records stay."
      onConfirm={() => { removeUsage(); refresh(); }}>Delete</TapAgainButton>}
  </section>;
}
