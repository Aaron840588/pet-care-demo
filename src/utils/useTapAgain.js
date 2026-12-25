import { useCallback, useEffect, useRef } from 'react';
import { useToast, useToastDismiss } from '../components/Toast';

// The sitter asked for no pop-ups. Only for things that cannot be brought back:
// the first tap says what will happen, a second tap within six seconds does it
// (`wait` when it takes longer, like choosing from a list).
// Returns true when the action may go on, so it replaces window.confirm.
export function useTapAgain() {
  const toast = useToast();
  const dismiss = useToastDismiss();
  const armed = useRef({ key: null, at: 0 });
  // Leaving the screen takes its half-finished question along.
  useEffect(() => () => dismiss(armed.current.id), [dismiss]);
  return useCallback((key, message, wait = 6000) => {
    const now = Date.now();
    const waited = now - armed.current.at;
    if (armed.current.key === key && waited < wait) {
      if (waited < 400) return false; // one shaky tap is not two
      dismiss(armed.current.id);
      armed.current = { key: null, at: 0 };
      return true;
    }
    dismiss(armed.current.id);
    armed.current = { key, at: now, id: toast(message, 'warning', wait) };
    return false;
  }, [toast, dismiss]);
}
