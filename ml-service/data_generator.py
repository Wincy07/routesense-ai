"""
Synthetic urban transport dataset generator for RouteSense AI.

Generates realistic labelled historical travel records covering:
- Time-of-day rush-hour curves (morning college/office peak, evening peak, night)
- Day-of-week patterns (weekday commute vs weekend)
- Weather impacts (clear, light rain, heavy rain, thunderstorm, fog)
- Incident / accident / road-closure tail shocks
- Road-type sensitivity (highway, arterial, urban core, narrow local)
- City congestion profiles (Bengaluru, Hyderabad, Chennai, Tadepalligudem/AP)

Used to train and benchmark the Random Forest delay-prediction model against
a conventional baseline ETA estimator (cold-start mitigation strategy noted
in the SWOT Analysis and Project Solution Draft).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

WEATHER_MAP = {
    "clear": 0,
    "cloudy": 1,
    "light_rain": 2,
    "heavy_rain": 3,
    "thunderstorm": 4,
    "fog": 5,
}

WEATHER_LABELS = {v: k for k, v in WEATHER_MAP.items()}

ROAD_TYPE_MAP = {
    "highway": 0,
    "arterial": 1,
    "urban_core": 2,
    "local_mixed": 3,
}

FEATURE_COLUMNS = [
    "distance_km",
    "base_eta_min",
    "hour_of_day",
    "is_weekend",
    "traffic_level",          # 0.0 (free flow) -> 1.0 (gridlock)
    "weather_code",           # 0..5
    "rainfall_mm_h",          # mm/hr
    "visibility_km",          # km
    "incident_count",         # active accidents / closures on route
    "incident_severity",      # 0.0 -> 1.0
    "road_type",              # 0..3
    "junction_density",       # signals/intersections per km
    "historical_volatility",  # route reliability variance index (0.05 -> 0.6)
]


def _peak_multiplier(hour: np.ndarray, is_weekend: np.ndarray) -> np.ndarray:
    """Smooth diurnal rush-hour multiplier for Indian urban corridors."""
    morning_peak = np.exp(-0.5 * ((hour - 9.0) / 1.45) ** 2)
    evening_peak = np.exp(-0.5 * ((hour - 18.5) / 1.75) ** 2)
    lunch_bump = 0.25 * np.exp(-0.5 * ((hour - 13.2) / 1.2) ** 2)
    weekday_curve = 0.18 + 0.72 * morning_peak + 0.85 * evening_peak + lunch_bump
    weekend_curve = 0.16 + 0.45 * np.exp(-0.5 * ((hour - 17.5) / 2.6) ** 2) + 0.22 * np.exp(
        -0.5 * ((hour - 11.5) / 2.0) ** 2
    )
    return np.clip(np.where(is_weekend == 1, weekend_curve, weekday_curve), 0.12, 1.15)


def generate_dataset(n_samples: int = 4500, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)

    distance_km = rng.uniform(2.0, 32.0, n_samples)
    road_type = rng.choice([0, 1, 2, 3], size=n_samples, p=[0.22, 0.34, 0.28, 0.16])

    # Free-flow average speeds by road type (km/h)
    free_flow_speed = np.array([56.0, 38.0, 27.0, 22.0])[road_type] + rng.normal(0, 2.5, n_samples)
    free_flow_speed = np.clip(free_flow_speed, 16.0, 72.0)
    base_eta_min = (distance_km / free_flow_speed) * 60.0

    hour_of_day = rng.integers(0, 24, n_samples) + rng.uniform(0, 0.99, n_samples)
    is_weekend = rng.choice([0, 1], size=n_samples, p=[0.72, 0.28])

    # Weather conditions
    weather_code = rng.choice([0, 1, 2, 3, 4, 5], size=n_samples, p=[0.44, 0.20, 0.15, 0.09, 0.05, 0.07])
    rainfall_mm_h = np.zeros(n_samples)
    visibility_km = np.full(n_samples, 10.0)

    mask_cloudy = weather_code == 1
    visibility_km[mask_cloudy] = rng.uniform(7.5, 10.0, mask_cloudy.sum())

    mask_lrain = weather_code == 2
    rainfall_mm_h[mask_lrain] = rng.uniform(0.8, 5.0, mask_lrain.sum())
    visibility_km[mask_lrain] = rng.uniform(4.5, 8.0, mask_lrain.sum())

    mask_hrain = weather_code == 3
    rainfall_mm_h[mask_hrain] = rng.uniform(6.0, 22.0, mask_hrain.sum())
    visibility_km[mask_hrain] = rng.uniform(2.0, 5.0, mask_hrain.sum())

    mask_storm = weather_code == 4
    rainfall_mm_h[mask_storm] = rng.uniform(18.0, 48.0, mask_storm.sum())
    visibility_km[mask_storm] = rng.uniform(0.8, 3.0, mask_storm.sum())

    mask_fog = weather_code == 5
    visibility_km[mask_fog] = rng.uniform(0.4, 2.8, mask_fog.sum())

    # Traffic level correlated with peak hour, weather, and road type
    peak = _peak_multiplier(hour_of_day, is_weekend)
    road_cong_bias = np.array([-0.08, 0.05, 0.16, 0.12])[road_type]
    weather_cong_boost = np.array([0.0, 0.03, 0.10, 0.22, 0.30, 0.16])[weather_code]
    traffic_level = np.clip(
        0.10 + 0.62 * peak + road_cong_bias + weather_cong_boost + rng.normal(0, 0.11, n_samples),
        0.04,
        1.0,
    )

    # Junction density (signals/intersections per km)
    base_junctions = np.array([0.35, 1.4, 2.8, 2.2])[road_type]
    junction_density = np.clip(base_junctions + rng.normal(0, 0.45, n_samples), 0.1, 4.8)

    # Historical volatility reflects bottlenecks, narrow streets, waterlogging risk
    historical_volatility = np.clip(
        np.array([0.12, 0.22, 0.34, 0.30])[road_type]
        + 0.14 * (junction_density / 4.8)
        + rng.normal(0, 0.06, n_samples),
        0.05,
        0.60,
    )

    # Active incidents / road closures (higher probability in rain, peak hours, dense corridors)
    incident_lambda = 0.06 + 0.28 * traffic_level + 0.014 * rainfall_mm_h + 0.12 * (distance_km / 25.0)
    incident_count = np.clip(rng.poisson(incident_lambda), 0, 4)
    incident_severity = np.where(
        incident_count > 0,
        np.clip(rng.beta(2.2, 2.0, n_samples) * (0.65 + 0.35 * (weather_code >= 3)), 0.15, 1.0),
        0.0,
    )

    # Non-linear realistic delay model (minutes) + heteroscedastic uncertainty
    congestion_delay = base_eta_min * (0.08 * traffic_level + 0.72 * np.power(traffic_level, 2.3))
    signal_delay = (distance_km * junction_density) * (0.14 + 0.42 * traffic_level)
    rain_delay = base_eta_min * (0.018 * rainfall_mm_h + 0.0005 * rainfall_mm_h ** 2)
    visibility_delay = base_eta_min * np.maximum(0.0, (4.5 - visibility_km) / 4.5) * 0.26
    incident_delay = incident_count * (3.2 + 9.5 * incident_severity) * (0.6 + 0.6 * traffic_level)
    interaction_penalty = (
        base_eta_min * 0.28 * np.power(traffic_level, 1.5) * (weather_code >= 3).astype(float)
    )

    expected_delay = (
        congestion_delay
        + signal_delay
        + rain_delay
        + visibility_delay
        + incident_delay
        + interaction_penalty
    )

    # Heteroscedastic real-world noise (variance rises with congestion, volatility, rain & incidents)
    noise_sigma = (
        0.9
        + expected_delay * (0.12 + 0.35 * historical_volatility)
        + incident_count * 2.1
        + 0.12 * rainfall_mm_h
    )
    # Right-skewed delays (log-normal-like tail shock occasionally)
    delay_noise = rng.normal(0, noise_sigma * 0.75) + rng.exponential(noise_sigma * 0.22) - noise_sigma * 0.22
    actual_delay_min = np.clip(expected_delay + delay_noise, 0.0, base_eta_min * 3.8 + 45.0)

    # Conventional baseline ETA (typical naive navigation estimate: base ETA + flat 12% buffer)
    baseline_eta_min = base_eta_min * 1.12
    actual_travel_min = base_eta_min + actual_delay_min

    df = pd.DataFrame(
        {
            "distance_km": np.round(distance_km, 2),
            "base_eta_min": np.round(base_eta_min, 2),
            "hour_of_day": np.round(hour_of_day, 2),
            "is_weekend": is_weekend.astype(int),
            "traffic_level": np.round(traffic_level, 3),
            "weather_code": weather_code.astype(int),
            "rainfall_mm_h": np.round(rainfall_mm_h, 2),
            "visibility_km": np.round(visibility_km, 2),
            "incident_count": incident_count.astype(int),
            "incident_severity": np.round(incident_severity, 3),
            "road_type": road_type.astype(int),
            "junction_density": np.round(junction_density, 2),
            "historical_volatility": np.round(historical_volatility, 3),
            "actual_delay_min": np.round(actual_delay_min, 2),
            "actual_travel_min": np.round(actual_travel_min, 2),
            "baseline_eta_min": np.round(baseline_eta_min, 2),
        }
    )
    return df


if __name__ == "__main__":
    data = generate_dataset(4500)
    print(data.describe().round(2).to_string())
