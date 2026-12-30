/**
 * All-India Village-to-Metro Geocoding & Reverse-Geocoding Service
 *
 * Dual live OpenStreetMap pipeline covering every village, hamlet, mandal,
 * town, college, street, railway station, and city across India:
 *   1. Photon (Komoot OSM) — fast fuzzy prefix autocomplete, great for Indian villages
 *   2. OpenStreetMap Nominatim (countrycodes=in) — comprehensive fallback & reverse geocoding
 *   3. Curated pan-India fallback directory (only if offline)
 *
 * Always resolves human-readable place names (never exposes raw lat/lng).
 */

const cache = require("./cacheService");

const USER_AGENT = "RouteSenseAI/1.0 (https://routesense-ai.local; hackathon-prototype)";

// Approximate geographic bounding box of India: minLon, minLat, maxLon, maxLat
const INDIA_BBOX = "68.1,6.5,97.4,35.7";

const INDIA_FALLBACK_PLACES = [
  { name: "New Delhi Railway Station", area: "New Delhi", state: "Delhi", lat: 28.6419, lng: 77.2194, category: "Transit", settlement: "metro" },
  { name: "Connaught Place", area: "New Delhi", state: "Delhi", lat: 28.6315, lng: 77.2167, category: "City Centre", settlement: "metro" },
  { name: "Cyber City, Gurugram", area: "Gurugram", state: "Haryana", lat: 28.4949, lng: 77.0895, category: "IT Hub", settlement: "metro" },
  { name: "CSMT, Mumbai", area: "Mumbai", state: "Maharashtra", lat: 18.9398, lng: 72.8355, category: "Transit", settlement: "metro" },
  { name: "Bandra Kurla Complex", area: "Mumbai", state: "Maharashtra", lat: 19.0653, lng: 72.8687, category: "Business", settlement: "metro" },
  { name: "Pune Junction", area: "Pune", state: "Maharashtra", lat: 18.5289, lng: 73.8744, category: "Transit", settlement: "metro" },
  { name: "Indiranagar Metro", area: "Bengaluru", state: "Karnataka", lat: 12.9784, lng: 77.6408, category: "Transit", settlement: "metro" },
  { name: "Electronic City Phase 1", area: "Bengaluru", state: "Karnataka", lat: 12.8456, lng: 77.6603, category: "IT Hub", settlement: "metro" },
  { name: "Mysuru Palace", area: "Mysuru", state: "Karnataka", lat: 12.3052, lng: 76.6552, category: "Landmark", settlement: "city" },
  { name: "HITEC City Cyber Towers", area: "Hyderabad", state: "Telangana", lat: 17.4504, lng: 78.3808, category: "IT Hub", settlement: "metro" },
  { name: "Secunderabad Railway Station", area: "Hyderabad", state: "Telangana", lat: 17.4344, lng: 78.5013, category: "Transit", settlement: "metro" },
  { name: "Sri Vasavi Engineering College", area: "Pedatadepalli, Tadepalligudem", state: "Andhra Pradesh", lat: 16.8548, lng: 81.4946, category: "Campus", settlement: "rural" },
  { name: "Tadepalligudem Railway Station", area: "Tadepalligudem", state: "Andhra Pradesh", lat: 16.8114, lng: 81.5269, category: "Transit", settlement: "town" },
  { name: "NIT Andhra Pradesh", area: "Tadepalligudem", state: "Andhra Pradesh", lat: 16.8350, lng: 81.5419, category: "Campus", settlement: "town" },
  { name: "Pedatadepalli", area: "Tadepalligudem", state: "Andhra Pradesh", lat: 16.8520, lng: 81.4980, category: "Village", settlement: "rural" },
  { name: "Pentapadu", area: "West Godavari", state: "Andhra Pradesh", lat: 16.7989, lng: 81.5396, category: "Village", settlement: "rural" },
  { name: "Tanuku", area: "West Godavari", state: "Andhra Pradesh", lat: 16.7566, lng: 81.6816, category: "Town", settlement: "town" },
  { name: "Eluru Railway Station", area: "Eluru", state: "Andhra Pradesh", lat: 16.7107, lng: 81.0952, category: "Transit", settlement: "city" },
  { name: "Bhimavaram", area: "West Godavari", state: "Andhra Pradesh", lat: 16.5449, lng: 81.5212, category: "Town", settlement: "town" },
  { name: "Vijayawada Junction", area: "Vijayawada", state: "Andhra Pradesh", lat: 16.5186, lng: 80.6199, category: "Transit", settlement: "city" },
  { name: "Visakhapatnam RK Beach", area: "Visakhapatnam", state: "Andhra Pradesh", lat: 17.7143, lng: 83.3236, category: "Landmark", settlement: "city" },
  { name: "Rajahmundry", area: "East Godavari", state: "Andhra Pradesh", lat: 17.0005, lng: 81.8040, category: "City", settlement: "city" },
  { name: "Tirupati Railway Station", area: "Tirupati", state: "Andhra Pradesh", lat: 13.6288, lng: 79.4192, category: "Transit", settlement: "city" },
  { name: "Chennai Central", area: "Chennai", state: "Tamil Nadu", lat: 13.0827, lng: 80.2750, category: "Transit", settlement: "metro" },
  { name: "Coimbatore Junction", area: "Coimbatore", state: "Tamil Nadu", lat: 10.9974, lng: 76.9669, category: "Transit", settlement: "city" },
  { name: "Ernakulam Junction", area: "Kochi", state: "Kerala", lat: 9.9690, lng: 76.2904, category: "Transit", settlement: "city" },
  { name: "Howrah Junction", area: "Kolkata", state: "West Bengal", lat: 22.5839, lng: 88.3426, category: "Transit", settlement: "metro" },
  { name: "Jaipur Junction", area: "Jaipur", state: "Rajasthan", lat: 26.9196, lng: 75.7878, category: "Transit", settlement: "city" },
  { name: "Ahmedabad Junction", area: "Ahmedabad", state: "Gujarat", lat: 23.0273, lng: 72.6010, category: "Transit", settlement: "metro" },
  { name: "Lucknow Charbagh", area: "Lucknow", state: "Uttar Pradesh", lat: 26.8318, lng: 80.9191, category: "Transit", settlement: "city" },
  { name: "Patna Junction", area: "Patna", state: "Bihar", lat: 25.6022, lng: 85.1376, category: "Transit", settlement: "city" },
  { name: "Bhubaneswar", area: "Bhubaneswar", state: "Odisha", lat: 20.2670, lng: 85.8436, category: "City", settlement: "city" },
  { name: "Guwahati", area: "Guwahati", state: "Assam", lat: 26.1818, lng: 91.7510, category: "City", settlement: "city" },
  { name: "Chandigarh Sector 17", area: "Chandigarh", state: "Chandigarh", lat: 30.7415, lng: 76.7821, category: "City Centre", settlement: "city" },
  { name: "Panaji", area: "Goa", state: "Goa", lat: 15.4989, lng: 73.8278, category: "Town", settlement: "town" },
  { name: "Nagpur Junction", area: "Nagpur", state: "Maharashtra", lat: 21.1520, lng: 79.0882, category: "Transit", settlement: "city" },
];

