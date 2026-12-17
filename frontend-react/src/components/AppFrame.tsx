import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChartNoAxesCombined, RefreshCw, Search } from 'lucide-react';
import { useConnection } from '../context/ConnectionContext';
import { CommandPalette } from './CommandPalette';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', title: 'Pricing Overview' },
  { to: '/forecast', label: 'Forecasting', title: 'Demand Forecasting' },
  { to: '/pricing', label: 'Pricing', title: 'Pricing Optimization' },
  { to: '/simulation', label: 'Simulation', title: 'Revenue Simulation' },
  { to: '/explainability', label: 'Explainability', title: 'Explainability' },
];

export function AppFrame({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { isConnected, triggerRefresh } = useConnection();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const title = NAV_ITEMS.find((item) => item.to === pathname)?.title ?? 'System Health';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="pricing-shell">
      <header className="pricing-header">
        <NavLink to="/" className="pricing-brand">
          <span className="pricing-brand-mark"><ChartNoAxesCombined size={21} strokeWidth={2.35} /></span>
          <span>Dynamic Pricing</span>
        </NavLink>

        <nav className="pricing-nav" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label }) => (
            <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>
          ))}
        </nav>

        <div className="pricing-header-actions">
          <button type="button" className="pricing-icon-button" aria-label="Quick search" title="Quick search (Ctrl+K)" onClick={() => setPaletteOpen(true)}>
            <Search size={17} />
          </button>
          <button type="button" className="pricing-icon-button refresh-button" aria-label="Refresh data" title="Refresh data" onClick={triggerRefresh}>
            <RefreshCw size={16} />
          </button>
          <NavLink to="/health" className="pricing-avatar" title={isConnected ? 'System health · API connected' : 'System health · API disconnected'} aria-label="System health">
            PA
            <span className={isConnected ? 'connected' : 'disconnected'} />
          </NavLink>
        </div>
      </header>

      <main className="pricing-main">
        {pathname !== '/' && <h1 className="pricing-page-title">{title}</h1>}
        {children}
      </main>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
