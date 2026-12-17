import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight, ArrowUpRight, CalendarDays, ChevronDown, Layers3,
} from 'lucide-react';
import revenueArt from '../assets/revenue.webp';
import unitsArt from '../assets/units.webp';
import priceArt from '../assets/price.webp';
import impactArt from '../assets/impact.webp';
import { Picker, ProductPicker } from '../components/Picker';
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
        {change !== 0 && <span className="sr-only">{change < 0 ? 'Down ' : 'Up '}</span>}
        {change !== 0 && <Arrow size={13} strokeWidth={2.4} aria-hidden />}
        {percent.format(Math.abs(change))}
      </span>
      <span>vs. prior period</span>
    </>
  );
}

interface MetricProps {
  label: string;
  artwork: string;
  value: string;
  detail: ReactNode;
  to: string;
}

function MetricCard({ label, artwork, value, detail, to }: MetricProps) {
  return (
    <section className="dashboard-panel dashboard-metric" aria-label={label}>
      <h2>
        <Link to={to}>{label}<ArrowUpRight size={14} aria-hidden /></Link>
      </h2>
      <strong>{value}</strong>
      <div className="metric-detail">{detail}</div>
      <img className="metric-art" src={artwork} alt="" />
    </section>
  );
}

function ForecastPerformance({ comparison, pending, to }: { comparison: ForecastCompareResponse | null; pending: boolean; to: string }) {
  const [metric, setMetric] = useState<'mae' | 'wape'>('wape');
  const models = Object.entries(MODEL_NAMES).map(([id, label]) => ({
    label,
    error: comparison?.models?.[id]?.[metric],
  })).sort((a, b) => (a.error ?? Infinity) - (b.error ?? Infinity));
  const maximum = Math.max(metric === 'wape' ? 1 : 0, ...models.map(({ error }) => error ?? 0));
  const format = (value: number) => metric === 'wape' ? percent.format(value) : value.toFixed(2);

  return (
    <section className="dashboard-panel forecast-panel" aria-labelledby="performance-heading">
      <div className="dashboard-panel-header">
        <h2 id="performance-heading"><Link to={to}>Forecast performance <ArrowUpRight size={16} /></Link></h2>
        <Picker label="Forecast error metric" className="compact-picker" value={metric} onChange={setMetric}
          options={[
            { value: 'wape', label: 'WAPE', detail: 'Weighted percentage error' },
            { value: 'mae', label: 'MAE', detail: 'Mean absolute error' },
          ]} />
      </div>
      {models.some(({ error }) => error != null) ? (
        <>
          <p className="panel-note">Last {comparison?.rows_evaluated} catalog observations · Lower is better</p>
          <div className="model-bars" aria-label={metric === 'wape' ? 'Weighted absolute percentage error' : 'Mean absolute error'}>
            {models.map(({ label, error }) => (
              <div className="model-score" key={label}>
                <span>{label}</span>
                <div className="model-track">
                  <span style={{ width: `${maximum ? (error ?? 0) / maximum * 100 : 0}%` }} />
                </div>
                <strong>{error == null ? '—' : format(error)}</strong>
              </div>
            ))}
          </div>
        </>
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

  const productRoute = (route: string) => product ? `${route}?product=${encodeURIComponent(product)}` : route;
  const totals = overview?.totals;
  const previous = overview?.previous;
  const opportunity = totals ? totals.recommended_revenue - totals.revenue : 0;
  const period = overview && `${dateLabel.format(dateFromISO(overview.start_date))} – ${dateLabel.format(dateFromISO(overview.end_date))}`;

  return (
    <div className="executive-dashboard">
      <div className="overview-heading">
        <div>
          <h1>Pricing overview</h1>
          <p>
            {period ?? 'Sales and pricing performance'}
            {dates && !showCustom && <button type="button" className="edit-dates" onClick={() => setShowCustom(true)}>Edit dates</button>}
          </p>
        </div>
        <div className="dashboard-filters">
          <ProductPicker value={product} onChange={setProduct} products={products} includeAll />
          <Picker
            label="Sales period"
            icon={<CalendarDays size={16} aria-hidden />}
            value={showCustom || dates ? 'custom' : String(months)}
            options={[
              { value: '3', label: 'Last 3 months' },
              { value: '6', label: 'Last 6 months' },
              { value: '12', label: 'Last 12 months' },
              { value: 'custom', label: 'Custom range' },
            ]}
            onChange={(period) => {
              setRangeError('');
              setShowCustom(period === 'custom');
              if (period !== 'custom') {
                setDates(undefined);
                setMonths(Number(period));
              }
            }}
          />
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
            <MetricCard label="Sales revenue" artwork={revenueArt}
              value={compactMoney.format(totals.revenue)} to="/simulation"
              detail={<Change current={totals.revenue} previous={previous?.revenue} />} />
            <MetricCard label="Units sold" artwork={unitsArt}
              value={number.format(totals.units)} to={productRoute('/forecast')}
              detail={<Change current={totals.units} previous={previous?.units} />} />
            <MetricCard label="Avg. selling price" artwork={priceArt}
              value={totals.units ? price.format(totals.average_price) : '—'} to={productRoute('/pricing')}
              detail={totals.units ? <Change current={totals.average_price} previous={previous?.average_price} /> : 'No sales'} />
            <MetricCard label="Price impact" artwork={impactArt}
              value={compactMoney.format(opportunity)} to={productRoute('/pricing')}
              detail={<>
                {totals.revenue > 0 && <span className={`metric-change ${opportunity < 0 ? 'decline' : ''}`}>{signedPercent.format(opportunity / totals.revenue)}</span>}
                <span>at fixed volume</span>
              </>} />
          </div>

          <div className="dashboard-grid">
            <RevenueTrend overview={overview} />
            <RegionalSales regions={overview.regions} />

            <section className="dashboard-panel buildup-panel" aria-labelledby="buildup-heading">
              <div className="dashboard-panel-header">
                <h2 id="buildup-heading"><Link to="/simulation">Revenue build-up <ArrowUpRight size={16} /></Link></h2>
              </div>
              <p className="panel-note">Price impact at the same sales volume</p>
              <RevenueBuildUp totals={totals} />
            </section>

            <ForecastPerformance comparison={comparison} pending={comparisonPending} to={productRoute('/forecast')} />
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

      <footer className="dashboard-footer">Sample sales data · USD</footer>
    </div>
  );
}
