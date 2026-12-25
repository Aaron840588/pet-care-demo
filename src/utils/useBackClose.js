import { useEffect, useRef } from 'react';
import { createBackStack } from './backStack.js';
import { usageBack } from './usageWatch.js';

let defaultStack;
function getBackStack() {
  if (!defaultStack) defaultStack = createBackStack(window);
  return defaultStack;
}

export function useBackClose(open, close) {
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    const backStack = getBackStack();
    if (!open) return;
    return backStack.register(() => { usageBack(); return latest.current(); });
  }, [open]);
}
