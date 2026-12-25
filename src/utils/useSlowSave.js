import { useRef, useState } from 'react';

const SLOW_MS = 12000;

// Weak signal can say "online" while nothing gets through. After a while the form may be left:
// the save goes on by itself, and `current()` tells its late answer that the form is no longer its own.
export function useSlowSave() {
  const [slow, setSlow] = useState(false);
  const attempt = useRef(0);
  const [api] = useState(() => ({
    begin() {
      const mine = ++attempt.current;
      const current = () => attempt.current === mine;
      const timer = setTimeout(() => { if (current()) setSlow(true); }, SLOW_MS);
      return { current, end: () => { clearTimeout(timer); if (current()) setSlow(false); } };
    },
    leave() { attempt.current++; setSlow(false); },
    id: () => 'busy/' + attempt.current,
  }));
  return { slow, ...api };
}
