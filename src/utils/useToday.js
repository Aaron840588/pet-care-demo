import { useEffect, useState } from 'react';
import { todayLocalStr } from './dates';

export function useToday() {
  const [today, setToday] = useState(todayLocalStr);
  useEffect(() => {
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      setToday(todayLocalStr());
      const rollover = new Date();
      rollover.setHours(24, 0, 0, 50);
      timer = setTimeout(refresh, rollover.getTime() - Date.now());
    };
    refresh();
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}
