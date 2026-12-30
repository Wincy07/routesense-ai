"""
Random Forest Delay Prediction & Monte Carlo Reliability Simulation engine.

Uses scikit-learn's RandomForestRegressor when available, and seamlessly falls
back to a clean, genuinely trained NumPy Random Forest Regressor (bootstrap
bagging, random feature subsets, MSE-splitting decision trees, feature
importances, per-tree prediction variance) so the project trains and runs out of
the box in any Python environment including Python 3.14 without C-extension
wheel blockers.
"""

from __future__ import annotations

import math
import pickle
from dataclasses import dataclass
from typing import Any, Dict, List, Tuple

import numpy as np

from data_generator import FEATURE_COLUMNS

try:
    from sklearn.ensemble import RandomForestRegressor as _SklearnRF  # type: ignore

    HAS_SKLEARN = True
except Exception:
    _SklearnRF = None
    HAS_SKLEARN = False


@dataclass
class _Node:
    is_leaf: bool
    value: float = 0.0
    std: float = 0.0
    feature_idx: int = -1
    threshold: float = 0.0
    left: "_Node | None" = None
    right: "_Node | None" = None


class _NumpyDecisionTree:
    """CART Regression Tree with random feature subsampling & MSE gain."""

    def __init__(
        self,
        max_depth: int = 12,
        min_samples_leaf: int = 6,
        max_features: int = 5,
        n_thresholds: int = 10,
        rng: np.random.Generator | None = None,
    ) -> None:
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.max_features = max_features
        self.n_thresholds = n_thresholds
        self.rng = rng or np.random.default_rng()
        self.root: _Node | None = None
        self.feature_gain: np.ndarray | None = None

    def fit(self, X: np.ndarray, y: np.ndarray) -> None:
        n_features = X.shape[1]
        self.feature_gain = np.zeros(n_features, dtype=np.float64)
        self.root = self._build(X, y, depth=0)

    def _build(self, X: np.ndarray, y: np.ndarray, depth: int) -> _Node:
        n = y.shape[0]
        mean_val = float(y.mean())
        std_val = float(y.std()) if n > 1 else 0.0

        if depth >= self.max_depth or n < 2 * self.min_samples_leaf or std_val < 1e-6:
            return _Node(is_leaf=True, value=mean_val, std=std_val)

        parent_sse = float(((y - mean_val) ** 2).sum())
        n_features = X.shape[1]
        k = min(self.max_features, n_features)
        feat_indices = self.rng.choice(n_features, size=k, replace=False)

        best_gain = 0.0
        best_feat = -1
        best_thresh = 0.0
        best_left_mask = None

        quantiles = np.linspace(0.1, 0.9, self.n_thresholds)
        for fi in feat_indices:
            col = X[:, fi]
            thresholds = np.unique(np.quantile(col, quantiles))
            if thresholds.size == 0:
                continue
            for th in thresholds:
                left_mask = col <= th
                n_left = int(left_mask.sum())
                n_right = n - n_left
                if n_left < self.min_samples_leaf or n_right < self.min_samples_leaf:
                    continue
                y_left = y[left_mask]
                y_right = y[~left_mask]
                l_sse = float(((y_left - y_left.mean()) ** 2).sum())
                r_sse = float(((y_right - y_right.mean()) ** 2).sum())
                gain = parent_sse - (l_sse + r_sse)
                if gain > best_gain:
                    best_gain = gain
                    best_feat = int(fi)
                    best_thresh = float(th)
                    best_left_mask = left_mask

        if best_feat == -1 or best_left_mask is None:
            return _Node(is_leaf=True, value=mean_val, std=std_val)

        assert self.feature_gain is not None
        self.feature_gain[best_feat] += best_gain

        left_node = self._build(X[best_left_mask], y[best_left_mask], depth + 1)
        right_node = self._build(X[~best_left_mask], y[~best_left_mask], depth + 1)
        return _Node(
            is_leaf=False,
            value=mean_val,
            std=std_val,
            feature_idx=best_feat,
            threshold=best_thresh,
            left=left_node,
            right=right_node,
        )

    def predict(self, X: np.ndarray) -> np.ndarray:
        out = np.empty(X.shape[0], dtype=np.float64)
        for i in range(X.shape[0]):
            node = self.root
            while node is not None and not node.is_leaf:
                if X[i, node.feature_idx] <= node.threshold:
                    node = node.left
                else:
                    node = node.right
            out[i] = node.value if node is not None else 0.0
        return out


