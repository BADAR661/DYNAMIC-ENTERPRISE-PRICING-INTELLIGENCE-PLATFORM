from datetime import date, timedelta
from pathlib import Path
from typing import Literal

import pandas as pd
from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from sqlalchemy import select

from backend.cache import get_cache, make_cache_key, set_cache
from backend.database.database import SessionLocal
from backend.database.models import (
    ForecastResult,
    PriceRecommendation,
    Product,
)
from backend.services.data_pipeline.feature_engineering import (
    build_future_forecast_row,
    prepare_forecasting_dataset,
)
from backend.services.forecasting.model_registry import (
    ModelUnavailableError,
    ensure_model_files,
    load_forecaster,
)


router = APIRouter(tags=["Forecasting"])


# ============================================================
# PATHS
# ============================================================

MODEL_PATH = (
    Path(__file__).resolve().parents[2]
    / "models"
    / "forecast_model.joblib"
)

DL_MODEL_PATH = (
    Path(__file__).resolve().parents[2]
    / "models"
    / "forecast_model_dl.pt"
)

DATA_PATH = (
    Path(__file__).resolve().parents[2]
    / "data"
    / "processed"
    / "enriched_pricing_dataset.csv"
)

PRODUCTS_PATH = (
    Path(__file__).resolve().parents[2]
    / "data"
    / "raw"
    / "products.csv"
)

HOLIDAYS_PATH = (
    Path(__file__).resolve().parents[2]
    / "data"
    / "raw"
    / "holidays.csv"
)

MLRUNS_PATH = (
    Path(__file__).resolve().parents[2]
    / "mlruns"
)


# ============================================================
# REQUEST MODEL
# ============================================================

class ForecastRequest(BaseModel):

    product_id: str = Field(
        ...,
        description="Product identifier for the forecast",
    )

    days_ahead: int = Field(
        default=7,
        ge=1,
        le=90,
        description="Forecast horizon in days",
    )

    previous_sales: float = Field(
        default=0.0,
        description="Most recent observed quantity",
    )

    day_of_week: int = Field(
        default=0,
        ge=0,
        le=6,
        description="Day of week encoded as 0-6",
    )

    month: int = Field(
        default=1,
        ge=1,
        le=12,
        description="Month of year",
    )

    is_holiday: int = Field(
        default=0,
        ge=0,
        le=1,
        description="Holiday indicator",
    )

    price_trend: float = Field(
        default=0.0,
        description="Price trend over the last step",
    )

    recommended_price_trend: float = Field(
        default=0.0,
        description="Recommended price trend over the last step",
    )

    lag_7_sales: float = Field(
        default=0.0,
        description="Sales from seven periods ago",
    )

    current_price: float = Field(
        default=0.0,
        ge=0,
        description="Current product price",
    )

    model: Literal["xgboost", "deep", "ensemble"] = Field(
        default="xgboost",
        description="Forecasting model to use",
    )


# ============================================================
# HEALTH
# ============================================================

@router.get("/health")
def forecasting_health() -> dict[str, str]:

    return {
        "status": "forecasting service ready"
    }


# ============================================================
# GET PRODUCT INFORMATION
# ============================================================

@router.get("/product/{product_id}")
def get_product(product_id: str) -> dict[str, object]:

    db = SessionLocal()

    try:

        product = db.scalar(
            select(Product).where(
                Product.product_id == product_id
            )
        )

        if product is None:

            return {
                "status": "product_not_found",
                "message": (
                    f"Product {product_id} "
                    "does not exist in the database."
                ),
            }

        return {
            "status": "success",
            "product_id": product.product_id,
            "name": product.name,
            "category": product.category,
            "current_price": product.current_price,
        }

    finally:

        db.close()


# ============================================================
# GET ALL PRODUCTS
# ============================================================

@router.get("/products")
def get_products() -> dict[str, object]:

    db = SessionLocal()

    try:

        products = db.scalars(
            select(Product).order_by(
                Product.product_id
            )
        ).all()

        return {
            "status": "success",
            "products": [
                {
                    "product_id": product.product_id,
                    "name": product.name,
                    "category": product.category,
                    "current_price": product.current_price,
                }
                for product in products
            ],
        }

    finally:

        db.close()


# ============================================================
# MAIN FORECAST ENDPOINT
# ============================================================

