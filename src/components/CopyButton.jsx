import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

// Copies a ready-made message for a chat. The button itself says it worked. If the
// phone blocks copying, the text opens so it can be selected by hand.
export default function CopyButton({ text, children, className = 'btn btn-ghost', disabled, onCopied }) {
  const [state, setState] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setState('done');
      onCopied?.();
      timer.current = setTimeout(() => setState(''), 2500);
    } catch { setState('manual'); }
  };
  return <>
    <button type="button" className={className} disabled={disabled} onClick={copy}>
      {state === 'done' ? <><Check size={16} /> Copied. Paste it in your chat.</> : <><Copy size={16} /> {children}</>}
    </button>
    {state === 'manual' && <textarea aria-label="Text to copy" readOnly rows={5} value={text} onFocus={event => event.target.select()} />}
  </>;
}
