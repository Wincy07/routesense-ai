import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { CloudRain, Sun, Cloud, CloudLightning, CloudFog, AlertCircle, Wind, Eye, Compass } from "lucide-react";

const INDIA_CENTER = [22.5937, 78.9629];
const INDIA_ZOOM = 5;

function getWeatherIcon(condition) {
  switch (condition) {
    case "clear":
      return Sun;
    case "cloudy":
      return Cloud;
    case "heavy_rain":
    case "light_rain":
      return CloudRain;
    case "thunderstorm":
      return CloudLightning;
    case "fog":
      return CloudFog;
    default:
      return Cloud;
  }
}

function getRouteKind(route) {
  if (route.isRecommended) return "reliable";
  if (route.isFastest && !route.isRecommended) return "fastest";
  return "alternative";
}

function getRouteColor(route) {
  const kind = getRouteKind(route);
  if (kind === "reliable") return "#059669";
  if (kind === "fastest") return "#ea580c";
  return "#3b82f6";
}

export default function MapDashboard({
  source,
  destination,
  plan,
  selectedRouteId,
  onSelectRoute,
  mapPickMode,
  onMapClick,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const routeLayerGroupRef = useRef(null);
  const markerLayerGroupRef = useRef(null);
  const routeRefs = useRef([]); // [{ route, kind, color, casing, line, midPoint }]
  const onMapClickRef = useRef(onMapClick);
  const onSelectRouteRef = useRef(onSelectRoute);
  const mapPickModeRef = useRef(mapPickMode);
  const activeStyleStateRef = useRef({ selectedRouteId: null, hoveredKind: null });
  const [hoveredKind, setHoveredKind] = useState(null); // "reliable" | "fastest" | "alternative" | null

  useEffect(() => {
    onMapClickRef.current = onMapClick;
    onSelectRouteRef.current = onSelectRoute;
    mapPickModeRef.current = mapPickMode;
  }, [onMapClick, onSelectRoute, mapPickMode]);

  // Initialize Leaflet Map showing ALL of India immediately
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: INDIA_CENTER,
      zoom: INDIA_ZOOM,
      minZoom: 4,
      maxZoom: 18,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    map.on("click", (e) => {
      if (mapPickModeRef.current && onMapClickRef.current) {
        onMapClickRef.current(mapPickModeRef.current, e.latlng.lat, e.latlng.lng);
      }
    });

    // Separate layers so routes stay underneath markers cleanly without re-creating markers
    routeLayerGroupRef.current = L.layerGroup().addTo(map);
    markerLayerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Helper: smoothly apply route styles IN PLACE (NO clearLayers -> ZERO blinking!)
  const applyRouteStyles = (selId, hovKind, openLegendPopup = false) => {
    const entries = routeRefs.current;
    if (!entries.length) return;

    const ordered = [...entries].sort((a, b) => {
      const rank = (e) => {
        if (hovKind && e.kind === hovKind) return 4;
        if (e.route.id === selId) return 3;
        if (e.kind === "reliable") return 2;
        return 1;
      };
      return rank(a) - rank(b);
    });

    let popupTarget = null;
    ordered.forEach((entry) => {
      const { route, kind, color, casing, line } = entry;
      const isHovered = Boolean(hovKind && kind === hovKind);
      const isSelected = route.id === selId;
      const isRec = kind === "reliable";

      const weight = isHovered ? 8 : isSelected ? 6.5 : isRec ? 5.5 : 4;
      const opacity = hovKind
        ? isHovered
          ? 1.0
          : 0.22
        : isSelected
        ? 0.96
        : isRec
        ? 0.85
        : 0.56;
      const dashArray = !isRec && !isSelected && !isHovered ? "8 7" : null;

      casing.setStyle({
        weight: weight + 5,
        opacity: isHovered ? 0.92 : isSelected || isRec ? 0.78 : 0.0,
      });
      line.setStyle({ color, weight, opacity, dashArray });

      casing.bringToFront();
      line.bringToFront();

      if (openLegendPopup && isHovered && !popupTarget) {
        popupTarget = entry;
      }
    });

    // Keep markers above polylines
    markerLayerGroupRef.current?.eachLayer((m) => {
      if (m.bringToFront) m.bringToFront();
    });

    if (openLegendPopup) {
      if (popupTarget) {
        popupTarget.line.openPopup(popupTarget.midPoint);
      } else {
        mapRef.current?.closePopup();
      }
    }
  };

  // EFFECT 1: Build polylines & markers ONLY when the actual route plan / endpoints change
  useEffect(() => {
    const map = mapRef.current;
    const routeGroup = routeLayerGroupRef.current;
    const markerGroup = markerLayerGroupRef.current;
    if (!map || !routeGroup || !markerGroup) return;

    routeGroup.clearLayers();
    markerGroup.clearLayers();
    routeRefs.current = [];
    const boundsPoints = [];

    if (plan?.routes?.length) {
      plan.routes.forEach((route) => {
        if (!route.coordinates?.length) return;
        const kind = getRouteKind(route);
        const color = getRouteColor(route);

        const casing = L.polyline(route.coordinates, {
          color: "#ffffff",
          weight: 9,
          opacity: 0.0,
          lineCap: "round",
          lineJoin: "round",
          interactive: false,
        }).addTo(routeGroup);

        const line = L.polyline(route.coordinates, {
          color,
          weight: 5,
          opacity: 0.75,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(routeGroup);

        const kindLabel =
          kind === "reliable"
            ? "Most Reliable"
            : kind === "fastest"
            ? "Fastest (Higher Risk)"
            : "Alternative Route";

        line.bindPopup(
          `
          <div style="min-width:195px">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:${color};letter-spacing:0.05em;margin-bottom:2px">
              ${kindLabel}
            </div>
            <div style="font-weight:800;font-size:13px;color:#0F1F3A;margin-bottom:4px">${route.name}</div>
            <div style="font-size:12px;color:#334155">
              <strong>Reliability:</strong> <span style="color:${color};font-weight:700">${route.reliabilityScore}%</span><br/>
              <strong>Base ETA:</strong> ${route.baseEtaMin} min<br/>
              <strong>Median ETA (P50):</strong> ${route.p50Min} min<br/>
              <strong>Safe Buffer (P90):</strong> ${route.p90Min} min<br/>
              <strong>Distance:</strong> ${route.distanceKm} km
            </div>
          </div>
        `,
          { autoPan: false, closeButton: false }
        );

        const midIdx = Math.floor(route.coordinates.length / 2);
        const midPoint = route.coordinates[midIdx];

        line.on("mouseover", () => {
          applyRouteStyles(activeStyleStateRef.current.selectedRouteId, kind, false);
          line.openPopup();
        });
        line.on("mouseout", () => {
          line.closePopup();
          applyRouteStyles(
            activeStyleStateRef.current.selectedRouteId,
            activeStyleStateRef.current.hoveredKind,
            false
          );
        });
        line.on("click", () => {
          onSelectRouteRef.current?.(route.id);
        });

        routeRefs.current.push({ route, kind, color, casing, line, midPoint });
        route.coordinates.forEach((pt) => boundsPoints.push(pt));
      });
    }

    // Incident markers
    if (plan?.incidents?.length) {
      plan.incidents.forEach((inc) => {
        const bg =
          inc.severity === "HIGH" ? "#dc2626" : inc.severity === "MODERATE" ? "#d97706" : "#0284c7";
        const icon = L.divIcon({
          className: "custom-pin",
          html: `<div style="position:relative;width:26px;height:26px;border-radius:9999px;background:${bg};color:white;display:flex;align-items:center;justify-content:center;border:2px solid white;box-shadow:0 4px 12px rgba(0,0,0,0.28);font-weight:800;font-size:13px;" class="pulse-marker">!</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        L.marker([inc.lat, inc.lng], { icon })
          .addTo(markerGroup)
          .bindPopup(`
            <div style="min-width:190px">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:${bg};letter-spacing:0.05em">${inc.severity} · ${inc.type.replace("_", " ")}</div>
              <div style="font-weight:800;font-size:13px;color:#0F1F3A;margin:2px 0">${inc.title}</div>
              <div style="font-size:11.5px;color:#475569;margin-bottom:4px">${inc.description}</div>
              <div style="font-size:11px;font-weight:700;color:#b91c1c">Estimated Impact: +${inc.delayImpactMin} min</div>
            </div>
          `);
      });
    }

    // Source marker
    if (source?.lat != null) {
      const srcIcon = L.divIcon({
        className: "custom-pin",
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:#059669;border:3px solid white;box-shadow:0 2px 10px rgba(5,150,105,0.6);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      L.marker([source.lat, source.lng], { icon: srcIcon })
        .addTo(markerGroup)
        .bindPopup(`<strong>Start:</strong> ${source.name}`);
      boundsPoints.push([source.lat, source.lng]);
    }

    // Destination marker
    if (destination?.lat != null) {
      const dstIcon = L.divIcon({
        className: "custom-pin",
        html: `<div style="width:20px;height:20px;border-radius:6px;background:#ea580c;border:3px solid white;box-shadow:0 2px 10px rgba(234,88,12,0.6);transform:rotate(45deg);"></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      L.marker([destination.lat, destination.lng], { icon: dstIcon })
        .addTo(markerGroup)
        .bindPopup(`<strong>Destination:</strong> ${destination.name}`);
      boundsPoints.push([destination.lat, destination.lng]);
    }

    // Fit map bounds ONCE for the new plan/endpoints
    if (boundsPoints.length >= 2) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [52, 52], maxZoom: 14, animate: true });
    } else if (boundsPoints.length === 1) {
      map.flyTo(boundsPoints[0], 13, { animate: true, duration: 0.8 });
    }

    // Immediately style the newly built lines
    activeStyleStateRef.current = { selectedRouteId, hoveredKind };
    applyRouteStyles(selectedRouteId, hoveredKind, false);
  }, [plan, source, destination]);

  // EFFECT 2: Update highlight & popup cleanly IN PLACE when selection or legend hover changes
  useEffect(() => {
    activeStyleStateRef.current = { selectedRouteId, hoveredKind };
    applyRouteStyles(selectedRouteId, hoveredKind, Boolean(hoveredKind));
    if (!hoveredKind) {
      mapRef.current?.closePopup();
    }
  }, [selectedRouteId, hoveredKind]);

  const handleResetIndiaView = () => {
    mapRef.current?.flyTo(INDIA_CENTER, INDIA_ZOOM, { animate: true, duration: 0.8 });
  };

  const weather = plan?.weather;
  const WeatherIcon = getWeatherIcon(weather?.condition);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      {/* Clean Legend & Weather Bar ABOVE the map (zero overlap with +/- zoom buttons) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/90 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-700">
          {[
            { kind: "reliable", label: "Most Reliable", bar: "bg-emerald-600", activeBg: "bg-emerald-50 ring-1 ring-emerald-300 text-emerald-900" },
            { kind: "fastest", label: "Fastest (Higher Risk)", bar: "bg-orange-600", activeBg: "bg-orange-50 ring-1 ring-orange-300 text-orange-900" },
            { kind: "alternative", label: "Alternative", bar: "bg-blue-500", activeBg: "bg-blue-50 ring-1 ring-blue-300 text-blue-900" },
          ].map((item) => {
            const matchingRoute = plan?.routes?.find((r) => getRouteKind(r) === item.kind);
            return (
              <div
                key={item.kind}
                onMouseEnter={() => setHoveredKind(item.kind)}
                onMouseLeave={() => setHoveredKind(null)}
                onClick={() => {
                  if (matchingRoute) onSelectRoute?.(matchingRoute.id);
                }}
                className={`flex items-center gap-1.5 rounded-lg px-2 py-1 transition cursor-pointer ${
                  hoveredKind === item.kind ? item.activeBg : "hover:bg-white"
                }`}
              >
                <span className={`h-2.5 w-5 rounded-full ${item.bar}`} />
                <span>{item.label}</span>
              </div>
            );
          })}
          <button
            type="button"
            onClick={handleResetIndiaView}
            title="Zoom out to show all of India"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-bold text-[#0F1F3A] shadow-2xs transition hover:border-teal-400 hover:text-teal-700 cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5 text-teal-600" /> All India
          </button>
        </div>

        {weather && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1 shadow-2xs">
            <WeatherIcon className="h-4 w-4 text-sky-600" />
            <div className="leading-tight">
              <div className="text-[11px] font-bold text-[#0F1F3A] tabular-nums">
                {weather.temperatureC}°C · {weather.label}
              </div>
              <div className="flex items-center gap-2 text-[9.5px] text-slate-500 tabular-nums">
                <span className="flex items-center gap-0.5">
                  <Wind className="h-2.5 w-2.5" /> {weather.windKmh} km/h
                </span>
                <span className="flex items-center gap-0.5">
                  <Eye className="h-2.5 w-2.5" /> {weather.visibilityKm} km
                </span>
                {weather.rainfallMmH > 0 && (
                  <span className="font-semibold text-sky-700">{weather.rainfallMmH} mm/h</span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Relative map area (zoom + / - stay 100% clear in top-left corner) */}
      <div className="relative">
        {mapPickMode && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-[400] -translate-x-1/2">
            <div className="pointer-events-auto flex items-center gap-2 rounded-xl bg-[#0F1F3A] px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
              <AlertCircle className="h-4 w-4 text-teal-300" />
              <span>
                Click anywhere on the map to set your{" "}
                <strong className="uppercase text-amber-300">{mapPickMode}</strong> — we&apos;ll resolve the place name automatically
              </span>
            </div>
          </div>
        )}

        {/* Full Visible Map Canvas */}
        <div
          ref={containerRef}
          className={`h-[440px] w-full sm:h-[500px] ${mapPickMode ? "cursor-crosshair" : ""}`}
        />
      </div>

      {/* Footer Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-2 text-[11px] text-slate-500">
        {plan ? (
          <>
            <span>
              Coverage: <strong className="text-slate-700">All India</strong> ·
              Routing: <strong className="text-slate-700">{plan.modelInfo?.routingSource?.toUpperCase()}</strong> ·
              Weather: <strong className="text-slate-700">{weather?.source?.toUpperCase()}</strong> ·
              Engine: <strong className="text-slate-700">{plan.modelInfo?.nSimulations} Monte Carlo trials</strong>
            </span>
            <span className="font-semibold text-slate-700 tabular-nums">
              {plan.incidents?.length || 0} active incident marker(s)
            </span>
          </>
        ) : (
          <span>
            Interactive <strong className="text-slate-700">All-India Map</strong> — search any two places, use your current location, or click directly on the map.
          </span>
        )}
      </div>
    </div>
  );
}