@router.post("/forecast")
def create_forecast(
    request: ForecastRequest,
) -> dict[str, object]:

    try:
        ensure_model_files(
            request.model,
            MODEL_PATH,
            DL_MODEL_PATH,
        )
    except ModelUnavailableError as error:
        return {
            "status": "model_not_trained",
            "message": str(error),
        }

    # ========================================================
    # 2. CACHE
    # ========================================================

    cache_key = make_cache_key(
        "forecast",
        request.model_dump(),
    )

    cached_result = get_cache(cache_key)

    if cached_result is not None:

        return cached_result

    # ========================================================
    # 3. DATABASE
    # ========================================================

    db = SessionLocal()

    try:

        product = db.scalar(
            select(Product).where(
                Product.product_id == request.product_id
            )
        )

        if product is None:

            return {
                "status": "product_not_found",
                "message": (
                    f"Product {request.product_id} "
                    "does not exist in the database."
                ),
            }

        forecaster = load_forecaster(
            request.model,
            MODEL_PATH,
            DL_MODEL_PATH,
        )

        # ====================================================
        # 5. USE DATABASE PRICE IF FRONTEND DOES NOT PROVIDE IT
        # ====================================================

        current_price = request.current_price

        if current_price <= 0:

            current_price = product.current_price

        # ====================================================
        # 6. BUILD INPUT ROW
        # ====================================================

        row = pd.Series(
            {
                "product_id": request.product_id,

                "previous_sales":
                    request.previous_sales,

                "day_of_week":
                    request.day_of_week,

                "month":
                    request.month,

                "is_holiday":
                    request.is_holiday,

                "price_trend":
                    request.price_trend,

                "recommended_price_trend":
                    request.recommended_price_trend,

                "lag_7_sales":
                    request.lag_7_sales,
            }
        )

        # 8. PREDICT
        # ====================================================

        prediction = max(
            0.0,
            round(
                forecaster.predict_row(row),
                2,
            ),
        )
        feature_values = forecaster.feature_values(row)

        # ====================================================
        # 9. RECOMMENDED PRICE
        # ====================================================

        recommended_price = None

        baseline_sales = max(
            request.previous_sales,
            1,
        )

        demand_gap = max(
            -0.15,
            min(
                0.15,
                (
                    prediction
                    - baseline_sales
                )
                / baseline_sales,
            ),
        )

        recommended_price = round(
            current_price
            * (1 + demand_gap),
            2,
        )

        # ====================================================
        # 10. FORECAST DATE
        # ====================================================

        forecast_date = (
            date.today()
            + timedelta(
                days=request.days_ahead
            )
        )

        # ====================================================
        # 11. SAVE FORECAST
        # ====================================================

        forecast_result = ForecastResult(
            product_id=request.product_id,
            forecast_date=forecast_date,
            predicted_demand=prediction,
            confidence=None,
            days_ahead=request.days_ahead,
        )

        db.add(
            forecast_result
        )

        # ====================================================
        # 12. SAVE PRICE RECOMMENDATION
        # ====================================================

        price_recommendation = PriceRecommendation(
            product_id=request.product_id,
            recommended_price=recommended_price,
            score=None,
            note=(
                "Generated from forecasted demand "
                "and current product price."
            ),
        )

        db.add(
            price_recommendation
        )

        db.commit()

        # ====================================================
        # 13. MLFLOW
        # ====================================================

        try:

            import mlflow

            MLRUNS_PATH.mkdir(
                parents=True,
                exist_ok=True,
            )

            tracking_uri = (
                MLRUNS_PATH
                .as_posix()
                .replace("\\", "/")
            )

            mlflow.set_tracking_uri(
                f"file:///{tracking_uri}"
            )

            mlflow.set_experiment(
                "dynamic-pricing-forecasting"
            )

            with mlflow.start_run(
                run_name=(
                    f"forecast_"
                    f"{request.product_id}"
                )
            ):

                mlflow.log_param(
                    "product_id",
                    request.product_id,
                )

                mlflow.log_param(
                    "product_name",
                    product.name,
                )

                mlflow.log_param(
                    "days_ahead",
                    request.days_ahead,
                )

                mlflow.log_metric(
                    "predicted_demand",
                    prediction,
                )

                mlflow.log_metric(
                    "recommended_price",
                    recommended_price,
                )

                if request.model in {"xgboost", "ensemble"}:
                    mlflow.log_artifact(str(MODEL_PATH))
                if request.model in {"deep", "ensemble"}:
                    mlflow.log_artifact(str(DL_MODEL_PATH))

        except Exception:

            # MLflow must never break forecasting.
            pass

        # ====================================================
        # 14. RESPONSE
        # ====================================================

        payload = {

            "status":
                "success",

            "product_id":
                product.product_id,

            "product_name":
                product.name,

            "category":
                product.category,

            "days_ahead":
                request.days_ahead,

            "forecast_date":
                forecast_date.isoformat(),

            "predicted_demand":
                prediction,

            "current_price":
                current_price,

            "recommended_price":
                recommended_price,

            "source":
                forecaster.name,

            "database_saved":
                True,

            "feature_values": feature_values,
        }

        # ====================================================
        # 15. CACHE
        # ====================================================

        set_cache(
            cache_key,
            payload,
        )

        return payload

    except Exception:

        db.rollback()

        raise

    finally:

        db.close()