const METROS = [
  { name: "Bengaluru", lat: 12.9716, lng: 77.5946, base: 0.60, r: 30 },
  { name: "Mumbai", lat: 19.0760, lng: 72.8777, base: 0.62, r: 30 },
  { name: "Delhi NCR", lat: 28.6139, lng: 77.2090, base: 0.58, r: 35 },
  { name: "Hyderabad", lat: 17.3850, lng: 78.4867, base: 0.52, r: 26 },
  { name: "Chennai", lat: 13.0827, lng: 80.2707, base: 0.52, r: 25 },
  { name: "Kolkata", lat: 22.5726, lng: 88.3639, base: 0.55, r: 25 },
  { name: "Pune", lat: 18.5204, lng: 73.8567, base: 0.50, r: 22 },
  { name: "Ahmedabad", lat: 23.0225, lng: 72.5714, base: 0.48, r: 22 },
];

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function classifyCategory(osmValue) {
  const v = String(osmValue || "").toLowerCase();
  if (["village", "hamlet", "isolated_dwelling", "farm"].includes(v)) return "Village";
  if (["town", "suburb", "neighbourhood", "quarter"].includes(v)) return "Town / Area";
  if (["city", "municipality", "county", "district"].includes(v)) return "City";
  if (["university", "college", "school"].includes(v)) return "Campus";
  if (["hospital", "clinic"].includes(v)) return "Hospital";
  if (["station", "halt", "bus_station", "railway"].includes(v)) return "Transit";
  if (["aerodrome", "airport"].includes(v)) return "Airport";
  return v ? v.replace(/_/g, " ") : "Place";
}

