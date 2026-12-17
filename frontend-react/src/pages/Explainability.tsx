import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, Copy } from 'lucide-react';
import { api, ApiHttpError, ApiUnreachableError } from '../api/client';
import { ApiUnreachablePanel } from '../components/ApiUnreachablePanel';
import { useConnection } from '../context/ConnectionContext';
import { useToast } from '../context/ToastContext';
import type {
  ExplainabilityFeaturesRequest,
  LimeResponse,
  ProductItem,
  ShapResponse,
} from '../types/api';

const FEATURE_KEYS: (keyof ExplainabilityFeaturesRequest)[] = [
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

const DEFAULT_FEATURES: ExplainabilityFeaturesRequest = {
  previous_sales: 3.0,
  lag_7_sales: 2.0,
  day_of_week: 6,
  month: 1,
  is_holiday: 0,
  price_trend: 0.021,
  recommended_price_trend: 0.038,
  day_of_week_sin: -0.782,
  day_of_week_cos: 0.623,
  month_sin: 0.5,
  month_cos: 0.866,
  week_of_year_sin: 0.465,
  week_of_year_cos: 0.885,
};

interface BarRow {
  label: string;
  subValue?: string;
  value: number;
  isAggregate?: boolean;
}

export function Explainability() {
  const { setIsConnected, markUpdated, refreshTick } = useConnection();
  const { notify } = useToast();
  const [hoveredRow, setHoveredRow] = useState<BarRow | null>(null);

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [features, setFeatures] =
    useState<ExplainabilityFeaturesRequest>(DEFAULT_FEATURES);

  const [activeTab, setActiveTab] = useState<'shap' | 'lime'>('shap');
  const [shapResult, setShapResult] = useState<ShapResponse | null>(null);
  const [limeResult, setLimeResult] = useState<LimeResponse | null>(null);

  const [loadingPrefill, setLoadingPrefill] = useState<boolean>(false);
  const [runningMethod, setRunningMethod] = useState<'shap' | 'lime' | null>(
    null
  );
  const [unreachable, setUnreachable] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showTable, setShowTable] = useState<boolean>(false);
  const [copiedCsv, setCopiedCsv] = useState<boolean>(false);

  const initLoad = useCallback(async () => {
    try {
      const prodRes = await api.getProducts();
      const list = prodRes.products ?? [];
      setProducts(list);
      if (list.length > 0 && !selectedProductId) {
        setSelectedProductId(list[0].product_id);
      }
      setUnreachable(false);
      setIsConnected(true);

      // Run initial SHAP explanation so screen is immediately informative
      const initialShap = await api.explainShap(DEFAULT_FEATURES);
      setShapResult(initialShap);
      markUpdated();
    } catch (err) {
      if (err instanceof ApiUnreachableError) {
        setUnreachable(true);
        setIsConnected(false);
      }
    }
  }, [markUpdated, selectedProductId, setIsConnected]);

  useEffect(() => {
    initLoad();
  }, [initLoad, refreshTick]);

  const handleLoadProductValues = async () => {
    if (!selectedProductId) return;
    setLoadingPrefill(true);
    setErrorMsg(null);
    try {
      const fc = await api.getForecast(selectedProductId, 7, 'xgboost');
      if (fc.feature_values) {
        const next: ExplainabilityFeaturesRequest = { ...DEFAULT_FEATURES };
        for (const k of FEATURE_KEYS) {
          if (typeof fc.feature_values[k] === 'number') {
            next[k] = Number(fc.feature_values[k].toFixed(3));
          }
        }
        setFeatures(next);
      }
      setIsConnected(true);
      markUpdated();
    } catch (err) {
      if (err instanceof ApiUnreachableError) {
        setUnreachable(true);
        setIsConnected(false);
      } else if (err instanceof ApiHttpError) {
        setErrorMsg(err.detail);
      }
    } finally {
      setLoadingPrefill(false);
    }
  };

  const runExplanation = async (method: 'shap' | 'lime') => {
    setRunningMethod(method);
    setActiveTab(method);
    setErrorMsg(null);
    try {
      if (method === 'shap') {
        const res = await api.explainShap(features);
        setShapResult(res);
      } else {
        const res = await api.explainLime(features);
        setLimeResult(res);
      }
      setIsConnected(true);
      markUpdated();
    } catch (err) {
      if (err instanceof ApiUnreachableError) {
        setUnreachable(true);
        setIsConnected(false);
      } else if (err instanceof ApiHttpError) {
        setErrorMsg(err.detail);
      } else {
        setErrorMsg(`Unable to run ${method.toUpperCase()} explanation.`);
      }
    } finally {
      setRunningMethod(null);
    }
  };

  const handleFeatureChange = (
    key: keyof ExplainabilityFeaturesRequest,
    raw: string
  ) => {
    const num = Number(raw);
    setFeatures((prev) => ({
      ...prev,
      [key]: Number.isNaN(num) ? 0 : num,
    }));
  };

  // Build diverging bar rows (top 7 + "N other features")
  const buildShapRows = (): BarRow[] => {
    if (!shapResult) return [];
    const sorted = [...shapResult.features].sort(
      (a, b) => Math.abs(b.shap_value) - Math.abs(a.shap_value)
    );
    const top7: BarRow[] = sorted.slice(0, 7).map((item) => ({
      label: item.feature,
      subValue: String(
        Number.isInteger(item.value) ? item.value : Number(item.value.toFixed(3))
      ),
      value: item.shap_value,
    }));
    const rest = sorted.slice(7);
    if (rest.length > 0) {
      const restSum = rest.reduce((acc, item) => acc + item.shap_value, 0);
      top7.push({
        label: `${rest.length} other features`,
        value: restSum,
        isAggregate: true,
      });
    }
    return top7;
  };

  const buildLimeRows = (): BarRow[] => {
    if (!limeResult) return [];
    const sorted = [...limeResult.features].sort(
      (a, b) => Math.abs(b.weight) - Math.abs(a.weight)
    );
    const top7: BarRow[] = sorted.slice(0, 7).map((item) => ({
      label: item.feature,
      value: item.weight,
    }));
    const rest = sorted.slice(7);
    if (rest.length > 0) {
      const restSum = rest.reduce((acc, item) => acc + item.weight, 0);
      top7.push({
        label: `${rest.length} other features`,
        value: restSum,
        isAggregate: true,
      });
    }
    return top7;
  };

  const rows = activeTab === 'shap' ? buildShapRows() : buildLimeRows();
  const maxAbs = Math.max(0.01, ...rows.map((r) => Math.abs(r.value)));

  const handleCopyCsv = async () => {
    let csv = '';
    if (activeTab === 'shap' && shapResult) {
      csv = [
        'feature,value,shap_value,impact',
        ...shapResult.features.map(
          (f) => `${f.feature},${f.value},${f.shap_value},${f.impact}`
        ),
      ].join('\n');
    } else if (activeTab === 'lime' && limeResult) {
      csv = [
        'feature,weight,impact',
        ...limeResult.features.map(
          (f) => `"${f.feature}",${f.weight},${f.impact}`
        ),
      ].join('\n');
    }
    if (!csv) return;
    try {
      await navigator.clipboard.writeText(csv);
      setCopiedCsv(true);
      notify(`Copied ${activeTab.toUpperCase()} explanation as CSV`);
      window.setTimeout(() => setCopiedCsv(false), 1800);
    } catch {
      // ignore
    }
  };

  if (unreachable) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="text-[24px] leading-[32px] font-semibold text-ink tracking-[-0.01em]">
            Explainability
          </h1>
          <p className="mt-1 text-[14px] leading-[20px] text-ink-2">
            See which inputs pushed a forecast up or down.
          </p>
        </header>
        <ApiUnreachablePanel onRetry={initLoad} />
      </div>
    );
  }

  const shapDiff = shapResult
    ? shapResult.prediction - shapResult.base_value
    : 0;

  return (
    <div className="space-y-6">
      {/* Subtitle */}
      <p className="text-[14px] leading-[20px] text-ink-2">
        See which inputs pushed a forecast up or down.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Model Inputs (440px / 5 of 12 cols) */}
        <section className="lg:col-span-5 bg-panel border border-border rounded-xl shadow-card p-6 space-y-5">
          <h2 className="text-[16px] leading-[24px] font-semibold text-ink">
            Model inputs
          </h2>

          {/* Prefill from product */}
          <div>
            <label
              htmlFor="exp-product"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Start from a product
            </label>
            <div className="flex items-center gap-2">
              <select
                id="exp-product"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="flex-1 min-w-0 h-10 px-3 rounded bg-panel border border-input-border text-[13px] text-ink"
              >
                {products.map((p) => (
                  <option key={p.product_id} value={p.product_id}>
                    {p.product_id} - {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleLoadProductValues}
                disabled={loadingPrefill || !selectedProductId}
                className="h-10 px-3 rounded bg-panel border border-input-border text-[13px] font-medium text-ink hover:bg-page disabled:opacity-60 shrink-0 transition-colors"
              >
                {loadingPrefill ? 'Loading...' : 'Load values'}
              </button>
            </div>
          </div>

          <hr className="border-border" />

          {/* 13 numeric fields in a two-column grid */}
          <div className="grid grid-cols-2 gap-4">
            {FEATURE_KEYS.map((key) => (
              <div key={key}>
                <label
                  htmlFor={`feat-${key}`}
                  className="block font-mono text-[12px] text-ink-2 mb-1 truncate"
                  title={key}
                >
                  {key}
                </label>
                <input
                  id={`feat-${key}`}
                  type="number"
                  step="any"
                  value={features[key]}
                  onChange={(e) => handleFeatureChange(key, e.target.value)}
                  className="w-full h-9 px-2.5 rounded bg-panel border border-input-border text-[13px] text-ink text-right tabular-nums"
                />
              </div>
            ))}
          </div>

          {errorMsg && (
            <div className="p-3 rounded bg-danger/10 border border-danger/30 text-[13px] text-danger">
              {errorMsg}
            </div>
          )}

          {/* Action buttons */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => runExplanation('shap')}
              disabled={runningMethod !== null}
              className="h-10 rounded bg-accent text-white text-[13px] font-medium hover:bg-accent/90 disabled:opacity-60 transition-colors"
            >
              {runningMethod === 'shap' ? 'Explaining...' : 'Explain with SHAP'}
            </button>
            <button
              type="button"
              onClick={() => runExplanation('lime')}
              disabled={runningMethod !== null}
              className="h-10 rounded bg-panel border border-input-border text-ink text-[13px] font-medium hover:bg-page disabled:opacity-60 transition-colors"
            >
              {runningMethod === 'lime' ? 'Explaining...' : 'Explain with LIME'}
            </button>
          </div>
        </section>

        {/* RIGHT: Explanation Panel (672px / 7 of 12 cols) */}
        <section className="lg:col-span-7 bg-panel border border-border rounded-xl shadow-card overflow-hidden">
          {/* Tab Bar */}
          <div
            role="tablist"
            aria-label="Explainability method"
            className="h-12 px-6 border-b border-border flex items-center gap-6"
          >
            {(['shap', 'lime'] as const).map((tab) => {
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveTab(tab);
                    if (tab === 'lime' && !limeResult) {
                      runExplanation('lime');
                    }
                  }}
                  className={`relative h-full text-[14px] transition-colors ${
                    active
                      ? 'font-semibold text-ink'
                      : 'font-normal text-ink-2 hover:text-ink'
                  }`}
                >
                  {tab.toUpperCase()}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="p-6 space-y-6">
            {/* Plain-language explanation */}
            <p className="text-[14px] leading-[20px] text-ink-2">
              {activeTab === 'shap'
                ? "SHAP shows how far each input moved this prediction above or below the model's average prediction."
                : 'LIME approximates the model locally around this input to show which rules pushed the prediction up or down.'}
            </p>

            {/* Summary Row */}
            {activeTab === 'shap' && shapResult && (
              <div className="grid grid-cols-3 gap-4 py-4 border-y border-border">
                <div>
                  <div className="text-[12px] text-ink-2">
                    Average prediction
                  </div>
                  <div className="mt-1 text-[20px] leading-[28px] font-medium text-ink tabular-nums">
                    {shapResult.base_value.toFixed(2)} units
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-ink-2">This prediction</div>
                  <div className="mt-1 text-[20px] leading-[28px] font-medium text-accent tabular-nums">
                    {shapResult.prediction.toFixed(2)} units
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-ink-2">Difference</div>
                  <div
                    className={`mt-1 text-[20px] leading-[28px] font-medium tabular-nums ${
                      shapDiff >= 0 ? 'text-positive' : 'text-danger'
                    }`}
                  >
                    {shapDiff >= 0 ? '+' : ''}
                    {shapDiff.toFixed(2)}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'lime' && limeResult && (
              <div className="grid grid-cols-3 gap-4 py-4 border-y border-border">
                <div>
                  <div className="text-[12px] text-ink-2">This prediction</div>
                  <div className="mt-1 text-[20px] leading-[28px] font-medium text-accent tabular-nums">
                    {limeResult.prediction.toFixed(2)} units
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-ink-2">
                    Features evaluated
                  </div>
                  <div className="mt-1 text-[20px] leading-[28px] font-medium text-ink tabular-nums">
                    {limeResult.features.length}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-ink-2">Method</div>
                  <div className="mt-1 text-[20px] leading-[28px] font-medium text-ink">
                    LIME
                  </div>
                </div>
              </div>
            )}

            {/* Diverging Horizontal Bar Chart */}
            <div>
              <h3 className="text-[14px] leading-[20px] font-semibold text-ink">
                {activeTab === 'shap'
                  ? 'What moved the prediction'
                  : 'Local explanation'}
              </h3>

              {/* Direct directional labels */}
              <div className="mt-3 grid grid-cols-[200px_1fr] items-center gap-4 text-[12px] text-ink-2">
                <div />
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1">
                    <ArrowLeft className="w-3 h-3" strokeWidth={1.5} />
                    <span>Pushes demand down</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span>Pushes demand up</span>
                    <ArrowRight className="w-3 h-3" strokeWidth={1.5} />
                  </span>
                </div>
              </div>

              <div className="mt-2 relative space-y-2">
                {rows.length === 0 ? (
                  <p className="py-8 text-center text-[13px] text-ink-2">
                    {runningMethod
                      ? 'Computing feature attributions...'
                      : 'Run an explanation to view feature contributions.'}
                  </p>
                ) : (
                  rows.map((row) => {
                    const isPos = row.value >= 0;
                    const widthPct = Math.min(
                      48,
                      Math.max(2, (Math.abs(row.value) / maxAbs) * 48)
                    );
                    const formattedVal = `${isPos ? '+' : ''}${row.value.toFixed(
                      2
                    )}`;

                    return (
                      <div
                        key={row.label}
                        onMouseEnter={() => setHoveredRow(row)}
                        onMouseLeave={() => setHoveredRow(null)}
                        className="grid grid-cols-[200px_1fr] items-center gap-4 h-8 rounded-sm hover:bg-panel-elevated/80 transition-colors px-1"
                      >
                        <div className="truncate text-right pr-2">
                          <span
                            className={
                              row.isAggregate
                                ? 'text-[12px] text-ink-2'
                                : 'font-mono text-[12px] text-ink'
                            }
                            title={row.label}
                          >
                            {row.label}
                          </span>
                          {row.subValue !== undefined && (
                            <span className="font-mono text-[12px] text-ink-3">
                              {' '}
                              = {row.subValue}
                            </span>
                          )}
                        </div>

                        {/* Shared centre zero line */}
                        <div className="relative h-6 flex items-center">
                          <div
                            aria-hidden="true"
                            className="absolute left-1/2 top-[-4px] bottom-[-4px] w-px bg-border"
                          />

                          {isPos ? (
                            <div
                              className="absolute left-1/2 flex items-center"
                              style={{ width: `${widthPct}%` }}
                            >
                              <div
                                className={`h-4 w-full rounded-r-sm ${
                                  row.isAggregate
                                    ? 'bg-positive/50'
                                    : 'bg-positive'
                                }`}
                              />
                              <span className="ml-2 text-[12px] font-medium text-positive tabular-nums whitespace-nowrap">
                                {formattedVal}
                              </span>
                            </div>
                          ) : (
                            <div
                              className="absolute right-1/2 flex items-center justify-end"
                              style={{ width: `${widthPct}%` }}
                            >
                              <span className="mr-2 text-[12px] font-medium text-danger tabular-nums whitespace-nowrap">
                                {formattedVal}
                              </span>
                              <div
                                className={`h-4 w-full rounded-l-sm ${
                                  row.isAggregate ? 'bg-danger/50' : 'bg-danger'
                                }`}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

              {/* Bottom disclosure row */}
              {hoveredRow && (
                <div className="mt-3 px-3 py-2 rounded bg-page border border-border text-[12px] text-ink-2 flex items-center justify-between">
                  <span>
                    <span className="font-mono text-ink">{hoveredRow.label}</span>
                    {hoveredRow.subValue !== undefined && ` = ${hoveredRow.subValue}`}
                  </span>
                  <span
                    className={`font-medium tabular-nums ${
                      hoveredRow.value >= 0 ? 'text-positive' : 'text-danger'
                    }`}
                  >
                    {hoveredRow.value >= 0 ? 'Pushes demand up' : 'Pushes demand down'} by{' '}
                    {Math.abs(hoveredRow.value).toFixed(3)} units
                  </span>
                </div>
              )}

            <div className="pt-3 border-t border-border flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowTable((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink transition-colors"
              >
                {showTable ? (
                  <ChevronDown className="w-4 h-4" strokeWidth={1.5} />
                ) : (
                  <ChevronRight className="w-4 h-4" strokeWidth={1.5} />
                )}
                <span>Show data table</span>
              </button>

              <button
                type="button"
                onClick={handleCopyCsv}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline"
              >
                {copiedCsv ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Copied CSV</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Copy as CSV</span>
                  </>
                )}
              </button>
            </div>

            {showTable && (
              <div className="border border-border rounded overflow-hidden">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="h-9 border-b border-border bg-page">
                      <th className="px-4 caption-tracking text-ink-3">
                        Feature
                      </th>
                      {activeTab === 'shap' && (
                        <th className="px-4 caption-tracking text-ink-3 text-right">
                          Input
                        </th>
                      )}
                      <th className="px-4 caption-tracking text-ink-3 text-right">
                        {activeTab === 'shap' ? 'SHAP value' : 'Weight'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {activeTab === 'shap'
                      ? shapResult?.features.map((f) => (
                          <tr key={f.feature} className="h-9">
                            <td className="px-4 font-mono text-[12px] text-ink">
                              {f.feature}
                            </td>
                            <td className="px-4 text-right tabular-nums text-ink-2">
                              {f.value}
                            </td>
                            <td
                              className={`px-4 text-right tabular-nums font-medium ${
                                f.shap_value >= 0
                                  ? 'text-positive'
                                  : 'text-danger'
                              }`}
                            >
                              {f.shap_value >= 0 ? '+' : ''}
                              {f.shap_value.toFixed(4)}
                            </td>
                          </tr>
                        ))
                      : limeResult?.features.map((f) => (
                          <tr key={f.feature} className="h-9">
                            <td className="px-4 font-mono text-[12px] text-ink">
                              {f.feature}
                            </td>
                            <td
                              className={`px-4 text-right tabular-nums font-medium ${
                                f.weight >= 0 ? 'text-positive' : 'text-danger'
                              }`}
                            >
                              {f.weight >= 0 ? '+' : ''}
                              {f.weight.toFixed(4)}
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
