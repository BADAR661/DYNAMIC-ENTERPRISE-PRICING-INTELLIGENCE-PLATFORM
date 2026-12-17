import type {
  DashboardAlertsResponse,
  DashboardOverviewResponse,
  DashboardSummaryResponse,
  ExplainabilityFeaturesRequest,
  ForecastCompareResponse,
  ForecastModelType,
  ForecastResponse,
  HealthResponse,
  LimeResponse,
  OptimizeAndSimulateRequest,
  OptimizeAndSimulateResponse,
  PricingHistoryResponse,
  ProductsResponse,
  RedisHealthResponse,
  RevenueSimulationRequest,
  RevenueSimulationResponse,
  ShapResponse,
} from '../types/api';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? '/api' : 'http://127.0.0.1:8000');

export class ApiUnreachableError extends Error {
  constructor(message = `Could not connect to ${API_BASE_URL}`) {
    super(message);
    this.name = 'ApiUnreachableError';
  }
}

export class ApiHttpError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiHttpError';
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 10000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const body = await response.json();
        if (body?.detail) {
          detail =
            typeof body.detail === 'string'
              ? body.detail
              : JSON.stringify(body.detail);
        }
      } catch {
        // ignore parse errors
      }
      throw new ApiHttpError(response.status, detail);
    }

    return (await response.json()) as T;
  } catch (err) {
    if (err instanceof ApiHttpError) {
      throw err;
    }
    throw new ApiUnreachableError(
      err instanceof Error ? err.message : 'Network error'
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export const api = {
  getHealth: () => request<HealthResponse>('/health', {}, 4000),
  getRedisHealth: () => request<RedisHealthResponse>('/health/redis', {}, 4000),

  getDashboardOverview: (months: number, productId: string, dates?: { start: string; end: string }) => {
    const params = new URLSearchParams({ months: String(months) });
    if (productId) params.set('product_id', productId);
    if (dates) {
      params.set('start_date', dates.start);
      params.set('end_date', dates.end);
    }
    return request<DashboardOverviewResponse>(`/dashboard/overview?${params}`);
  },

  getDashboardSummary: () =>
    request<DashboardSummaryResponse>('/dashboard/summary'),
  getDashboardAlerts: () =>
    request<DashboardAlertsResponse>('/dashboard/alerts'),

  getProducts: () => request<ProductsResponse>('/products'),

  optimizeAndSimulate: (payload: OptimizeAndSimulateRequest) =>
    request<OptimizeAndSimulateResponse>('/pricing/optimize-and-simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPricingHistory: (productId: string) =>
    request<PricingHistoryResponse>(
      `/pricing/history/${encodeURIComponent(productId)}`
    ),

  simulateRevenue: (payload: RevenueSimulationRequest) =>
    request<RevenueSimulationResponse>('/pricing/simulate-revenue', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getForecast: (
    productId: string,
    daysAhead: number,
    model: ForecastModelType
  ) =>
    request<ForecastResponse>(
      `/forecast?product_id=${encodeURIComponent(
        productId
      )}&days_ahead=${daysAhead}&model=${encodeURIComponent(model)}`,
      {},
      20000
    ),

  compareForecasts: (limit = 30, category?: string) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (category) params.set('category', category);
    return request<ForecastCompareResponse>(
      `/forecast/compare?${params.toString()}`,
      {},
      20000
    );
  },

  explainShap: (payload: ExplainabilityFeaturesRequest) =>
    request<ShapResponse>('/explainability/shap', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  explainLime: (payload: ExplainabilityFeaturesRequest) =>
    request<LimeResponse>('/explainability/lime', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
