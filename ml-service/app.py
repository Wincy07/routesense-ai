"""
RouteSense AI — Python ML & Monte Carlo Reliability Microservice.

Exposes HTTP JSON endpoints on port 8000:
  GET  /health          -> Service & model status
  GET  /metrics         -> Trained model MAE/RMSE/R² vs Baseline ETA & feature importances
  POST /predict         -> Predict delay & run Monte Carlo simulation for a batch of routes
  POST /retrain         -> Retrain the Random Forest model on demand

Uses FastAPI if installed, otherwise uses Starlette directly (which is the
exact ASGI engine powering FastAPI) so there are zero missing dependencies.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List

import numpy as np
import uvicorn
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from data_generator import FEATURE_COLUMNS, WEATHER_MAP, ROAD_TYPE_MAP
from random_forest_model import (
    RouteDelayModel,
    compute_delay_attribution,
    run_monte_carlo_simulation,
)
from train import METRICS_PATH, MODEL_PATH, train_and_evaluate

MODEL: RouteDelayModel | None = None
METRICS: Dict[str, Any] = {}


def load_or_train() -> None:
    global MODEL, METRICS
    if os.path.exists(MODEL_PATH) and os.path.exists(METRICS_PATH):
        try:
            MODEL = RouteDelayModel.load(MODEL_PATH)
            with open(METRICS_PATH, "r", encoding="utf-8") as f:
                METRICS = json.load(f)
            print(f"[RouteSense ML] Loaded saved model ({MODEL.backend})")
            return
        except Exception as exc:
            print(f"[RouteSense ML] Could not load saved model ({exc}); retraining...")
    METRICS = train_and_evaluate(n_samples=3500)
    MODEL = RouteDelayModel.load(MODEL_PATH)


def _normalize_features(raw: Dict[str, Any]) -> Dict[str, float]:
    weather_raw = raw.get("weather_code", raw.get("weatherCondition", "clear"))
    if isinstance(weather_raw, str):
        weather_code = float(WEATHER_MAP.get(weather_raw.lower(), 0))
    else:
        weather_code = float(weather_raw)

    road_raw = raw.get("road_type", raw.get("roadType", "arterial"))
    if isinstance(road_raw, str):
        road_type = float(ROAD_TYPE_MAP.get(road_raw.lower(), 1))
    else:
        road_type = float(road_raw)

    distance_km = max(0.5, float(raw.get("distance_km", raw.get("distanceKm", 8.0))))
    base_eta_min = max(1.0, float(raw.get("base_eta_min", raw.get("baseEtaMin", distance_km * 1.9))))

    return {
        "distance_km": distance_km,
        "base_eta_min": base_eta_min,
        "hour_of_day": float(raw.get("hour_of_day", raw.get("hourOfDay", 9.0))) % 24.0,
        "is_weekend": 1.0 if raw.get("is_weekend", raw.get("isWeekend", False)) else 0.0,
        "traffic_level": float(np.clip(float(raw.get("traffic_level", raw.get("trafficLevel", 0.45))), 0.0, 1.0)),
        "weather_code": float(np.clip(weather_code, 0, 5)),
        "rainfall_mm_h": max(0.0, float(raw.get("rainfall_mm_h", raw.get("rainfallMmH", 0.0)))),
        "visibility_km": float(np.clip(float(raw.get("visibility_km", raw.get("visibilityKm", 9.5))), 0.2, 15.0)),
        "incident_count": max(0.0, float(raw.get("incident_count", raw.get("incidentCount", 0)))),
        "incident_severity": float(np.clip(float(raw.get("incident_severity", raw.get("incidentSeverity", 0.0))), 0.0, 1.0)),
        "road_type": float(np.clip(road_type, 0, 3)),
        "junction_density": float(np.clip(float(raw.get("junction_density", raw.get("junctionDensity", 1.5))), 0.1, 6.0)),
        "historical_volatility": float(np.clip(float(raw.get("historical_volatility", raw.get("historicalVolatility", 0.22))), 0.05, 0.7)),
    }


async def health(request: Request) -> JSONResponse:
    return JSONResponse(
        {
            "status": "ok",
            "service": "RouteSense AI ML & Monte Carlo Engine",
            "modelLoaded": MODEL is not None,
            "backend": MODEL.backend if MODEL else None,
            "mae": METRICS.get("randomForest", {}).get("mae"),
            "baselineMae": METRICS.get("baselineEta", {}).get("mae"),
            "maeImprovementPct": METRICS.get("maeImprovementPct"),
        }
    )


async def metrics(request: Request) -> JSONResponse:
    if not METRICS:
        load_or_train()
    return JSONResponse(METRICS)


async def predict(request: Request) -> JSONResponse:
    global MODEL
    if MODEL is None:
        load_or_train()
    assert MODEL is not None

    try:
        payload = await request.json()
    except Exception:
        return JSONResponse({"error": "Invalid JSON payload"}, status_code=400)

    routes_in: List[Dict[str, Any]] = payload.get("routes", [])
    if not routes_in and "distanceKm" in payload or "distance_km" in payload:
        routes_in = [payload]

    if not routes_in:
        return JSONResponse({"error": "Provide a non-empty 'routes' array."}, status_code=400)

    deadline_minutes = payload.get("deadlineMinutes")
    n_simulations = int(np.clip(int(payload.get("nSimulations", 2000)), 400, 10000))

    normalized = [_normalize_features(r) for r in routes_in]
    X = np.array([[feat[col] for col in FEATURE_COLUMNS] for feat in normalized], dtype=np.float64)

    pred_delays, tree_stds = MODEL.predict_with_uncertainty(X)

    results = []
    for idx, (raw, feat, p_delay, t_std) in enumerate(zip(routes_in, normalized, pred_delays, tree_stds)):
        mc = run_monte_carlo_simulation(
            base_eta_min=feat["base_eta_min"],
            predicted_delay_min=float(p_delay),
            tree_std_min=float(t_std),
            features=feat,
            deadline_minutes=raw.get("deadlineMinutes", deadline_minutes),
            n_simulations=n_simulations,
            residual_std_floor=MODEL.residual_std_floor,
            residual_std_ratio=MODEL.residual_std_ratio,
            seed=2026 + idx * 97 + int(round(feat["hour_of_day"] * 10)),
        )
        attribution = compute_delay_attribution(feat, float(p_delay))
        results.append(
            {
                "routeId": raw.get("routeId", f"route-{idx + 1}"),
                "predictedDelayMin": round(float(p_delay), 1),
                "treeUncertaintyMin": round(float(t_std), 2),
                "attribution": attribution,
                "simulation": mc,
            }
        )

    return JSONResponse(
        {
            "model": MODEL.backend,
            "nSimulations": n_simulations,
            "predictions": results,
        }
    )


async def retrain(request: Request) -> JSONResponse:
    global MODEL, METRICS
    try:
        body = await request.json()
    except Exception:
        body = {}
    n_samples = int(np.clip(int(body.get("nSamples", 3500)), 1000, 10000))
    METRICS = train_and_evaluate(n_samples=n_samples)
    MODEL = RouteDelayModel.load(MODEL_PATH)
    return JSONResponse({"status": "retrained", "metrics": METRICS})


load_or_train()

app = Starlette(
    debug=False,
    routes=[
        Route("/health", health, methods=["GET"]),
        Route("/metrics", metrics, methods=["GET"]),
        Route("/predict", predict, methods=["POST"]),
        Route("/retrain", retrain, methods=["POST"]),
    ],
    middleware=[
        Middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_methods=["*"],
            allow_headers=["*"],
        )
    ],
)

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run(app, host="127.0.0.1", port=port)