function formatReadableNominatim(item) {
  const addr = item.address || {};
  const primary =
    addr.amenity ||
    addr.university ||
    addr.college ||
    addr.hospital ||
    addr.village ||
    addr.hamlet ||
    addr.neighbourhood ||
    addr.suburb ||
    addr.town ||
    addr.road ||
    addr.city ||
    item.name ||
    (item.display_name || "").split(",")[0];

  const locality =
    addr.city ||
    addr.town ||
    addr.municipality ||
    addr.county ||
    addr.state_district ||
    addr.city_district ||
    "";

  const state = addr.state || "";

  const parts = [];
  for (const p of [primary, locality, state]) {
    const clean = String(p || "").trim();
    if (clean && !parts.some((e) => e.toLowerCase() === clean.toLowerCase())) {
      parts.push(clean);
    }
  }

  return {
    name: parts.slice(0, 2).join(", ") || "Selected Place",
    displayName: parts.slice(0, 3).join(", ") || "India",
    city: locality || primary || state || "India",
    state: state || "India",
    category: classifyCategory(item.type || item.addresstype),
  };
}

function formatReadablePhoton(feature) {
  const props = feature.properties || {};
  const coords = feature.geometry?.coordinates || [0, 0];
  const primary = props.name || props.street || props.locality || props.district || props.city || "Place";
  const district = props.city || props.county || props.district || props.locality || "";
  const state = props.state || "";

  const parts = [];
  for (const p of [primary, district, state]) {
    const clean = String(p || "").trim();
    if (clean && !parts.some((e) => e.toLowerCase() === clean.toLowerCase())) {
      parts.push(clean);
    }
  }

  return {
    id: `pho-${props.osm_type || "x"}-${props.osm_id || Math.random().toString(36).slice(2)}`,
    name: parts.slice(0, 2).join(", ") || "Selected Place",
    subtitle: parts.slice(0, 3).join(", ") || "India",
    city: district || primary || state || "India",
    state: state || "India",
    lat: Number(Number(coords[1]).toFixed(5)),
    lng: Number(Number(coords[0]).toFixed(5)),
    category: classifyCategory(props.osm_value || props.type),
    source: "photon_osm",
  };
}

function isInsideIndia(lat, lng) {
  return lat >= 6.4 && lat <= 35.8 && lng >= 68.0 && lng <= 97.6;
}

