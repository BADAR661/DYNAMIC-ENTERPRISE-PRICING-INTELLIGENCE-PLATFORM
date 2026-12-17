import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Calculator,
  GitBranch,
  LayoutDashboard,
  Moon,
  Package,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { api } from '../api/client';
import { useConnection } from '../context/ConnectionContext';
import { useTheme } from '../context/ThemeContext';
import type { ProductItem } from '../types/api';

interface CommandAction {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { triggerRefresh } = useConnection();

  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSelectedIndex(0);
      return;
    }
    if (products.length === 0) {
      api
        .getProducts()
        .then((res) => setProducts(res.products ?? []))
        .catch(() => {});
    }
  }, [open, products.length]);

  const actions = useMemo<CommandAction[]>(() => {
    const base: CommandAction[] = [
      {
        id: 'nav-dashboard',
        group: 'Navigation',
        label: 'Executive Dashboard',
        hint: '/',
        icon: LayoutDashboard,
        onSelect: () => navigate('/'),
      },
      {
        id: 'nav-pricing',
        group: 'Navigation',
        label: 'Pricing Optimization',
        hint: '/pricing',
        icon: SlidersHorizontal,
        onSelect: () => navigate('/pricing'),
      },
      {
        id: 'nav-forecast',
        group: 'Navigation',
        label: 'Demand Forecasting',
        hint: '/forecast',
        icon: TrendingUp,
        onSelect: () => navigate('/forecast'),
      },
      {
        id: 'nav-simulation',
        group: 'Navigation',
        label: 'Revenue Simulation',
        hint: '/simulation',
        icon: Calculator,
        onSelect: () => navigate('/simulation'),
      },
      {
        id: 'nav-explainability',
        group: 'Navigation',
        label: 'Explainability (SHAP & LIME)',
        hint: '/explainability',
        icon: GitBranch,
        onSelect: () => navigate('/explainability'),
      },
      {
        id: 'nav-health',
        group: 'Navigation',
        label: 'System Health',
        hint: '/health',
        icon: Activity,
        onSelect: () => navigate('/health'),
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`,
        icon: theme === 'dark' ? Sun : Moon,
        onSelect: toggleTheme,
      },
      {
        id: 'act-refresh',
        group: 'Actions',
        label: 'Refresh current view',
        icon: RefreshCw,
        onSelect: triggerRefresh,
      },
    ];

    const productActions: CommandAction[] = products.map((p) => ({
      id: `prod-${p.product_id}`,
      group: 'Products (Optimize)',
      label: `${p.product_id} — ${p.name}`,
      hint: `${p.category} · $${p.current_price.toFixed(2)}`,
      icon: Package,
      onSelect: () => navigate(`/pricing?product=${encodeURIComponent(p.product_id)}`),
    }));

    return [...base, ...productActions];
  }, [navigate, products, theme, toggleTheme, triggerRefresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 12);
    return actions
      .filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          a.group.toLowerCase().includes(q) ||
          (a.hint && a.hint.toLowerCase().includes(q))
      )
      .slice(0, 14);
  }, [actions, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filtered, onClose, open, selectedIndex]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4 bg-black/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[560px] bg-panel border border-border rounded-lg shadow-popover overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-12 px-4 border-b border-border flex items-center gap-3">
          <Search className="w-4 h-4 text-ink-3 shrink-0" strokeWidth={1.5} />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to screen, product (e.g. P001), or action..."
            className="flex-1 bg-transparent text-[14px] text-ink placeholder:text-ink-3 focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-page border border-border font-mono text-[11px] text-ink-3">
            ESC
          </kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-[13px] text-ink-2">
              No matching screens or products.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                    active ? 'bg-accent/10 text-ink' : 'text-ink-2 hover:bg-page'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-accent' : 'text-ink-3'
                      }`}
                      strokeWidth={1.5}
                    />
                    <span className="text-[13px] font-medium truncate">
                      {item.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.hint && (
                      <span className="font-mono text-[11px] text-ink-3">
                        {item.hint}
                      </span>
                    )}
                    <span className="text-[11px] text-ink-3">{item.group}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
