from pathlib import Path

import mlflow
import numpy as np
import pandas as pd
import torch
from torch import nn

from backend.services.data_pipeline.feature_engineering import (
    prepare_forecasting_dataset,
)


ROOT = Path(__file__).resolve().parents[3]
DATA_PATH = ROOT / "data" / "processed" / "enriched_pricing_dataset.csv"
HOLIDAYS_PATH = ROOT / "data" / "raw" / "holidays.csv"
MODEL_PATH = ROOT / "models" / "forecast_model_dl.pt"
MLRUNS_PATH = ROOT / "mlruns"

FEATURE_COLUMNS = [
    "previous_sales",
    "lag_7_sales",
    "day_of_week",
    "month",
    "is_holiday",
    "price_trend",
    "recommended_price_trend",
    "day_of_week_sin",
    "day_of_week_cos",
    "month_sin",
    "month_cos",
    "week_of_year_sin",
    "week_of_year_cos",
]
HIDDEN_LAYERS = [64, 32]


def train_deep_model(epochs: int = 200) -> None:
    print("Loading dataset...")
    sales = pd.read_csv(DATA_PATH)
    holidays = pd.read_csv(HOLIDAYS_PATH)
    prepared = prepare_forecasting_dataset(sales, holidays)

    feature_columns = [
        column for column in FEATURE_COLUMNS if column in prepared.columns
    ]
    if not feature_columns:
        raise ValueError("The prepared dataset contains no supported features.")

    X = prepared[feature_columns].to_numpy(dtype=np.float32)
    y = prepared["target_sales"].to_numpy(dtype=np.float32)
    if len(X) < 10:
        raise ValueError(
            "Not enough data to create a reliable train/test split."
        )

    split_index = int(len(X) * 0.8)
    X_train, X_test = X[:split_index], X[split_index:]
    y_train, y_test = y[:split_index], y[split_index:]

    x_mean = X_train.mean(axis=0)
    x_scale = X_train.std(axis=0)
    x_scale[x_scale == 0] = 1.0
    y_mean = float(y_train.mean())
    y_scale = float(y_train.std())
    if y_scale == 0:
        y_scale = 1.0

    X_train_tensor = torch.tensor(
        (X_train - x_mean) / x_scale,
        dtype=torch.float32,
    )
    y_train_tensor = torch.tensor(
        ((y_train - y_mean) / y_scale).reshape(-1, 1),
        dtype=torch.float32,
    )
    X_test_tensor = torch.tensor(
        (X_test - x_mean) / x_scale,
        dtype=torch.float32,
    )

    torch.manual_seed(42)
    layers: list[nn.Module] = []
    input_size = len(feature_columns)
    for hidden_size in HIDDEN_LAYERS:
        layers.extend(
            [
                nn.Linear(input_size, hidden_size),
                nn.ReLU(),
            ]
        )
        input_size = hidden_size
    layers.append(nn.Linear(input_size, 1))
    model = nn.Sequential(*layers)

    optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
    loss_function = nn.MSELoss()
    model.train()
    for _ in range(epochs):
        optimizer.zero_grad()
        loss = loss_function(model(X_train_tensor), y_train_tensor)
        loss.backward()
        optimizer.step()

    model.eval()
    with torch.no_grad():
        predictions = (
            model(X_test_tensor).squeeze(1).numpy() * y_scale + y_mean
        )

    errors = predictions - y_test
    mse = float(np.mean(errors**2))
    rmse = float(np.sqrt(mse))
    mae = float(np.mean(np.abs(errors)))

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "model_state_dict": model.state_dict(),
            "feature_columns": feature_columns,
            "hidden_layers": HIDDEN_LAYERS,
            "x_mean": x_mean.tolist(),
            "x_scale": x_scale.tolist(),
            "y_mean": y_mean,
            "y_scale": y_scale,
        },
        MODEL_PATH,
    )
    print(f"Deep-learning checkpoint saved to: {MODEL_PATH}")
    print(f"Test MSE: {mse:.6f}")
    print(f"Test RMSE: {rmse:.6f}")
    print(f"Test MAE: {mae:.6f}")

    MLRUNS_PATH.mkdir(parents=True, exist_ok=True)
    mlflow.set_tracking_uri(MLRUNS_PATH.resolve().as_uri())
    mlflow.set_experiment("dynamic-pricing-forecasting")
    with mlflow.start_run(run_name="train_deep_mlp"):
        mlflow.log_params(
            {
                "model_type": "deep_mlp",
                "feature_count": len(feature_columns),
                "total_rows": len(X),
                "training_rows": len(X_train),
                "testing_rows": len(X_test),
                "train_test_ratio": "80/20",
                "epochs": epochs,
                "hidden_layers": str(HIDDEN_LAYERS),
                "learning_rate": 0.01,
            }
        )
        mlflow.log_metrics(
            {
                "test_mse": mse,
                "test_rmse": rmse,
                "test_mae": mae,
            }
        )
        mlflow.log_text("\n".join(feature_columns), "feature_columns.txt")
        mlflow.log_artifact(str(MODEL_PATH), artifact_path="checkpoint")
        print(f"MLflow run ID: {mlflow.active_run().info.run_id}")

    print("Deep-learning training completed successfully.")


if __name__ == "__main__":
    train_deep_model()