# ============================================================
# DATASET-BASED PREDICTION
# ============================================================

@router.post("/predict")
def predict_forecast(
    product_id: str,
    days_ahead: int = Query(default=7, ge=1, le=90),
    model: Literal["xgboost", "deep", "ensemble"] = "xgboost",
) -> dict[str, object]:

    try:
        ensure_model_files(
            model,
            MODEL_PATH,
            DL_MODEL_PATH,
        )
    except ModelUnavailableError as error:
        return {
            "status": "model_not_trained",
            "message": str(error),
        }

    if not DATA_PATH.exists():

        return {
            "status": "data_missing",
            "message": (
                "Processed dataset not found"
            ),
        }

    # ========================================================
    # LOAD DATA
    # ========================================================

    sales = pd.read_csv(DATA_PATH)
    sales["sale_date"] = pd.to_datetime(
        sales["sale_date"],
        errors="coerce",
    )
    sales = sales.dropna(subset=["sale_date"])
    sales = sales[sales["sale_date"].dt.date <= date.today()]

    holidays = pd.read_csv(HOLIDAYS_PATH)

    prepared = prepare_forecasting_dataset(
        sales,
        holidays,
    )

    product_history = prepared[
        prepared["product_id"] == product_id
    ].sort_values("sale_date")

    if product_history.empty:

        return {
            "status": "no_data",
            "message": (
                f"No sales data for product "
                f"{product_id}"
            ),
        }

    # ========================================================
    # DATABASE PRODUCT
    # ========================================================

    db = SessionLocal()

    try:

        product = db.scalar(
            select(Product).where(
                Product.product_id == product_id
            )
        )

        if product is None:

            return {
                "status": "product_not_found",
                "message": (
                    f"Product {product_id} "
                    "does not exist."
                ),
            }

        forecaster = load_forecaster(
            model,
            MODEL_PATH,
            DL_MODEL_PATH,
        )

        today = date.today()
        forecast_date = today + timedelta(days=days_ahead)
        holiday_date_column = next(
            (
                column
                for column in ("holiday_date", "date")
                if column in holidays.columns
            ),
            holidays.columns[0],
        )
        holiday_dates = set(
            pd.to_datetime(
                holidays[holiday_date_column],
                errors="coerce",
            )
            .dropna()
            .dt.date
        )

        demand_history = product_history["quantity_sold"].astype(float).tolist()
        last_observed_date = pd.Timestamp(
            product_history.iloc[-1]["sale_date"]
        ).date()
        current_date = last_observed_date
        steps_to_forecast = (forecast_date - current_date).days
        if steps_to_forecast < 1:
            raise ValueError("Forecast date must follow the latest sales date.")

        row = product_history.iloc[-1].copy()
        prediction = 0.0
        horizon_demand = 0.0

        for _ in range(steps_to_forecast):
            target_date = current_date + timedelta(days=1)
            row = build_future_forecast_row(
                forecast_date=target_date,
                previous_sales=demand_history[-1] if demand_history else 0.0,
                lag_7_sales=(
                    demand_history[-7]
                    if len(demand_history) >= 7
                    else 0.0
                ),
                holiday_dates=holiday_dates,
            )
            prediction = max(
                0.0,
                round(forecaster.predict_row(row), 2),
            )
            demand_history.append(prediction)
            if target_date > today:
                horizon_demand += prediction
            current_date = target_date

        return {

            "status":
                "success",

            "product_id":
                product.product_id,

            "product_name":
                product.name,

            "category":
                product.category,

            "current_price":
                product.current_price,

            "days_ahead":
                days_ahead,

            "forecast_date":
                forecast_date.isoformat(),

            "last_observed_date":
                last_observed_date.isoformat(),

            "predicted_demand":
                prediction,

            "horizon_demand":
                round(horizon_demand, 2),

            "source": forecaster.name,
            "feature_values": forecaster.feature_values(row),
        }

    finally:

        db.close()


