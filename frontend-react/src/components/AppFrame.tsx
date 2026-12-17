import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  Calculator,
  ChevronDown,
  GitBranch,
  LayoutDashboard,
  Settings,
  SlidersHorizontal,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { useConnection } from '../context/ConnectionContext';
import { CommandPalette } from './CommandPalette';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/forecast', label: 'Demand Forecasting', icon: TrendingUp },
  { to: '/pricing', label: 'Pricing Optimization', icon: SlidersHorizontal },
  { to: '/simulation', label: 'Revenue Simulation', icon: Calculator },
  { to: '/explainability', label: 'Explainability', icon: GitBranch },
  { to: '/health', label: 'System Health', icon: Activity },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/forecast': 'Demand Forecasting',
  '/pricing': 'Pricing Optimization',
  '/simulation': 'Revenue Simulation',
  '/explainability': 'Explainability',
  '/health': 'System Health',
};

export function AppFrame({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isConnected, triggerRefresh } = useConnection();
  const [paletteOpen, setPaletteOpen] = useState(false);

  const pageTitle = ROUTE_TITLES[location.pathname] || 'Dashboard';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="min-h-screen flex bg-page text-ink">
      {/* Compact 64px Solid Indigo Rail matching Reference */}
      <aside className="w-[64px] shrink-0 bg-[#5346E0] text-white flex flex-col items-center justify-between py-5 sticky top-0 h-screen select-none z-40">
        <div className="w-full flex flex-col items-center gap-10">
          {/* Geometric Hexagon Mark */}
          <NavLink
            to="/"
            title="Pricing Intelligence (Ctrl+K to search)"
            className="w-9 h-9 flex items-center justify-center text-white/95 hover:text-white transition-opacity"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-7 h-7"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2" />
              <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
              <line x1="12" y1="22.08" x2="12" y2="12" />
              <line x1="12" y1="2" x2="12" y2="12" />
            </svg>
          </NavLink>

          {/* Vertical Icon Nav with White Right-Edge Notch */}
          <nav
            aria-label="Primary navigation"
            className="w-full flex flex-col items-center gap-4"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  title={item.label}
                  className={({ isActive }) =>
                    `relative w-full h-11 flex items-center justify-center transition-colors ${
                      isActive ? 'text-white' : 'text-white/75 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0 top-1/2 -translate-y-1/2 w-0 h-0 border-y-[7px] border-y-transparent border-r-[7px] border-r-white"
                        />
                      )}
                      <Icon className="w-5 h-5" strokeWidth={1.75} />
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Subtle API connection dot at bottom */}
        <button
          type="button"
          onClick={() => navigate('/health')}
          title={
            isConnected ? 'API Connected (127.0.0.1:8000)' : 'API Disconnected'
          }
          className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isConnected ? 'bg-[#52BD7D]' : 'bg-[#F87171]'
            }`}
          />
        </button>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col bg-page">
        {/* Clean Top Header matching Reference */}
        <header className="h-[72px] bg-page px-8 flex items-center justify-between gap-4 shrink-0">
          <h1 className="text-[28px] leading-[34px] font-normal text-ink tracking-[-0.01em]">
            {pageTitle}
          </h1>

          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-ink hover:text-accent transition-colors"
              title="Open Quick Search (Ctrl+K)"
            >
              <span>English</span>
              <ChevronDown className="w-3.5 h-3.5 text-ink-2" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/health')}
              aria-label="System Health"
              title="System Health"
              className="text-ink-2 hover:text-ink transition-colors"
            >
              <Settings className="w-[18px] h-[18px]" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={triggerRefresh}
              aria-label="Refresh notifications and data"
              title="Refresh data"
              className="relative text-ink-2 hover:text-ink transition-colors"
            >
              <Bell className="w-[18px] h-[18px]" strokeWidth={1.75} />
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#5346E0] ring-2 ring-white" />
            </button>

            {/* User Profile Pill */}
            <div className="hidden sm:flex items-center gap-3 pl-2">
              <div className="text-right leading-tight">
                <div className="text-[13px] font-medium text-ink">
                  Pricing Analyst
                </div>
                <div className="text-[11px] text-ink-2">
                  Enterprise Platform
                </div>
              </div>
              <div className="w-9 h-9 rounded-full bg-[#5346E0]/10 border border-[#5346E0]/25 text-[#5346E0] font-semibold text-[12px] flex items-center justify-center">
                PA
              </div>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 px-8 pb-8">
          <div className="max-w-[1260px]">{children}</div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
