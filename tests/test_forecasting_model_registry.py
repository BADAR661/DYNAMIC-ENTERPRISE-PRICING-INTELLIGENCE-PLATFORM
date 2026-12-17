from contextlib import nullcontext
import sys
from types import ModuleType, SimpleNamespace

import joblib
import pandas as pd
import pytest

from backend.services.forecasting.model_registry import (
    ModelUnavailableError,
    load_forecaster,
)


class ConstantModel:
    def predict(self, features):
        return [4.0] * len(features)


def test_deep_model_and_ensemble_use_independent_checkpoints(
    tmp_path,
    monkeypatch,
):
    xgboost_path = tmp_path / "forecast_model.joblib"
    deep_path = tmp_path / "forecast_model_dl.pt"
    deep_path.touch()
    joblib.dump(
        {
            "model": ConstantModel(),
            "features": ["previous_sales"],
        },
        xgboost_path,
    )

    class FakeTensor:
        def __init__(self, value):
            self.value = value

        def __sub__(self, other):
            assert isinstance(other, FakeTensor)
            return self

        def __truediv__(self, other):
            assert isinstance(other, FakeTensor)
            return self

        def __getitem__(self, key):
            assert key == (0, 0)
            return FakeTensor(0.0)

        def __float__(self):
            return float(self.value)

    class FakeSequential:
        def __init__(self, *layers):
            assert layers

        def load_state_dict(self, state_dict):
            assert isinstance(state_dict, dict)

        def eval(self):
            pass

        def __call__(self, inputs):
            assert isinstance(inputs, FakeTensor)
            assert len(inputs.value[0]) == 2
            return FakeTensor(0.0)

    checkpoint = {
        "model_state_dict": {},
        "feature_columns": ["previous_sales", "lag_7_sales"],
        "hidden_layers": [64, 32],
        "x_mean": [0.0, 0.0],
        "x_scale": [1.0, 1.0],
        "y_mean": 8.0,
        "y_scale": 2.0,
    }
    fake_torch = ModuleType("torch")
    fake_torch.float32 = object()

    def fake_tensor(value, dtype=None):
        assert dtype is fake_torch.float32
        return FakeTensor(value)

    def fake_load(path, map_location=None, weights_only=False):
        assert path == deep_path
        assert map_location == "cpu"
        assert weights_only
        return checkpoint

    def fake_linear(in_features, out_features):
        assert in_features > 0
        assert out_features > 0
        return object()

    fake_torch.tensor = fake_tensor
    fake_torch.load = fake_load
    fake_torch.no_grad = nullcontext
    fake_torch.nn = SimpleNamespace(
        Module=object,
        Linear=fake_linear,
        ReLU=lambda: object(),
        Sequential=FakeSequential,
    )
    monkeypatch.setitem(sys.modules, "torch", fake_torch)

    row = pd.Series({"previous_sales": 5.0, "lag_7_sales": 7.0})
    deep_model = load_forecaster("deep", xgboost_path, deep_path)
    ensemble_model = load_forecaster("ensemble", xgboost_path, deep_path)

    assert deep_model.predict_row(row) == 8.0
    assert ensemble_model.predict_row(row) == 6.0
    assert set(ensemble_model.feature_values(row)) == {
        "previous_sales",
        "lag_7_sales",
    }


def test_missing_deep_checkpoint_is_reported(tmp_path):
    with pytest.raises(ModelUnavailableError, match="train_model_dl.py"):
        load_forecaster(
            "deep",
            tmp_path / "forecast_model.joblib",
            tmp_path / "forecast_model_dl.pt",
        )
