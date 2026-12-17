from datetime import date
from pathlib import Path
from types import SimpleNamespace
import joblib
import pandas as pd
from fastapi.testclient import TestClient

from backend.main import app
from backend.api import forecasting


class DummyModel:
    def predict(self, X):
        return [3.5] * len(X)


class BatchModel:
    def predict(self, features):
        return [2.0] * len(features)


def test_forecast_endpoint_uses_each_future_day_and_recursive_demand(
    tmp_path,
    monkeypatch,
):
    class FixedDate(date):
        @classmethod
        def today(cls):
            return cls(2025, 1, 1)

    class DaySensitiveForecaster:
        name = "test"

        def predict_row(self, row):
            return float(row["day_of_week"] + row["previous_sales"])

        def feature_values(self, row):
            return {
                "day_of_week": float(row["day_of_week"]),
                "previous_sales": float(row["previous_sales"]),
            }

    class FakeSession:
        def scalar(self, _query):
            return SimpleNamespace(
                product_id="P001",
                name="Test product",
                category="Test",
                current_price=10.0,
            )

        def close(self):
            pass

    sales_path = tmp_path / "sales.csv"
    holidays_path = tmp_path / "holidays.csv"
    pd.DataFrame(
        [
            {
                "product_id": "P001",
                "sale_date": "2025-01-01",
                "quantity_sold": 5,
                "selling_price": 10.0,
                "recommended_price": 10.0,
            }
        ]
    ).to_csv(sales_path, index=False)
    pd.DataFrame(
        {
            "holiday_name": ["Test holiday"],
            "holiday_date": ["2025-01-02"],
        }
    ).to_csv(holidays_path, index=False)

    monkeypatch.setattr(forecasting, "date", FixedDate)
    monkeypatch.setattr(forecasting, "DATA_PATH", sales_path)
    monkeypatch.setattr(forecasting, "HOLIDAYS_PATH", holidays_path)
    monkeypatch.setattr(forecasting, "ensure_model_files", lambda *args: None)
    monkeypatch.setattr(
        forecasting,
        "load_forecaster",
        lambda *args: DaySensitiveForecaster(),
    )
    monkeypatch.setattr(forecasting, "SessionLocal", FakeSession)

    client = TestClient(app)
    one_day = client.get(
        "/forecast",
        params={"product_id": "P001", "days_ahead": 1},
    ).json()
    two_days = client.get(
        "/forecast",
        params={"product_id": "P001", "days_ahead": 2},
    ).json()

    assert one_day["forecast_date"] == "2025-01-02"
    assert two_days["forecast_date"] == "2025-01-03"
    assert two_days["last_observed_date"] == "2025-01-01"
    assert one_day["predicted_demand"] != two_days["predicted_demand"]
    assert two_days["horizon_demand"] > one_day["horizon_demand"]
    assert two_days["feature_values"]["previous_sales"] == one_day["predicted_demand"]


def test_forecast_endpoint_returns_prediction(tmp_path, monkeypatch):
    artifact_path = tmp_path / "forecast_model.joblib"
    joblib.dump({"model": DummyModel(), "features": ["previous_sales", "day_of_week", "month", "is_holiday", "price_trend", "recommended_price_trend"], "model_type": "dummy"}, artifact_path)

    monkeypatch.setattr(forecasting, "MODEL_PATH", artifact_path)
    monkeypatch.setattr(forecasting, "DATA_PATH", Path("data/processed/enriched_pricing_dataset.csv"))
    monkeypatch.setattr(forecasting, "HOLIDAYS_PATH", Path("data/raw/holidays.csv"))

    client = TestClient(app)
    response = client.post(
        "/forecast",
        json={
            "product_id": "P001",
            "days_ahead": 7,
            "previous_sales": 10,
            "day_of_week": 2,
            "month": 8,
            "is_holiday": 0,
            "price_trend": 0.01,
            "recommended_price_trend": 0.02,
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["predicted_demand"] == 3.5
    assert payload["product_id"] == "P001"


def test_deep_forecast_reports_missing_checkpoint(tmp_path, monkeypatch):
    monkeypatch.setattr(
        forecasting,
        "DL_MODEL_PATH",
        tmp_path / "forecast_model_dl.pt",
    )

    response = TestClient(app).get(
        "/forecast",
        params={
            "product_id": "P001",
            "model": "deep",
        },
    )

    assert response.status_code == 200
    assert response.json()["status"] == "model_not_trained"
    assert "train_model_dl.py" in response.json()["message"]


def test_compare_endpoint_reports_metrics_for_recent_actuals(
    tmp_path,
    monkeypatch,
):
    sales_path = tmp_path / "sales.csv"
    holidays_path = tmp_path / "holidays.csv"
    products_path = tmp_path / "products.csv"
    model_path = tmp_path / "forecast_model.joblib"
    deep_path = tmp_path / "forecast_model_dl.pt"

    rows = []
    for product_id in ("P001", "P002"):
        for day, quantity in enumerate((1, 3, 5), start=1):
            rows.append(
                {
                    "product_id": product_id,
                    "category": "Accessories",
                    "sale_date": f"2025-01-0{day}",
                    "quantity_sold": quantity,
                    "selling_price": 10.0,
                    "recommended_price": 10.0,
                }
            )
    pd.DataFrame(rows).to_csv(sales_path, index=False)
    pd.DataFrame({"date": []}).to_csv(holidays_path, index=False)
    pd.DataFrame(
        {
            "product_id": ["P001", "P002"],
            "category": ["Accessories", "Accessories"],
        }
    ).to_csv(products_path, index=False)
    joblib.dump(
        {
            "model": BatchModel(),
            "features": ["previous_sales"],
        },
        model_path,
    )
    monkeypatch.setattr(forecasting, "DATA_PATH", sales_path)
    monkeypatch.setattr(forecasting, "HOLIDAYS_PATH", holidays_path)
    monkeypatch.setattr(forecasting, "PRODUCTS_PATH", products_path)
    monkeypatch.setattr(forecasting, "MODEL_PATH", model_path)
    monkeypatch.setattr(forecasting, "DL_MODEL_PATH", deep_path)

    response = TestClient(app).get(
        "/forecast/compare",
        params={"category": "Accessories", "limit": 2},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["rows_evaluated"] == 2
    assert payload["models"]["xgboost"]["mae"] == 3.0
    assert payload["models"]["xgboost"]["wape"] == 0.6
    assert payload["predictions"][0]["category"] == "Accessories"
    assert "deep" in payload["unavailable_models"]
