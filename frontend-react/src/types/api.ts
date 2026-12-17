export interface SalesTotals {
  units: number;
  revenue: number;
  average_price: number;
  cost: number;
  recommended_revenue: number;
}

export interface MonthlySales extends SalesTotals {
  month: string;
  weekly_revenue: number[];
}

export interface RegionalSales extends SalesTotals {
  city: string;
}

export interface DashboardOverviewResponse {
  start_date: string;
  end_date: string;
  first_sale_date: string;
  last_sale_date: string;
  totals: SalesTotals;
  previous: SalesTotals | null;
  monthly: MonthlySales[];
  regions: RegionalSales[];
}

export interface DashboardAlert {
  type: string;
  severity: 'low' | 'medium' | 'high' | string;
  message: string;
}

export interface DashboardSummaryResponse {
  forecast_status: string;
  alert_level: 'low' | 'medium' | 'high' | string;
  recommended_action: string;
  alerts: DashboardAlert[];
  predicted_demand: number | null;
  current_price: number | null;
  recommended_price: number | null;
  inventory_level: number | null;
}

export interface DashboardAlertsResponse {
  alerts: DashboardAlert[];
}

export interface ProductItem {
  product_id: string;
  name: string;
  category: string;
  current_price: number;
}

export interface ProductsResponse {
  status: string;
  products: ProductItem[];
}

export type PricingStrategy = 'base' | 'discount' | 'peak' | 'bundle';

export interface OptimizeAndSimulateRequest {
  product_id: string;
  pricing_strategy: PricingStrategy;
  base_price: number;
  expected_quantity: number;
  cost_per_unit: number;
  discount_percentage: number;
  is_peak_hour: boolean;
  peak_multiplier: number;
  bundle_product_prices?: number[] | null;
  bundle_discount_percentage: number;
}

export interface OptimizeAndSimulateResponse {
  status: string;
  product_id: string;
  pricing_strategy: string;
  base_price: number;
  optimized_price: number;
  expected_quantity: number;
  cost_per_unit: number;
  expected_revenue: number;
  total_cost: number;
  expected_profit: number;
  profit_margin_percentage: number;
  database_saved: boolean;
  recommendation_id: number;
  pricing_history_id: number;
}

export interface PricingHistoryItem {
  id: number;
  product_id: string;
  price: number;
  start_date: string;
  end_date: string | null;
  reason: string | null;
}

export interface PricingHistoryResponse {
  status: string;
  product_id: string;
  count: number;
  history: PricingHistoryItem[];
}

export interface RevenueSimulationRequest {
  price: number;
  expected_quantity: number;
  cost_per_unit: number;
}

export interface RevenueSimulationResponse {
  price: number;
  expected_quantity: number;
  cost_per_unit: number;
  expected_revenue: number;
  total_cost: number;
  expected_profit: number;
  profit_margin_percentage: number;
}

export type ForecastModelType = 'xgboost' | 'deep' | 'ensemble';

export interface ForecastResponse {
  status: string;
  product_id?: string;
  product_name?: string;
  category?: string;
  current_price?: number;
  days_ahead?: number;
  forecast_date?: string;
  last_observed_date?: string;
  predicted_demand?: number;
  horizon_demand?: number;
  recommended_price?: number;
  source?: string;
  database_saved?: boolean;
  feature_values?: Record<string, number>;
  message?: string;
}

export interface ForecastCompareModelResult {
  mae: number;
  wape: number | null;
  predictions: number[];
}

export interface ForecastComparePredictionRow {
  product_id: string;
  category: string;
  sale_date: string;
  actual: number;
  predictions: Record<string, number>;
}

export interface ForecastCompareResponse {
  status: string;
  category: string | null;
  rows_evaluated?: number;
  models?: Record<string, ForecastCompareModelResult>;
  unavailable_models?: Record<string, string>;
  predictions?: ForecastComparePredictionRow[];
  message?: string;
}

export interface ExplainabilityFeaturesRequest {
  previous_sales: number;
  lag_7_sales: number;
  day_of_week: number;
  month: number;
  is_holiday: number;
  price_trend: number;
  recommended_price_trend: number;
  day_of_week_sin: number;
  day_of_week_cos: number;
  month_sin: number;
  month_cos: number;
  week_of_year_sin: number;
  week_of_year_cos: number;
}

export interface ShapFeatureContribution {
  feature: string;
  value: number;
  shap_value: number;
  impact: 'positive' | 'negative' | 'neutral';
}

export interface ShapResponse {
  status: string;
  method: 'SHAP';
  prediction: number;
  base_value: number;
  features: ShapFeatureContribution[];
}

export interface LimeFeatureContribution {
  feature: string;
  weight: number;
  impact: 'positive' | 'negative' | 'neutral';
}

export interface LimeResponse {
  status: string;
  method: 'LIME';
  prediction: number;
  intercept?: number;
  features: LimeFeatureContribution[];
}

export interface HealthResponse {
  status: string;
}

export interface RedisHealthResponse {
  status: 'healthy' | 'unhealthy' | string;
  service: string;
  error?: string;
}