@router.get("/forecast/compare")
def compare_forecasts(
    category: str | None = None,
    limit: int = Query(default=30, ge=1, le=500),
) -> dict[str, object]:
    if not DATA_PATH.exists():
        return {
            "status": "data_missing",
            "message": "Processed dataset not found.",
        }

    if not HOLIDAYS_PATH.exists():
        return {
            "status": "data_missing",
            "message": "Holiday dataset not found.",
        }

    if not PRODUCTS_PATH.exists():
        return {
            "status": "data_missing",
            "message": "Product catalog not found.",
        }

    sales = pd.read_csv(DATA_PATH)
    holidays = pd.read_csv(HOLIDAYS_PATH)
    products = pd.read_csv(PRODUCTS_PATH)
    prepared = prepare_forecasting_dataset(sales, holidays)
    prepared = prepared.drop(columns=["category"], errors="ignore").merge(
        products[["product_id", "category"]].drop_duplicates("product_id"),
        on="product_id",
        how="left",
    )
    if category is not None:
        prepared = prepared[prepared["category"] == category]

    if prepared.empty:
        return {
            "status": "no_data",
            "message": "No actuals are available for this comparison.",
        }

    recent_actuals = prepared.sort_values("sale_date").tail(limit)
    model_results: dict[str, object] = {}
    available_models = {}
    unavailable_models = {}

    for model_name in ("xgboost", "deep"):
        try:
            available_models[model_name] = load_forecaster(
                model_name,
                MODEL_PATH,
                DL_MODEL_PATH,
            )
        except ModelUnavailableError as error:
            unavailable_models[model_name] = str(error)

    if "xgboost" in available_models and "deep" in available_models:
        available_models["ensemble"] = load_forecaster(
            "ensemble",
            MODEL_PATH,
            DL_MODEL_PATH,
        )
    else:
        unavailable_models["ensemble"] = (
            "Both XGBoost and deep-learning checkpoints are required."
        )

    absolute_errors: dict[str, list[float]] = {
        model_name: []
        for model_name in available_models
    }
    predictions: list[dict[str, object]] = []

    for _, row in recent_actuals.iterrows():
        actual = float(row["target_sales"])
        row_predictions: dict[str, float] = {}
        for model_name, forecaster in available_models.items():
            predicted = max(0.0, forecaster.predict_row(row))
            row_predictions[model_name] = round(predicted, 2)
            absolute_errors[model_name].append(abs(predicted - actual))

        predictions.append(
            {
                "product_id": str(row["product_id"]),
                "category": row["category"],
                "sale_date": pd.Timestamp(row["sale_date"]).date().isoformat(),
                "actual": actual,
                "predictions": row_predictions,
            }
        )

    actual_total = float(recent_actuals["target_sales"].abs().sum())
    for model_name, errors in absolute_errors.items():
        model_forecasts = [
            item["predictions"][model_name]
            for item in predictions
        ]
        model_results[model_name] = {
            "mae": float(sum(errors) / len(errors)),
            "wape": (
                float(sum(errors) / actual_total)
                if actual_total
                else None
            ),
            "predictions": model_forecasts,
        }

    return {
        "status": "success" if available_models else "model_not_trained",
        "category": category,
        "rows_evaluated": len(recent_actuals),
        "models": model_results,
        "unavailable_models": unavailable_models,
        "predictions": predictions,
    }


@router.get("/forecast")
def get_forecast(
    product_id: str,
    days_ahead: int = Query(default=7, ge=1, le=90),
    model: Literal["xgboost", "deep", "ensemble"] = "xgboost",
) -> dict[str, object]:
    return predict_forecast(
        product_id=product_id,
        days_ahead=days_ahead,
        model=model,
    )