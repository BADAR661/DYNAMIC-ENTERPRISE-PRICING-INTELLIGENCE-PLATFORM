# Enterprise Dynamic Pricing Intelligence Platform

An end-to-end machine learning application for demand forecasting and dynamic pricing optimization. The platform combines a FastAPI service, Streamlit dashboard, XGBoost and PyTorch forecasting models, Redis caching, SQLAlchemy persistence, and explainable AI tooling.

## Architecture

```text
Browser
  |
  v
Streamlit :8501  --->  FastAPI :8000  --->  SQLite database
                             |
                             +------------> Redis :6379
```

The Docker Compose setup runs the dashboard, API, and Redis together. The XGBoost model is included at `models/forecast_model.joblib`; the optional deep-learning model is saved at `models/forecast_model_dl.pt`. XGBoost remains the default until another model is selected.

## Features

- Product selection using original catalog names from `data/raw/products.csv`
- Demand forecasting with XGBoost, a PyTorch neural network, or a 50/50 ensemble
- Pricing optimization and revenue simulation
- SHAP and LIME explainability endpoints
- Redis-backed response caching with an in-memory fallback
- SQLite persistence for products, sales, forecasts, and recommendations
- Docker Compose development and deployment workflow

## Run With Docker Compose

Requirements: Docker Desktop with Compose enabled.

```powershell
docker compose up --build
```

Open the dashboard at <http://localhost:8501>.

The API is available at <http://localhost:8000/docs>.

Stop all services with:

```powershell
docker compose down
```

## Streamlit Community Cloud

Streamlit Community Cloud hosts the dashboard only. The FastAPI backend must
be deployed separately on a reachable HTTPS host such as Render, Railway, or
another container platform.

After pushing the repository to GitHub:

1. Create a Streamlit Community Cloud app from the repository.
2. Set the main file to `frontend/app.py`.
3. Add the backend URL in the app secrets:

```toml
API_BASE_URL = "https://your-fastapi-service.example.com"
```

The dashboard reads this secret automatically. Do not use `127.0.0.1` or
`localhost` for the cloud deployment.

The Compose services are:

- `frontend`: Streamlit dashboard on port 8501
- `backend`: FastAPI API on port 8000
- `redis`: Redis cache on port 6379

## Local Development

Create a virtual environment and install dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Start the API and dashboard in separate terminals when running without Docker:

```powershell
python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
streamlit run frontend/app.py
```

For local API access, the dashboard defaults to `http://127.0.0.1:8000`. Set `API_BASE_URL` when the API runs elsewhere.

### React dashboard

With the API running on port 8000, install the React dependencies and start Vite:

```sh
cd frontend-react
npm ci
npm run dev
```

Open <http://localhost:5173>. The overview uses historical sales and recommended
prices from the project's sample dataset, with forecast error reported by the
existing model comparison API. Set `PRICING_API_TARGET` to proxy to a different
backend during development, or set `VITE_API_BASE_URL` at build time for a
separately hosted API.

On Windows, if port 8000 is unavailable, run the following from the project
root after activating the Python environment.

```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8765 --reload
```

Keep the API running and start Vite in a second PowerShell window from the
project root. Stop any existing Vite process for this folder before installing
packages so Windows can replace the Rollup and esbuild binaries.

```powershell
Set-Location .\frontend-react
$env:PRICING_API_TARGET = "http://127.0.0.1:8765"
npm install
if ($LASTEXITCODE -eq 0) { npm run dev }
```

The dashboard remembers the light or dark appearance on this device. Use
the product menu to search by name or SKU. On a focused chart, use the
arrow keys to inspect individual values. The overview compares the last 90
catalog observations. The forecasting page shows the selected product's
estimate separately from the comparison over the last 30 catalog observations.

The Pakistan relief map uses [Natural Earth](https://www.naturalearthdata.com/)
boundaries and [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/).
The map and metric illustrations are bundled with the React app.

## Data and Model

- Raw catalog and source files are in `data/raw/`.
- Processed feature data is in `data/processed/`.
- The committed model is `models/forecast_model.joblib`.
- Train the independent deep-learning model with:

```powershell
python backend/services/forecasting/train_model_dl.py
```

- `GET /forecast?product_id=...&model=...` accepts `xgboost`, `deep`, or `ensemble`; `POST /forecast` also accepts `model` in its request body, and the dashboard's selector uses the same options.
- Forecast horizons are generated one day at a time from the latest observed daily sales. Missing days within the historical date range are treated as zero sales, future prices are held constant, and each predicted day feeds the next day's lag features. The response includes demand for the final day and cumulative predicted units across the selected horizon.
- `GET /forecast/compare?category=...` compares recent actuals using MAE and WAPE. Omit `category` to compare across all categories.
- To refresh the database from the catalog and processed data:

```powershell
python -m backend.database.seed_data
```

- To retrain the forecasting model:

```powershell
python backend/services/forecasting/train_model.py
```

Generated SQLite and MLflow files are intentionally excluded by `.gitignore`.

## Tests

```powershell
python -m pytest tests
```

## Repository Hygiene

Do not commit credentials, `.env` files, virtual environments, caches, local databases, or MLflow run output. Runtime configuration is supplied through environment variables such as `API_BASE_URL`, `REDIS_HOST`, and `REDIS_PORT`.
