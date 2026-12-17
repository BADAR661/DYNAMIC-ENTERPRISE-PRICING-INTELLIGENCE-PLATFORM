import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { useConnection } from '../context/ConnectionContext';

interface ServiceRow {
  service: string;
  role: string;
  location: string;
  locationMono: boolean;
  statusLabel: string;
  statusTone: 'positive' | 'danger' | 'neutral';
  details: string;
  rowTint?: 'danger' | 'neutral';
}

function formatTimeHMS(date: Date): string {
  return [
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0'),
  ].join(':');
}

export function SystemHealth() {
  const { setIsConnected, markUpdated, refreshTick } = useConnection();

  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [redisOffline, setRedisOffline] = useState<boolean>(false);
  const [apiOffline, setApiOffline] = useState<boolean>(false);
  const [lastChecked, setLastChecked] = useState<Date>(new Date());
  const [loading, setLoading] = useState<boolean>(true);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(false);

  const checkAll = useCallback(async () => {
    setLoading(true);
    const start = performance.now();
    let apiOk = false;
    let latencyMs = 0;

    try {
      await api.getHealth();
      latencyMs = Math.max(1, Math.round(performance.now() - start));
      apiOk = true;
      setApiOffline(false);
      setIsConnected(true);
      markUpdated();
    } catch {
      apiOk = false;
      setApiOffline(true);
      setIsConnected(false);
    }

    let redisOk = false;
    let redisDetail = 'Connection refused';
    let productCount: number | null = null;
    let dlAvailable = false;
    let dlReason = 'PyTorch is not installed';

    if (apiOk) {
      const [redisRes, prodRes, cmpRes] = await Promise.allSettled([
        api.getRedisHealth(),
        api.getProducts(),
        api.compareForecasts(5),
      ]);

      if (redisRes.status === 'fulfilled') {
        redisOk = redisRes.value.status === 'healthy';
        redisDetail = redisOk
          ? 'Connected'
          : redisRes.value.error || 'Connection refused';
      }

      if (prodRes.status === 'fulfilled') {
        productCount = prodRes.value.products?.length ?? 0;
      }

      if (cmpRes.status === 'fulfilled') {
        dlAvailable = Boolean(cmpRes.value.models?.deep);
        if (!dlAvailable && cmpRes.value.unavailable_models?.deep) {
          dlReason = cmpRes.value.unavailable_models.deep;
        }
      }
    }

    setRedisOffline(!redisOk);
    setLastChecked(new Date());

    const builtRows: ServiceRow[] = [
      {
        service: 'FastAPI',
        role: 'API',
        location: '127.0.0.1:8000',
        locationMono: true,
        statusLabel: apiOk ? 'Online' : 'Offline',
        statusTone: apiOk ? 'positive' : 'danger',
        details: apiOk
          ? `Responded 200 OK in ${latencyMs} ms`
          : 'Connection refused',
        rowTint: apiOk ? undefined : 'danger',
      },
      {
        service: 'Redis',
        role: 'Cache',
        location: 'localhost:6379',
        locationMono: true,
        statusLabel: redisOk ? 'Online' : 'Offline',
        statusTone: redisOk ? 'positive' : 'danger',
        details: redisDetail,
        rowTint: redisOk ? undefined : 'danger',
      },
      {
        service: 'SQLite',
        role: 'Database',
        location: 'dynamic_pricing.db',
        locationMono: true,
        statusLabel: apiOk ? 'Active' : 'Unavailable',
        statusTone: apiOk ? 'positive' : 'neutral',
        details:
          productCount != null ? `${productCount} products` : 'API offline',
      },
      {
        service: 'XGBoost',
        role: 'Forecast model',
        location: 'models/forecast_model.joblib',
        locationMono: true,
        statusLabel: apiOk ? 'Ready' : 'Unavailable',
        statusTone: apiOk ? 'positive' : 'neutral',
        details: 'Default model',
      },
      {
        service: 'Deep Learning (MLP)',
        role: 'Forecast model',
        location: 'models/forecast_model_dl.pt',
        locationMono: true,
        statusLabel: dlAvailable ? 'Ready' : 'Unavailable',
        statusTone: dlAvailable ? 'positive' : 'neutral',
        details: dlAvailable ? 'PyTorch checkpoint loaded' : dlReason,
        rowTint: dlAvailable ? undefined : 'neutral',
      },
      {
        service: 'SHAP',
        role: 'Explainability',
        location: 'In process',
        locationMono: false,
        statusLabel: apiOk ? 'Ready' : 'Unavailable',
        statusTone: apiOk ? 'positive' : 'neutral',
        details: '-',
      },
      {
        service: 'LIME',
        role: 'Explainability',
        location: 'In process',
        locationMono: false,
        statusLabel: apiOk ? 'Ready' : 'Unavailable',
        statusTone: apiOk ? 'positive' : 'neutral',
        details: '-',
      },
      {
        service: 'MLflow',
        role: 'Experiment tracking',
        location: 'mlruns/',
        locationMono: true,
        statusLabel: apiOk ? 'Integrated' : 'Unavailable',
        statusTone: apiOk ? 'positive' : 'neutral',
        details: '-',
      },
    ];

    setRows(builtRows);
    setLoading(false);
  }, [markUpdated, setIsConnected]);

  useEffect(() => {
    checkAll();
  }, [checkAll, refreshTick]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(checkAll, 10000);
    return () => window.clearInterval(id);
  }, [autoRefresh, checkAll]);

  const healthyCount = rows.filter((r) => r.statusTone === 'positive').length;
  const attentionCount = rows.length - healthyCount;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-[14px] leading-[20px] text-ink-2">
          Status of the services behind the pricing platform.
        </p>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-[12px] text-ink-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="w-3.5 h-3.5 accent-accent rounded"
            />
            <span>Auto-refresh (10s)</span>
          </label>
          <span className="text-[12px] text-ink-2 tabular-nums">
            Last checked {formatTimeHMS(lastChecked)}
          </span>
          <button
            type="button"
            onClick={checkAll}
            disabled={loading}
            className="h-10 px-3.5 rounded bg-panel border border-input-border text-[13px] font-medium text-ink inline-flex items-center gap-2 hover:bg-page disabled:opacity-60 transition-colors"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
            <span>Refresh status</span>
          </button>
        </div>
      </header>

      {/* Attention Banner (Problems First) */}
      {(apiOffline || redisOffline) && (
        <section
          role="status"
          className="bg-warning/10 border border-warning/40 rounded p-4 flex items-start gap-3"
        >
          <AlertTriangle
            className="w-5 h-5 text-warning shrink-0 mt-0.5"
            strokeWidth={1.5}
          />
          <div className="text-[14px] leading-[20px]">
            <div className="font-semibold text-ink">
              {apiOffline ? 'FastAPI backend is offline.' : 'Redis is offline.'}
            </div>
            <p className="text-ink-2 mt-0.5">
              {apiOffline
                ? 'Start the backend with python -m uvicorn backend.main:app --port 8000 to restore live pricing and forecast endpoints.'
                : 'The API is using an in-memory cache. Results are still correct, but the cache is not shared between instances and is cleared on restart.'}
            </p>
          </div>
        </section>
      )}

      {/* Summary Line */}
      <div className="text-[14px] leading-[20px] text-ink-2 tabular-nums">
        <span>{rows.length} services</span>
        <span className="mx-2">-</span>
        <span>{healthyCount} healthy</span>
        <span className="mx-2">-</span>
        <span className="font-medium text-ink">
          {attentionCount} need attention
        </span>
      </div>

      {/* Services Table */}
      <section className="bg-panel border border-border rounded-xl shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px] leading-[20px]">
            <thead>
              <tr className="h-10 border-b border-border">
                <th className="pl-6 pr-3 caption-tracking text-ink-3">
                  Service
                </th>
                <th className="px-3 caption-tracking text-ink-3">Role</th>
                <th className="px-3 caption-tracking text-ink-3">Location</th>
                <th className="px-3 caption-tracking text-ink-3">Status</th>
                <th className="pl-3 pr-6 caption-tracking text-ink-3">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => {
                const dotClass =
                  row.statusTone === 'positive'
                    ? 'bg-positive'
                    : row.statusTone === 'danger'
                    ? 'bg-danger'
                    : 'bg-ink-3';

                const rowBg =
                  row.rowTint === 'danger'
                    ? 'bg-danger/[0.05]'
                    : row.rowTint === 'neutral'
                    ? 'bg-page/60'
                    : '';

                return (
                  <tr key={row.service} className={`h-[52px] ${rowBg}`}>
                    <td className="pl-6 pr-3 font-medium text-ink">
                      {row.service}
                    </td>
                    <td className="px-3 text-ink-2">{row.role}</td>
                    <td
                      className={`px-3 text-ink-2 ${
                        row.locationMono ? 'font-mono text-[12px]' : ''
                      }`}
                    >
                      {row.location}
                    </td>
                    <td className="px-3">
                      <span className="inline-flex items-center gap-2 text-ink">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`}
                          aria-hidden="true"
                        />
                        <span>{row.statusLabel}</span>
                      </span>
                    </td>
                    <td className="pl-3 pr-6 text-ink-2">{row.details}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
