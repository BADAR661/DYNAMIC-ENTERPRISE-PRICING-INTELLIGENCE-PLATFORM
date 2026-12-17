import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import { api, ApiHttpError, ApiUnreachableError } from '../api/client';
import { ApiUnreachablePanel } from '../components/ApiUnreachablePanel';
import { useConnection } from '../context/ConnectionContext';
import { useToast } from '../context/ToastContext';
import type {
  OptimizeAndSimulateResponse,
  PricingHistoryItem,
  PricingStrategy,
  ProductItem,
} from '../types/api';

const STRATEGIES: { value: PricingStrategy; label: string }[] = [
  { value: 'base', label: 'Base' },
  { value: 'discount', label: 'Discount' },
  { value: 'peak', label: 'Peak' },
  { value: 'bundle', label: 'Bundle' },
];

function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatTimeHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}`;
}

export function PricingOptimization() {
  const { setIsConnected, markUpdated, refreshTick } = useConnection();
  const { notify } = useToast();
  const [searchParams] = useSearchParams();
  const queryProduct = searchParams.get('product') || '';

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>(queryProduct);
  const [strategy, setStrategy] = useState<PricingStrategy>('discount');
  const [basePrice, setBasePrice] = useState<string>('1000.00');
  const [expectedQty, setExpectedQty] = useState<string>('120');
  const [costPerUnit, setCostPerUnit] = useState<string>('650.00');
  const [discountPct, setDiscountPct] = useState<string>('10');
  const [peakMultiplier, setPeakMultiplier] = useState<string>('1.15');
  const [isPeakHour, setIsPeakHour] = useState<boolean>(true);
  const [bundleDiscountPct, setBundleDiscountPct] = useState<string>('10');
  const [bundlePricesText, setBundlePricesText] = useState<string>('200, 150');

  const [loadingProducts, setLoadingProducts] = useState<boolean>(true);
  const [running, setRunning] = useState<boolean>(false);
  const [unreachable, setUnreachable] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [result, setResult] = useState<OptimizeAndSimulateResponse | null>(null);
  const [runAt, setRunAt] = useState<Date | null>(null);
  const [showRawJson, setShowRawJson] = useState<boolean>(false);
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [history, setHistory] = useState<PricingHistoryItem[]>([]);

  const loadProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const res = await api.getProducts();
      const list = res.products ?? [];
      setProducts(list);
      if (list.length > 0) {
        const target =
          list.find((p) => p.product_id === (queryProduct || selectedProductId)) ||
          list[0];
        if (!selectedProductId || (queryProduct && queryProduct !== selectedProductId)) {
          setSelectedProductId(target.product_id);
          setBasePrice(target.current_price.toFixed(2));
          setCostPerUnit((target.current_price * 0.65).toFixed(2));
        }
      }
      setUnreachable(false);
      setIsConnected(true);
      markUpdated();
    } catch (err) {
      if (err instanceof ApiUnreachableError) {
        setUnreachable(true);
        setIsConnected(false);
      }
    } finally {
      setLoadingProducts(false);
    }
  }, [markUpdated, selectedProductId, setIsConnected]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts, refreshTick]);

  const selectedProduct = products.find(
    (p) => p.product_id === selectedProductId
  );

  const handleProductChange = (productId: string) => {
    setSelectedProductId(productId);
    const prod = products.find((p) => p.product_id === productId);
    if (prod) {
      setBasePrice(prod.current_price.toFixed(2));
      setCostPerUnit((prod.current_price * 0.65).toFixed(2));
    }
  };

  const handleReset = () => {
    const prod = selectedProduct || products[0];
    if (prod) {
      setSelectedProductId(prod.product_id);
      setBasePrice(prod.current_price.toFixed(2));
      setCostPerUnit((prod.current_price * 0.65).toFixed(2));
    } else {
      setBasePrice('1000.00');
      setCostPerUnit('650.00');
    }
    setStrategy('discount');
    setExpectedQty('120');
    setDiscountPct('10');
    setPeakMultiplier('1.15');
    setIsPeakHour(true);
    setBundleDiscountPct('10');
    setBundlePricesText('200, 150');
    setErrorMsg(null);
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId) return;
    setRunning(true);
    setErrorMsg(null);

    try {
      const parsedBundlePrices =
        strategy === 'bundle'
          ? bundlePricesText
              .split(',')
              .map((s) => Number(s.trim()))
              .filter((n) => !Number.isNaN(n) && n > 0)
          : null;

      const res = await api.optimizeAndSimulate({
        product_id: selectedProductId,
        pricing_strategy: strategy,
        base_price: Math.max(0.01, Number(basePrice) || 0),
        expected_quantity: Math.max(0, Math.round(Number(expectedQty) || 0)),
        cost_per_unit: Math.max(0, Number(costPerUnit) || 0),
        discount_percentage:
          strategy === 'discount' ? Number(discountPct) || 0 : 0,
        is_peak_hour: strategy === 'peak' ? isPeakHour : false,
        peak_multiplier:
          strategy === 'peak' ? Number(peakMultiplier) || 1.1 : 1.1,
        bundle_product_prices:
          strategy === 'bundle' && parsedBundlePrices?.length
            ? parsedBundlePrices
            : null,
        bundle_discount_percentage:
          strategy === 'bundle' ? Number(bundleDiscountPct) || 0 : 0,
      });

      setResult(res);
      setRunAt(new Date());
      setIsConnected(true);
      markUpdated();
      notify(
        `Saved recommendation #${res.recommendation_id} (${formatMoney(
          res.optimized_price
        )})`
      );

      // Refresh product list & history in background
      api.getProducts().then((p) => setProducts(p.products ?? [])).catch(() => {});
      api
        .getPricingHistory(selectedProductId)
        .then((h) => setHistory(h.history ?? []))
        .catch(() => {});
    } catch (err) {
      if (err instanceof ApiUnreachableError) {
        setUnreachable(true);
        setIsConnected(false);
      } else if (err instanceof ApiHttpError) {
        setErrorMsg(err.detail);
      } else {
        setErrorMsg('Unable to run optimization.');
      }
    } finally {
      setRunning(false);
    }
  };

  if (unreachable) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="text-[24px] leading-[32px] font-semibold text-ink tracking-[-0.01em]">
            Pricing Optimization
          </h1>
          <p className="mt-1 text-[14px] leading-[20px] text-ink-2">
            Test a pricing strategy and see its effect on revenue and profit.
          </p>
        </header>
        <ApiUnreachablePanel onRetry={loadProducts} retrying={loadingProducts} />
      </div>
    );
  }

  // Calculations for result visualization
  const priceDiff = result ? result.optimized_price - result.base_price : 0;
  const priceDiffPct =
    result && result.base_price > 0 ? (priceDiff / result.base_price) * 100 : 0;
  const marginPct = result ? Math.max(0, Math.min(100, result.profit_margin_percentage)) : 0;

  const maxBarValue = result
    ? Math.max(result.base_price, result.optimized_price, result.cost_per_unit, 1)
    : 1000;
  const costLinePct = result
    ? Math.min(100, Math.max(0, (result.cost_per_unit / maxBarValue) * 100))
    : 0;

  return (
    <div className="space-y-6">
      {/* Subtitle */}
      <p className="text-[14px] leading-[20px] text-ink-2">
        Test a pricing strategy and see its effect on revenue and profit.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Scenario Form (408px / 5 of 12 cols) */}
        <form
          onSubmit={handleRun}
          className="lg:col-span-5 bg-panel border border-border rounded-xl shadow-card p-6 space-y-5"
        >
          <h2 className="text-[16px] leading-[24px] font-semibold text-ink">
            Scenario
          </h2>

          {/* Product Select */}
          <div>
            <label
              htmlFor="opt-product"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Product
            </label>
            <select
              id="opt-product"
              value={selectedProductId}
              onChange={(e) => handleProductChange(e.target.value)}
              disabled={loadingProducts || products.length === 0}
              className="w-full h-10 px-3 rounded bg-panel border border-input-border text-[14px] text-ink"
            >
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.product_id} - {p.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[12px] leading-[16px] text-ink-2">
              {selectedProduct
                ? `${selectedProduct.category}, current price ${formatMoney(
                    selectedProduct.current_price
                  )}`
                : 'Loading product catalog...'}
            </p>
          </div>

          {/* Pricing Strategy Segmented Control */}
          <div>
            <span className="block text-[13px] font-medium text-ink mb-1.5">
              Pricing strategy
            </span>
            <div
              role="radiogroup"
              aria-label="Pricing strategy"
              className="grid grid-cols-4 h-10 rounded border border-input-border overflow-hidden divide-x divide-input-border"
            >
              {STRATEGIES.map((s) => {
                const active = strategy === s.value;
                return (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setStrategy(s.value)}
                    className={`text-[13px] font-medium transition-colors ${
                      active
                        ? 'bg-accent text-white'
                        : 'bg-panel text-ink hover:bg-page'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Base Price */}
          <div>
            <label
              htmlFor="opt-base-price"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Base price
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-[14px] text-ink-3 select-none">
                $
              </span>
              <input
                id="opt-base-price"
                type="number"
                step="0.01"
                min="0.01"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                className="w-full h-10 pl-7 pr-3 rounded bg-panel border border-input-border text-[14px] text-ink tabular-nums"
              />
            </div>
            <p className="mt-1 text-[12px] leading-[16px] text-ink-2">
              Price before any adjustment.
            </p>
          </div>

          {/* Expected Quantity */}
          <div>
            <label
              htmlFor="opt-quantity"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Expected quantity
            </label>
            <div className="relative flex items-center">
              <input
                id="opt-quantity"
                type="number"
                step="1"
                min="0"
                value={expectedQty}
                onChange={(e) => setExpectedQty(e.target.value)}
                className="w-full h-10 pl-3 pr-14 rounded bg-panel border border-input-border text-[14px] text-ink tabular-nums"
              />
              <span className="absolute right-3 text-[13px] text-ink-3 select-none">
                units
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-[16px] text-ink-2">
              Units you expect to sell in the period.
            </p>
          </div>

          {/* Cost Per Unit */}
          <div>
            <label
              htmlFor="opt-cost"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Cost per unit
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-[14px] text-ink-3 select-none">
                $
              </span>
              <input
                id="opt-cost"
                type="number"
                step="0.01"
                min="0"
                value={costPerUnit}
                onChange={(e) => setCostPerUnit(e.target.value)}
                className="w-full h-10 pl-7 pr-3 rounded bg-panel border border-input-border text-[14px] text-ink tabular-nums"
              />
            </div>
            <p className="mt-1 text-[12px] leading-[16px] text-ink-2">
              Used to calculate profit and margin.
            </p>
          </div>

          {/* Progressive disclosure: strategy-specific fields */}
          {strategy === 'discount' && (
            <div>
              <label
                htmlFor="opt-discount"
                className="block text-[13px] font-medium text-ink mb-1.5"
              >
                Discount
              </label>
              <div className="relative flex items-center">
                <input
                  id="opt-discount"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={discountPct}
                  onChange={(e) => setDiscountPct(e.target.value)}
                  className="w-full h-10 pl-3 pr-8 rounded bg-panel border border-input-border text-[14px] text-ink tabular-nums"
                />
                <span className="absolute right-3 text-[14px] text-ink-3 select-none">
                  %
                </span>
              </div>
              <p className="mt-1 text-[12px] leading-[16px] text-ink-2">
                Applied to the base price when strategy is Discount.
              </p>
            </div>
          )}

          {strategy === 'peak' && (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="opt-peak-mult"
                  className="block text-[13px] font-medium text-ink mb-1.5"
                >
                  Peak multiplier
                </label>
                <input
                  id="opt-peak-mult"
                  type="number"
                  step="0.05"
                  min="0.1"
                  value={peakMultiplier}
                  onChange={(e) => setPeakMultiplier(e.target.value)}
                  className="w-full h-10 px-3 rounded bg-panel border border-input-border text-[14px] text-ink tabular-nums"
                />
              </div>
              <label className="inline-flex items-center gap-2.5 text-[13px] text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPeakHour}
                  onChange={(e) => setIsPeakHour(e.target.checked)}
                  className="w-4 h-4 accent-[#1E5B4C] rounded"
                />
                <span>Peak hour active</span>
              </label>
            </div>
          )}

          {strategy === 'bundle' && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="opt-bundle-discount"
                  className="block text-[13px] font-medium text-ink mb-1.5"
                >
                  Bundle discount (%)
                </label>
                <div className="relative flex items-center">
                  <input
                    id="opt-bundle-discount"
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={bundleDiscountPct}
                    onChange={(e) => setBundleDiscountPct(e.target.value)}
                    className="w-full h-10 pl-3 pr-8 rounded bg-panel border border-input-border text-[14px] text-ink tabular-nums"
                  />
                  <span className="absolute right-3 text-[14px] text-ink-3 select-none">
                    %
                  </span>
                </div>
              </div>
              <div>
                <label
                  htmlFor="opt-bundle-prices"
                  className="block text-[13px] font-medium text-ink mb-1.5"
                >
                  Bundle product prices ($)
                </label>
                <input
                  id="opt-bundle-prices"
                  type="text"
                  value={bundlePricesText}
                  onChange={(e) => setBundlePricesText(e.target.value)}
                  placeholder="200, 150"
                  className="w-full h-10 px-3 rounded bg-panel border border-input-border text-[14px] text-ink font-mono text-[13px]"
                />
                <p className="mt-1 text-[12px] leading-[16px] text-ink-2">
                  Comma-separated prices of additional items in the bundle.
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded bg-danger/10 border border-danger/30 text-[13px] text-danger">
              {errorMsg}
            </div>
          )}

          <div className="pt-1 space-y-2">
            <button
              type="submit"
              disabled={running || !selectedProductId}
              className="w-full h-11 rounded bg-accent text-white text-[14px] font-medium hover:bg-accent/90 disabled:opacity-60 transition-colors"
            >
              {running ? 'Running optimization...' : 'Run optimization'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="w-full h-8 text-[13px] text-ink-2 hover:text-ink transition-colors"
            >
              Reset to defaults
            </button>
          </div>
        </form>

        {/* RIGHT COLUMN: Results (704px / 7 of 12 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {!result ? (
            <div className="bg-panel border border-border rounded p-12 flex items-center justify-center gap-3 text-ink-2 min-h-[260px]">
              <SlidersHorizontal
                className="w-5 h-5 text-ink-3 shrink-0"
                strokeWidth={1.5}
              />
              <span className="text-[14px]">
                Run an optimization to see the recommended price here.
              </span>
            </div>
          ) : (
            <>
              {/* a) Status Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 min-h-[36px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-panel border border-border text-[12px] font-medium text-ink capitalize">
                    {result.pricing_strategy} strategy
                  </span>
                  {result.database_saved && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-positive/10 text-positive text-[12px] font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>
                        Saved to database - recommendation #{result.recommendation_id}
                      </span>
                    </span>
                  )}
                </div>
                {runAt && (
                  <span className="text-[12px] text-ink-2 tabular-nums">
                    Run at {formatTimeHHMM(runAt)}
                  </span>
                )}
              </div>

              {/* b) Hero Panel */}
              <section className="bg-panel border border-border rounded p-6 grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
                <div>
                  <div className="text-[12px] leading-[16px] text-ink-2">
                    Optimized price
                  </div>
                  <div className="mt-1 text-[40px] leading-[44px] font-medium text-ink tabular-nums">
                    {formatMoney(result.optimized_price)}
                  </div>
                  <div className="mt-2 flex items-center gap-1.5 text-[13px] text-ink-2 tabular-nums">
                    {priceDiff < 0 ? (
                      <ArrowDown className="w-3.5 h-3.5 text-ink-2" strokeWidth={1.5} />
                    ) : priceDiff > 0 ? (
                      <ArrowUp className="w-3.5 h-3.5 text-positive" strokeWidth={1.5} />
                    ) : null}
                    <span>
                      Base price {formatMoney(result.base_price)}
                      {priceDiff !== 0
                        ? ` - ${priceDiff < 0 ? 'down' : 'up'} ${formatMoney(
                            Math.abs(priceDiff)
                          )} (${Math.abs(priceDiffPct).toFixed(1)}%)`
                        : ' - unchanged'}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-[12px] leading-[16px] text-ink-2">
                    Profit margin
                  </div>
                  <div
                    className={`mt-1 text-[28px] leading-[32px] font-medium tabular-nums ${
                      result.profit_margin_percentage >= 0
                        ? 'text-positive'
                        : 'text-danger'
                    }`}
                  >
                    {result.profit_margin_percentage.toFixed(1)}%
                  </div>
                  <div className="mt-3 h-1.5 w-full bg-gridline rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-positive"
                      style={{ width: `${marginPct}%` }}
                    />
                  </div>
                </div>
              </section>

              {/* c) Figures Band */}
              <section className="bg-panel border border-border rounded grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border">
                <div className="p-5">
                  <div className="text-[12px] leading-[16px] text-ink-2">
                    Expected revenue
                  </div>
                  <div className="mt-1 text-[20px] leading-[28px] font-medium text-ink tabular-nums">
                    {formatMoney(result.expected_revenue)}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-[12px] leading-[16px] text-ink-2">
                    Total cost
                  </div>
                  <div className="mt-1 text-[20px] leading-[28px] font-medium text-ink tabular-nums">
                    {formatMoney(result.total_cost)}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-[12px] leading-[16px] text-ink-2">
                    Expected profit
                  </div>
                  <div
                    className={`mt-1 text-[20px] leading-[28px] font-medium tabular-nums ${
                      result.expected_profit >= 0 ? 'text-positive' : 'text-danger'
                    }`}
                  >
                    {formatMoney(result.expected_profit)}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-[12px] leading-[16px] text-ink-2">
                    Quantity
                  </div>
                  <div className="mt-1 text-[20px] leading-[28px] font-medium text-ink tabular-nums">
                    {result.expected_quantity} units
                  </div>
                </div>
              </section>

              {/* d) Price Comparison Panel */}
              <section className="bg-panel border border-border rounded p-6">
                <h3 className="text-[16px] leading-[24px] font-semibold text-ink">
                  Price comparison
                </h3>

                <div className="mt-4 relative">
                  <div className="space-y-3">
                    {[
                      {
                        label: 'Base price',
                        val: result.base_price,
                        barClass: 'bg-bar-muted',
                      },
                      {
                        label: 'Optimized price',
                        val: result.optimized_price,
                        barClass: 'bg-accent',
                      },
                      {
                        label: 'Cost per unit',
                        val: result.cost_per_unit,
                        barClass: 'bg-ink-3',
                      },
                    ].map((row) => {
                      const pct = Math.min(100, Math.max(2, (row.val / maxBarValue) * 100));
                      return (
                        <div
                          key={row.label}
                          className="grid grid-cols-[120px_1fr_88px] items-center gap-3 h-7"
                        >
                          <span className="text-[13px] text-ink-2">
                            {row.label}
                          </span>
                          <div className="relative h-5 bg-page rounded-sm">
                            <div
                              className={`h-full rounded-sm ${row.barClass}`}
                              style={{ width: `${pct}%` }}
                            />
                            {/* Dashed vertical line at cost per unit */}
                            <div
                              aria-hidden="true"
                              className="absolute top-[-4px] bottom-[-4px] border-l border-dashed border-ink-2/60"
                              style={{ left: `${costLinePct}%` }}
                            />
                          </div>
                          <span className="text-[13px] font-medium text-ink text-right tabular-nums">
                            {formatMoney(row.val)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* X-axis ticks */}
                  <div className="mt-3 grid grid-cols-[120px_1fr_88px] gap-3">
                    <div />
                    <div className="flex justify-between text-[11px] text-ink-3 tabular-nums border-t border-border pt-1.5">
                      <span>$0</span>
                      <span>{formatMoney(maxBarValue * 0.25).replace('.00', '')}</span>
                      <span>{formatMoney(maxBarValue * 0.5).replace('.00', '')}</span>
                      <span>{formatMoney(maxBarValue * 0.75).replace('.00', '')}</span>
                      <span>{formatMoney(maxBarValue).replace('.00', '')}</span>
                    </div>
                    <div />
                  </div>
                </div>
              </section>

              {/* e) Product Information Panel */}
              <section className="bg-panel border border-border rounded p-6">
                <h3 className="text-[16px] leading-[24px] font-semibold text-ink">
                  Product information
                </h3>
                <dl className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <dt className="text-[12px] text-ink-2">Product ID</dt>
                    <dd className="mt-0.5 font-mono text-[13px] text-ink">
                      {result.product_id}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-ink-2">Product</dt>
                    <dd className="mt-0.5 text-[14px] font-medium text-ink">
                      {selectedProduct?.name ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-ink-2">Category</dt>
                    <dd className="mt-0.5 text-[14px] text-ink">
                      {selectedProduct?.category ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-ink-2">Current price</dt>
                    <dd className="mt-0.5 text-[14px] font-medium text-ink tabular-nums">
                      {formatMoney(result.optimized_price)}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* f) Collapsed Disclosures: Raw API response & Pricing history */}
              <div className="border-y border-border divide-y divide-border">
                <div>
                  <button
                    type="button"
                    onClick={() => setShowRawJson((v) => !v)}
                    className="w-full h-12 px-2 flex items-center justify-between text-[13px] text-ink-2 hover:text-ink transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      {showRawJson ? (
                        <ChevronDown className="w-4 h-4" strokeWidth={1.5} />
                      ) : (
                        <ChevronRight className="w-4 h-4" strokeWidth={1.5} />
                      )}
                      <span>Raw API response</span>
                    </span>
                  </button>
                  {showRawJson && (
                    <pre className="mb-4 p-4 rounded bg-page border border-border font-mono text-[12px] text-ink overflow-x-auto">
                      {JSON.stringify(result, null, 2)}
                    </pre>
                  )}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowHistory((v) => !v)}
                    className="w-full h-12 px-2 flex items-center justify-between text-[13px] text-ink-2 hover:text-ink transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      {showHistory ? (
                        <ChevronDown className="w-4 h-4" strokeWidth={1.5} />
                      ) : (
                        <ChevronRight className="w-4 h-4" strokeWidth={1.5} />
                      )}
                      <span>Pricing history ({history.length})</span>
                    </span>
                  </button>
                  {showHistory && (
                    <div className="mb-4 bg-panel border border-border rounded overflow-hidden">
                      {history.length === 0 ? (
                        <p className="p-4 text-[13px] text-ink-2">
                          No pricing history recorded for this product yet.
                        </p>
                      ) : (
                        <table className="w-full text-left border-collapse text-[13px]">
                          <thead>
                            <tr className="h-9 border-b border-border">
                              <th className="px-4 caption-tracking text-ink-3">
                                Date
                              </th>
                              <th className="px-4 caption-tracking text-ink-3">
                                Reason
                              </th>
                              <th className="px-4 caption-tracking text-ink-3 text-right">
                                Price
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {history.slice(0, 8).map((item) => (
                              <tr key={item.id} className="h-10">
                                <td className="px-4 font-mono text-[12px] text-ink-2">
                                  {item.start_date.slice(0, 16).replace('T', ' ')}
                                </td>
                                <td className="px-4 text-ink">
                                  {item.reason || '—'}
                                </td>
                                <td className="px-4 text-right font-medium tabular-nums">
                                  {formatMoney(item.price)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
