import React, { useEffect, useState, lazy, Suspense } from 'react';
import ErrorBoundary from './components/ErrorBoundary';
import { Loader } from 'lucide-react';
import { auth, onAuthStateChanged, signOut } from './firebase';
import { forgetSample } from './utils/forgetSample';

const LoginView = lazy(() => import('./views/LoginView'));
const loadWorkspace = () => import('./Workspace');
const Workspace = lazy(loadWorkspace);

// Start downloading the main screens while the saved sign-in is being read,
// instead of one after another once it is done. On weak data this removes two
// waits in a row at launch. Failures are ignored here; the screens retry when
// they are actually shown.
loadWorkspace().catch(() => undefined);
import('./views/DashboardView').catch(() => undefined);

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const isDemo = import.meta.env.VITE_DEMO_MODE !== 'false';

  useEffect(() => {
    if (isDemo) {
      // The banner promises a fresh start on every refresh, so drafts and ticks
      // kept on this device go first.
      let open = true;
      forgetSample().then(() => {
        if (!open) return;
        setUser({ uid: 'demo-user', email: 'sample@example.invalid' });
        setAuthLoading(false);
      });
      return () => { open = false; };
    }

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, [isDemo]);

  // ── Register Service Worker + Schedule notifications ─────────────────────────
  useEffect(() => {
    if (isDemo || !('serviceWorker' in navigator)) return;

    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then((reg) => {
        console.log('[SW] Registered:', reg.scope);

        // Schedule today's visit reminder only after the user has already granted permission.
        if ('Notification' in window && Notification.permission === 'granted') {
          const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
          const lastNotified = localStorage.getItem('crm_last_notified');

          if (lastNotified !== today && navigator.serviceWorker.controller) {
            const hour = new Date().getHours();
            // Notify between 6 AM and 10 PM only
            if (hour >= 6 && hour < 22) {
              navigator.serviceWorker.ready.then((swReg) => {
                swReg.active?.postMessage({
                  type: 'SHOW_NOTIFICATION',
                  title: "🐾 Today's Pet Visits",
                  body: 'Good morning! Check your schedule for today\'s visits.',
                  tag: `daily-${today}`,
                });
                localStorage.setItem('crm_last_notified', today);
              });
            }
          }
        }
      })
      .catch((err) => console.warn('[SW] Registration failed:', err));
  }, [isDemo]);

  const handleLogout = async () => {
    if (isDemo) { window.location.reload(); return; }
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Error signing out:", err);
    }
  };

  if (authLoading) {
    return (
      <div style={{ height: '100dvh', width: '100vw', display: 'flex', justifyContent: 'center', alignItems: 'center', backgroundColor: 'var(--light)' }}>
        <Loader size={32} color="var(--lime-dark)" style={{ animation: 'spin 1s linear infinite' }} />
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={
        <div style={{ height: '100dvh', width: '100vw', display: 'flex', justifyContent: 'center', alignItems: 'center', backgroundColor: 'var(--light)' }}>
          <Loader size={32} color="var(--lime-dark)" style={{ animation: 'spin 1s linear infinite' }} />
        </div>
      }>
        <LoginView />
      </Suspense>
    );
  }

  return (
    <ErrorBoundary>
      <Suspense fallback={
        <div style={{ height: '100dvh', width: '100vw', display: 'flex', flexDirection: 'column', gap: '12px', justifyContent: 'center', alignItems: 'center', backgroundColor: 'var(--light)', fontFamily: 'var(--font-body)' }}>
          <Loader size={32} color="var(--lime-dark)" style={{ animation: 'spin 1s linear infinite' }} />
          <p role="status" style={{ color: 'var(--gray)', fontSize: '13px', margin: 0 }}>Opening Pet Care Operations…</p>
        </div>
      }>
        <Workspace key={user.uid} userId={user.uid} onLogout={handleLogout} />
      </Suspense>
    </ErrorBoundary>
  );
}
