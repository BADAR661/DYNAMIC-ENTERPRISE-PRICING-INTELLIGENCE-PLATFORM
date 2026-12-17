import { useEffect, useRef, useState } from 'react';
import type { MonthlySales, SalesTotals } from '../../types/api';
import { compactMoney, money, monthDate, monthName, monthTitle } from './format';

type Point = { x: number; y: number };

function smoothLine(points: Point[]) {
  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = points[index - 1];
    const middle = (point.x + previous.x) / 2;
    return `${path} C ${middle} ${previous.y}, ${middle} ${point.y}, ${point.x} ${point.y}`;
  }, '');
}

export function RevenueTrend({ months }: { months: MonthlySales[] }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [selectedMonth, setSelectedMonth] = useState('');
  const selectedIndex = months.findIndex(({ month }) => month === selectedMonth);
  const active = selectedIndex >= 0 ? selectedIndex : Math.floor((months.length - 1) / 2);
  const selected = months[active];

  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  const left = 49;
  const right = width - 9;
  const top = 20;
  const bottom = 199;
  const step = (right - left) / months.length;
  const maxValue = Math.max(1, ...months.flatMap((item) => [item.revenue, item.recommended_revenue]));
  const magnitude = 10 ** Math.floor(Math.log10(maxValue / 4));
  const interval = Math.ceil(maxValue / (4 * magnitude)) * magnitude;
  const y = (value: number) => bottom - (value / (interval * 4)) * (bottom - top);
  const x = (index: number) => left + step * (index + 0.5);
  const actual = months.map((item, i) => ({ x: x(i), y: y(item.revenue) }));
  const scenario = months.map((item, i) => ({ x: x(i), y: y(item.recommended_revenue) }));
  const area = smoothLine(scenario) + smoothLine([...actual].reverse()).replace(/^M/, ' L') + ' Z';
  const sampleWidth = Math.min(15, step / 6);
  const hideAlternateLabels = width / months.length < 44 && months.length > 5;

  return (
    <>
      <div className="dashboard-legend" aria-label="Chart series">
        <span><i className="legend-dot actual-dot" /> Actual revenue</span>
        <span><i className="legend-dot scenario-dot" /> Recommended prices</span>
        <span><i className="legend-dot weekly-dot" /> Weekly sales</span>
      </div>
      <div className="revenue-chart" ref={frame}>
        <svg viewBox={`0 0 ${width} 230`} role="group" aria-label="Monthly revenue and recommended-price scenario">
          <defs>
            <linearGradient id="revenue-area" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#b0a0f9" stopOpacity=".39" />
              <stop offset="1" stopColor="#cfc4fc" stopOpacity=".09" />
            </linearGradient>
            <linearGradient id="week-bar" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="var(--week-bar-top)" />
              <stop offset="1" stopColor="var(--week-bar-bottom)" />
            </linearGradient>
          </defs>
          {[4, 3, 2, 1, 0].map((tick) => (
            <g key={tick}>
              <line x1={left} x2={right} y1={y(tick * interval)} y2={y(tick * interval)} className="chart-grid" strokeDasharray={tick ? '3 5' : undefined} />
              <text x={left - 10} y={y(tick * interval) + 4} textAnchor="end" className="chart-axis">
                {tick ? compactMoney.format(tick * interval) : '$0'}
              </text>
            </g>
          ))}
          {months.map(({ month, weekly_revenue: weeks }, i) =>
            weeks.map((value, week) => (
              <rect key={`${month}-${week}`} x={x(i) + (week - 2) * sampleWidth - sampleWidth * 0.41} y={y(value)}
                width={sampleWidth * 0.82} height={bottom - y(value)} rx="2" fill="url(#week-bar)" />
            )),
          )}
          <path d={area} fill="url(#revenue-area)" />
          <path d={smoothLine(scenario)} className="scenario-line" />
          <path d={smoothLine(actual)} className="actual-line" />
          {months.map(({ month }, i) => (
            (!hideAlternateLabels || i % 2 === 0 || i === active) && (
              <text key={month} x={x(i)} y={221} textAnchor="middle" className={i === active ? 'chart-axis active' : 'chart-axis'}>
                {monthName.format(monthDate(month))}
              </text>
            )
          ))}
          <line x1={x(active)} x2={x(active)} y1={top - 2} y2={bottom} className="chart-cursor" />
          <circle cx={x(active)} cy={actual[active].y} r="9" className="chart-cursor-halo" />
          <circle cx={x(active)} cy={actual[active].y} r="4.5" className="chart-cursor-dot" />
          {months.map((item, index) => (
            <rect key={item.month} x={left + step * index} y={top} width={step} height={bottom - top}
              className="chart-target" role="button" tabIndex={0} aria-pressed={index === active}
              aria-label={`${monthTitle.format(monthDate(item.month))}, actual revenue ${money.format(item.revenue)}, at recommended prices ${money.format(item.recommended_revenue)}`}
              onPointerEnter={() => setSelectedMonth(item.month)} onFocus={() => setSelectedMonth(item.month)}
              onClick={() => setSelectedMonth(item.month)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setSelectedMonth(item.month);
                }
              }}
            />
          ))}
        </svg>
        <div className="chart-tooltip" aria-hidden="true" style={{
          left: Math.max(left, Math.min(x(active) + 11, width - 151)),
          top: Math.max(1, actual[active].y - 45),
        }}>
          <strong>{monthTitle.format(monthDate(selected.month))}</strong>
          <span><i className="legend-dot actual-dot" /> {money.format(selected.revenue)}</span>
        </div>
      </div>
    </>
  );
}

export function RevenueBuildUp({ totals }: { totals: SalesTotals }) {
  const { revenue, cost, recommended_revenue: recommended } = totals;
  const margin = revenue - cost;
  const impact = recommended - revenue;
  const steps = [
    { label: 'Cost of goods', value: cost, from: 0, to: cost },
    { label: 'Gross profit', value: margin, from: cost, to: revenue },
    { label: 'Sales revenue', value: revenue, from: 0, to: revenue },
    { label: 'Price impact', value: impact, from: revenue, to: recommended },
    { label: 'At recommended prices', value: recommended, from: 0, to: recommended },
  ];
  const scale = Math.max(1, revenue, cost, recommended);
  return (
    <div className="waterfall" aria-label="Revenue build-up, with volume held constant in the price scenario">
      {steps.map((step, index) => {
        const height = Math.abs(step.to - step.from) / scale * 100;
        const base = Math.min(step.from, step.to) / scale * 100;
        const incremental = index === 1 || index === 3;
        const label = incremental && step.value > 0 ? '+' + compactMoney.format(step.value) : compactMoney.format(step.value);
        return (
          <div className="waterfall-column" key={step.label} aria-label={`${step.label} ${money.format(step.value)}`} title={`${step.label} ${money.format(step.value)}`}>
            <div className="waterfall-plot">
              {index < steps.length - 1 && <div className="waterfall-connector" style={{ bottom: `${step.to / scale * 100}%` }} />}
              <div className={`waterfall-bar ${index === 4 ? 'final-bar' : ''} ${step.value < 0 ? 'negative-bar' : ''}`} style={{ bottom: `${base}%`, height: `${height}%` }} />
              <span className="waterfall-value" style={{ bottom: `calc(${base + height}% + 5px)` }}>{label}</span>
            </div>
            <span className="waterfall-label">{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}
