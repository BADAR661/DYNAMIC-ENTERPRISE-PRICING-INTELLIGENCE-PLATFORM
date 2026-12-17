import { useEffect, useRef, useState, type MouseEvent } from 'react';

interface PlotSeries {
  name: string;
  color: string;
  values: number[];
  style?: 'area' | 'dashed';
}

interface TrendPlotProps {
  label: string;
  rows: { label: string; date: string }[];
  series: PlotSeries[];
  format: (value: number) => string;
  tickFormat: (value: number) => string;
  bars?: boolean;
  labelWidth?: number;
}

// Neighboring slopes keep the line inside the observed range at local peaks and troughs.
function trendPath(values: number[], left: number, step: number) {
  const slopes = values.slice(1).map((value, i) => value - values[i]);
  const tangents = values.map((_, index) => {
    const before = slopes[index - 1] ?? slopes[index];
    const after = slopes[index] ?? before;
    return before * after > 0 ? 2 * before * after / (before + after) : 0;
  });
  let path = `M ${left} ${values[0]}`;
  for (let i = 1; i < values.length; i++) {
    const x = left + step * i;
    path += ` C ${x - 2 * step / 3} ${values[i - 1] + tangents[i - 1] / 3} ${x - step / 3} ${values[i] - tangents[i] / 3} ${x} ${values[i]}`;
  }
  return path;
}

export function TrendPlot({ label, rows, series, format, tickFormat, bars = false, labelWidth = 40 }: TrendPlotProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 640, height: 250 });
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [rows.length > 0]);

  if (!rows.length) return <p className="dashboard-empty-note">No observations for this period.</p>;
  const { width, height } = size;
  const left = 54;
  const right = Math.max(left + 1, width - labelWidth / 2);
  const bottom = height - 32;
  const top = 14;
  const highest = Math.max(1, ...series.flatMap((item) => item.values));
  const unit = 10 ** Math.floor(Math.log10(highest / 4));
  const interval = Math.ceil(highest / (4 * unit)) * unit;
  const y = (value: number) => bottom - (bottom - top) * value / (4 * interval);
  const drawBars = bars || rows.length === 1;
  const step = (right - left) / (drawBars ? rows.length : rows.length - 1);
  const x = (i: number) => left + step * (drawBars ? i + .5 : i);
  const labelInterval = Math.max(1, Math.ceil(labelWidth / step));
  const selected = Math.min(index ?? 0, rows.length - 1);
  const selectedRow = rows[selected];
  const tipWidth = Math.min(238, width - 8);
  const tipLeft = x(selected) + tipWidth + 20 > width ? x(selected) - tipWidth - 14 : x(selected) + 14;
  const valueText = [
    selectedRow.date,
    ...series.map(({ values, name }) => `${name} ${format(values[selected])}`),
  ].join(', ');

  function selectPoint(event: MouseEvent<HTMLDivElement>) {
    const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
    setIndex(Math.max(0, Math.min(rows.length - 1, Math.round((offset - x(0)) / step))));
  }

  return (
    <div className="trend-plot" ref={frame} role="slider" tabIndex={0} aria-label={label}
      aria-valuemin={0} aria-valuemax={rows.length - 1} aria-valuenow={selected} aria-valuetext={valueText}
      onFocus={() => setIndex((current) => current ?? 0)}
      onBlur={() => setIndex(null)}
      onPointerMove={selectPoint}
      onClick={(event) => { if (event.detail !== 0) selectPoint(event); }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') setIndex(null); }}
      onKeyDown={(event) => {
        const destinations: Record<string, number> = {
          ArrowLeft: selected - 1, ArrowDown: selected - 1, Home: 0,
          ArrowRight: selected + 1, ArrowUp: selected + 1, End: rows.length - 1,
        };
        if (event.key === 'Escape') setIndex(null);
        if (event.key in destinations) {
          event.preventDefault();
          setIndex(Math.max(0, Math.min(destinations[event.key], rows.length - 1)));
        }
      }}>
      <svg width={width} height={height} aria-hidden>
        <defs>
          <linearGradient id="trend-area" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={series[0].color} stopOpacity=".21" />
            <stop offset="1" stopColor={series[0].color} stopOpacity=".01" />
          </linearGradient>
        </defs>
        {[4, 3, 2, 1, 0].map((tick) => (
          <g key={tick}>
            <line x1={left} x2={right} y1={y(tick * interval)} y2={y(tick * interval)} className="chart-grid" strokeDasharray={tick ? '3 4' : undefined} />
            <text x={left - 12} y={y(tick * interval) + 4} textAnchor="end" className="chart-axis">
              {tickFormat(tick * interval)}
            </text>
          </g>
        ))}
        {series.map(({ name, values: points, color, style }, seriesIndex) => {
          const values = points.map(y);
          if (drawBars) {
            const barWidth = Math.min(48, step * .7 / series.length);
            return values.map((value, i) => (
              <rect key={name + i} x={x(i) + (seriesIndex - series.length / 2) * barWidth} y={value}
                width={barWidth * .92} height={bottom - value} fill={color} rx={Math.min(4, barWidth / 4)} />
            ));
          }
          const path = trendPath(values, left, step);
          return (
            <g key={name}>
              {style === 'area' && <path d={`${path} L ${right} ${bottom} H ${left} Z`} fill="url(#trend-area)" />}
              <path d={path} fill="none" stroke={color} strokeWidth={style === 'area' ? 2.75 : 2}
                strokeLinecap="round" strokeDasharray={style === 'dashed' ? '5 5' : undefined} />
              {values.map((value, i) => (
                <circle key={i} cx={x(i)} cy={value} r={i === index ? 5 : style === 'area' ? 3.5 : 0}
                  stroke="rgb(var(--bg-panel))" strokeWidth={1.75} fill={color} />
              ))}
            </g>
          );
        })}
        {rows.map(({ label }, i) => i % labelInterval === 0 && (
          <text key={i} x={x(i)} y={height - 6} textAnchor="middle" className="chart-axis">{label}</text>
        ))}
        {index != null && <line x1={x(selected)} x2={x(selected)} y1={top} y2={bottom} className="chart-cursor" />}
      </svg>
      {index != null && (
        <div className="chart-tooltip" aria-hidden style={{ left: Math.max(4, tipLeft), width: tipWidth }}>
          <strong>{selectedRow.date}</strong>
          {series.map(({ name, color, values }) => (
            <div key={name}><i style={{ background: color }} />{name}
              <b>{format(values[selected])}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
