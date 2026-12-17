import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight, ArrowUpRight, CalendarDays, ChevronDown, CircleDollarSign, Database, Layers3, Package, Tag, TrendingUp,
} from 'lucide-react';
import { api, ApiHttpError } from '../api/client';
import { ApiUnreachablePanel } from '../components/ApiUnreachablePanel';
import { RevenueBuildUp, RevenueTrend } from '../components/dashboard/RevenueCharts';
import { RegionalSales } from '../components/dashboard/RegionalSales';
import { compactMoney, dateFromISO, dateLabel, number, percent, price, signedPercent } from '../components/dashboard/format';
import { useConnection } from '../context/ConnectionContext';
import type { DashboardAlert, DashboardOverviewResponse, ForecastCompareResponse, ProductItem } from '../types/api';

type DateRange = { start: string; end: string };

const MODEL_NAMES = { xgboost: 'XGBoost', deep: 'Deep learning', ensemble: 'Ensemble' };

function Change({ current, previous }: { current: number; previous?: number }) {
  if (!previous) return <span>No prior sales to compare</span>;
  const change = (current - previous) / previous;
  const Arrow = change < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <>
      <span className={`metric-change ${change < 0 ? 'decline' : ''}`}>
        <Arrow size={12} strokeWidth={2.2} aria-hidden="true" /> {signedPercent.format(change)}
      </span>
      <span>vs. previous period</span>
    </>
  );
}

function MetricCard({ label, icon, value, detail, history, to }: {
  label: string;
  icon: ReactNode;
  value: string;
  detail?: ReactNode;
  history: number[];
  to: string;
}) {
  const largest = Math.max(1, ...history.map(Math.abs));
  return (
    <section className="dashboard-panel dashboard-metric" aria-label={label}>
      <div className="metric-header">
        <div><span className="metric-icon">{icon}</span><h2>{label}</h2></div>
        <Link className="metric-link" to={to} aria-label={`Explore ${label.toLowerCase()}`}><ArrowUpRight size={15} /></Link>
      </div>
      <div className="metric-bottom">
        <div>
          <strong>{value}</strong>
          <div className="metric-detail">{detail}</div>
        </div>
        <div className="metric-spark" aria-hidden="true">
          {history.map((value, index) => <span key={index} style={{ height: `${Math.max(6, Math.abs(value) / largest * 100)}%` }} />)}
        </div>
      </div>
    </section>
  );
}

