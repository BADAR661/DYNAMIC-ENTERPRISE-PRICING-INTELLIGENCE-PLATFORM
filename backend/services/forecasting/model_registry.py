from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import joblib
import pandas as pd

from backend.services.data_pipeline.feature_engineering import (
    build_feature_vector,
)


DEFAULT_FEATURES = [
    "previous_sales",
    "day_of_week",
    "month",
    "is_holiday",
    "price_trend",
    "recommended_price_trend",
]


class ModelUnavailableError(RuntimeError):
    """Raised when a requested forecasting model is not available."""


@dataclass
class ForecastModel:
    name: str
    feature_columns: list[str]
    predict_row_func: Callable[[pd.Series], float]

    def predict_row(self, row: pd.Series) -> float:
        return float(self.predict_row_func(row))

    def feature_values(self, row: pd.Series) -> dict[str, float]:
        values = build_feature_vector(row, self.feature_columns)
        return {
            name: value
            for name, value in zip(self.feature_columns, values)
        }


def ensure_model_files(
    model_name: str,
    xgboost_path: Path,
    deep_path: Path,
) -> None:
    if model_name == "xgboost":
        paths = ((xgboost_path, "XGBoost", "train_model.py"),)
    elif model_name == "deep":
        paths = ((deep_path, "deep-learning", "train_model_dl.py"),)
    elif model_name == "ensemble":
        paths = (
            (xgboost_path, "XGBoost", "train_model.py"),
            (deep_path, "deep-learning", "train_model_dl.py"),
        )
    else:
        raise ValueError(f"Unsupported forecasting model: {model_name}")

    for model_path, label, training_script in paths:
        if not model_path.exists():
            raise ModelUnavailableError(
                f"The {label} checkpoint is missing. Train it with "
                f"backend/services/forecasting/{training_script}."
            )


def _load_xgboost_model(model_path: Path) -> ForecastModel:
    if not model_path.exists():
        raise ModelUnavailableError(
            "The XGBoost checkpoint is missing. Train it with "
            "backend/services/forecasting/train_model.py."
        )

    artifact = joblib.load(model_path)
    model = artifact["model"]
    feature_columns = artifact.get("features", DEFAULT_FEATURES)

    def predict(row: pd.Series) -> float:
        features = build_feature_vector(row, feature_columns)
        return float(model.predict([features])[0])

    return ForecastModel(
        name=artifact.get("model_type", "xgboost"),
        feature_columns=feature_columns,
        predict_row_func=predict,
    )


def _load_deep_model(model_path: Path) -> ForecastModel:
    if not model_path.exists():
        raise ModelUnavailableError(
            "The deep-learning checkpoint is missing. Train it with "
            "backend/services/forecasting/train_model_dl.py."
        )

    try:
        import torch
        from torch import nn
    except (ImportError, OSError) as error:
        raise ModelUnavailableError(
            "PyTorch could not be imported. Install a working PyTorch runtime "
            "to load the deep-learning model."
        ) from error

    checkpoint = torch.load(
        model_path,
        map_location="cpu",
        weights_only=True,
    )
    feature_columns = checkpoint["feature_columns"]
    hidden_layers = checkpoint["hidden_layers"]

    layers: list[nn.Module] = []
    input_size = len(feature_columns)
    for hidden_size in hidden_layers:
        layers.extend(
            [
                nn.Linear(input_size, hidden_size),
                nn.ReLU(),
            ]
        )
        input_size = hidden_size
    layers.append(nn.Linear(input_size, 1))

    model = nn.Sequential(*layers)
    model.load_state_dict(checkpoint["model_state_dict"])
    model.eval()

    x_mean = torch.tensor(checkpoint["x_mean"], dtype=torch.float32)
    x_scale = torch.tensor(checkpoint["x_scale"], dtype=torch.float32)
    y_mean = float(checkpoint["y_mean"])
    y_scale = float(checkpoint["y_scale"])

    def predict(row: pd.Series) -> float:
        features = build_feature_vector(row, feature_columns)
        inputs = torch.tensor([features], dtype=torch.float32)
        normalized_inputs = (inputs - x_mean) / x_scale
        with torch.no_grad():
            normalized_prediction = float(model(normalized_inputs)[0, 0])
        return normalized_prediction * y_scale + y_mean

    return ForecastModel(
        name="deep",
        feature_columns=feature_columns,
        predict_row_func=predict,
    )


def load_forecaster(
    model_name: str,
    xgboost_path: Path,
    deep_path: Path,
) -> ForecastModel:
    ensure_model_files(model_name, xgboost_path, deep_path)

    if model_name == "xgboost":
        return _load_xgboost_model(xgboost_path)

    if model_name == "deep":
        return _load_deep_model(deep_path)

    if model_name == "ensemble":
        xgboost_model = _load_xgboost_model(xgboost_path)
        deep_model = _load_deep_model(deep_path)
        return ForecastModel(
            name="ensemble",
            feature_columns=list(
                dict.fromkeys(
                    xgboost_model.feature_columns
                    + deep_model.feature_columns
                )
            ),
            predict_row_func=lambda row: (
                xgboost_model.predict_row(row)
                + deep_model.predict_row(row)
            )
            / 2,
        )

    raise ValueError(f"Unsupported forecasting model: {model_name}")
