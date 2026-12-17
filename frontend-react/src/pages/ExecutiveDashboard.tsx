import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Tag,
} from 'lucide-react';
import { api } from '../api/client';
import { ApiUnreachablePanel } from '../components/ApiUnreachablePanel';
import { formatTimestamp, useConnection } from '../context/ConnectionContext';
import type {
  DashboardAlert,
  DashboardSummaryResponse,
  ForecastComparePredictionRow,
  ForecastCompareResponse,
  ProductItem,
} from '../types/api';

function formatCurrency(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatAxisDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]}`;
}

export function ExecutiveDashboard() {
  const { setIsConnected, markUpdated, lastUpdated, refreshTick } =
    useConnection();

  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [alerts, setAlerts] = useState<DashboardAlert[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [compare, setCompare] = useState<ForecastCompareResponse | null>(null);

  const [startDate, setStartDate] = useState<string>('2024-01-01');
  const [endDate, setEndDate] = useState<string>('2026-12-31');
  const [selectedProductId, setSelectedProductId] = useState<string>('ALL');
  const [bottomView, setBottomView] = useState<'timeseries' | 'table'>(
    'timeseries'
  );
  const [granularity, setGranularity] = useState<'Daily' | 'Weekly'>('Daily');

  const [loading, setLoading] = useState<boolean>(true);
  const [unreachable, setUnreachable] = useState<boolean>(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [summaryRes, alertsRes, productsRes, compareRes] =
        await Promise.all([
          api.getDashboardSummary(),
          api.getDashboardAlerts(),
          api.getProducts(),
          api.compareForecasts(15),
        ]);
      setSummary(summaryRes);
      setAlerts(alertsRes.alerts ?? summaryRes.alerts ?? []);
      setProducts(productsRes.products ?? []);
      setCompare(compareRes);

      const preds = compareRes.predictions ?? [];
      if (preds.length > 0) {
        setStartDate(preds[0].sale_date);
        setEndDate(preds[preds.length - 1].sale_date);
      }

      setUnreachable(false);
      setIsConnected(true);
      markUpdated();
    } catch {
      setUnreachable(true);
      setIsConnected(false);
    } finally {
      setLoading(false);
    }
  }, [markUpdated, setIsConnected]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshTick]);

  const rows = useMemo<ForecastComparePredictionRow[]>(() => {
    const all = compare?.predictions ?? [];
    return all.filter((r) => {
      const inProduct =
        selectedProductId === 'ALL' || r.product_id === selectedProductId;
      const inStart = !startDate || r.sale_date >= startDate;
      const inEnd = !endDate || r.sale_date <= endDate;
      return inProduct && inStart && inEnd;
    });
  }, [compare, endDate, selectedProductId, startDate]);

  const displayRows = rows.length > 0 ? rows : (compare?.predictions ?? []).slice(-12);

  if (unreachable) {
    return <ApiUnreachablePanel onRetry={loadDashboard} retrying={loading} />;
  }

  const predictedDemand = summary?.predicted_demand ?? 140;
  const recommendedPrice = summary?.recommended_price ?? 118;
  const projectedRevenue = predictedDemand * recommendedPrice;

  return (
    <div className="space-y-6">
      {/* Top Date & Product Filter Row matching Reference */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          {/* Floating Label Start Date */}
          <div className="relative">
            <label
              htmlFor="dash-start-date"
              className="absolute -top-2 left-3 px-1 bg-page text-[11px] font-medium text-ink-2"
            >
              Start Date
            </label>
            <input
              id="dash-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-11 w-[176px] px-3.5 rounded-lg bg-panel border border-input-border text-[13px] font-medium text-ink tabular-nums shadow-card"
            />
          </div>

          <span className="text-ink-3 select-none">—</span>

          {/* Floating Label End Date */}
          <div className="relative">
            <label
              htmlFor="dash-end-date"
              className="absolute -top-2 left-3 px-1 bg-page text-[11px] font-medium text-ink-2"
            >
              End Date
            </label>
            <input
              id="dash-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-11 w-[176px] px-3.5 rounded-lg bg-panel border border-input-border text-[13px] font-medium text-ink tabular-nums shadow-card"
            />
          </div>
        </div>

        {/* Product Scope Selector */}
        <div className="relative">
          <label
            htmlFor="dash-product-scope"
            className="absolute -top-2 left-3 px-1 bg-page text-[11px] font-medium text-ink-2"
          >
            Product Scope
          </label>
          <select
            id="dash-product-scope"
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
            className="h-11 px-3.5 rounded-lg bg-panel border border-input-border text-[13px] font-medium text-ink shadow-card"
          >
            <option value="ALL">All Products ({products.length})</option>
            {products.map((p) => (
              <option key={p.product_id} value={p.product_id}>
                {p.product_id} - {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Middle Row: Two Equal Chart Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card 1: Forecast Data (Capsule Bar Chart) */}
        <section className="bg-panel border border-border rounded-xl p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[16px] font-semibold text-ink">Forecast Data</h2>
            <Link
              to="/forecast"
              title="Open Demand Forecasting"
              className="text-ink-3 hover:text-ink transition-colors"
            >
              <MoreHorizontal className="w-5 h-5" />
            </Link>
          </div>

          <PairedCapsuleBarChart rows={displayRows} />

          <div className="mt-3 flex items-center justify-end gap-2 text-[11px] text-ink-2 tabular-nums">
            <span className="w-2 h-2 rounded-full bg-chart-blue" />
            <span>Actual</span>
            <span className="w-2 h-2 rounded-full bg-bar-muted ml-2" />
            <span>XGBoost · {formatTimestamp(lastUpdated)}</span>
          </div>
        </section>

        {/* Card 2: Forecast Projection (Smooth Spline Area Chart + Dark Pill) */}
        <section className="bg-panel border border-border rounded-xl p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[16px] font-semibold text-ink">
              Forecast Projection
            </h2>
            <Link
              to="/explainability"
              title="Open Explainability"
              className="text-ink-3 hover:text-ink transition-colors"
            >
              <MoreHorizontal className="w-5 h-5" />
            </Link>
          </div>

          <SmoothProjectionSplineChart rows={displayRows} />

          <div className="mt-3 flex items-center justify-end gap-2 text-[11px] text-ink-2 tabular-nums">
            <ChevronLeft className="w-3.5 h-3.5 text-ink-3" />
            <span>
              1/1 · MAE{' '}
              {compare?.models?.xgboost
                ? compare.models.xgboost.mae.toFixed(2)
                : '2.50'}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-ink-3" />
          </div>
        </section>
      </div>

      {/* Bottom Full-Width Card: Forecasts of Sales */}
      <section className="bg-panel border border-border rounded-xl p-6 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">
              Forecasts of Sales
            </h2>
            <p className="text-[12px] text-ink-2 mt-0.5 tabular-nums">
              from {startDate} to {endDate}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-4 text-[12px] font-medium">
              <button
                type="button"
                onClick={() => setBottomView('timeseries')}
                className={`transition-colors ${
                  bottomView === 'timeseries'
                    ? 'text-accent font-semibold'
                    : 'text-ink-2 hover:text-ink'
                }`}
              >
                Time Series View
              </button>
              <button
                type="button"
                onClick={() => setBottomView('table')}
                className={`transition-colors ${
                  bottomView === 'table'
                    ? 'text-accent font-semibold'
                    : 'text-ink-2 hover:text-ink'
                }`}
              >
                Catalog & Alerts ({alerts.length})
              </button>
            </div>

            <select
              aria-label="Granularity"
              value={granularity}
              onChange={(e) =>
                setGranularity(e.target.value as 'Daily' | 'Weekly')
              }
              className="h-8 px-3 rounded-lg bg-panel border border-input-border text-[12px] font-medium text-ink"
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
            </select>

            <Link
              to="/pricing"
              title="Open Pricing Optimization"
              className="text-ink-3 hover:text-ink"
            >
              <MoreHorizontal className="w-5 h-5" />
            </Link>
          </div>
        </div>

        {bottomView === 'timeseries' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Left Highlighted KPI Box - Exact Carbon Copy */}
            <div className="lg:col-span-4 border border-border rounded-xl p-8 flex flex-col items-center justify-center text-center bg-panel min-h-[210px]">
              <div className="text-ink-3 mb-3">
                <Tag className="w-8 h-8" strokeWidth={1.35} />
              </div>
              <div className="text-[32px] leading-[38px] font-bold tracking-[-0.02em] text-[#5346E0] tabular-nums">
                {loading ? '—' : projectedRevenue.toFixed(2)}
              </div>
              <div className="mt-1.5 text-[14px] font-medium text-ink">
                Total Sales
              </div>
            </div>

            {/* Right Blue Actuals -> Green Dashed Forecast Area Chart */}
            <div className="lg:col-span-8">
              <SalesForecastAreaChart
                rows={displayRows}
                predictedDemand={predictedDemand}
                recommendedPrice={recommendedPrice}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Alerts Summary */}
            <div className="border border-border rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="h-9 bg-panel-elevated border-b border-border">
                    <th className="px-4 caption-tracking text-ink-3">
                      Severity
                    </th>
                    <th className="px-4 caption-tracking text-ink-3">Alert</th>
                    <th className="px-4 caption-tracking text-ink-3 text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {alerts.map((a, idx) => (
                    <tr key={idx} className="h-11">
                      <td className="px-4 capitalize font-medium text-ink">
                        {a.severity}
                      </td>
                      <td className="px-4 text-ink-2">{a.message}</td>
                      <td className="px-4 text-right">
                        <Link
                          to="/pricing"
                          className="inline-flex items-center gap-1 text-accent font-medium hover:underline"
                        >
                          <span>Optimize</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Product Catalog Quick Table */}
            <div className="border border-border rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="h-9 bg-panel-elevated border-b border-border">
                    <th className="px-4 caption-tracking text-ink-3">SKU</th>
                    <th className="px-4 caption-tracking text-ink-3">Product</th>
                    <th className="px-4 caption-tracking text-ink-3">
                      Category
                    </th>
                    <th className="px-4 caption-tracking text-ink-3 text-right">
                      Current Price
                    </th>
                    <th className="px-4 caption-tracking text-ink-3 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {products.map((p) => (
                    <tr key={p.product_id} className="h-10">
                      <td className="px-4 font-mono text-[12px] text-ink-2">
                        {p.product_id}
                      </td>
                      <td className="px-4 font-medium text-ink">{p.name}</td>
                      <td className="px-4 text-ink-2">{p.category}</td>
                      <td className="px-4 text-right tabular-nums font-medium text-ink">
                        {formatCurrency(p.current_price)}
                      </td>
                      <td className="px-4 text-right space-x-3">
                        <Link
                          to={`/pricing?product=${encodeURIComponent(
                            p.product_id
                          )}`}
                          className="text-accent font-medium hover:underline text-[12px]"
                        >
                          Optimize
                        </Link>
                        <Link
                          to={`/forecast?product=${encodeURIComponent(
                            p.product_id
                          )}`}
                          className="text-ink-2 hover:text-ink hover:underline text-[12px]"
                        >
                          Forecast
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/* 1. Paired Capsule Bar Chart (Actual vs XGBoost) */
function PairedCapsuleBarChart({
  rows,
}: {
  rows: ForecastComparePredictionRow[];
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const items = rows.slice(-12);

  const w = 520;
  const h = 210;
  const padL = 36;
  const padR = 12;
  const padT = 14;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxVal = Math.max(
    15,
    ...items.map((r) => Math.max(r.actual, r.predictions.xgboost ?? 0))
  );
  const yMax = Math.ceil(maxVal / 5) * 5;
  const yTicks = [0, Math.round(yMax / 3), Math.round((2 * yMax) / 3), yMax];

  const groupW = items.length > 0 ? plotW / items.length : plotW;
  const barW = Math.min(7, Math.max(4, groupW * 0.22));

  const hovered = hoverIdx !== null ? items[hoverIdx] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {yTicks.map((t) => {
          const y = padT + plotH - (t / yMax) * plotH;
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                className="stroke-gridline"
                strokeWidth={1}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-ink-3"
                fontSize="10"
              >
                {t}
              </text>
            </g>
          );
        })}

        {items.map((row, idx) => {
          const cx = padL + idx * groupW + groupW / 2;
          const actualH = Math.max(4, (row.actual / yMax) * plotH);
          const pred = row.predictions.xgboost ?? 0;
          const predH = Math.max(4, (pred / yMax) * plotH);

          return (
            <g
              key={`${row.sale_date}-${idx}`}
              onMouseEnter={() => setHoverIdx(idx)}
              className="cursor-pointer"
            >
              <rect
                x={cx - barW - 1.5}
                y={padT + plotH - actualH}
                width={barW}
                height={actualH}
                rx={barW / 2}
                className="fill-chart-blue"
                opacity={hoverIdx === null || hoverIdx === idx ? 1 : 0.45}
              />
              <rect
                x={cx + 1.5}
                y={padT + plotH - predH}
                width={barW}
                height={predH}
                rx={barW / 2}
                className="fill-bar-muted"
                opacity={hoverIdx === null || hoverIdx === idx ? 1 : 0.45}
              />
              {idx % 2 === 0 && (
                <text
                  x={cx}
                  y={h - 12}
                  textAnchor="middle"
                  className="fill-ink-3"
                  fontSize="10"
                >
                  {formatAxisDate(row.sale_date)}
                </text>
              )}
            </g>
          );
        })}
        {/* Y-axis rotated label */}
        <text
          transform={`translate(10, ${padT + plotH / 2}) rotate(-90)`}
          textAnchor="middle"
          className="fill-ink-2"
          fontSize="10"
        >
          Forecast Units
        </text>
        {/* X-axis bottom label */}
        <text
          x={padL + plotW / 2}
          y={h - 1}
          textAnchor="middle"
          className="fill-ink-2"
          fontSize="10"
        >
          Forecasted Date
        </text>
      </svg>

      {hovered && (
        <div className="pointer-events-none absolute top-1 right-2 bg-[#1E1B4B] text-white text-[11px] rounded-md px-2.5 py-1.5 shadow-popover tabular-nums">
          <div className="font-medium">{formatAxisDate(hovered.sale_date)}</div>
          <div className="text-white/80">
            Actual: {hovered.actual} · Pred:{' '}
            {(hovered.predictions.xgboost ?? 0).toFixed(1)}
          </div>
        </div>
      )}
    </div>
  );
}

/* 2. Smooth Spline Area Chart with Dark Floating Pill */
function SmoothProjectionSplineChart({
  rows,
}: {
  rows: ForecastComparePredictionRow[];
}) {
  const items = rows.slice(-12);
  const [activeIdx, setActiveIdx] = useState<number>(
    Math.max(0, Math.floor(items.length * 0.65))
  );

  const w = 520;
  const h = 210;
  const padL = 36;
  const padR = 14;
  const padT = 26;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxVal = Math.max(
    15,
    ...items.map((r) => Math.max(r.actual, r.predictions.xgboost ?? 0))
  );
  const yMax = Math.ceil(maxVal / 5) * 5;
  const yTicks = [0, Math.round(yMax / 3), Math.round((2 * yMax) / 3), yMax];

  const coords = items.map((r, idx) => {
    const x =
      padL + (items.length > 1 ? (idx / (items.length - 1)) * plotW : plotW / 2);
    const yActual = padT + plotH - (r.actual / yMax) * plotH;
    const yPred =
      padT + plotH - ((r.predictions.xgboost ?? 0) / yMax) * plotH;
    return { x, yActual, yPred, row: r };
  });

  const buildSmoothPath = (pts: { x: number; y: number }[]) => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = (p0.x + p1.x) / 2;
      d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    return d;
  };

  const predPts = coords.map((c) => ({ x: c.x, y: c.yPred }));
  const actualPts = coords.map((c) => ({ x: c.x, y: c.yActual }));

  const predLine = buildSmoothPath(predPts);
  const actualLine = buildSmoothPath(actualPts);
  const predArea =
    predPts.length > 1
      ? `${predLine} L ${predPts[predPts.length - 1].x} ${
          padT + plotH
        } L ${predPts[0].x} ${padT + plotH} Z`
      : '';

  const safeIdx = Math.min(activeIdx, Math.max(0, coords.length - 1));
  const active = coords[safeIdx];

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-auto overflow-visible select-none"
    >
      <defs>
        <linearGradient id="projAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4A7FD8" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#4A7FD8" stopOpacity="0.01" />
        </linearGradient>
      </defs>

      {yTicks.map((t) => {
        const y = padT + plotH - (t / yMax) * plotH;
        return (
          <g key={t}>
            <line
              x1={padL}
              y1={y}
              x2={w - padR}
              y2={y}
              className="stroke-gridline"
              strokeWidth={1}
            />
            <text
              x={padL - 8}
              y={y + 3.5}
              textAnchor="end"
              className="fill-ink-3"
              fontSize="10"
            >
              {t}
            </text>
          </g>
        );
      })}

      {predArea && <path d={predArea} fill="url(#projAreaGrad)" />}
      {actualLine && (
        <path
          d={actualLine}
          fill="none"
          className="stroke-bar-muted"
          strokeWidth={1.5}
        />
      )}
      {predLine && (
        <path
          d={predLine}
          fill="none"
          className="stroke-chart-blue"
          strokeWidth={2}
        />
      )}

      {coords.map((c, idx) => (
        <g
          key={idx}
          className="cursor-pointer"
          onMouseEnter={() => setActiveIdx(idx)}
        >
          <circle
            cx={c.x}
            cy={c.yPred}
            r={idx === safeIdx ? 4.5 : 2.5}
            className={
              idx === safeIdx
                ? 'fill-panel stroke-chart-blue stroke-2'
                : 'fill-chart-blue'
            }
          />
          {idx % 2 === 0 && (
            <text
              x={c.x}
              y={h - 12}
              textAnchor="middle"
              className="fill-ink-3"
              fontSize="10"
            >
              {formatAxisDate(c.row.sale_date)}
            </text>
          )}
        </g>
      ))}

      {/* Dark Indigo Floating Pill matching Reference */}
      {active && (
        <g transform={`translate(${active.x}, ${Math.max(18, active.yPred - 22)})`}>
          <rect
            x={-26}
            y={-12}
            width={52}
            height={22}
            rx={6}
            fill="#1E1B4B"
          />
          <text
            x={0}
            y={3}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="11"
            fontWeight={600}
            className="tabular-nums"
          >
            {(active.row.predictions.xgboost ?? 0).toFixed(2)}
          </text>
        </g>
      )}
    </svg>
  );
}

/* 3. Bottom Sales + Green Dashed Forecast Area Chart */
function SalesForecastAreaChart({
  rows,
  predictedDemand,
  recommendedPrice,
}: {
  rows: ForecastComparePredictionRow[];
  predictedDemand: number;
  recommendedPrice: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const items = rows.slice(-12);

  const w = 740;
  const h = 230;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const actualRevs = items.map((r) => r.actual * recommendedPrice);
  const futureCount = 4;
  const futureRevs = Array.from({ length: futureCount }, (_, i) => {
    const wave = i % 2 === 0 ? 1.08 : 0.94;
    return (predictedDemand / 7) * recommendedPrice * wave;
  });

  const allRevs = [...actualRevs, ...futureRevs, 500];
  const yMax = Math.ceil(Math.max(...allRevs) / 500) * 500;
  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax];

  const totalPts = Math.max(2, actualRevs.length + futureCount);
  const xFor = (idx: number) => padL + (idx / (totalPts - 1)) * plotW;
  const yFor = (val: number) =>
    padT + plotH - Math.min(1, Math.max(0, val / yMax)) * plotH;

  const actualCoords = actualRevs.map((val, i) => ({
    x: xFor(i),
    y: yFor(val),
    val,
    label: items[i] ? formatAxisDate(items[i].sale_date) : `D${i + 1}`,
    isForecast: false,
  }));

  const transition = actualCoords[actualCoords.length - 1] ?? {
    x: xFor(0),
    y: yFor(0),
    val: 0,
    label: 'Today',
    isForecast: false,
  };

  const futureCoords = futureRevs.map((val, i) => ({
    x: xFor(actualCoords.length + i),
    y: yFor(val),
    val,
    label: `+${i + 1}d`,
    isForecast: true,
  }));

  const actualPolyline = actualCoords.map((p) => `${p.x},${p.y}`).join(' ');
  const actualArea =
    actualCoords.length > 0
      ? `M ${actualCoords[0].x},${padT + plotH} ${actualCoords
          .map((p) => `L ${p.x},${p.y}`)
          .join(' ')} L ${transition.x},${padT + plotH} Z`
      : '';

  const forecastChain = [transition, ...futureCoords];
  const forecastPolyline = forecastChain.map((p) => `${p.x},${p.y}`).join(' ');
  const forecastArea = `M ${transition.x},${padT + plotH} ${forecastChain
    .map((p) => `L ${p.x},${p.y}`)
    .join(' ')} L ${futureCoords[futureCoords.length - 1].x},${
    padT + plotH
  } Z`;

  const allNodes = [...actualCoords, ...futureCoords];
  const hovered = hoverIdx !== null ? allNodes[hoverIdx] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="salesActualGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4A7FD8" stopOpacity="0.20" />
            <stop offset="100%" stopColor="#4A7FD8" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="salesForecastGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2EBD85" stopOpacity="0.20" />
            <stop offset="100%" stopColor="#2EBD85" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((t) => {
          const y = yFor(t);
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                className="stroke-gridline"
                strokeWidth={1}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-ink-3"
                fontSize="10"
              >
                ${t >= 1000 ? `${(t / 1000).toFixed(1)}k` : Math.round(t)}
              </text>
            </g>
          );
        })}

        {actualArea && <path d={actualArea} fill="url(#salesActualGrad)" />}
        <path d={forecastArea} fill="url(#salesForecastGrad)" />

        {/* Transition vertical rule */}
        <line
          x1={transition.x}
          y1={padT}
          x2={transition.x}
          y2={padT + plotH}
          className="stroke-border"
          strokeWidth={1.5}
        />

        {actualCoords.length > 1 && (
          <polyline
            fill="none"
            className="stroke-chart-blue"
            strokeWidth={2}
            points={actualPolyline}
          />
        )}

        <polyline
          fill="none"
          className="stroke-chart-green"
          strokeWidth={2}
          strokeDasharray="5 4"
          points={forecastPolyline}
        />

        {/* Glowing transition dot */}
        <circle
          cx={transition.x}
          cy={transition.y}
          r={7}
          className="fill-chart-blue/25"
        />
        <circle
          cx={transition.x}
          cy={transition.y}
          r={4}
          className="fill-panel stroke-chart-blue stroke-2"
        />

        {/* Hover targets */}
        {allNodes.map((n, idx) => (
          <g key={idx}>
            {hoverIdx === idx && (
              <circle
                cx={n.x}
                cy={n.y}
                r={4.5}
                className={n.isForecast ? 'fill-chart-green' : 'fill-chart-blue'}
              />
            )}
            <rect
              x={n.x - plotW / (totalPts * 2)}
              y={padT}
              width={plotW / totalPts}
              height={plotH}
              fill="transparent"
              className="cursor-crosshair"
              onMouseEnter={() => setHoverIdx(idx)}
            />
            {idx % 2 === 0 && (
              <text
                x={n.x}
                y={h - 8}
                textAnchor="middle"
                className="fill-ink-3"
                fontSize="10"
              >
                {n.label}
              </text>
            )}
          </g>
        ))}
        {/* Y-axis rotated label */}
        <text
          transform={`translate(10, ${padT + plotH / 2}) rotate(-90)`}
          textAnchor="middle"
          className="fill-ink-2"
          fontSize="10"
        >
          Forecast Units
        </text>
        {/* X-axis bottom label */}
        <text
          x={padL + plotW / 2}
          y={h - 1}
          textAnchor="middle"
          className="fill-ink-2"
          fontSize="10"
        >
          Forecasted Date
        </text>
      </svg>

      {hovered && (
        <div className="pointer-events-none absolute top-2 right-2 bg-[#1E1B4B] text-white text-[11px] rounded-md px-3 py-1.5 shadow-popover tabular-nums">
          <div className="font-medium">
            {hovered.label} · {hovered.isForecast ? 'Forecast' : 'Actual'}
          </div>
          <div className="text-white/90 font-semibold">
            {formatCurrency(hovered.val)}
          </div>
        </div>
      )}
    </div>
  );
}
