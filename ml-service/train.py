"""
Train RouteSense AI Random Forest delay-prediction model and evaluate against
the conventional baseline ETA estimator (MAE, RMSE, R², P90 calibration).
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone

import numpy as np

from data_generator import FEATURE_COLUMNS, generate_dataset
from random_forest_model import RouteDelayModel

ARTIFACTS_DIR = os.path.join(os.path.dirname(__file__), "artifacts")
MODEL_PATH = os.path.join(ARTIFACTS_DIR, "routesense_rf.pkl")
METRICS_PATH = os.path.join(ARTIFACTS_DIR, "metrics.json")


def regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    err = y_true - y_pred
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    ss_res = float(np.sum(err ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2 = 1.0 - ss_res / ss_tot if ss_tot > 0 else 0.0
    mape = float(np.mean(np.abs(err) / np.maximum(y_true, 1.0))) * 100.0
    within_5 = float(np.mean(np.abs(err) <= 5.0)) * 100.0
    within_10 = float(np.mean(np.abs(err) <= 10.0)) * 100.0
    return {
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "r2": round(r2, 4),
        "mapePct": round(mape, 1),
        "within5MinPct": round(within_5, 1),
        "within10MinPct": round(within_10, 1),
    }


def train_and_evaluate(n_samples: int = 4000, seed: int = 42) -> dict:
    os.makedirs(ARTIFACTS_DIR, exist_ok=True)
    df = generate_dataset(n_samples=n_samples, seed=seed)

    X = df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    y_delay = df["actual_delay_min"].to_numpy(dtype=np.float64)
    base_eta = df["base_eta_min"].to_numpy(dtype=np.float64)
    baseline_eta = df["baseline_eta_min"].to_numpy(dtype=np.float64)
    y_total = df["actual_travel_min"].to_numpy(dtype=np.float64)

    # 80 / 20 train-test split
    rng = np.random.default_rng(seed)
    perm = rng.permutation(len(df))
    split = int(0.8 * len(df))
    train_idx, test_idx = perm[:split], perm[split:]

    X_train, y_train = X[train_idx], y_delay[train_idx]
    X_test, y_test = X[test_idx], y_delay[test_idx]
    base_test = base_eta[test_idx]
    baseline_test = baseline_eta[test_idx]
    total_test = y_total[test_idx]

    model = RouteDelayModel(use_sklearn=True, n_estimators=45, random_state=seed)
    model.fit(X_train, y_train)

    pred_delay_test, tree_std_test = model.predict_with_uncertainty(X_test)
    pred_total_test = base_test + pred_delay_test

    # Calibrate residual standard deviation ratio from held-out test residuals
    residuals = np.abs(y_test - pred_delay_test)
    model.residual_std_floor = round(float(np.percentile(residuals, 25)), 2)
    denom = np.maximum(pred_delay_test, 3.0)
    model.residual_std_ratio = round(float(np.clip(np.median(residuals / denom) * 1.4826, 0.18, 0.65)), 3)

    rf_metrics = regression_metrics(total_test, pred_total_test)
    baseline_metrics = regression_metrics(total_test, baseline_test)

    mae_improvement_pct = round(
        ((baseline_metrics["mae"] - rf_metrics["mae"]) / max(baseline_metrics["mae"], 0.01)) * 100.0,
        1,
    )

    # Sample scatter points for frontend actual-vs-predicted benchmark plot
    sample_idx = np.linspace(0, len(test_idx) - 1, min(60, len(test_idx)), dtype=int)
    validation_samples = [
        {
            "actual": round(float(total_test[i]), 1),
            "predicted": round(float(pred_total_test[i]), 1),
            "baseline": round(float(baseline_test[i]), 1),
            "trafficLevel": round(float(X_test[i, FEATURE_COLUMNS.index("traffic_level")]), 2),
        }
        for i in sample_idx
    ]

    # Condition-wise MAE comparison
    traffic_col = X_test[:, FEATURE_COLUMNS.index("traffic_level")]
    rain_col = X_test[:, FEATURE_COLUMNS.index("rainfall_mm_h")]
    inc_col = X_test[:, FEATURE_COLUMNS.index("incident_count")]
    scenarios = [
        ("Normal Traffic", (traffic_col < 0.45) & (rain_col < 1.0) & (inc_col == 0)),
        ("Peak Congestion", traffic_col >= 0.65),
        ("Rainy Weather", rain_col >= 5.0),
        ("Active Incidents", inc_col >= 1),
    ]
    scenario_breakdown = []
    for label, mask in scenarios:
        if mask.sum() >= 10:
            rf_mae = float(np.mean(np.abs(total_test[mask] - pred_total_test[mask])))
            bl_mae = float(np.mean(np.abs(total_test[mask] - baseline_test[mask])))
            scenario_breakdown.append(
                {
                    "scenario": label,
                    "samples": int(mask.sum()),
                    "rfMae": round(rf_mae, 2),
                    "baselineMae": round(bl_mae, 2),
                    "improvementPct": round(((bl_mae - rf_mae) / max(bl_mae, 0.01)) * 100.0, 1),
                }
            )

    summary = {
        "modelName": model.backend,
        "nEstimators": model.n_estimators,
        "trainingSamples": int(len(train_idx)),
        "testSamples": int(len(test_idx)),
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "features": FEATURE_COLUMNS,
        "randomForest": rf_metrics,
        "baselineEta": baseline_metrics,
        "maeImprovementPct": mae_improvement_pct,
        "residualStdFloor": model.residual_std_floor,
        "residualStdRatio": model.residual_std_ratio,
        "avgTreeUncertaintyMin": round(float(np.mean(tree_std_test)), 2),
        "featureImportances": model.feature_importances(),
        "scenarioBreakdown": scenario_breakdown,
        "validationSamples": validation_samples,
    }

    model.metrics = summary
    model.save(MODEL_PATH)
    with open(METRICS_PATH, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print(f"[RouteSense ML] Trained {model.backend} on {len(train_idx)} rows (test: {len(test_idx)})")
    print(f"[RouteSense ML] Baseline ETA MAE: {baseline_metrics['mae']} min | RF MAE: {rf_metrics['mae']} min ({mae_improvement_pct}% better)")
    print(f"[RouteSense ML] RF R²: {rf_metrics['r2']} | Within ±5 min: {rf_metrics['within5MinPct']}% | Within ±10 min: {rf_metrics['within10MinPct']}%")
    return summary


if __name__ == "__main__":
    train_and_evaluate()
