import { useDraft, useQueuedDrafts } from './utils/useDraft';
import { useMobileFocus } from './utils/useMobileFocus';
import './phase16.css';
import { DraftStep, DraftTarget } from './utils/draftTarget';
import React, { useEffect, useState, lazy, Suspense } from 'react';
import './mobile.css';
import './dailyReview.css';
import './care.css';
import { requiredFeeds, syncMessage } from './utils/liveReads';
import { watchUpdates } from './utils/appUpdates';
import { protectStorage } from './utils/persistStorage';
import { useBackClose } from './utils/useBackClose';
import { screenId } from './utils/usageNames';
import { usageScreen } from './utils/usageWatch';
import { DataProvider, useData } from './store/DataContext';
import Sidebar from './components/Sidebar';
import BottomNav from './components/BottomNav';
import { ToastProvider } from './components/Toast';
import PalPeek from './components/PalPeek';
import ErrorBoundary from './components/ErrorBoundary';
import { Wifi, WifiOff, Loader, X } from 'lucide-react';

// ── LAZY LOAD all views — keeps initial bundle small ──────────────────────────
const DashboardView      = lazy(() => import('./views/DashboardView'));
const ClientsView        = lazy(() => import('./views/ClientsView'));
const ScheduleView       = lazy(() => import('./views/ScheduleView'));
const OwnPetsView        = lazy(() => import('./views/OwnPetsView'));
const KeysView           = lazy(() => import('./views/KeysView'));
const InvoiceView        = lazy(() => import('./views/InvoiceView'));
const InvoiceRecordsView = lazy(() => import('./views/InvoiceRecordsView'));
const EarningsView       = lazy(() => import('./views/EarningsView'));
const SettingsView       = lazy(() => import('./views/SettingsView'));
const ReportCardView     = lazy(() => import('./views/ReportCardView'));
const ErrandsView        = lazy(() => import('./views/ErrandsView'));

const ViewLoader = () => (
  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '220px' }}>
    <Loader size={28} color="var(--lime-dark)" style={{ animation: 'spin 1s linear infinite' }} />
  </div>
);