function ForecastPerformance({ comparison, pending }: { comparison: ForecastCompareResponse | null; pending: boolean }) {
  const models = Object.entries(MODEL_NAMES).map(([id, label]) => ({
    label,
    wape: comparison?.models?.[id]?.wape,
  }));
  const primary = models.find(({ wape }) => wape != null);
  return (
    <section className="dashboard-panel forecast-panel" aria-labelledby="performance-heading">
      <div className="dashboard-panel-header">
        <div>
          <h2 id="performance-heading">Forecast performance</h2>
          <p>{comparison?.rows_evaluated ? `Latest ${comparison.rows_evaluated} catalog observations` : 'Catalog model backtest'}</p>
        </div>
        <Link to="/forecast" className="metric-link" aria-label="Open demand forecasting"><ArrowUpRight size={15} /></Link>
      </div>
      {primary?.wape != null ? (
        <div className="model-performance">
          <div className="model-primary">
            <strong>{percent.format(primary.wape)}</strong>
            <span>{primary.label} weighted<br /> forecast error</span>
          </div>
          <div className="model-bars" aria-label="Weighted absolute percentage error by model. Lower is better.">
            {models.map(({ label, wape }) => (
              <div className="model-score" key={label}>
                <div><span>{label}</span><strong>{wape == null ? '—' : percent.format(wape)}</strong></div>
                <div className="model-track"><span style={{ width: `${Math.min(100, (wape ?? 0) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      ) : <p className="dashboard-empty-note">{pending ? 'Evaluating forecasts…' : 'Forecast error is unavailable.'}</p>}
    </section>
  );
}

export function ExecutiveDashboard() {
  const { markUpdated, setIsConnected, refreshTick } = useConnection();
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [alerts, setAlerts] = useState<DashboardAlert[]>([]);
  const [comparison, setComparison] = useState<ForecastCompareResponse | null>(null);
  const [comparisonPending, setComparisonPending] = useState(true);
  const [product, setProduct] = useState('');
  const [months, setMonths] = useState(6);
  const [dates, setDates] = useState<DateRange>();
  const [showCustom, setShowCustom] = useState(false);
  const [rangeError, setRangeError] = useState('');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let stale = false;
    setLoading(true);
    setError('');
    api.getDashboardOverview(months, product, dates).then((response) => {
      if (stale) return;
      setOverview(response);
      setIsConnected(true);
      setOffline(false);
      markUpdated();
    }).catch((failure: unknown) => {
      if (stale) return;
      if (failure instanceof ApiHttpError && failure.status === 422) {
        setError(failure.detail);
      } else if (failure instanceof ApiHttpError && failure.status === 503) {
        setOffline(false);
        setError(failure.detail);
      } else {
        setIsConnected(false);
        setOffline(true);
      }
    }).finally(() => {
      if (!stale) setLoading(false);
    });
    return () => { stale = true; };
  }, [months, product, dates, markUpdated, setIsConnected, refreshTick, retry]);

  useEffect(() => {
    let stale = false;
    setComparisonPending(true);
    api.getProducts().then(({ products }) => { if (!stale) setProducts(products); }).catch(() => {});
    api.getDashboardAlerts().then(({ alerts }) => { if (!stale) setAlerts(alerts); }).catch(() => {});
    api.compareForecasts(90).then((response) => {
      if (!stale) setComparison(response);
    }).catch(() => {
      if (!stale) setComparison(null);
    }).finally(() => {
      if (!stale) setComparisonPending(false);
    });
    return () => { stale = true; };
  }, [refreshTick, retry]);

  function applyDateRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const start = String(form.get('start'));
    const end = String(form.get('end'));
    const elapsed = dateFromISO(end).getTime() - dateFromISO(start).getTime();
    if (elapsed < 0 || elapsed >= 366 * 86_400_000) {
      setRangeError('Choose an end date on or after the start date, within 366 days.');
      return;
    }
    setDates({ start, end });
    setRangeError('');
    setShowCustom(false);
  }

  const totals = overview?.totals;
  const previous = overview?.previous;
  const opportunity = totals ? totals.recommended_revenue - totals.revenue : 0;
  const period = overview && `${dateLabel.format(dateFromISO(overview.start_date))} – ${dateLabel.format(dateFromISO(overview.end_date))}`;

  return (
    <div className="executive-dashboard">
      <div className="overview-heading">
        <div>
          <h1>Pricing overview</h1>
          <p>{period ?? 'Sales and pricing performance'} {period && <><span className="overview-heading-divider" /> <span>Historical sales</span></>}</p>
        </div>
        <div className="dashboard-filters">
          <label className="dashboard-select">
            <Package size={15} aria-hidden="true" />
            <select aria-label="Product" value={product} onChange={(event) => setProduct(event.target.value)}>
              <option value="">All products</option>
              {products.map((item) => <option value={item.product_id} key={item.product_id}>{item.name}</option>)}
            </select>
            <ChevronDown size={13} aria-hidden="true" />
          </label>
          <label className="dashboard-select">
            <CalendarDays size={16} aria-hidden="true" />
            <select aria-label="Sales period" value={showCustom || dates ? 'custom' : months} onChange={(event) => {
              if (event.target.value === 'custom') {
                setShowCustom(true);
              } else {
                setShowCustom(false);
                setRangeError('');
                setDates(undefined);
                setMonths(Number(event.target.value));
              }
            }}>
              <option value={3}>Last 3 months</option>
              <option value={6}>Last 6 months</option>
              <option value={12}>Last 12 months</option>
              <option value="custom">Custom range</option>
            </select>
            <ChevronDown size={13} aria-hidden="true" />
          </label>
          {dates && !showCustom && <button type="button" className="text-accent px-1" onClick={() => setShowCustom(true)}>Edit dates</button>}
        </div>
      </div>

      {showCustom && (
        <form className="dashboard-panel date-range-form" onSubmit={applyDateRange}>
          <label>Start date <input name="start" type="date" min={overview?.first_sale_date} max={overview?.last_sale_date} defaultValue={overview?.start_date} required /></label>
          <label>End date <input name="end" type="date" min={overview?.first_sale_date} max={overview?.last_sale_date} defaultValue={overview?.end_date} required /></label>
          <button type="submit" className="apply-range">Apply dates</button>
          <button type="button" onClick={() => { setShowCustom(false); setRangeError(''); }}>Cancel</button>
          {rangeError && <span role="alert">{rangeError}</span>}
        </form>
      )}

      {offline ? (
        <ApiUnreachablePanel onRetry={() => setRetry((value) => value + 1)} retrying={loading} />
      ) : error ? (
        <div className="dashboard-panel dashboard-message" role="alert">{error} <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>
      ) : overview && totals ? (
        <div className="overview-content" aria-busy={loading}>
          <div className="dashboard-metrics" aria-label="Sales metrics">
            <MetricCard label="Sales revenue" icon={<CircleDollarSign size={16} />} value={compactMoney.format(totals.revenue)} to="/simulation"
              detail={<Change current={totals.revenue} previous={previous?.revenue} />}
              history={overview.monthly.map((item) => item.revenue)} />
            <MetricCard label="Units sold" icon={<Package size={16} />} value={number.format(totals.units)} to="/forecast"
              detail={<Change current={totals.units} previous={previous?.units} />}
              history={overview.monthly.map((item) => item.units)} />
            <MetricCard label="Avg. selling price" icon={<Tag size={16} />} value={price.format(totals.average_price)} to="/pricing"
              detail={<Change current={totals.average_price} previous={previous?.average_price} />}
              history={overview.monthly.map((item) => item.average_price)} />
            <MetricCard label="Price impact" icon={<TrendingUp size={16} />} value={compactMoney.format(opportunity)} to="/pricing"
              detail={<>{totals.revenue > 0 && <span className={`metric-change ${opportunity < 0 ? 'decline' : ''}`}>{signedPercent.format(opportunity / totals.revenue)}</span>} <span>at recommended prices</span></>}
              history={overview.monthly.map((item) => item.recommended_revenue - item.revenue)} />
          </div>

          <div className="dashboard-grid">
            <section className="dashboard-panel trend-panel" aria-labelledby="trend-heading">
              <div className="dashboard-panel-header">
                <div><h2 id="trend-heading">Revenue trend</h2><p>Actual sales and the recommended-price scenario</p></div>
                <span className="panel-caption"><span /> Monthly</span>
              </div>
              <RevenueTrend key={overview.start_date + overview.end_date} months={overview.monthly} />
            </section>

            <RegionalSales regions={overview.regions} />

            <section className="dashboard-panel buildup-panel" aria-labelledby="buildup-heading">
              <div className="dashboard-panel-header">
                <div><h2 id="buildup-heading">Revenue build-up</h2><p>Price impact at the same sales volume</p></div>
                <Link to="/simulation" className="metric-link" aria-label="Open revenue simulation"><ArrowUpRight size={15} /></Link>
              </div>
              <RevenueBuildUp totals={totals} />
            </section>

            <ForecastPerformance comparison={comparison} pending={comparisonPending} />
          </div>
        </div>
      ) : <div className="dashboard-panel dashboard-message" role="status">Loading sales data…</div>}

      {(products.length > 0 || alerts.length > 0) && (
        <details className="dashboard-panel catalog-panel">
          <summary><span><Layers3 size={16} /> Catalog and alerts</span><ChevronDown size={16} /></summary>
          {alerts.length > 0 && <div className="catalog-alerts">
            <h2>Sample pricing alerts</h2>
            {alerts.map((alert) => <p key={alert.type}>{alert.message}</p>)}
          </div>}
          {products.length > 0 && (
            <div className="catalog-table">
              <table>
                <thead><tr><th>SKU</th><th>Product</th><th>Category</th><th>Current price</th><th>Actions</th></tr></thead>
                <tbody>{products.map((item) => (
                  <tr key={item.product_id}>
                    <td>{item.product_id}</td><td>{item.name}</td><td>{item.category}</td><td>{price.format(item.current_price)}</td>
                    <td><Link to={`/pricing?product=${encodeURIComponent(item.product_id)}`}>Optimize</Link>
                      <Link to={`/forecast?product=${encodeURIComponent(item.product_id)}`}>Forecast</Link></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </details>
      )}

      <footer className="dashboard-footer"><Database size={13} /> Project sample sales data <span>·</span> USD</footer>
    </div>
  );
}
