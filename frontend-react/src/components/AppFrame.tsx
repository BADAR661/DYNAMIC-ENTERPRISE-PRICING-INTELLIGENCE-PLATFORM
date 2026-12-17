import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Calculator, GitBranch, LayoutDashboard, Moon, RefreshCw, Search, Sun, Tags, TrendingUp } from 'lucide-react';
import { useConnection } from '../context/ConnectionContext';
import { useTheme } from '../context/ThemeContext';
import { CommandPalette } from './CommandPalette';
import brandMark from '../assets/mark.svg';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', title: 'Pricing Overview', icon: LayoutDashboard },
  { to: '/forecast', label: 'Forecasting', short: 'Forecast', title: 'Demand Forecasting', icon: TrendingUp },
  { to: '/pricing', label: 'Pricing', title: 'Pricing Optimization', icon: Tags },
  { to: '/simulation', label: 'Simulation', short: 'Simulate', title: 'Revenue Simulation', icon: Calculator },
  { to: '/explainability', label: 'Explainability', short: 'Explain', title: 'Explainability', icon: GitBranch },
];

export function AppFrame({ children }: { children: ReactNode }) {
  const { theme, setTheme } = useTheme();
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
        <div className="header-inner">
          <NavLink to="/" className="pricing-brand">
            <img className="pricing-brand-mark" src={brandMark} alt="" />
            <span>Dynamic Pricing</span>
          </NavLink>

          <nav className="pricing-nav" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ to, label, short, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === '/'} aria-label={label}>
                <span className="nav-wide">{label}</span>
                <span className="nav-compact"><Icon size={18} aria-hidden />{short ?? label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="pricing-header-actions">
            <button type="button" className="pricing-icon-button" aria-label="Quick search" title="Quick search (Ctrl+K)" onClick={() => setPaletteOpen(true)}>
              <Search size={17} />
            </button>
            <button type="button" className="pricing-icon-button refresh-button" aria-label="Refresh data" title="Refresh data" onClick={triggerRefresh}>
              <RefreshCw size={16} />
            </button>
            <div className="appearance" role="group" aria-label="Appearance">
              <button type="button" aria-label="Light mode" title="Light mode" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
                <Sun size={16} />
              </button>
              <button type="button" aria-label="Dark mode" title="Dark mode" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
                <Moon size={15} />
              </button>
            </div>
            <NavLink to="/health" className="pricing-avatar" title={isConnected ? 'System health · API connected' : 'System health · API disconnected'} aria-label="System health">
              PA
              <span className={isConnected ? 'connected' : 'disconnected'} />
            </NavLink>
          </div>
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