function AppContent({ onLogout }) {
  React.useLayoutEffect(()=>{
    try { document.documentElement.dataset.motion = localStorage.getItem('pc-motion') || 'auto'; }
    catch { /* Continue following the device preference. */ }
  },[]);
  const [activeTab, selectTab]           = useState('dashboard');
  const [planner, setPlanner] = useState(null);
  const [planTab, setPlanTab] = useState('Today');
  const [isMobileOpen, setMobileOpen]       = useState(false);
  const [offlineDismissed, setOfflineDismissed] = useState(false);
  // Keep inline edits when filtering, switching tabs or returning from a profile.
  const [keyEdits, setKeyEdits] = useState(() => new Map());
  const noteRows = React.useMemo(()=>Array.from(keyEdits, ([id,edit])=>({
    id, name:edit.client.name, original:edit.client.keyNotes ?? '', text:edit.text,
  })),[keyEdits]);
  useQueuedDrafts();
  const keyDraft = useDraft('keyNote',{notes:noteRows},noteRows.map(row=>row.name).join(', ') || 'Key notes',keyEdits.size>0);
  const wasEditing = React.useRef(false);
  const finishNotes = keyDraft.complete;
  useEffect(()=>{
    if (wasEditing.current && !keyEdits.size) finishNotes();
    wasEditing.current = keyEdits.size>0;
  },[keyEdits,finishNotes]);
  useMobileFocus();
  const [updateReady, setUpdateReady] = useState(false);
  const { loading, syncStatus, online, feeds, openTab, retrySync, isDemo } = useData();
  if (syncStatus === 'online' && offlineDismissed) {
    setOfflineDismissed(false);
  }
  // The banner waits a little: at every start the saved records show first.
  const [offlineLong, setOfflineLong] = useState(false);
  useEffect(() => {
    if (syncStatus !== 'offline') return;
    const timer = setTimeout(() => setOfflineLong(true), 4000);
    return () => { clearTimeout(timer); setOfflineLong(false); };
  }, [syncStatus]);
  const sync = syncMessage({ status: syncStatus, online, feeds });
  const idleDashboard = keyEdits.size === 0 && !loading && activeTab === 'dashboard' && planTab === 'Today' &&
    !isMobileOpen && syncStatus === 'online' && Object.values(feeds).length > 0 &&
    Object.values(feeds).every(state => state === 'live');
  const safeToUpdate = React.useRef(false);
  React.useLayoutEffect(() => {
    safeToUpdate.current = idleDashboard;
  }, [idleDashboard]);
  useEffect(() => {
    if (!import.meta.env.PROD || isDemo) return;
    return watchUpdates(() => safeToUpdate.current, () => setUpdateReady(true));
  }, [isDemo]);
  // Drafts and waiting offline changes should survive a phone that is low on space.
  useEffect(() => { if (!isDemo) protectStorage(); }, [isDemo]);
  // Only counted while the use report in Settings is on.
  useEffect(() => { usageScreen(screenId(activeTab, planTab)); }, [activeTab, planTab]);
  const [target, setTarget] = useState(null);
  // The Today screen's tab (Tomorrow, Week, Wrap up) the sitter left from, so Back returns to it.
  const returnPlan = React.useRef('Today');
  const returnFromToday = React.useRef(false);
  const reportLeave = React.useRef(null);
  const setActiveTab = (tab, nextTarget = null) => {
    if (activeTab === 'report-card' && reportLeave.current?.() === false) return false;
    if (tab !== 'dashboard' && activeTab === 'dashboard') returnPlan.current = planTab;
    if (tab === 'clients') returnFromToday.current = nextTarget?.from === 'dashboard';
    if (tab === 'dashboard') returnFromToday.current = false;
    setTarget(tab === 'clients' && !nextTarget ? { listRequest: {} } : nextTarget);
    if (tab === 'dashboard') setPlanTab(nextTarget?.restorePlan ? returnPlan.current : 'Today');
    window.scrollTo(0, 0);
    openTab(tab);
    selectTab(tab);
  };
  const backToClient = () => {
    if (!target?.returnToClient) return false;
    setActiveTab('clients', {
      clientId: target.returnToClient,
      from: returnFromToday.current ? 'dashboard' : undefined,
    });
    return true;
  };
  // Android Back on any other screen returns to Today instead of closing the
  // app. Open sheets and forms register their own Back step on top of this one,
  // so they still close first. A second Back on Today leaves the app as before.
  useBackClose(activeTab !== 'dashboard', () => {
    if (target?.returnToClient) {
      setActiveTab('clients', {
        clientId: target.returnToClient,
        from: returnFromToday.current ? 'dashboard' : undefined,
      });
      // Returning false re-pushes the non-dashboard history step so pressing
      // Back again after leaving the client profile still returns to Today.
      return false;
    }
    if (setActiveTab('dashboard') === false) return false;
    setPlanTab(returnPlan.current);
  });
  // Back on Tomorrow, Week or Wrap up goes to the Today tab first.
  useBackClose(activeTab === 'dashboard' && planTab !== 'Today', () => setPlanTab('Today'));

  useEffect(() => {
    const media = window.matchMedia('(min-width: 769px)');
    const handleChange = (event) => {
      if (event.matches) {
        setMobileOpen(false);
      }
    };

    handleChange(media);
    media.addEventListener('change', handleChange);

    return () => media.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    if (!isMobileOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isMobileOpen]);

  const renderView = () => {
    const states = isDemo ? [] : requiredFeeds(activeTab).map(name => feeds[name]);
    if (states.includes('error')) {
      return (
        <div role="alert" className="card">
          <p>Unable to load this section. Check your connection and try again.</p>
          <button className="btn btn-lime" onClick={() => openTab(activeTab)}>Retry</button>
        </div>
      );
    }
    if (states.some(state => !state || state === 'pending')) return <ViewLoader />;
    switch (activeTab) {
      case 'dashboard':   return <DashboardView planner={planner} setPlanner={setPlanner} paymentId={target?.paymentId} setActiveTab={setActiveTab} planTab={planTab} setPlanTab={setPlanTab} />;
      case 'clients':     return <ClientsView go={setActiveTab} clientId={target?.clientId} listRequest={target?.listRequest}
        fromToday={target?.from === 'dashboard'} onRepeat={id => setActiveTab('schedule', { repeatId: id })} />;
      case 'schedule':    return <ScheduleView target={target} go={setActiveTab} />;
      case 'own-pets':    return <OwnPetsView />;
      case 'keys':        return <KeysView keyDraft={keyDraft} keyEdits={keyEdits} setKeyEdits={setKeyEdits} clientId={target?.clientId}
        onOpenClient={id => setActiveTab('clients', { clientId: id })}
        onBackToClient={target?.returnToClient ? backToClient : null} backClientName={target?.returnClientName || ''} />;
      case 'invoices':    return <InvoiceView go={setActiveTab} bookingId={target?.bookingId} initialClientId={target?.clientId}
        onBackToClient={target?.returnToClient ? backToClient : null} backClientName={target?.returnClientName || ''} />;
      case 'records':     return <InvoiceRecordsView key={target?.checkId || target?.invoiceId || ''} target={target} />;
      case 'earnings':    return <EarningsView go={setActiveTab} />;
      case 'report-card': return <ReportCardView leaveGuardRef={reportLeave} visit={target?.visit} />;
      case 'errands':     return <ErrandsView go={setActiveTab} />;
      case 'settings':    return <SettingsView onLogout={onLogout} />;
      default:            return <DashboardView planner={planner} setPlanner={setPlanner} paymentId={target?.paymentId} setActiveTab={setActiveTab} planTab={planTab} setPlanTab={setPlanTab} />;
    }
  };

  // ── Full-screen loading splash ───────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', height: '100dvh', gap: '16px',
        background: 'var(--light)', fontFamily: 'var(--font-body)',
      }}>
        <div style={{ background: 'var(--lime)', borderRadius: '20px', padding: '20px' }}>
          <Loader size={36} color="var(--black)" style={{ animation: 'spin 1s linear infinite' }} />
        </div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 700 }}>
          Pet Care Operations 🐾
        </div>
        <p style={{ color: 'var(--gray)', fontSize: '13px' }}>Preparing the app…</p>
      </div>
    );
  }

  const syncBg    = syncStatus === 'online' ? '#e6f7ed' : syncStatus === 'offline' ? '#fff4e0' : '#f0f0f0';
  const syncColor = syncStatus === 'online' ? 'var(--green)' : syncStatus === 'offline' ? 'var(--orange)' : 'var(--gray)';
  const showOfflineBanner = sync.failed || (syncStatus === 'offline' && offlineLong && !offlineDismissed);

  return (
    <div className="app-container">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isMobileOpen={isMobileOpen}
        setMobileOpen={setMobileOpen}
        onLogout={onLogout}
      />

      <div className="main-wrapper">
        {isDemo && (
          <section aria-label="Demo notice"><div role="note" className="demo-banner">
            <span>Public demo — fictional records only. All changes reset on refresh.</span>
            <button type="button" onClick={() => window.location.reload()}>Reset demo</button>
          </div></section>
        )}
        {/* Offline Banner */}
        {showOfflineBanner && (
          <div className="offline-banner">
            <WifiOff size={15} />
            <span style={{ flex: 1 }}>{sync.banner}</span>
            {sync.failed ? <button className="btn btn-ghost" onClick={() => retrySync()}>Retry sync</button> : <button
              className="offline-dismiss"
              onClick={() => setOfflineDismissed(true)}
              aria-label="Dismiss"
            >
              <X size={15} />
            </button>}
          </div>
        )}

        <main className="main" id="main-content">
          {updateReady && <p role="status" style={{ fontSize: 14, margin: '0 0 10px' }}>
            Update ready. Finish and save your work first. The next fresh launch will update the app.
          </p>}
          {!isDemo && !showOfflineBanner && <div role="status" className={`phone-sync ${sync.line !== 'Synced' ? 'waiting' : ''}`}>{sync.line}</div>}
          {/* CB5: print-only wrapper — only #inv-print-area prints, not the form */}
          <ErrorBoundary key={activeTab}>
            <Suspense fallback={<ViewLoader />}>
              <DraftStep.Provider value={target}><DraftTarget.Provider value={target?.draftId}>{renderView()}</DraftTarget.Provider></DraftStep.Provider>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <BottomNav activeTab={activeTab} setActiveTab={setActiveTab} />
      <PalPeek />

      {/* Desktop sync status pill — hidden on mobile */}
      {!isDemo && <div className="sync-pill" style={{ background: syncBg, color: syncColor }}>
        {syncStatus === 'online' ? <Wifi size={11} /> : <WifiOff size={11} />} {sync.line}
      </div>}

      {/* Mobile sidebar overlay */}
      {isMobileOpen && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 95 }}
          onClick={() => setMobileOpen(false)}
        />
      )}
    </div>
  );
}

export default function Workspace({ userId, onLogout }) {
  return (
    <DataProvider userId={userId}>
      <ToastProvider>
        <AppContent onLogout={onLogout} />
      </ToastProvider>
    </DataProvider>
  );
}
