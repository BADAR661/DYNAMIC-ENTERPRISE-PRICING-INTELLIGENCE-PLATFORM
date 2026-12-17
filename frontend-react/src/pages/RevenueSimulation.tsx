import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiHttpError, ApiUnreachableError } from '../api/client';
import { ApiUnreachablePanel } from '../components/ApiUnreachablePanel';
import { useConnection } from '../context/ConnectionContext';
import type { RevenueSimulationResponse } from '../types/api';

function formatMoney(value: number, decimals = 2): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

const SENSITIVITY_STEPS = [
  { factor: 0.9, label: '-10%' },
  { factor: 0.95, label: '-5%' },
  { factor: 1.0, label: 'Current' },
  { factor: 1.05, label: '+5%' },
  { factor: 1.1, label: '+10%' },
];

export function RevenueSimulation() {
  const { setIsConnected, markUpdated, refreshTick } = useConnection();

  const [priceInput, setPriceInput] = useState<string>('1000.00');
  const [qtyInput, setQtyInput] = useState<string>('120');
  const [costInput, setCostInput] = useState<string>('650.00');

  const [result, setResult] = useState<RevenueSimulationResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [unreachable, setUnreachable] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runSimulation = useCallback(
    async (price: number, expectedQuantity: number, costPerUnit: number) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await api.simulateRevenue({
          price: Math.max(0.01, price),
          expected_quantity: Math.max(0, Math.round(expectedQuantity)),
          cost_per_unit: Math.max(0, costPerUnit),
        });
        setResult(res);
        setUnreachable(false);
        setIsConnected(true);
        markUpdated();
      } catch (err) {
        if (err instanceof ApiUnreachableError) {
          setUnreachable(true);
          setIsConnected(false);
        } else if (err instanceof ApiHttpError) {
          setErrorMsg(err.detail);
        } else {
          setErrorMsg('Unable to simulate revenue.');
        }
      } finally {
        setLoading(false);
      }
    },
    [markUpdated, setIsConnected]
  );

  useEffect(() => {
    runSimulation(
      Number(priceInput) || 1000,
      Number(qtyInput) || 120,
      Number(costInput) || 650
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSimulation(
      Number(priceInput) || 0,
      Number(qtyInput) || 0,
      Number(costInput) || 0
    );
  };

  if (unreachable) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="text-[24px] leading-[32px] font-semibold text-ink tracking-[-0.01em]">
            Revenue Simulation
          </h1>
          <p className="mt-1 text-[14px] leading-[20px] text-ink-2">
            Check revenue, cost and profit for a price and quantity.
          </p>
        </header>
        <ApiUnreachablePanel
          onRetry={() =>
            runSimulation(
              Number(priceInput) || 1000,
              Number(qtyInput) || 120,
              Number(costInput) || 650
            )
          }
          retrying={loading}
        />
      </div>
    );
  }

  const revenue = result?.expected_revenue ?? 0;
  const cost = result?.total_cost ?? 0;
  const profit = result?.expected_profit ?? 0;
  const margin = result?.profit_margin_percentage ?? 0;

  const costShare = revenue > 0 ? Math.min(100, Math.max(0, (cost / revenue) * 100)) : 0;
  const profitShare = revenue > 0 ? Math.max(0, 100 - costShare) : 0;
  const costPerDollar = revenue > 0 ? cost / revenue : 0;
  const profitPerDollar = revenue > 0 ? profit / revenue : 0;

  return (
    <div className="space-y-6">
      {/* Subtitle */}
      <p className="text-[14px] leading-[20px] text-ink-2">
        Check revenue, cost and profit for a price and quantity.
      </p>

      {/* Inputs Panel */}
      <form
        onSubmit={handleSubmit}
        className="bg-panel border border-border rounded-xl shadow-card p-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_1fr_180px] gap-5 items-end">
          <div>
            <label
              htmlFor="sim-price"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Price
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-[14px] text-ink-3 select-none">
                $
              </span>
              <input
                id="sim-price"
                type="number"
                step="0.01"
                min="0.01"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                className="w-full h-10 pl-7 pr-3 rounded bg-panel border border-input-border text-[14px] text-ink tabular-nums"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sim-qty"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Quantity
            </label>
            <div className="relative flex items-center">
              <input
                id="sim-qty"
                type="number"
                step="1"
                min="0"
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                className="w-full h-10 pl-3 pr-14 rounded bg-panel border border-input-border text-[14px] text-ink tabular-nums"
              />
              <span className="absolute right-3 text-[13px] text-ink-3 select-none">
                units
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="sim-cost"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Cost per unit
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-[14px] text-ink-3 select-none">
                $
              </span>
              <input
                id="sim-cost"
                type="number"
                step="0.01"
                min="0"
                value={costInput}
                onChange={(e) => setCostInput(e.target.value)}
                className="w-full h-10 pl-7 pr-3 rounded bg-panel border border-input-border text-[14px] text-ink tabular-nums"
              />
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 px-4 rounded bg-accent text-white text-[14px] font-medium hover:bg-accent/90 disabled:opacity-60 transition-colors"
            >
              {loading ? 'Simulating...' : 'Simulate revenue'}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 p-3 rounded bg-danger/10 border border-danger/30 text-[13px] text-danger">
            {errorMsg}
          </div>
        )}
      </form>

      {/* Results Band */}
      <section className="bg-panel border border-border rounded grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border">
        <div className="p-5">
          <div className="text-[12px] leading-[16px] text-ink-2">Revenue</div>
          <div className="mt-1 text-[28px] leading-[32px] font-medium text-ink tabular-nums">
            {formatMoney(revenue)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-[12px] leading-[16px] text-ink-2">
            Total cost
          </div>
          <div className="mt-1 text-[28px] leading-[32px] font-medium text-ink tabular-nums">
            {formatMoney(cost)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-[12px] leading-[16px] text-ink-2">Profit</div>
          <div
            className={`mt-1 text-[28px] leading-[32px] font-medium tabular-nums ${
              profit >= 0 ? 'text-positive' : 'text-danger'
            }`}
          >
            {formatMoney(profit)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-[12px] leading-[16px] text-ink-2">
            Profit margin
          </div>
          <div
            className={`mt-1 text-[28px] leading-[32px] font-medium tabular-nums ${
              margin >= 0 ? 'text-positive' : 'text-danger'
            }`}
          >
            {margin.toFixed(1)}%
          </div>
        </div>
      </section>

      {/* Row Two */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Where the revenue goes (528px / 6 of 12 cols) */}
        <section className="lg:col-span-6 bg-panel border border-border rounded p-6">
          <h2 className="text-[16px] leading-[24px] font-semibold text-ink">
            Where the revenue goes
          </h2>

          {/* Full-width bracket */}
          <div className="mt-6">
            <div className="flex flex-col items-center mb-1.5">
              <span className="text-[12px] font-medium text-ink tabular-nums">
                Revenue {formatMoney(revenue)}
              </span>
              <div className="mt-1 w-full h-2 border-t border-x border-ink-3/60 rounded-t-sm" />
            </div>

            {/* Single horizontal stacked bar */}
            <div className="h-10 w-full rounded-sm overflow-hidden flex bg-gridline">
              <div
                className="h-full bg-bar-muted transition-all"
                style={{ width: `${costShare}%` }}
                title={`Cost: ${formatMoney(cost)}`}
              />
              {profit > 0 && (
                <div
                  className="h-full bg-accent transition-all"
                  style={{ width: `${profitShare}%` }}
                  title={`Profit: ${formatMoney(profit)}`}
                />
              )}
            </div>

            {/* Segment labels below bar */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
              <span className="text-ink-2">
                Cost {formatMoney(cost)} ({costShare.toFixed(1)}%)
              </span>
              <span
                className={`font-medium ${
                  profit >= 0 ? 'text-accent' : 'text-danger'
                }`}
              >
                Profit {formatMoney(profit)} ({margin.toFixed(1)}%)
              </span>
            </div>
          </div>

          <p className="mt-6 text-[13px] leading-[20px] text-ink-2 tabular-nums">
            For every $1.00 of revenue, {formatMoney(costPerDollar)} covers cost
            and {formatMoney(profitPerDollar)} is profit.
          </p>

          {/* Break-even & Profit Sensitivity Curve */}
          <div className="mt-6 pt-5 border-t border-border">
            <div className="flex items-baseline justify-between mb-3">
              <h3 className="text-[13px] font-semibold text-ink">
                Profit curve across price range
              </h3>
              <span className="text-[11px] text-ink-3 tabular-nums">
                Break-even: {formatMoney(result?.cost_per_unit ?? (Number(costInput) || 0))}
              </span>
            </div>
            <ProfitSensitivitySvg
              basePrice={result?.price ?? (Number(priceInput) || 1000)}
              quantity={result?.expected_quantity ?? (Number(qtyInput) || 120)}
              costPerUnit={result?.cost_per_unit ?? (Number(costInput) || 650)}
            />
          </div>
        </section>

        {/* Right: What if the price changes? (584px / 6 of 12 cols) */}
        <section className="lg:col-span-6 bg-panel border border-border rounded overflow-hidden">
          <div className="px-6 pt-5 pb-3 flex items-baseline justify-between gap-4">
            <h2 className="text-[16px] leading-[24px] font-semibold text-ink">
              What if the price changes?
            </h2>
            <span className="text-[12px] text-ink-2 tabular-nums">
              Quantity held at {result?.expected_quantity ?? 0} units.
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="h-9 border-y border-border">
                  <th className="pl-6 pr-2 caption-tracking text-ink-3">
                    Price
                  </th>
                  <th className="px-2 caption-tracking text-ink-3 text-right">
                    Revenue
                  </th>
                  <th className="px-2 caption-tracking text-ink-3 text-right">
                    Profit
                  </th>
                  <th className="pl-2 pr-6 caption-tracking text-ink-3 text-right">
                    Margin
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {SENSITIVITY_STEPS.map((step) => {
                  const baseP = result?.price ?? (Number(priceInput) || 1000);
                  const qty = result?.expected_quantity ?? (Number(qtyInput) || 0);
                  const unitCost = result?.cost_per_unit ?? (Number(costInput) || 0);

                  const rowPrice = baseP * step.factor;
                  const rowRev = rowPrice * qty;
                  const rowCost = unitCost * qty;
                  const rowProfit = rowRev - rowCost;
                  const rowMargin = rowRev > 0 ? (rowProfit / rowRev) * 100 : 0;
                  const isCurrent = step.factor === 1.0;

                  return (
                    <tr
                      key={step.label}
                      className={`h-12 ${isCurrent ? 'bg-accent/[0.08]' : ''}`}
                    >
                      <td className="pl-6 pr-2 tabular-nums">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-ink">
                            {formatMoney(rowPrice)}
                          </span>
                          {isCurrent ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-positive/10 text-positive">
                              Current
                            </span>
                          ) : (
                            <span className="text-[12px] text-ink-3">
                              {step.label}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 text-right tabular-nums text-ink">
                        {formatMoney(rowRev, 0)}
                      </td>
                      <td
                        className={`px-2 text-right tabular-nums font-medium ${
                          rowProfit >= 0 ? 'text-ink' : 'text-danger'
                        }`}
                      >
                        {formatMoney(rowProfit, 0)}
                      </td>
                      <td className="pl-2 pr-6 text-right tabular-nums text-ink">
                        {rowMargin.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function ProfitSensitivitySvg({
  basePrice,
  quantity,
  costPerUnit,
}: {
  basePrice: number;
  quantity: number;
  costPerUnit: number;
}) {
  const factors = [0.8, 0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15, 1.2];
  const points = factors.map((f) => {
    const p = basePrice * f;
    const profit = (p - costPerUnit) * quantity;
    return { factor: f, price: p, profit };
  });

  const minProfit = Math.min(0, ...points.map((pt) => pt.profit));
  const maxProfit = Math.max(1000, ...points.map((pt) => pt.profit));
  const range = Math.max(1, maxProfit - minProfit);

  const w = 480;
  const h = 110;
  const padX = 12;
  const padY = 14;
  const plotW = w - padX * 2;
  const plotH = h - padY * 2;

  const coords = points.map((pt, idx) => ({
    x: padX + (idx / (points.length - 1)) * plotW,
    y: padY + plotH - ((pt.profit - minProfit) / range) * plotH,
    ...pt,
  }));

  const zeroY = padY + plotH - ((0 - minProfit) / range) * plotH;
  const currentCoord = coords[4];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto overflow-visible">
      {/* Zero profit line */}
      <line
        x1={padX}
        y1={zeroY}
        x2={w - padX}
        y2={zeroY}
        className="stroke-border"
        strokeDasharray="3 3"
        strokeWidth={1}
      />
      <polyline
        fill="none"
        className="stroke-accent"
        strokeWidth={2}
        points={coords.map((c) => `${c.x},${c.y}`).join(' ')}
      />
      {currentCoord && (
        <circle
          cx={currentCoord.x}
          cy={currentCoord.y}
          r={4}
          className="fill-accent"
        />
      )}
      <text
        x={coords[0].x}
        y={h - 2}
        className="fill-ink-3"
        fontSize="10"
      >
        {formatMoney(coords[0].price, 0)}
      </text>
      <text
        x={currentCoord.x}
        y={h - 2}
        textAnchor="middle"
        className="fill-accent"
        fontSize="10"
        fontWeight={600}
      >
        {formatMoney(currentCoord.price, 0)}
      </text>
      <text
        x={coords[coords.length - 1].x}
        y={h - 2}
        textAnchor="end"
        className="fill-ink-3"
        fontSize="10"
      >
        {formatMoney(coords[coords.length - 1].price, 0)}
      </text>
    </svg>
  );
}
