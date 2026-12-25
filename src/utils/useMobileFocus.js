import { useEffect } from 'react';

// Let Android finish resizing before scrolling the active field inside its own sheet.
export function useMobileFocus() {
  useEffect(()=>{
    const viewport = window.visualViewport;
    let timer;
    function reveal() {
      clearTimeout(timer);
      timer = setTimeout(()=>{
        const field = document.activeElement;
        if (window.innerWidth>768 || !field?.matches('textarea,input:not([type=checkbox],[type=radio],[type=file],[type=hidden],[type=button],[type=submit],[type=reset],[type=range],[type=color]),select')) return;
        const top = viewport?.offsetTop || 0;
        const bottom = top + (viewport?.height || window.innerHeight);
        const rect = field.getBoundingClientRect();
        // The invoice preview stays at the top: keep the field and its label below it.
        const live = field.closest('.inv-form') && document.querySelector('.inv-live');
        const cover = live ? live.getBoundingClientRect().bottom : 0;
        if (cover > 0) {
          if (rect.top < cover + 34 || rect.bottom > bottom - 90) window.scrollBy(0, rect.top - cover - 40);
          return;
        }
        if (rect.top<top+8 || rect.bottom>bottom-110) {
          const tall = rect.height > (bottom - top) * 0.45;
          field.scrollIntoView({block: tall ? 'start' : 'center', behavior:'instant'});
        }
      },120);
    }
    // A dismissed sheet can expose a navigation button under the second tap.
    let lastSheetTap;
    function protectNav(event) {
      if (!event.detail || !event.target.closest) return;
      if (event.target.closest('.modal button, dialog button, [role="dialog"] button')) {
        lastSheetTap = { timeStamp: event.timeStamp, clientX: event.clientX, clientY: event.clientY };
      } else if (event.target.closest('.bottom-nav button') && lastSheetTap &&
          event.timeStamp - lastSheetTap.timeStamp < 450 &&
          Math.hypot(event.clientX - lastSheetTap.clientX, event.clientY - lastSheetTap.clientY) < 32) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    document.addEventListener('click', protectNav, true);
    document.addEventListener('focusin',reveal);
    window.addEventListener('resize',reveal);
    viewport?.addEventListener('resize',reveal);
    return ()=>{
      clearTimeout(timer);
      document.removeEventListener('click', protectNav, true);
      document.removeEventListener('focusin',reveal);
      window.removeEventListener('resize',reveal);
      viewport?.removeEventListener('resize',reveal);
    };
  },[]);
}
