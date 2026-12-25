import React from 'react';
import {
  LayoutDashboard, Users, CalendarDays, KeyRound,
  FileTerminal, FolderClosed, Settings, TrendingUp, LogOut, ClipboardList, PawPrint
} from 'lucide-react';

export default function Sidebar({ activeTab, setActiveTab, isMobileOpen, setMobileOpen, onLogout }) {
  const navItems = [
    { section: 'Overview' },
    { id: 'dashboard', label: 'Dashboard',       icon: LayoutDashboard },
    { section: 'Manage' },
    { id: 'clients',  label: 'Clients',           icon: Users },
    { id: 'errands',  label: 'Errands & Pabili',  icon: ClipboardList },
    { id: 'schedule', label: 'Schedule',          icon: CalendarDays },
    { id: 'own-pets', label: 'Own Pets',          icon: PawPrint },
    { id: 'keys',     label: 'Key Tracker',       icon: KeyRound },
    { section: 'Billing' },
    { id: 'invoices', label: 'Invoice Builder',   icon: FileTerminal },
    { id: 'records',  label: 'Invoice Records',   icon: FolderClosed },
    { id: 'earnings', label: 'Earnings',          icon: TrendingUp },
    { id: 'report-card', label: 'Visit Report Card', icon: ClipboardList },
    { section: 'System' },
    { id: 'settings', label: 'Settings & Backup', icon: Settings },
  ];

  const handleNav = (id) => {
    setActiveTab(id);
    setMobileOpen(false);
  };

  const isDemo = import.meta.env.VITE_DEMO_MODE !== 'false';

  return (
    <aside aria-label="Sidebar" className={`sidebar ${isMobileOpen ? 'open' : ''}`}>
      <div className="sb-brand">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img src="/logo-small.png" alt="Pet Care Operations" style={{ width: '42px', height: '42px', objectFit: 'contain', flexShrink: 0, borderRadius: '8px' }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="logo" style={{ fontSize: '17px' }}>Pet Care <span>Operations</span></div>
            <div className="sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Pet-sitting 🐾</div>
          </div>
        </div>
      </div>

      <nav className="nav" aria-label="All sections">
        {navItems.map((item, idx) =>
          item.section
            ? <div key={`sec-${idx}`} className="nav-section">{item.section}</div>
            : (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => handleNav(item.id)}
                aria-current={activeTab === item.id ? 'page' : undefined}
              >
                <div className="ic"><item.icon size={16} /></div>
                {item.label}
              </button>
            )
        )}
        
        <div className="nav-section">Account</div>
        <button
          type="button"
          className="nav-item"
          onClick={onLogout}
          style={{ color: '#f08a8a' }}
        >
          <div className="ic"><LogOut size={16} color="#f08a8a" /></div>
          {isDemo ? 'Restart sample session' : 'Sign Out'}
        </button>
      </nav>

    </aside>
  );
}
