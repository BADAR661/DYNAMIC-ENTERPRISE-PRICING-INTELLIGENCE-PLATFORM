import { useState } from 'react';
import { TrendPlot } from './TrendPlot';
import type { DashboardOverviewResponse, SalesTotals } from '../../types/api';
import { Picker } from '../Picker';
import { compactMoney, dateFromISO, dateLabel, money, monthDate, monthName, monthTitle, price } from './format';

const series = [
  { key: 'revenue', name: 'Actual revenue', style: 'area' },
  { key: 'recommended_revenue', name: 'At recommended prices', style: 'dashed' },
  { key: 'cost', name: 'Cost of goods', style: undefined },
] as const;

type SeriesKey = typeof series[number]['key'];
type Observation = {
  label: string;
  date: string;
  revenue: number;
  recommended_revenue?: number;
  cost?: number;
};

function getWeeks({ monthly, start_date, end_date }: DashboardOverviewResponse) {
  // The sales API splits each month into intervals starting on days 1, 8, 15, 22 and 29.
  const weeks: Observation[] = [];
  const rangeStart = dateFromISO(start_date).getTime();
  const rangeEnd = dateFromISO(end_date).getTime();
  for (const month of monthly) {
    const first = monthDate(month.month);
    const next = new Date(first);
    next.setUTCMonth(next.getUTCMonth() + 1, 0);
    const last = Math.min(next.getTime(), rangeEnd);
    month.weekly_revenue.forEach((revenue, index) => {
      const start = new Date(first);
      const end = new Date(first);
      start.setUTCDate(1 + index * 7);
      end.setUTCDate(7 + index * 7);
      const from = Math.max(start.getTime(), rangeStart);
      const to = Math.min(end.getTime(), last);
      if (from > to) return;
      const label = `${monthName.format(from)} ${new Date(from).getUTCDate()}`;
      weeks.push({
        label,
        date: from === to ? dateLabel.format(from) : `${label}–${new Date(to).getUTCDate()}, ${first.getUTCFullYear()}`,
        revenue,
      });
    });
  }
  return weeks;
}

export function RevenueTrend({ overview }: { overview: DashboardOverviewResponse }) {
  const [view, setView] = useState<'monthly' | 'weekly'>('monthly');
  const [hidden, setHidden] = useState<SeriesKey[]>([]);
  const weekly = view === 'weekly';
  const rows = weekly ? getWeeks(overview) : overview.monthly.map((item) => ({
    ...item, date: monthTitle.format(monthDate(item.month)), label: monthName.format(monthDate(item.month)),
  }));
  const available = weekly ? series.slice(0, 1) : series;
  const visible = available.filter(({ key }) => weekly || !hidden.includes(key));
  return (
    <section className="dashboard-panel trend-panel" aria-labelledby="trend-heading">
      <div className="dashboard-panel-header">
        <h2 id="trend-heading">Revenue trend</h2>
        <Picker label="Chart interval" className="compact-picker" value={view} onChange={setView}
          options={[{ value: 'monthly', label: 'Monthly' }, { value: 'weekly', label: 'Weekly' }]} />
      </div>
      <div className="dashboard-legend" aria-label="Chart series">
        {available.map(({ key, name }) => {
          const shown = weekly || !hidden.includes(key);
          return (
            <button key={key} type="button" aria-pressed={shown} disabled={shown && visible.length === 1}
              onClick={() => setHidden(shown ? [...hidden, key] : hidden.filter((item) => item !== key))}>
              <i style={{ background: `var(--series-${key})` }} />{name}
            </button>
          );
        })}
      </div>
      <TrendPlot
        key={overview.start_date + overview.end_date + view}
        label="Revenue trend by date"
        rows={rows}
        bars={weekly}
        labelWidth={weekly ? 64 : 40}
        format={price.format}
        tickFormat={compactMoney.format}
        series={visible.map(({ key, name, style }) => ({
          name, style, color: `var(--series-${key})`, values: rows.map((row) => row[key] ?? 0),
        }))}
      />
    </section>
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
    { label: 'Recommended', value: recommended, from: 0, to: recommended },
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
