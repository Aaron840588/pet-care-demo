import React, { useState, useCallback, useEffect, useRef, createContext, useContext } from 'react';

const ToastContext = createContext(null);
const DismissContext = createContext(null);

// ── Toast notification system (U6, U7 — replaces alert/confirm) ───────────────
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());
  const containerRef = useRef(null);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof el.showPopover !== 'function') return;
    try {
      if (toasts.length > 0) {
        // Re-promote so toasts always paint above any currently open <dialog>.
        if (el.matches?.(':popover-open')) el.hidePopover();
        el.showPopover();
      } else if (el.matches?.(':popover-open')) {
        el.hidePopover();
      }
    } catch {
      // Ignore Popover API errors in older browsers; fixed zIndex remains active.
    }
  }, [toasts]);

  const addToast = useCallback((msg, type = 'success', duration) => {
    const ms = duration ?? (type === 'error' || type === 'warning' ? 4500 : 3000);
    const id = `toast_${Date.now()}_${Math.random()}`;
    setToasts(p => [...p.filter(t => t.msg !== msg).slice(-2), { id, msg, type }]);
    if (ms > 0) {
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts(p => p.filter(t => t.id !== id));
      }, ms);
      timersRef.current.set(id, timer);
    }
    return id;
  }, []);

  // Take a message away once it no longer applies.
  const dismiss = useCallback(id => {
    clearTimeout(timersRef.current.get(id));
    timersRef.current.delete(id);
    setToasts(p => (p.some(t => t.id === id) ? p.filter(t => t.id !== id) : p));
  }, []);

  const hasError = toasts.some(t => t.type === 'error');

  return (
    <DismissContext.Provider value={dismiss}>
    <ToastContext.Provider value={addToast}>
      {children}
      <div
        ref={containerRef}
        popover="manual"
        className="app-toasts"
        role={hasError ? 'alert' : 'status'}
        style={{
          position: 'fixed',
          margin: 0,
          padding: 0,
          border: 'none',
          background: 'transparent',
          overflow: 'visible',
          bottom: 'calc(74px + var(--safe-bottom))',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 9999,
          display: toasts.length > 0 ? 'flex' : 'none',
          flexDirection: 'column',
          gap: '8px',
          alignItems: 'center',
          pointerEvents: 'none',
          width: 'calc(100vw - 32px)',
          maxWidth: '380px',
        }}
      >
        {toasts.map(t => (
          <div
            key={t.id}
            className={`app-toast-item ${t.type}`}
          >
            {t.msg}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
    </DismissContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useToastDismiss = () => useContext(DismissContext);