class NumpyRandomForestRegressor:
    """Bagged ensemble of randomized CART regression trees."""

    def __init__(
        self,
        n_estimators: int = 40,
        max_depth: int = 11,
        min_samples_leaf: int = 7,
        max_features: int = 5,
        random_state: int = 42,
    ) -> None:
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.max_features = max_features
        self.random_state = random_state
        self.trees: List[_NumpyDecisionTree] = []
        self.feature_importances_: np.ndarray = np.zeros(len(FEATURE_COLUMNS), dtype=np.float64)

    def fit(self, X: np.ndarray, y: np.ndarray) -> "NumpyRandomForestRegressor":
        rng = np.random.default_rng(self.random_state)
        n = X.shape[0]
        self.trees = []
        importances = np.zeros(X.shape[1], dtype=np.float64)

        for _ in range(self.n_estimators):
            idx = rng.integers(0, n, size=n)
            tree_rng = np.random.default_rng(int(rng.integers(0, 2**31 - 1)))
            tree = _NumpyDecisionTree(
                max_depth=self.max_depth,
                min_samples_leaf=self.min_samples_leaf,
                max_features=self.max_features,
                rng=tree_rng,
            )
            tree.fit(X[idx], y[idx])
            self.trees.append(tree)
            if tree.feature_gain is not None:
                importances += tree.feature_gain

        total = float(importances.sum())
        self.feature_importances_ = importances / total if total > 0 else np.full(X.shape[1], 1.0 / X.shape[1])
        return self

    def predict_all_trees(self, X: np.ndarray) -> np.ndarray:
        """Return array of shape (n_estimators, n_samples) for uncertainty quantification."""
        return np.vstack([tree.predict(X) for tree in self.trees])

    def predict(self, X: np.ndarray) -> np.ndarray:
        return self.predict_all_trees(X).mean(axis=0)


