const API_BASE = "/api";

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    // non-JSON response
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getHealth: () => request("/health"),
  getCities: () => request("/cities"),
  searchPlaces: (q) => request(`/search?q=${encodeURIComponent(q)}`),
  reverseGeocode: (lat, lng) =>
    request(`/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`),
  getAlerts: ({ lat, lng, name, weather = "live" } = {}) => {
    const params = new URLSearchParams({ weather });
    if (lat != null && lng != null) {
      params.set("lat", String(lat));
      params.set("lng", String(lng));
    }
    if (name) params.set("name", name);
    return request(`/alerts?${params.toString()}`);
  },
  planRoutes: (payload) =>
    request("/plan", { method: "POST", body: JSON.stringify(payload) }),
  optimizeDeparture: (payload) =>
    request("/departure-optimizer", { method: "POST", body: JSON.stringify(payload) }),
  getAnalytics: () => request("/analytics"),
  getHistory: () => request("/history"),
  submitFeedback: (historyId, actualTravelMin, notes = "") =>
    request(`/history/${encodeURIComponent(historyId)}/feedback`, {
      method: "POST",
      body: JSON.stringify({ actualTravelMin, notes }),
    }),
};
