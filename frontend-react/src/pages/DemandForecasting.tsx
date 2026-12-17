import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { api, ApiUnreachableError } from '../api/client';
import { ApiUnreachablePanel } from '../components/ApiUnreachablePanel';
import { useConnection } from '../context/ConnectionContext';
import type {
  ForecastCompareResponse,
  ForecastModelType,
  ForecastResponse,
  ProductItem,
} from '../types/api';

const MODEL_OPTIONS: { id: ForecastModelType; label: string }[] = [
  { id: 'xgboost', label: 'XGBoost' },
  { id: 'deep', label: 'Deep Learning (MLP)' },
  { id: 'ensemble', label: 'Ensemble (50/50)' },
];

const FEATURE_ORDER = [
  'previous_sales',
  'lag_7_sales',
  'day_of_week',
  'month',
  'is_holiday',
  'price_trend',
  'recommended_price_trend',
  'day_of_week_sin',
  'day_of_week_cos',
  'month_sin',
  'month_cos',
  'week_of_year_sin',
  'week_of_year_cos',
];

function formatMoney(value: number | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatShortDate(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function formatAxisDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${d.getDate()} ${months[d.getMonth()]}`;
}

export function DemandForecasting() {
  const { setIsConnected, markUpdated, refreshTick } = useConnection();
  const [searchParams] = useSearchParams();
  const queryProduct = searchParams.get('product') || '';

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>(queryProduct);
  const [selectedModel, setSelectedModel] = useState<ForecastModelType>('xgboost');
  const [horizonDays, setHorizonDays] = useState<number>(7);
  const [historyWindow, setHistoryWindow] = useState<7 | 14 | 30>(14);

  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [compare, setCompare] = useState<ForecastCompareResponse | null>(null);
  const [showAllFeatures, setShowAllFeatures] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [unreachable, setUnreachable] = useState<boolean>(false);

  const loadForecastData = useCallback(
    async (
      productIdToFetch?: string,
      days = horizonDays,
      model: ForecastModelType = selectedModel
    ) => {
      setLoading(true);
      try {
        let prodList = products;
        if (prodList.length === 0) {
          const prodRes = await api.getProducts();
          prodList = prodRes.products ?? [];
          setProducts(prodList);
        }

        const targetId =
          productIdToFetch ||
          queryProduct ||
          selectedProductId ||
          prodList[0]?.product_id;
        if (!targetId) {
          setLoading(false);
          return;
        }
        if (selectedProductId !== targetId) {
          setSelectedProductId(targetId);
        }

        const [fcRes, cmpRes] = await Promise.all([
          api.getForecast(targetId, days, model),
          api.compareForecasts(30),
        ]);

        setForecast(fcRes);
        setCompare(cmpRes);
        setUnreachable(false);
        setIsConnected(true);
        markUpdated();
      } catch (err) {
        if (err instanceof ApiUnreachableError) {
          setUnreachable(true);
          setIsConnected(false);
        }
      } finally {
        setLoading(false);
      }
    },
    [
      horizonDays,
      markUpdated,
      products,
      queryProduct,
      selectedModel,
      selectedProductId,
      setIsConnected,
    ]
  );

  useEffect(() => {
    loadForecastData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick, queryProduct]);

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId) return;
    loadForecastData(selectedProductId, horizonDays, selectedModel);
  };

  const unavailableMap = compare?.unavailable_models ?? {
    deep: 'Checkpoint not trained',
    ensemble: 'Requires XGBoost and Deep Learning checkpoints',
  };

  const selectedProduct = products.find(
    (p) => p.product_id === selectedProductId
  );
  const activeModelLabel =
    MODEL_OPTIONS.find((m) => m.id === selectedModel)?.label ?? 'XGBoost';

  const actualRows = (compare?.predictions ?? []).slice(-historyWindow);
  const actualValues = actualRows.map((r) => r.actual);
  const predictedVal = forecast?.predicted_demand ?? 0;
  const allVals = [...actualValues, predictedVal, 10];
  const yMax = Math.max(40, Math.ceil(Math.max(...allVals) / 10) * 10);

  const featureEntries = FEATURE_ORDER.filter(
    (k) => forecast?.feature_values && k in forecast.feature_values
  ).map((k) => ({
    name: k,
    value: forecast!.feature_values![k],
  }));
  const visibleFeatures = showAllFeatures
    ? featureEntries
    : featureEntries.slice(0, 7);

  if (unreachable) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="text-[24px] leading-[32px] font-semibold text-ink tracking-[-0.02em]">
            Demand Forecasting
          </h1>
          <p className="mt-1 text-[14px] leading-[20px] text-ink-2">
            Forecast units sold for a product and compare forecasting models.
          </p>
        </header>
        <ApiUnreachablePanel
          onRetry={() => loadForecastData()}
          retrying={loading}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Subtitle */}
      <p className="text-[14px] leading-[20px] text-ink-2">
        Forecast units sold for a product and compare forecasting models.
      </p>

      {/* Controls Toolbar */}
      <form
        onSubmit={handleGenerate}
        className="bg-panel border border-border rounded-xl shadow-card p-6"
      >
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1.1fr_0.9fr_160px] gap-5 items-end">
          {/* Group 1: Forecasting model */}
          <div>
            <span className="block text-[13px] font-medium text-ink mb-1.5">
              Forecasting model
            </span>
            <div
              role="radiogroup"
              aria-label="Forecasting model"
              className="grid grid-cols-3 h-10 rounded border border-input-border overflow-hidden divide-x divide-input-border"
            >
              {MODEL_OPTIONS.map((m) => {
                const isDisabled = m.id in unavailableMap || loading;
                const isSelected = selectedModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={isDisabled}
                    title={
                      m.id in unavailableMap
                        ? unavailableMap[m.id]
                        : m.label
                    }
                    onClick={() => setSelectedModel(m.id)}
                    className={`px-2 text-[12px] font-medium truncate transition-colors ${
                      isSelected
                        ? loading
                          ? 'bg-accent/70 text-white'
                          : 'bg-accent text-white'
                        : m.id in unavailableMap
                        ? 'bg-page text-ink-3 cursor-not-allowed'
                        : 'bg-panel text-ink hover:bg-panel-elevated'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Group 2: Product */}
          <div>
            <label
              htmlFor="fc-product"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Product
            </label>
            <select
              id="fc-product"
              value={selectedProductId}
              disabled={loading || products.length === 0}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className={`w-full h-10 px-3 rounded border border-input-border text-[14px] ${
                loading ? 'bg-page text-ink-3' : 'bg-panel text-ink'
              }`}
            >
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.product_id} - {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Group 3: Forecast horizon */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="fc-horizon"
                className="text-[13px] font-medium text-ink"
              >
                Forecast horizon
              </label>
              <span className="text-[13px] font-medium text-ink tabular-nums">
                {horizonDays} {horizonDays === 1 ? 'day' : 'days'}
              </span>
            </div>
            <div className="h-10 flex flex-col justify-center">
              <input
                id="fc-horizon"
                type="range"
                min={1}
                max={30}
                value={horizonDays}
                disabled={loading}
                onChange={(e) => setHorizonDays(Number(e.target.value))}
                className="w-full accent-accent cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-ink-3 tabular-nums mt-0.5">
                <span>1</span>
                <span>30</span>
              </div>
            </div>
          </div>

          {/* Group 4: Generate button */}
          <div>
            <button
              type="submit"
              disabled={loading || !selectedProductId}
              className="w-full h-10 px-4 rounded bg-accent text-white text-[14px] font-medium inline-flex items-center justify-center gap-2 hover:bg-accent/90 disabled:bg-accent/70 transition-colors"
            >
              {loading && (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
              )}
              <span>{loading ? 'Generating...' : 'Generate forecast'}</span>
            </button>
          </div>
        </div>

        {(unavailableMap.deep || unavailableMap.ensemble) && (
          <p className="mt-2.5 text-[12px] leading-[16px] text-ink-2">
            {unavailableMap.deep ||
              'Deep Learning and Ensemble need a trained checkpoint. Not available right now.'}
          </p>
        )}
      </form>

      {loading && (
        <div
          aria-label="Forecast loading"
          className="w-full h-[3px] bg-gridline rounded-full overflow-hidden relative"
        >
          <div className="h-full w-60 bg-accent mx-auto animate-pulse" />
        </div>
      )}

      {/* Results */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 bg-panel border border-border rounded p-6 space-y-6">
            <div className="space-y-2">
              <div className="h-4 w-60 bg-skeleton rounded-sm" />
              <div className="h-3 w-40 bg-skeleton rounded-sm" />
            </div>

            <div className="grid grid-cols-4 gap-4 pt-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3 w-14 bg-skeleton rounded-sm" />
                  <div className="h-7 w-20 bg-skeleton rounded-sm" />
                </div>
              ))}
            </div>

            <div className="relative h-[300px] bg-skeleton rounded flex flex-col justify-between p-6">
              {[0, 1, 2, 3, 4].map((line) => (
                <div key={line} className="border-t border-border/60 w-full" />
              ))}
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-[14px] text-ink-2 bg-skeleton px-3 py-1 rounded">
                  Running {activeModelLabel} for{' '}
                  {selectedProduct?.name ?? 'selected product'}...
                </span>
              </div>
            </div>
          </section>

          <div className="lg:col-span-5 space-y-6">
            <section className="bg-panel border border-border rounded p-6">
              <h2 className="text-[16px] leading-[24px] font-semibold text-ink">
                Model comparison
              </h2>
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-4 gap-2 pb-2 border-b border-border caption-tracking text-ink-3">
                  <span>Model</span>
                  <span className="text-right">MAE</span>
                  <span className="text-right">WAPE</span>
                  <span className="text-right">Status</span>
                </div>
                {[0, 1, 2].map((r) => (
                  <div key={r} className="h-9 bg-skeleton rounded-sm" />
                ))}
              </div>
            </section>

            <section className="bg-panel border border-border rounded p-6">
              <h2 className="text-[16px] leading-[24px] font-semibold text-ink">
                Model inputs
              </h2>
              <div className="mt-4 space-y-2.5">
                {[0, 1, 2, 3, 4, 5, 6].map((r) => (
                  <div key={r} className="h-7 bg-skeleton rounded-sm" />
                ))}
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Forecast panel */}
          <section className="lg:col-span-7 bg-panel border border-border rounded p-6">
            <div>
              <h2 className="text-[16px] leading-[24px] font-semibold text-ink">
                {forecast?.product_name ?? selectedProduct?.name ?? '—'}
              </h2>
              <p className="mt-0.5 font-mono text-[12px] text-ink-2">
                {forecast?.product_id ?? selectedProductId} -{' '}
                {forecast?.category ?? selectedProduct?.category ?? '—'} -{' '}
                {activeModelLabel}
              </p>
            </div>

            <div className="mt-5 py-4 border-y border-border grid grid-cols-2 sm:grid-cols-4 gap-4 sm:divide-x divide-border">
              <div>
                <div className="text-[12px] text-ink-2">Predicted demand</div>
                <div className="mt-1 text-[28px] leading-[32px] font-semibold tracking-[-0.02em] text-accent tabular-nums">
                  {forecast?.predicted_demand ?? 0} units
                </div>
              </div>
              <div className="sm:pl-4">
                <div className="text-[12px] text-ink-2">Forecast date</div>
                <div className="mt-1 text-[16px] leading-[24px] font-semibold text-ink tabular-nums">
                  {formatShortDate(forecast?.forecast_date)}
                </div>
              </div>
              <div className="sm:pl-4">
                <div className="text-[12px] text-ink-2">Horizon</div>
                <div className="mt-1 text-[16px] leading-[24px] font-semibold text-ink tabular-nums">
                  {forecast?.days_ahead ?? horizonDays} days
                </div>
              </div>
              <div className="sm:pl-4">
                <div className="text-[12px] text-ink-2">Current price</div>
                <div className="mt-1 text-[16px] leading-[24px] font-semibold text-ink tabular-nums">
                  {formatMoney(
                    forecast?.current_price ?? selectedProduct?.current_price
                  )}
                </div>
              </div>
            </div>

            {/* Interactive Chart with 7D / 14D / 30D Window Switcher */}
            <div className="mt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[14px] leading-[20px] font-semibold text-ink">
                    Recent demand and forecast
                  </h3>
                  <span className="text-[12px] text-ink-2">
                    Hover any point for exact daily actuals and forecast details
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="History window"
                  className="inline-flex rounded border border-input-border overflow-hidden divide-x divide-input-border"
                >
                  {([7, 14, 30] as const).map((win) => (
                    <button
                      key={win}
                      type="button"
                      onClick={() => setHistoryWindow(win)}
                      className={`px-2.5 h-7 text-[11px] font-medium tabular-nums transition-colors ${
                        historyWindow === win
                          ? 'bg-accent text-white'
                          : 'bg-page text-ink-2 hover:text-ink'
                      }`}
                    >
                      {win}D
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4">
                <ForecastSvgChart
                  actualRows={actualRows}
                  predictedDemand={predictedVal}
                  forecastDate={forecast?.forecast_date ?? ''}
                  yMax={yMax}
                  modelLabel={activeModelLabel}
                />
              </div>
            </div>
          </section>

          {/* RIGHT: Two stacked panels */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-panel border border-border rounded overflow-hidden">
              <div className="px-6 pt-5 pb-3">
                <h2 className="text-[16px] leading-[24px] font-semibold text-ink">
                  Model comparison
                </h2>
              </div>

              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="h-9 border-y border-border">
                    <th className="pl-6 pr-2 caption-tracking text-ink-3">
                      Model
                    </th>
                    <th className="px-2 caption-tracking text-ink-3 text-right">
                      MAE
                    </th>
                    <th className="px-2 caption-tracking text-ink-3 text-right">
                      WAPE
                    </th>
                    <th className="pl-2 pr-6 caption-tracking text-ink-3 text-right">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {MODEL_OPTIONS.map((m) => {
                    const stats = compare?.models?.[m.id];
                    const isAvail = Boolean(stats);
                    return (
                      <tr
                        key={m.id}
                        className="h-[52px] hover:bg-panel-elevated/60 transition-colors"
                      >
                        <td className="pl-6 pr-2 font-medium text-ink">
                          {m.label}
                        </td>
                        <td className="px-2 text-right tabular-nums text-ink">
                          {stats ? stats.mae.toFixed(2) : '-'}
                        </td>
                        <td className="px-2 text-right tabular-nums text-ink">
                          {stats && stats.wape != null
                            ? `${(stats.wape * 100).toFixed(1)}%`
                            : '-'}
                        </td>
                        <td className="pl-2 pr-6 text-right">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-medium ${
                              isAvail
                                ? 'bg-positive/10 text-positive'
                                : 'bg-page text-ink-3 border border-border'
                            }`}
                          >
                            {isAvail ? 'Available' : 'Unavailable'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="px-6 py-3 border-t border-border text-[12px] text-ink-2">
                Evaluated on {compare?.rows_evaluated ?? 30} recent rows across
                all categories. Lower is better.
              </div>
            </section>

            <section className="bg-panel border border-border rounded overflow-hidden">
              <div className="px-6 pt-5 pb-3 flex items-center justify-between">
                <h2 className="text-[16px] leading-[24px] font-semibold text-ink">
                  Model inputs
                </h2>
                {featureEntries.length > 7 && (
                  <button
                    type="button"
                    onClick={() => setShowAllFeatures((v) => !v)}
                    className="text-[13px] font-medium text-accent hover:underline"
                  >
                    {showAllFeatures
                      ? 'Show top 7'
                      : `Show all ${featureEntries.length}`}
                  </button>
                )}
              </div>

              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="h-9 border-y border-border">
                    <th className="pl-6 pr-2 caption-tracking text-ink-3">
                      Feature
                    </th>
                    <th className="pl-2 pr-6 caption-tracking text-ink-3 text-right">
                      Value
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleFeatures.length === 0 ? (
                    <tr className="h-10">
                      <td colSpan={2} className="px-6 text-ink-2">
                        No feature values available.
                      </td>
                    </tr>
                  ) : (
                    visibleFeatures.map((f) => (
                      <tr
                        key={f.name}
                        className="h-9 hover:bg-panel-elevated/60 transition-colors"
                      >
                        <td className="pl-6 pr-2 font-mono text-[12px] text-ink">
                          {f.name}
                        </td>
                        <td className="pl-2 pr-6 text-right tabular-nums text-ink">
                          {Number.isInteger(f.value)
                            ? f.value
                            : f.value.toFixed(3)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

function ForecastSvgChart({
  actualRows,
  predictedDemand,
  forecastDate,
  yMax,
  modelLabel,
}: {
  actualRows: { sale_date: string; actual: number; product_id?: string }[];
  predictedDemand: number;
  forecastDate: string;
  yMax: number;
  modelLabel: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 536;
  const height = 280;
  const padLeft = 36;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yTicks = [
    0,
    Math.round(yMax * 0.25),
    Math.round(yMax * 0.5),
    Math.round(yMax * 0.75),
    yMax,
  ];

  const totalPoints = Math.max(actualRows.length + 1, 2);
  const xForIndex = (idx: number) =>
    padLeft + (idx / (totalPoints - 1)) * plotW;
  const yForVal = (val: number) =>
    padTop + plotH - Math.min(1, Math.max(0, val / yMax)) * plotH;

  const actualPoints = actualRows.map((row, idx) => ({
    x: xForIndex(idx),
    y: yForVal(row.actual),
    val: row.actual,
    label: formatAxisDate(row.sale_date),
    isForecast: false,
    productId: row.product_id,
  }));

  const lastActual = actualPoints[actualPoints.length - 1] ?? {
    x: padLeft + plotW * 0.7,
    y: yForVal(predictedDemand),
    val: predictedDemand,
    label: 'Today',
    isForecast: false,
  };

  const forecastX = xForIndex(totalPoints - 1);
  const forecastY = yForVal(predictedDemand);

  const allNodes = [
    ...actualPoints,
    {
      x: forecastX,
      y: forecastY,
      val: predictedDemand,
      label: forecastDate ? formatAxisDate(forecastDate) : 'Forecast',
      isForecast: true,
      productId: modelLabel,
    },
  ];

  const bandMargin = Math.max(4, predictedDemand * 0.35);
  const bandTopY = yForVal(predictedDemand + bandMargin);
  const bandBottomY = yForVal(Math.max(0, predictedDemand - bandMargin));

  const polylineStr = actualPoints.map((p) => `${p.x},${p.y}`).join(' ');
  const activeNode = hoveredIdx !== null ? allNodes[hoveredIdx] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible select-none"
        role="img"
        aria-label="Recent demand and forecast chart"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {/* Horizontal gridlines */}
        {yTicks.map((tick) => {
          const y = yForVal(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                className="stroke-gridline"
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-ink-3"
                fontSize="11"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Uncertainty band */}
        <polygon
          points={`${lastActual.x},${lastActual.y} ${forecastX},${bandTopY} ${forecastX},${bandBottomY}`}
          className="fill-accent"
          fillOpacity={0.12}
        />

        {/* Today vertical dotted line */}
        <line
          x1={lastActual.x}
          y1={padTop}
          x2={lastActual.x}
          y2={padTop + plotH}
          className="stroke-ink-3"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        <text
          x={lastActual.x}
          y={padTop - 6}
          textAnchor="middle"
          className="fill-ink-2"
          fontSize="11"
        >
          Today
        </text>

        {/* Crosshair on hover */}
        {activeNode && (
          <line
            x1={activeNode.x}
            y1={padTop}
            x2={activeNode.x}
            y2={padTop + plotH}
            className="stroke-ink-2"
            strokeWidth={1}
          />
        )}

        {/* Actual demand 2px line */}
        {actualPoints.length > 1 && (
          <polyline
            fill="none"
            className="stroke-ink"
            strokeWidth={2}
            points={polylineStr}
          />
        )}

        {/* Forecast dashed green line */}
        <line
          x1={lastActual.x}
          y1={lastActual.y}
          x2={forecastX}
          y2={forecastY}
          className="stroke-accent"
          strokeWidth={2}
          strokeDasharray="5 4"
        />

        {/* Interactive nodes */}
        {allNodes.map((node, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <g key={idx}>
              <circle
                cx={node.x}
                cy={node.y}
                r={isHovered ? 5.5 : node.isForecast ? 4.5 : 2.5}
                className={
                  node.isForecast
                    ? 'fill-accent'
                    : isHovered
                    ? 'fill-ink'
                    : 'fill-ink/70'
                }
              />
              {/* Wide invisible hover hit-target */}
              <rect
                x={node.x - plotW / (totalPoints * 2)}
                y={padTop}
                width={plotW / totalPoints}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoveredIdx(idx)}
              />
            </g>
          );
        })}

        {/* Direct labels */}
        {actualPoints.length > 0 && (
          <text
            x={actualPoints[Math.floor(actualPoints.length / 2)].x}
            y={Math.max(
              padTop + 12,
              actualPoints[Math.floor(actualPoints.length / 2)].y - 10
            )}
            className="fill-ink"
            fontSize="12"
            fontWeight={500}
          >
            Actual
          </text>
        )}
        <text
          x={forecastX - 6}
          y={Math.max(padTop + 12, forecastY - 10)}
          textAnchor="end"
          className="fill-accent"
          fontSize="12"
          fontWeight={600}
        >
          Forecast {predictedDemand}
        </text>

        {/* X-axis labels */}
        {actualPoints.length > 0 && (
          <>
            <text
              x={actualPoints[0].x}
              y={height - 8}
              textAnchor="start"
              className="fill-ink-3"
              fontSize="11"
            >
              {actualPoints[0].label}
            </text>
            <text
              x={lastActual.x}
              y={height - 8}
              textAnchor="middle"
              className="fill-ink-3"
              fontSize="11"
            >
              {lastActual.label}
            </text>
          </>
        )}
        {forecastDate && (
          <text
            x={forecastX}
            y={height - 8}
            textAnchor="end"
            className="fill-accent"
            fontSize="11"
            fontWeight={500}
          >
            {formatAxisDate(forecastDate)}
          </text>
        )}
      </svg>

      {/* Smart Floating Tooltip */}
      {activeNode && (
        <div
          className="pointer-events-none absolute top-2 right-2 bg-panel border border-border rounded px-3 py-2 shadow-popover text-[12px] min-w-[156px]"
        >
          <div className="font-medium text-ink flex items-center justify-between gap-3">
            <span>{activeNode.label}</span>
            <span
              className={`text-[10px] uppercase tracking-wider font-semibold ${
                activeNode.isForecast ? 'text-accent' : 'text-ink-3'
              }`}
            >
              {activeNode.isForecast ? 'Forecast' : 'Actual'}
            </span>
          </div>
          <div className="mt-1 text-[14px] font-semibold text-ink tabular-nums">
            {activeNode.val} units
          </div>
          {activeNode.productId && (
            <div className="mt-0.5 font-mono text-[11px] text-ink-2">
              {activeNode.productId}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