class RouteDelayModel:
    """Wrapper unifying scikit-learn or NumPy Random Forest + residual uncertainty."""

    def __init__(self, use_sklearn: bool = True, n_estimators: int = 40, random_state: int = 42) -> None:
        self.backend = "scikit-learn RandomForestRegressor" if (use_sklearn and HAS_SKLEARN) else "NumPy RandomForestRegressor"
        self.n_estimators = n_estimators
        self.random_state = random_state
        if use_sklearn and HAS_SKLEARN:
            self.model: Any = _SklearnRF(
                n_estimators=n_estimators,
                max_depth=14,
                min_samples_leaf=5,
                random_state=random_state,
                n_jobs=-1,
            )
        else:
            self.model = NumpyRandomForestRegressor(
                n_estimators=n_estimators,
                max_depth=11,
                min_samples_leaf=7,
                max_features=5,
                random_state=random_state,
            )
        self.residual_std_ratio: float = 0.25
        self.residual_std_floor: float = 1.6
        self.feature_columns: List[str] = list(FEATURE_COLUMNS)
        self.metrics: Dict[str, Any] = {}

    def fit(self, X: np.ndarray, y: np.ndarray) -> None:
        self.model.fit(X, y)

    def predict_with_uncertainty(self, X: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
        """Returns (mean_predicted_delay, per_sample_tree_std)."""
        if HAS_SKLEARN and isinstance(self.model, _SklearnRF):
            all_preds = np.vstack([est.predict(X) for est in self.model.estimators_])
        else:
            all_preds = self.model.predict_all_trees(X)
        mean_pred = np.maximum(0.0, all_preds.mean(axis=0))
        tree_std = all_preds.std(axis=0)
        return mean_pred, tree_std

    def feature_importances(self) -> List[Dict[str, Any]]:
        imps = self.model.feature_importances_
        items = [
            {"feature": col, "importance": round(float(val), 4)}
            for col, val in zip(self.feature_columns, imps)
        ]
        items.sort(key=lambda d: d["importance"], reverse=True)
        return items

    def save(self, path: str) -> None:
        with open(path, "wb") as f:
            pickle.dump(self, f)

    @staticmethod
    def load(path: str) -> "RouteDelayModel":
        with open(path, "rb") as f:
            return pickle.load(f)


def compute_delay_attribution(features: Dict[str, float], predicted_delay: float) -> List[Dict[str, Any]]:
    """Decompose predicted delay into human-interpretable drivers for UI display."""
    base_eta = float(features["base_eta_min"])
    traffic = float(features["traffic_level"])
    rain = float(features["rainfall_mm_h"])
    vis = float(features["visibility_km"])
    inc_cnt = float(features["incident_count"])
    inc_sev = float(features["incident_severity"])
    junctions = float(features["junction_density"])
    distance = float(features["distance_km"])

    raw_traffic = base_eta * (0.08 * traffic + 0.72 * (traffic ** 2.3))
    raw_signals = (distance * junctions) * (0.14 + 0.42 * traffic)
    raw_weather = (
        base_eta * (0.018 * rain + 0.0005 * (rain ** 2))
        + base_eta * max(0.0, (4.5 - vis) / 4.5) * 0.26
        + base_eta * 0.20 * (traffic ** 1.4) * (1.0 if rain >= 5.0 else 0.0)
    )
    raw_incidents = inc_cnt * (3.2 + 9.5 * inc_sev) * (0.6 + 0.6 * traffic)

    total_raw = raw_traffic + raw_signals + raw_weather + raw_incidents
    if total_raw <= 1e-6 or predicted_delay <= 0.05:
        return [
            {"factor": "Traffic Congestion", "minutes": 0.0, "share": 0},
            {"factor": "Weather & Visibility", "minutes": 0.0, "share": 0},
            {"factor": "Incidents & Closures", "minutes": 0.0, "share": 0},
            {"factor": "Signals & Bottlenecks", "minutes": 0.0, "share": 0},
        ]

    scale = predicted_delay / total_raw
    parts = [
        ("Traffic Congestion", raw_traffic * scale),
        ("Signals & Bottlenecks", raw_signals * scale),
        ("Weather & Visibility", raw_weather * scale),
        ("Incidents & Closures", raw_incidents * scale),
    ]
    return [
        {
            "factor": name,
            "minutes": round(float(val), 1),
            "share": int(round((val / predicted_delay) * 100)) if predicted_delay > 0 else 0,
        }
        for name, val in parts
    ]


def run_monte_carlo_simulation(
    base_eta_min: float,
    predicted_delay_min: float,
    tree_std_min: float,
    features: Dict[str, float],
    deadline_minutes: float | None = None,
    n_simulations: int = 2000,
    residual_std_floor: float = 1.6,
    residual_std_ratio: float = 0.25,
    seed: int | None = None,
) -> Dict[str, Any]:
    """
    Perform right-skewed Monte Carlo travel-time simulation combining:
    1. Epistemic uncertainty from Random Forest inter-tree variance
    2. Aleatoric uncertainty from route volatility, congestion, and weather
    3. Compound tail-shock risk from sudden accidents/closures
    """
    rng = np.random.default_rng(seed if seed is not None else 2026)

    volatility = float(features["historical_volatility"])
    traffic = float(features["traffic_level"])
    rain = float(features["rainfall_mm_h"])
    inc_cnt = float(features["incident_count"])
    inc_sev = float(features["incident_severity"])

    # Combine inter-tree spread + calibrated heteroscedastic residual std
    aleatoric_std = (
        residual_std_floor
        + predicted_delay_min * (residual_std_ratio * 0.55 + 0.34 * volatility)
        + 0.14 * rain
        + inc_cnt * 1.4
    )
    total_sigma = math.sqrt(tree_std_min ** 2 + aleatoric_std ** 2)

    # Use shifted log-normal distribution to capture realistic right-skewed urban delays
    mean_delay = max(0.3, predicted_delay_min)
    variance = total_sigma ** 2
    sigma_ln = math.sqrt(math.log(1.0 + variance / (mean_delay ** 2)))
    mu_ln = math.log(mean_delay) - 0.5 * (sigma_ln ** 2)
    delay_samples = rng.lognormal(mean=mu_ln, sigma=sigma_ln, size=n_simulations)

    # Sudden unexpected incident shock (even if no incident reported right now!)
    shock_prob = float(np.clip(0.025 + 0.08 * traffic + 0.004 * rain + 0.06 * volatility + 0.08 * (inc_cnt > 0), 0.02, 0.38))
    has_shock = rng.random(n_simulations) < shock_prob
    shock_minutes = rng.gamma(shape=2.0, scale=3.2 + 4.5 * max(volatility, inc_sev), size=n_simulations)
    delay_samples = delay_samples + np.where(has_shock, shock_minutes, 0.0)

    total_samples = base_eta_min + delay_samples

    p10, p25, p50, p75, p90, p95 = np.percentile(total_samples, [10, 25, 50, 75, 90, 95])
    mean_total = float(total_samples.mean())
    std_total = float(total_samples.std())

    # If no explicit deadline given, evaluate against baseline ETA + 15% buffer
    eval_deadline = float(deadline_minutes) if (deadline_minutes is not None and deadline_minutes > 0) else (base_eta_min + predicted_delay_min * 1.25 + 4.0)
    on_time_prob = float(np.mean(total_samples <= eval_deadline)) * 100.0

    # Risk level bucket
    if on_time_prob >= 85:
        risk_level = "LOW"
    elif on_time_prob >= 65:
        risk_level = "MODERATE"
    elif on_time_prob >= 45:
        risk_level = "HIGH"
    else:
        risk_level = "CRITICAL"

    # Build clean 20-bin histogram for the frontend uncertainty curve
    lo = float(np.percentile(total_samples, 1))
    hi = float(np.percentile(total_samples, 99))
    if hi <= lo:
        hi = lo + 2.0
    counts, edges = np.histogram(total_samples, bins=20, range=(lo, hi))
    max_count = int(counts.max()) if counts.max() > 0 else 1
    histogram = [
        {
            "binStart": round(float(edges[i]), 1),
            "binEnd": round(float(edges[i + 1]), 1),
            "midpoint": round(float((edges[i] + edges[i + 1]) / 2.0), 1),
            "count": int(counts[i]),
            "density": round(float(counts[i]) / max_count, 3),
            "probability": round(float(counts[i]) / n_simulations * 100.0, 2),
        }
        for i in range(len(counts))
    ]

    # Slack / buffer minutes relative to deadline
    buffer_min = eval_deadline - p50
    recommended_buffer_min = max(0.0, p90 - base_eta_min)

    return {
        "nSimulations": n_simulations,
        "baseEtaMin": round(base_eta_min, 1),
        "predictedDelayMin": round(predicted_delay_min, 1),
        "predictedTotalMin": round(mean_total, 1),
        "treeUncertaintyMin": round(tree_std_min, 2),
        "totalStdMin": round(std_total, 2),
        "p10Min": round(float(p10), 1),
        "p25Min": round(float(p25), 1),
        "p50Min": round(float(p50), 1),
        "p75Min": round(float(p75), 1),
        "p90Min": round(float(p90), 1),
        "p95Min": round(float(p95), 1),
        "minTravelMin": round(float(total_samples.min()), 1),
        "maxTravelMin": round(float(total_samples.max()), 1),
        "deadlineMinutes": round(eval_deadline, 1),
        "reliabilityScore": round(on_time_prob, 1),
        "riskLevel": risk_level,
        "bufferVsMedianMin": round(buffer_min, 1),
        "recommendedBufferMin": round(recommended_buffer_min, 1),
        "shockProbabilityPct": round(shock_prob * 100.0, 1),
        "histogram": histogram,
    }
