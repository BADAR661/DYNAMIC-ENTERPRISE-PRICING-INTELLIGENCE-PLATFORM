import { Picker, ProductPicker } from '../components/Picker';
import { TrendPlot } from '../components/dashboard/TrendPlot';
import { number } from '../components/dashboard/format';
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

const MODEL_OPTIONS: { id: ForecastModelType; label: string; short: string }[] = [
  { id: 'xgboost', label: 'XGBoost', short: 'XGBoost' },
  { id: 'deep', label: 'Deep Learning (MLP)', short: 'Deep learning' },
  { id: 'ensemble', label: 'Ensemble (50/50)', short: 'Ensemble' },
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

export function DemandForecasting() {
  const { setIsConnected, markUpdated, refreshTick } = useConnection();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryProduct = searchParams.get('product') || '';

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>(queryProduct);
  const [selectedModel, setSelectedModel] = useState<ForecastModelType>('xgboost');
  const [horizonDays, setHorizonDays] = useState<number>(7);
  const [historyWindow, setHistoryWindow] = useState('14');
  const [resultModel, setResultModel] = useState<ForecastModelType>('xgboost');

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
        setResultModel(model);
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
    if (queryProduct === selectedProductId) {
      loadForecastData(selectedProductId, horizonDays, selectedModel);
      return;
    }
    // The query change also triggers a forecast, so request it only once.
    const params = new URLSearchParams(searchParams);
    params.set('product', selectedProductId);
    setSearchParams(params, { replace: true });
  };

  const unavailableMap = compare?.unavailable_models ?? {
    deep: 'Checkpoint not trained',
    ensemble: 'Requires XGBoost and Deep Learning checkpoints',
  };

  const selectedProduct = products.find(
    (p) => p.product_id === selectedProductId
  );
  const activeModel = MODEL_OPTIONS.find((m) => m.id === resultModel)!;
  const observations = (compare?.predictions ?? []).slice(-Number(historyWindow));
  const chartSeries = [
    { name: 'Actual units', color: 'var(--series-revenue)', values: observations.map((row) => row.actual) },
    { name: activeModel.short, color: 'var(--series-recommended_revenue)', values: observations.map((row) => row.predictions[resultModel]) },
  ];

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
                    className={`px-0.5 text-[12px] font-medium leading-tight transition-colors ${
                      isSelected
                        ? loading
                          ? 'bg-accent/70 text-white'
                          : 'bg-accent text-white'
                        : m.id in unavailableMap
                        ? 'bg-page text-ink-3 cursor-not-allowed'
                        : 'bg-panel text-ink hover:bg-panel-elevated'
                    }`}
                  >
                    {m.short}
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
            <ProductPicker
              id="fc-product"
              products={products}
              value={selectedProductId}
              onChange={setSelectedProductId}
              disabled={loading}
            />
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
                  Running {MODEL_OPTIONS.find((item) => item.id === selectedModel)?.label} for{' '}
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
                {activeModel.label}
              </p>
              <p className="mt-1 text-[11px] text-ink-2">
                Historical data through {formatShortDate(forecast?.last_observed_date)}
              </p>
            </div>

            <div className="mt-5 py-4 border-y border-border grid grid-cols-2 sm:grid-cols-4 gap-4 sm:divide-x divide-border">
              <div>
                <div className="text-[12px] text-ink-2">
                  Expected units over {forecast?.days_ahead ?? horizonDays}{' '}
                  {(forecast?.days_ahead ?? horizonDays) === 1 ? 'day' : 'days'}
                </div>
                <div className="mt-1 text-[28px] leading-[32px] font-semibold tracking-[-0.02em] text-accent tabular-nums">
                  {forecast?.horizon_demand == null ? '—' : `${forecast.horizon_demand} units`}
                </div>
                <div className="mt-1 text-[11px] text-ink-2">
                  Final day: {forecast?.predicted_demand == null ? '—' : `${forecast.predicted_demand} units`}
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
                  {forecast?.days_ahead ?? horizonDays} {(forecast?.days_ahead ?? horizonDays) === 1 ? 'day' : 'days'}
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

            <div className="mt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Model fit across the catalog</h3>
                <Picker label="History window" className="compact-picker" value={historyWindow}
                  onChange={setHistoryWindow} options={['7', '14', '30'].map((value) => ({
                    value, label: `Last ${value} sales`,
                  }))} />
              </div>
              {observations.length && compare?.models?.[resultModel] ? (
                <>
                  <div className="dashboard-legend">
                    {chartSeries.map(({ name, color }) => (
                      <span key={name}><i style={{ background: color }} />{name}</span>
                    ))}
                  </div>
                  <TrendPlot
                    key={historyWindow + resultModel}
                    label="Actual and predicted units per sale"
                    rows={observations.map((row) => ({
                      label: row.product_id,
                      date: `${formatShortDate(row.sale_date)} · ${row.product_id}`,
                    }))}
                    series={chartSeries}
                    bars
                    labelWidth={54}
                    format={number.format}
                    tickFormat={number.format}
                  />
                </>
              ) : <p className="dashboard-empty-note">No comparison available for this model.</p>}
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

              <table className="model-comparison w-full text-left border-collapse text-[13px]">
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
                          <span className="hidden sm:inline">{m.label}</span>
                          <span className="sm:hidden">{m.short}</span>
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
