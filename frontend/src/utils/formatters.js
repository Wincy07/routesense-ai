export function formatMin(val) {
  if (val == null || Number.isNaN(Number(val))) return "--";
  const n = Math.round(Number(val));
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function getRiskStyle(riskLevel) {
  switch (riskLevel) {
    case "LOW":
      return {
        bg: "bg-emerald-50",
        border: "border-emerald-200",
        text: "text-emerald-800",
        badge: "bg-emerald-600 text-white",
        stroke: "#059669",
        label: "Low Risk",
      };
    case "MODERATE":
      return {
        bg: "bg-amber-50",
        border: "border-amber-200",
        text: "text-amber-800",
        badge: "bg-amber-500 text-white",
        stroke: "#d97706",
        label: "Moderate Risk",
      };
    case "HIGH":
      return {
        bg: "bg-orange-50",
        border: "border-orange-200",
        text: "text-orange-800",
        badge: "bg-orange-600 text-white",
        stroke: "#ea580c",
        label: "High Risk",
      };
    default:
      return {
        bg: "bg-rose-50",
        border: "border-rose-200",
        text: "text-rose-800",
        badge: "bg-rose-600 text-white",
        stroke: "#e11d48",
        label: "Critical Risk",
      };
  }
}

export function getReliabilityColor(score) {
  if (score >= 85) return "#059669";
  if (score >= 65) return "#d97706";
  if (score >= 45) return "#ea580c";
  return "#dc2626";
}

export function formatFeatureLabel(name) {
  const labels = {
    traffic_level: "Traffic Congestion Level",
    base_eta_min: "Base Free-Flow ETA",
    distance_km: "Route Distance (km)",
    incident_count: "Active Accidents / Closures",
    incident_severity: "Incident Severity",
    rainfall_mm_h: "Rainfall Intensity (mm/h)",
    junction_density: "Signal / Junction Density",
    historical_volatility: "Historical Route Volatility",
    visibility_km: "Road Visibility (km)",
    weather_code: "Weather Condition",
    hour_of_day: "Time of Day (Peak Curve)",
    road_type: "Road Classification",
    is_weekend: "Weekday vs Weekend",
  };
  return labels[name] || name;
}

export function formatClock(isoString) {
  if (!isoString) return "";
  try {
    return new Date(isoString).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}