async function fetchJson(url, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        "Accept-Language": "en-IN,en;q=0.9",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function dedupeResults(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const key = `${it.name.toLowerCase()}|${it.state.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(it);
    }
  }
  return out;
}

async function searchPlaces(query) {
  const clean = String(query || "").trim();
  if (clean.length < 2) return [];

  const cacheKey = `geocode:v3:in:${clean.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  let results = [];

  // 0. Geoapify Autocomplete (primary when GEOAPIFY_API_KEY is set — fast, high Indian village/street coverage)
  const geoapifyKey = (process.env.GEOAPIFY_API_KEY || "").trim();
  if (geoapifyKey) {
    try {
      const url = `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(clean)}&filter=countrycode:in&limit=8&format=json&apiKey=${encodeURIComponent(geoapifyKey)}`;
      const data = await fetchJson(url, 4500);
      if (Array.isArray(data?.results) && data.results.length > 0) {
        results = dedupeResults(
          data.results.map((item) => {
            const primary =
              item.name || item.address_line1 || item.suburb || item.village || item.city || "Place";
            const locality = item.city || item.town || item.county || item.state_district || "";
            const state = item.state || "";
            const parts = [];
            for (const p of [primary, locality, state]) {
              const s = String(p || "").trim();
              if (s && !parts.some((e) => e.toLowerCase() === s.toLowerCase())) parts.push(s);
            }
            return {
              id: `geo-${item.place_id || `${item.lat}-${item.lon}`}`,
              name: parts.slice(0, 2).join(", ") || primary,
              subtitle: item.formatted || parts.slice(0, 3).join(", ") || "India",
              city: locality || primary || state || "India",
              state: state || "India",
              lat: Number(Number(item.lat).toFixed(5)),
              lng: Number(Number(item.lon).toFixed(5)),
              category: classifyCategory(item.result_type || item.category),
              source: "geoapify",
            };
          })
        ).slice(0, 8);
      }
    } catch (_) {
      // Fall through to Photon / Nominatim
    }
  }

  // 1. Photon (Komoot OpenStreetMap) — ultra-fast fuzzy search covering EVERY Indian village & hamlet
  if (results.length < 2) {
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&limit=10&lang=en&bbox=${INDIA_BBOX}`;
      const data = await fetchJson(url, 4800);
      if (Array.isArray(data?.features) && data.features.length > 0) {
        const indiaFeatures = data.features.filter((f) => {
          const cc = String(f.properties?.countrycode || "").toUpperCase();
          const coords = f.geometry?.coordinates || [0, 0];
          return cc === "IN" || isInsideIndia(coords[1], coords[0]);
        });
        results = dedupeResults([...results, ...indiaFeatures.map(formatReadablePhoton)]).slice(0, 8);
      }
    } catch (_) {
      // Fall through to Nominatim
    }
  }

  // 2. OpenStreetMap Nominatim — authoritative village/mandal/address search
  if (results.length < 2) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&addressdetails=1&limit=8&q=${encodeURIComponent(clean)}`;
      const data = await fetchJson(url, 5200);
      if (Array.isArray(data) && data.length > 0) {
        const nomResults = data.map((item) => {
          const fmt = formatReadableNominatim(item);
          return {
            id: `nom-${item.place_id}`,
            name: fmt.name,
            subtitle: fmt.displayName,
            city: fmt.city,
            state: fmt.state,
            lat: Number(Number(item.lat).toFixed(5)),
            lng: Number(Number(item.lon).toFixed(5)),
            category: fmt.category,
            source: "nominatim",
          };
        });
        results = dedupeResults([...results, ...nomResults]).slice(0, 8);
      }
    } catch (_) {
      // Fall through to directory
    }
  }

  // 3. Offline pan-India fallback directory
  if (results.length === 0) {
    const q = clean.toLowerCase();
    results = INDIA_FALLBACK_PLACES.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.area.toLowerCase().includes(q) ||
        p.state.toLowerCase().includes(q)
    )
      .slice(0, 8)
      .map((p, i) => ({
        id: `fb-${i}-${p.area.toLowerCase().replace(/\s+/g, "-")}`,
        name: `${p.name}, ${p.area}`,
        subtitle: `${p.name}, ${p.area}, ${p.state}`,
        city: p.area,
        state: p.state,
        lat: p.lat,
        lng: p.lng,
        category: p.category,
        source: "directory",
      }));
  }

  if (results.length > 0) {
    cache.set(cacheKey, results, 1800);
  }
  return results;
}

