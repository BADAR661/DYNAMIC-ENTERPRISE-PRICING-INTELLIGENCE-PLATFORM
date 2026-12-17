import { useState } from 'react';
import { ChevronDown, MapPin } from 'lucide-react';
import salesMap from '../../assets/pakistan-sales-map.svg';
import type { RegionalSales as Region } from '../../types/api';
import { money, number, percent } from './format';

const cityCoordinates: Record<string, [number, number]> = {
  Faisalabad: [73.09, 31.42],
  Islamabad: [73.05, 33.69],
  Karachi: [67.00, 24.86],
  Lahore: [74.36, 31.55],
  Peshawar: [71.52, 34.02],
};

export function RegionalSales({ regions }: { regions: Region[] }) {
  const [metric, setMetric] = useState<'revenue' | 'units'>('revenue');
  const [city, setCity] = useState('');
  const sorted = [...regions].sort((a, b) => b[metric] - a[metric]);
  const selected = sorted.find((row) => row.city === city) ?? sorted[0];
  const total = sorted.reduce((sum, row) => sum + row[metric], 0);
  const value = (region: Region) => metric === 'revenue' ? money.format(region.revenue) : number.format(region.units) + ' units';

  return (
    <section className="dashboard-panel region-panel" aria-labelledby="regions-heading">
      <div className="dashboard-panel-header">
        <h2 id="regions-heading">Sales by city</h2>
        <label className="dashboard-select compact-select">
          <select aria-label="Regional metric" value={metric} onChange={(event) => {
            setMetric(event.target.value === 'units' ? 'units' : 'revenue');
            setCity('');
          }}>
            <option value="revenue">Revenue</option>
            <option value="units">Units sold</option>
          </select>
          <ChevronDown size={13} aria-hidden="true" />
        </label>
      </div>

      <div className="sales-map">
        <img src={salesMap} alt="Map of Pakistan and surrounding countries" />
        {sorted.map((region) => {
          const coordinates = cityCoordinates[region.city];
          if (!coordinates) return null;
          const [longitude, latitude] = coordinates;
          const x = (210 + (longitude - 69) * 21.5) / 420 * 100;
          const y = (125 + (30 - latitude) * 17.6) / 248 * 100;
          const active = selected?.city === region.city;
          return (
            <button type="button" key={region.city} className="map-marker" aria-pressed={active}
              aria-label={`${region.city}, ${value(region)}`} style={{ left: `${x}%`, top: `${y}%` }}
              onClick={() => setCity(region.city)} title={region.city}>
              <span />
            </button>
          );
        })}
      </div>

      {selected ? (
        <div className="region-detail">
          <div className="region-detail-icon"><MapPin size={16} /></div>
          <label className="region-city-select">
            <span className="sr-only">Select city</span>
            <select value={selected.city} onChange={(event) => setCity(event.target.value)}>
              {sorted.map((row) => <option key={row.city} value={row.city}>{row.city}</option>)}
            </select>
            <ChevronDown size={12} aria-hidden="true" />
          </label>
          <div className="region-detail-amount" aria-live="polite">
            <strong>{value(selected)}</strong>
            <span>{total > 0 ? `${percent.format(selected[metric] / total)} of total` : 'Share unavailable'}</span>
          </div>
        </div>
      ) : <p className="dashboard-empty-note">No city sales in this period.</p>}
    </section>
  );
}
