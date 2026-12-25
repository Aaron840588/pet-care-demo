import { useEffect, useRef, useState } from 'react';
import { useToast, useToastDismiss } from './Toast';

// For what cannot be brought back. No pop-up: the first tap turns the button
// red and shows what will happen, a second tap within six seconds does it.
// `item` is kept from the first tap, so the second acts on what the sitter saw.
export default function TapAgainButton({
  onConfirm, item, before, onArm, note, again = 'Tap again to delete', disabled = false, busy = false,
  busyLabel = 'Deleting…', className = 'btn btn-danger', children, 'aria-label': label, ...props
}) {
  const toast = useToast();
  const dismiss = useToastDismiss();
  const [armed, setArmed] = useState(null);
  const noteRef = useRef(null);
  const latest = useRef({});
  const off = disabled || busy;
  if (armed && off) setArmed(null);
  const text = armed && !off ? armed.note : '';
  useEffect(() => { latest.current = { onArm, toast, again }; });
  useEffect(() => {
    latest.current.onArm?.(armed ? armed.note : '');
    if (!armed) return undefined;
    // Behind the bottom bar or a form's own buttons: say it where they can see it.
    let message;
    const box = noteRef.current?.getBoundingClientRect();
    if (box && !noteRef.current.contains(document.elementFromPoint(box.left + box.width / 2, box.bottom - 3))) {
      message = latest.current.toast(`${latest.current.again}. ${armed.note}`, 'warning', 6000);
    }
    const timer = setTimeout(() => setArmed(null), 6000);
    return () => { clearTimeout(timer); dismiss(message); };
  }, [armed, dismiss]);

  const tap = () => {
    if (off) return;
    if (!armed) {
      if (before?.() === false) return;
      setArmed({ at: Date.now(), item, note: (typeof note === 'function' ? note() : note) || '' });
      return;
    }
    if (Date.now() - armed.at < 400) return; // one shaky tap is not two
    setArmed(null);
    onConfirm(armed.item);
  };
  const on = !!armed && !off;
  return <>
    <button type="button" {...props} disabled={off} onClick={tap} aria-label={on ? undefined : label}
      className={`${className} tap-again${on ? ' tap-armed' : ''}`}>
      <span className={on ? 'tap-off' : undefined}>{busy ? busyLabel : children}</span>
      <span className={on ? undefined : 'tap-off'}>{again}</span>
    </button>
    {text && !onArm && <small className="tap-note" role="status" ref={noteRef} onClick={event => event.stopPropagation()}>{text}</small>}
  </>;
}