async function reverseGeocode(lat, lng) {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (Number.isNaN(nLat) || Number.isNaN(nLng)) {
    throw new Error("Invalid location provided.");
  }

  const cacheKey = `rev:v3:${nLat.toFixed(3)}:${nLng.toFixed(3)}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // 0. Geoapify Reverse Geocoding (primary when GEOAPIFY_API_KEY is configured)
  const geoapifyKey = (process.env.GEOAPIFY_API_KEY || "").trim();
  if (geoapifyKey) {
    try {
      const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${nLat}&lon=${nLng}&format=json&apiKey=${encodeURIComponent(geoapifyKey)}`;
      const data = await fetchJson(url, 4500);
      const item = data?.results?.[0];
      if (item) {
        const primary =
          item.name || item.suburb || item.village || item.neighbourhood || item.street || item.city || "Selected Area";
        const locality = item.city || item.town || item.county || item.state_district || "";
        const state = item.state || "";
        const parts = [];
        for (const p of [primary, locality, state]) {
          const s = String(p || "").trim();
          if (s && !parts.some((e) => e.toLowerCase() === s.toLowerCase())) parts.push(s);
        }
        const result = {
          name: parts.slice(0, 2).join(", ") || primary,
          subtitle: item.formatted || parts.slice(0, 3).join(", ") || "India",
          city: locality || primary || state || "India",
          state: state || "India",
          lat: Number(nLat.toFixed(5)),
          lng: Number(nLng.toFixed(5)),
          category: classifyCategory(item.result_type || item.category),
          source: "geoapify",
        };
        cache.set(cacheKey, result, 1800);
        return result;
      }
    } catch (_) {
      // Fall through to Nominatim
    }
  }

  // 1. Nominatim reverse (best village/hamlet/street accuracy)
  try {
    const nomBase = (process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org").replace(/\/$/, "");
    const url = `${nomBase}/reverse?format=jsonv2&lat=${nLat}&lon=${nLng}&addressdetails=1&zoom=16`;
    const data = await fetchJson(url, 4800);
    if (data && data.display_name) {
      const fmt = formatReadableNominatim(data);
      const result = {
        name: fmt.name,
        subtitle: fmt.displayName,
        city: fmt.city,
        state: fmt.state,
        lat: Number(nLat.toFixed(5)),
        lng: Number(nLng.toFixed(5)),
        category: fmt.category,
        source: "nominatim",
      };
      cache.set(cacheKey, result, 1800);
      return result;
    }
  } catch (_) {
    // Fall through to Photon reverse
  }

  // 2. Photon reverse geocoding backup
  try {
    const url = `https://photon.komoot.io/reverse?lat=${nLat}&lon=${nLng}&lang=en`;
    const data = await fetchJson(url, 4500);
    if (Array.isArray(data?.features) && data.features.length > 0) {
      const fmt = formatReadablePhoton(data.features[0]);
      const result = {
        ...fmt,
        lat: Number(nLat.toFixed(5)),
        lng: Number(nLng.toFixed(5)),
        source: "photon_osm",
      };
      cache.set(cacheKey, result, 1800);
      return result;
    }
  } catch (_) {
    // Fall through to nearest named Indian hub
  }

  let nearest = INDIA_FALLBACK_PLACES[0];
  let bestDist = Infinity;
  for (const p of INDIA_FALLBACK_PLACES) {
    const d = haversineKm(nLat, nLng, p.lat, p.lng);
    if (d < bestDist) {
      bestDist = d;
      nearest = p;
    }
  }

  return {
    name: bestDist < 25 ? `Near ${nearest.area}, ${nearest.state}` : `${nearest.area} Region, ${nearest.state}`,
    subtitle: `${nearest.area}, ${nearest.state}, India`,
    city: nearest.area,
    state: nearest.state,
    lat: Number(nLat.toFixed(5)),
    lng: Number(nLng.toFixed(5)),
    category: "Locality",
    source: "nearest_locality",
  };
}

/**
 * Classifies any corridor across India into:
 *   - "metro"     (inside a Tier-1 Indian metro)
 *   - "rural"     (villages, mandals, district towns)
 *   - "intercity" (longer town-to-town or village-to-city highways)
 */
function inferCorridorProfile(srcLat, srcLng, dstLat, dstLng, distanceKm) {
  if (distanceKm >= 45) {
    return { kind: "intercity", congestionBase: 0.28, label: "Intercity Highway" };
  }
  const nearMetro = METROS.find(
    (m) => haversineKm(srcLat, srcLng, m.lat, m.lng) <= m.r || haversineKm(dstLat, dstLng, m.lat, m.lng) <= m.r
  );
  if (nearMetro) {
    return { kind: "metro", congestionBase: nearMetro.base, label: `${nearMetro.name} Urban` };
  }
  if (distanceKm >= 18) {
    return { kind: "rural", congestionBase: 0.30, label: "Regional / District Corridor" };
  }
  return { kind: "rural", congestionBase: 0.26, label: "Village / Town Corridor" };
}

module.exports = {
  searchPlaces,
  reverseGeocode,
  inferCorridorProfile,
  INDIA_FALLBACK_PLACES,
};
