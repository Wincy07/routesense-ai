import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  X,
  Volume2,
  VolumeX,
  LocateFixed,
  Navigation,
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  RotateCcw,
  Flag,
  List,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  Plus,
  Minus,
  Repeat,
} from "lucide-react";

function haversineM(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDeg(lat1, lng1, lat2, lng2) {
  const y = Math.sin(((lng2 - lng1) * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180);
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.cos(((lng2 - lng1) * Math.PI) / 180);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function formatDistance(meters) {
  if (meters == null || Number.isNaN(meters)) return "--";
  if (meters < 1000) return `${Math.max(0, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function getManeuverIcon(type = "", modifier = "") {
  const m = String(modifier).toLowerCase();
  if (type === "arrive") return Flag;
  if (type === "roundabout" || type === "rotary" || m.includes("uturn")) return RotateCcw;
  if (m.includes("left")) return CornerUpLeft;
  if (m.includes("right")) return CornerUpRight;
  return ArrowUp;
}

function findNearestCoordIndex(coords, lat, lng) {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const d = haversineM(lat, lng, coords[i][0], coords[i][1]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return { index: bestIdx, distanceM: bestDist };
}

function remainingDistanceFromIndex(coords, startIdx) {
  let total = 0;
  for (let i = Math.max(0, startIdx); i < coords.length - 1; i++) {
    total += haversineM(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]);
  }
  return total;
}

export default function NavigationOverlay({
  route,
  plan,
  initialVoiceOn = false,
  onVoiceChange,
  onClose,
  onReroute,
}) {
  const coords = route?.coordinates || [];
  const steps = useMemo(() => {
    if (Array.isArray(route?.steps) && route.steps.length > 0) return route.steps;
    if (coords.length < 2) return [];
    return [
      {
        index: 0,
        instruction: `Head onto ${route.name}`,
        street: route.name,
        distanceM: Math.round((route.distanceKm || 1) * 1000),
        durationS: Math.round((route.p50Min || 10) * 60),
        maneuverType: "depart",
        modifier: "straight",
        location: coords[0],
      },
      {
        index: 1,
        instruction: "You have arrived at your destination",
        street: "",
        distanceM: 0,
        durationS: 0,
        maneuverType: "arrive",
        modifier: "straight",
        location: coords[coords.length - 1],
      },
    ];
  }, [route, coords]);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const userMarkerRef = useRef(null);
  const accuracyCircleRef = useRef(null);
  const traversedLineRef = useRef(null);
  const remainingLineRef = useRef(null);
  const watchIdRef = useRef(null);
  const lastSpokenRef = useRef(-1);
  const last200SpokenRef = useRef(-1);
  const arrivedRef = useRef(false);
  const firstFixDoneRef = useRef(false);
  const lastGpsRef = useRef(null);

  const [voiceOn, setVoiceOn] = useState(Boolean(initialVoiceOn));
  const [followGps, setFollowGps] = useState(true);
  const [showSteps, setShowSteps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState("Acquiring live GPS...");
  const [gpsError, setGpsError] = useState("");
  const [speedKmh, setSpeedKmh] = useState(0);
  const [heading, setHeading] = useState(0);
  const [stepIdx, setStepIdx] = useState(steps.length > 1 ? 1 : 0);
  const [distToNextM, setDistToNextM] = useState(steps[0]?.distanceM || 0);
  const [remainingM, setRemainingM] = useState(Math.round((route?.distanceKm || 0) * 1000));
  const [offRoute, setOffRoute] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [gpsAccuracyM, setGpsAccuracyM] = useState(null);

  const voiceOnRef = useRef(Boolean(initialVoiceOn));
  const followGpsRef = useRef(followGps);
  useEffect(() => {
    voiceOnRef.current = voiceOn;
  }, [voiceOn]);
  useEffect(() => {
    followGpsRef.current = followGps;
  }, [followGps]);

  const speak = (text) => {
    if (!voiceOnRef.current || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      u.lang = "en-IN";
      window.speechSynthesis.speak(u);
    } catch (_) {
      // ignore speech synthesis restrictions
    }
  };

  // Close on Escape key
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Update position, heading arrow, progress polylines, maneuver index & voice prompts
  const processPosition = (
    lat,
    lng,
    rawHeading = null,
    rawSpeedMs = null,
    accuracyM = null,
    sourceLabel = "Live GPS"
  ) => {
    if (!coords.length || !mapRef.current) return;

    const nearest = findNearestCoordIndex(coords, lat, lng);
    const nextPt = coords[Math.min(coords.length - 1, nearest.index + 1)] || coords[nearest.index];
    const computedHeading =
      rawHeading != null && !Number.isNaN(rawHeading) && rawHeading >= 0
        ? rawHeading
        : bearingDeg(lat, lng, nextPt[0], nextPt[1]);

    setHeading(computedHeading);
    setGpsStatus(sourceLabel);
    if (accuracyM != null && !Number.isNaN(accuracyM)) {
      setGpsAccuracyM(Math.round(accuracyM));
    }
    setOffRoute(sourceLabel === "Live GPS" && nearest.distanceM > 140);

    if (rawSpeedMs != null && rawSpeedMs >= 0) {
      setSpeedKmh(Math.round(rawSpeedMs * 3.6));
    }

    // Update traversed / remaining route lines cleanly in-place
    const doneSlice = coords.slice(0, nearest.index + 1);
    const remSlice = coords.slice(nearest.index);
    traversedLineRef.current?.setLatLngs(doneSlice);
    remainingLineRef.current?.setLatLngs(remSlice);

    const remM = remainingDistanceFromIndex(coords, nearest.index);
    setRemainingM(remM);

    // Move & rotate directional GPS chevron marker
    const arrowHtml = `
      <div style="width:38px;height:38px;border-radius:9999px;background:rgba(13,148,136,0.22);display:flex;align-items:center;justify-content:center;border:2px solid rgba(13,148,136,0.6);">
        <div style="transform:rotate(${Math.round(computedHeading)}deg);width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:18px solid #0f766e;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.45));margin-bottom:3px;"></div>
      </div>`;
    const arrowIcon = L.divIcon({
      className: "custom-pin",
      html: arrowHtml,
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });

    if (!userMarkerRef.current) {
      userMarkerRef.current = L.marker([lat, lng], { icon: arrowIcon, zIndexOffset: 1000 }).addTo(mapRef.current);
    } else {
      userMarkerRef.current.setLatLng([lat, lng]);
      userMarkerRef.current.setIcon(arrowIcon);
    }

    // Soft GPS accuracy halo on real GPS fix
    if (sourceLabel === "Live GPS" && accuracyM != null && accuracyM < 500) {
      if (!accuracyCircleRef.current) {
        accuracyCircleRef.current = L.circle([lat, lng], {
          radius: Math.max(12, accuracyM),
          color: "#0d9488",
          weight: 1,
          fillColor: "#14b8a6",
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(mapRef.current);
      } else {
        accuracyCircleRef.current.setLatLng([lat, lng]);
        accuracyCircleRef.current.setRadius(Math.max(12, accuracyM));
      }
    }

    if (sourceLabel === "Live GPS") {
      lastGpsRef.current = { lat, lng };
      if (!firstFixDoneRef.current) {
        firstFixDoneRef.current = true;
        mapRef.current.flyTo([lat, lng], 16, { animate: true, duration: 0.7 });
      } else if (followGpsRef.current) {
        mapRef.current.panTo([lat, lng], { animate: true, duration: 0.45 });
      }
    }

    // Advance turn-by-turn maneuver index so we ALWAYS show distance to the upcoming turn (not 0 m at depart!)
    if (steps.length > 0) {
      let currentIdx = 0;
      let minStepDist = Infinity;
      for (let i = 0; i < steps.length; i++) {
        const sLoc = steps[i].location;
        if (!sLoc) continue;
        const d = haversineM(lat, lng, sLoc[0], sLoc[1]);
        if (d < minStepDist) {
          minStepDist = d;
          currentIdx = i;
        }
      }

      const nextIdx =
        steps.length > 1
          ? Math.min(steps.length - 1, currentIdx === 0 || minStepDist < 55 ? currentIdx + 1 : currentIdx)
          : 0;
      setStepIdx(nextIdx);
      const nextStep = steps[nextIdx];
      const dNext = nextStep?.location ? haversineM(lat, lng, nextStep.location[0], nextStep.location[1]) : 0;
      setDistToNextM(dNext);

      if (sourceLabel === "Live GPS" && nextStep && nextIdx !== lastSpokenRef.current && nextIdx > 0) {
        if (nextStep.maneuverType === "arrive" && dNext < 60 && !arrivedRef.current) {
          arrivedRef.current = true;
          lastSpokenRef.current = nextIdx;
          setArrived(true);
          speak("You have arrived at your destination. Safe travels from RouteSense AI.");
        } else if (dNext < 220 && dNext > 60 && last200SpokenRef.current !== nextIdx) {
          last200SpokenRef.current = nextIdx;
          speak(`In ${Math.round(dNext / 10) * 10} meters, ${nextStep.instruction}`);
        } else if (dNext <= 60) {
          lastSpokenRef.current = nextIdx;
          speak(nextStep.instruction);
        }
      }

      if (sourceLabel === "Live GPS" && remM < 45 && !arrivedRef.current) {
        arrivedRef.current = true;
        setArrived(true);
        speak("You have arrived at your destination.");
      }
    }
  };

  // Initialize Full-Screen Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const startPt = coords[0] || [22.5937, 78.9629];

    const map = L.map(mapContainerRef.current, {
      center: startPt,
      zoom: 16,
      zoomControl: false,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    map.on("dragstart", () => setFollowGps(false));

    // White road casing + emerald remaining route + muted traversed route
    if (coords.length >= 2) {
      L.polyline(coords, { color: "#ffffff", weight: 13, opacity: 0.9, lineCap: "round" }).addTo(map);
      remainingLineRef.current = L.polyline(coords, {
        color: "#059669",
        weight: 8,
        opacity: 0.95,
        lineCap: "round",
      }).addTo(map);
      traversedLineRef.current = L.polyline([], {
        color: "#64748b",
        weight: 7,
        opacity: 0.7,
        lineCap: "round",
      }).addTo(map);

      // Subtle turn dot markers along route
      steps.slice(1, -1).forEach((s) => {
        if (!s.location) return;
        L.circleMarker(s.location, {
          radius: 5,
          fillColor: "#ffffff",
          color: "#0f766e",
          weight: 2.5,
          fillOpacity: 1,
        })
          .addTo(map)
          .bindTooltip(s.instruction, { direction: "top" });
      });

      // Destination flag pin
      const endPt = coords[coords.length - 1];
      const flagIcon = L.divIcon({
        className: "custom-pin",
        html: `<div style="width:26px;height:26px;border-radius:9999px;background:#ea580c;color:white;border:3px solid white;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 12px rgba(0,0,0,0.35);font-size:12px;">★</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker(endPt, { icon: flagIcon }).addTo(map);
    }

    mapRef.current = map;
    setTimeout(() => {
      map.invalidateSize();
      if (coords.length >= 2) {
        map.fitBounds(L.latLngBounds(coords), { padding: [70, 70], maxZoom: 16, animate: false });
      }
    }, 120);

    // Place initial marker at route start and announce opening instruction (only if Voice is ON)
    if (coords[0]) {
      processPosition(coords[0][0], coords[0][1], null, 0, null, "Ready (Acquiring GPS)");
      if (steps[0]) {
        speak(
          `Navigation started on ${route.name}. ${route.reliabilityScore} percent reliability. ${steps[0].instruction}.`
        );
        lastSpokenRef.current = 0;
      }
    }

    return () => {
      if (watchIdRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Live Browser GPS watchPosition
  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsError("GPS is not supported in this browser.");
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError("");
        processPosition(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.heading,
          pos.coords.speed,
          pos.coords.accuracy,
          "Live GPS"
        );
      },
      (err) => {
        if (err.code === 1) {
          setGpsError("Location permission denied. Please enable location access for live turn-by-turn GPS navigation.");
        } else {
          setGpsStatus("Waiting for GPS signal...");
        }
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );

    return () => {
      if (watchIdRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  const currentStep = steps[stepIdx] || steps[0];
  const NextIcon = getManeuverIcon(currentStep?.maneuverType, currentStep?.modifier);
  const avgSpeedKmh = Math.max(18, speedKmh > 5 ? speedKmh : (route?.avgSpeedKmh || 32));
  const liveEtaMin = Math.max(1, Math.round((remainingM / 1000 / avgSpeedKmh) * 60));

  const handleRecenter = () => {
    setFollowGps(true);
    const latlng = userMarkerRef.current?.getLatLng();
    if (mapRef.current) {
      if (latlng) {
        mapRef.current.flyTo(latlng, 16, { animate: true, duration: 0.6 });
      } else if (coords[0]) {
        mapRef.current.flyTo(coords[0], 16, { animate: true, duration: 0.6 });
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[2000] flex flex-col bg-[#0F1F3A]">
      {/* TOP TURN-BY-TURN HUD BANNER */}
      <div className="relative z-20 flex items-center justify-between gap-3 bg-gradient-to-r from-[#064E3B] via-[#0F766E] to-[#0F1F3A] px-4 py-3 text-white shadow-xl sm:px-6 sm:py-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-2 ring-emerald-300/60 sm:h-16 sm:w-16">
            <NextIcon className="h-8 w-8 text-white sm:h-9 sm:w-9" strokeWidth={2.5} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xl font-extrabold leading-none text-emerald-200 tabular-nums sm:text-2xl">
                {arrived ? "Arrived!" : formatDistance(distToNextM)}
              </span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-100">
                {gpsStatus}
              </span>
            </div>
            <div className="mt-1 truncate text-sm font-bold text-white sm:text-lg">
              {currentStep?.instruction || `Follow ${route?.name}`}
            </div>
            {currentStep?.street && !arrived && (
              <div className="truncate text-[11px] text-teal-100">{currentStep.street}</div>
            )}
            {steps[stepIdx + 1] && !arrived && (
              <div className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-0.5 text-[10.5px] font-medium text-teal-100">
                <span className="font-bold uppercase text-emerald-300">Then</span>
                <span className="truncate max-w-[260px] sm:max-w-[420px]">
                  {steps[stepIdx + 1].instruction}
                </span>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Exit Navigation"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-rose-500 transition cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Off-route or GPS alert strip */}
      {(offRoute || gpsError) && (
        <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 bg-amber-500 px-4 py-2 text-xs font-bold text-[#0F1F3A]">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" />
            {offRoute ? "You appear off-route! Re-routing recommended." : gpsError}
          </span>
          {offRoute && onReroute && (
            <button
              type="button"
              onClick={() => onReroute?.(lastGpsRef.current)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0F1F3A] px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" /> Re-Route
            </button>
          )}
        </div>
      )}

      {/* MAIN FULL-SCREEN LIVE MAP */}
      <div className="relative flex-1 bg-slate-200">
        <div ref={mapContainerRef} className="h-full w-full" />

        {/* Floating Left Zoom Controls */}
        <div className="pointer-events-none absolute left-3 top-4 z-[500] flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            title="Zoom In"
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#0F1F3A] shadow-lg hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            title="Zoom Out"
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#0F1F3A] shadow-lg hover:bg-slate-50 cursor-pointer"
          >
            <Minus className="h-5 w-5" />
          </button>
        </div>

        {/* Floating Right Action Buttons */}
        <div className="pointer-events-none absolute right-3 top-4 z-[500] flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !voiceOnRef.current;
              voiceOnRef.current = next;
              setVoiceOn(next);
              onVoiceChange?.(next);
              if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
              }
            }}
            title={voiceOn ? "Mute Voice Guidance" : "Enable Voice Guidance"}
            className={`pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full shadow-lg border transition cursor-pointer ${
              voiceOn
                ? "bg-[#0F1F3A] text-teal-300 border-teal-400/50"
                : "bg-white text-slate-500 border-slate-200"
            }`}
          >
            {voiceOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </button>

          <button
            type="button"
            disabled={!voiceOn}
            onClick={() => currentStep && voiceOnRef.current && speak(currentStep.instruction)}
            title={voiceOn ? "Repeat current turn instruction" : "Turn Voice On to repeat instruction"}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-[#0F1F3A] shadow-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Repeat className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleRecenter}
            title="Recenter on GPS arrow"
            className={`pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full shadow-lg border transition cursor-pointer ${
              followGps
                ? "bg-teal-600 text-white border-teal-400"
                : "bg-white text-[#0F1F3A] border-slate-200"
            }`}
          >
            <LocateFixed className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setShowSteps((v) => !v)}
            title="Show all turn-by-turn steps"
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-[#0F1F3A] shadow-lg hover:bg-slate-50 cursor-pointer"
          >
            <List className="h-5 w-5" />
          </button>
        </div>

        {/* Optional Turn-by-Turn Steps Drawer */}
        {showSteps && (
          <div className="absolute left-3 top-4 bottom-4 z-[500] w-72 max-w-[85vw] overflow-y-auto rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-2xl backdrop-blur-sm">
            <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-extrabold text-[#0F1F3A]">
                All Turn Steps ({steps.length})
              </span>
              <button
                type="button"
                onClick={() => setShowSteps(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {steps.map((s, idx) => {
                const Icon = getManeuverIcon(s.maneuverType, s.modifier);
                const active = idx === stepIdx;
                return (
                  <button
                    key={s.index ?? idx}
                    type="button"
                    onClick={() => {
                      if (s.location && mapRef.current) {
                        setFollowGps(false);
                        mapRef.current.flyTo(s.location, 17, { animate: true });
                      }
                    }}
                    className={`flex w-full items-start gap-2 rounded-xl p-2 text-left text-xs transition cursor-pointer ${
                      active ? "bg-emerald-50 ring-1 ring-emerald-300" : "hover:bg-slate-50"
                    }`}
                  >
                    <Icon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${active ? "text-emerald-700" : "text-slate-500"}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className={`font-semibold ${active ? "text-emerald-900" : "text-slate-800"}`}>
                        {s.instruction}
                      </div>
                      {s.distanceM > 0 && (
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          {formatDistance(s.distanceM)}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM LIVE STATS & CONTROLS BAR */}
      <div className="relative z-20 border-t border-white/10 bg-[#0F1F3A] px-4 py-3 text-white sm:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
          {/* Live Metrics */}
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Live ETA
              </div>
              <div className="text-xl font-extrabold text-emerald-300 leading-tight">
                {arrived ? "0 min" : `${liveEtaMin} min`}
              </div>
            </div>
            <div className="h-8 w-px bg-white/15" />
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Remaining
              </div>
              <div className="text-xl font-extrabold leading-tight">
                {formatDistance(remainingM)}
              </div>
            </div>
            <div className="h-8 w-px bg-white/15" />
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Speed
              </div>
              <div className="text-xl font-extrabold leading-tight">
                {speedKmh} <span className="text-xs font-medium text-slate-300">km/h</span>
              </div>
            </div>
            <div className="hidden h-8 w-px bg-white/15 sm:block" />
            <div className="hidden sm:flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/40">
              <ShieldCheck className="h-4 w-4" />
              {route?.reliabilityScore}% On-Time
            </div>
            {gpsAccuracyM != null && (
              <div className="hidden md:flex items-center rounded-full bg-white/10 px-2.5 py-1 text-[10.5px] font-semibold text-slate-200 tabular-nums">
                GPS ±{gpsAccuracyM}m
              </div>
            )}
          </div>

          {/* Exit Control */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
            >
              <Navigation className="h-3.5 w-3.5" /> Exit
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
