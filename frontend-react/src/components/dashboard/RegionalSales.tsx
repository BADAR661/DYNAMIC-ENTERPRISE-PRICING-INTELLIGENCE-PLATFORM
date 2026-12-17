import { useState } from 'react';
import { MapPin } from 'lucide-react';
import relief from '../../assets/pakistan-relief.webp';
import type { RegionalSales as Region } from '../../types/api';
import { Picker } from '../Picker';
import { money, number, percent } from './format';

// Orthographic relief from Natural Earth boundaries and Mapzen Terrarium elevation data.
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
        <Picker label="Regional metric" className="compact-picker" value={metric}
          options={[{ value: 'revenue', label: 'Revenue' }, { value: 'units', label: 'Units sold' }]}
          onChange={setMetric} />
      </div>

      <div className="sales-map">
        <img src={relief} alt="Relief map of Pakistan" title="Natural Earth boundaries · Mapzen elevation data" />
        {sorted.map((region) => {
          const coordinates = cityCoordinates[region.city];
          if (!coordinates) return null;
          const [longitude, latitude] = coordinates;
          // The camera looks north at 35°, centered on 69°E, 30.9°N.
          const x = 50 + (longitude - 69) * 0.866 / 19.95 * 100;
          const y = 50 - (latitude - 30.9) * 0.574 / 11.21 * 100;
          return (
            <button type="button" key={region.city} className="map-marker" data-city={region.city}
              aria-pressed={selected.city === region.city} aria-label={`${region.city}, ${value(region)}`}
              style={{ left: `${x}%`, top: `${y}%` }} onClick={() => setCity(region.city)}>
              <span className="map-pin" />
              <span className="map-label">{region.city}</span>
            </button>
          );
        })}
      </div>

      {selected ? (
        <div className="region-detail">
          <Picker label="Select city" className="city-picker" icon={<MapPin size={16} aria-hidden />}
            value={selected.city} onChange={setCity}
            options={sorted.map((row) => ({ value: row.city, label: row.city, detail: value(row) }))} />
          <div className="region-detail-amount" aria-live="polite">
            <strong>{value(selected)}</strong>
            <span>{total > 0 ? `${percent.format(selected[metric] / total)} of total` : 'Share unavailable'}</span>
          </div>
        </div>
      ) : <p className="dashboard-empty-note">No city sales in this period.</p>}
    </section>
  );
}
