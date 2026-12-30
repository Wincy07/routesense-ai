import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  ShieldCheck,
  Sparkles,
  Clock,
  Activity,
  Users,
  Globe2,
  Volume2,
  VolumeX,
  Siren,
  GraduationCap,
  Share2,
  Copy,
  Check,
  AlertTriangle,
  Navigation,
  X,
} from "lucide-react";
import { api } from "./api/client";
import Header from "./components/Header";
import RoutePlannerForm from "./components/RoutePlannerForm";
import MapDashboard from "./components/MapDashboard";
import RouteComparison from "./components/RouteComparison";
import UncertaintyChart from "./components/UncertaintyChart";
import DepartureOptimizer from "./components/DepartureOptimizer";
import NavigationOverlay from "./components/NavigationOverlay";
import AlertsPanel from "./components/AlertsPanel";
import AnalyticsView from "./components/AnalyticsView";
import HistoryView from "./components/HistoryView";

export default function App() {
  const [activeTab, setActiveTab] = useState("planner");
  const [health, setHealth] = useState(null);
  const [personas, setPersonas] = useState([]);
  const [persona, setPersona] = useState("");
  const [customPersona, setCustomPersona] = useState("");
  const [source, setSource] = useState(null);
  const [destination, setDestination] = useState(null);
  const [deadlineMinutes, setDeadlineMinutes] = useState(45);
  const [scenario, setScenario] = useState("normal");
  const [mapPickMode, setMapPickMode] = useState(null);
  const [locating, setLocating] = useState(false);

  const [plan, setPlan] = useState(null);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [cityAlerts, setCityAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [priorityMode, setPriorityMode] = useState("normal"); // "normal" | "exam" | "emergency"
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const voiceEnabledRef = useRef(false);
  const [copied, setCopied] = useState(false);
  const [rerouteToast, setRerouteToast] = useState(null);
  const [navRoute, setNavRoute] = useState(null);

  const stopSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {
        // ignore speech cancel errors
      }
    }
  }, []);

  const setVoiceState = useCallback(
    (enabled) => {
      voiceEnabledRef.current = Boolean(enabled);
      setVoiceEnabled(Boolean(enabled));
      if (!enabled) stopSpeech();
    },
    [stopSpeech]
  );

  const runPlan = useCallback(
    async (opts = {}) => {
      const src = opts.source !== undefined ? opts.source : source;
      const dst = opts.destination !== undefined ? opts.destination : destination;
      if (!src || !dst) {
        setError("Please choose both a Starting Point and a Destination.");
        return;
      }
      setLoading(true);
      setError("");
      try {
        const activeScenario = opts.scenario || scenario;
        const res = await api.planRoutes({
          persona: opts.persona !== undefined ? opts.persona : persona,
          customPersona: customPersona.trim(),
          regionName: src.city || dst.city || "India",
          source: {
            name: src.name,
            city: src.city,
            state: src.state,
            lat: src.lat,
            lng: src.lng,
          },
          destination: {
            name: dst.name,
            city: dst.city,
            state: dst.state,
            lat: dst.lat,
            lng: dst.lng,
          },
          deadlineMinutes: opts.deadlineMinutes ?? deadlineMinutes,
          scenario: activeScenario,
        });
        setPlan(res);
        // Update displayed place names if backend reverse-geocoded them
        if (res.source?.name) setSource(res.source);
        if (res.destination?.name) setDestination(res.destination);
        setSelectedRouteId(res.recommendedRouteId);

        // Speak ONLY when Voice Alert is explicitly turned ON (live ref check prevents stale async speech)
        if (voiceEnabledRef.current) {
          const bestR = res.routes.find((r) => r.isRecommended) || res.routes[0];
          if (bestR && typeof window !== "undefined" && "speechSynthesis" in window) {
            try {
              window.speechSynthesis.cancel();
              const activePriority = opts.priorityMode || priorityMode;
              const prefix =
                activePriority === "emergency"
                  ? "Emergency priority active. "
                  : activePriority === "exam"
                  ? "Exam day priority active. "
                  : "";
              const msg = new SpeechSynthesisUtterance(
                `${prefix}Recommended route is ${bestR.name}. Estimated arrival ${Math.round(
                  bestR.p50Min
                )} minutes with ${Math.round(bestR.reliabilityScore)} percent chance of arriving on time.`
              );
              msg.rate = 1.02;
              msg.lang = "en-IN";
              window.speechSynthesis.speak(msg);
            } catch (_) {
              // ignore speech synthesis restrictions
            }
          }
        }

        // Show dramatic Auto-Re-Router Toast when simulating a sudden crash ahead
        if (opts.showRerouteToast) {
          const bestR = res.routes.find((r) => r.isRecommended) || res.routes[0];
          const fastR = res.routes.find((r) => r.isFastest) || res.routes[0];
          setRerouteToast({
            title: "Sudden Accident Detected Ahead!",
            detail:
              bestR.id !== fastR.id
                ? `Auto-switching from ${fastR.name} (${fastR.reliabilityScore}%) → ${bestR.name} (${bestR.reliabilityScore}% on-time).`
                : `Monitoring ${bestR.name} (${bestR.reliabilityScore}% on-time). Leave buffer recommended.`,
          });
          setTimeout(() => setRerouteToast(null), 7000);
        }

        const alertRes = await api.getAlerts({
          lat: src.lat,
          lng: src.lng,
          name: res.city?.name || src.city || src.name,
          weather: activeScenario === "rush_storm" ? "heavy_rain" : "live",
        });
        setCityAlerts(alertRes.alerts || []);
        api.getHealth().then(setHealth).catch(() => {});
        return res;
      } catch (err) {
        setError(err.message || "Could not compute route reliability. Check backend status.");
        return null;
      } finally {
        setLoading(false);
      }
    },
    [persona, customPersona, priorityMode, source, destination, deadlineMinutes, scenario]
  );

  // Initial load: fetch system health & personas while showing the full All-India map
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [h, meta] = await Promise.all([api.getHealth().catch(() => null), api.getCities()]);
        if (!mounted) return;
        setHealth(h);
        setPersonas(meta.personas || []);
      } catch (err) {
        if (mounted) setError(err.message || "Backend API unreachable. Make sure servers are running.");
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Use browser GPS and reverse-geocode immediately to a real readable place name (no lat/lng!)
  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError("Location services are not supported by your browser. Search or pick on the map instead.");
      return;
    }
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await api.reverseGeocode(latitude, longitude);
          if (res?.place) {
            setSource(res.place);
            // Fetch live local weather/alerts for the user's real area right away
            api
              .getAlerts({
                lat: res.place.lat,
                lng: res.place.lng,
                name: res.place.city || res.place.name,
                weather: scenario === "rush_storm" ? "heavy_rain" : "live",
              })
              .then((a) => setCityAlerts(a.alerts || []))
              .catch(() => {});
          } else {
            setError("Unable to identify a readable place name for your location.");
          }
        } catch (err) {
          setError(err.message || "Could not resolve your current location name.");
        } finally {
          setLocating(false);
        }
      },
      (geoErr) => {
        setLocating(false);
        if (geoErr.code === 1) {
          setError("Location permission denied. Please allow location access or search any place in India.");
        } else {
          setError("Could not detect your current location right now. Try searching or picking on the map.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSwap = () => {
    if (!source && !destination) return;
    const s = source;
    const d = destination;
    setSource(d);
    setDestination(s);
    if (s && d && plan) {
      runPlan({ source: d, destination: s });
    }
  };

  // Click anywhere on the India map -> reverse-geocode to a human-readable place name
  const handleMapClick = async (mode, lat, lng) => {
    setMapPickMode(null);
    setError("");
    try {
      const res = await api.reverseGeocode(lat, lng);
      const resolved = res?.place;
      if (resolved) {
        if (mode === "source") setSource(resolved);
        else setDestination(resolved);
      }
    } catch (err) {
      setError(err.message || "Could not look up that spot on the map. Please try another point.");
    }
  };

  const activeRoute =
    plan?.routes?.find((r) => r.id === selectedRouteId) ||
    plan?.routes?.find((r) => r.isRecommended) ||
    plan?.routes?.[0] ||
    null;

  const handleSpeakCurrent = () => {
    if (!plan || !activeRoute) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setError("Voice alerts are not supported in this browser.");
      return;
    }
    setVoiceState(true);
    stopSpeech();
    const u = new SpeechSynthesisUtterance(
      `${plan.verdict} Median arrival time is ${Math.round(activeRoute.p50Min)} minutes. Safe P90 buffer is ${Math.round(activeRoute.p90Min)} minutes.`
    );
    u.rate = 1.0;
    u.lang = "en-IN";
    window.speechSynthesis.speak(u);
  };

  const buildShareText = () => {
    if (!plan || !activeRoute) return "";
    return `RouteSense AI Trip Reliability Card\nRoute: ${plan.source?.name} → ${plan.destination?.name}\nRecommended: ${activeRoute.name}\nOn-Time Chance: ${activeRoute.reliabilityScore}% (before ${plan.deadlineClock})\nETA Range: ${Math.round(activeRoute.p10Min)}–${Math.round(activeRoute.p90Min)} min (Median ${Math.round(activeRoute.p50Min)} min)\n"${plan.verdict}"`;
  };

  const handleCopyShare = async () => {
    const text = buildShareText();
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error("no clipboard");
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (_) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch (__) {
        setError("Could not copy automatically. Use the WhatsApp button to share.");
      }
    }
  };

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent(buildShareText());
    window.open(`https://wa.me/?text=${text}`, "_blank", "noopener,noreferrer");
  };

  const handleSimulateCrash = () => {
    if (!source || !destination) return;
    setScenario("incident");
    runPlan({ scenario: "incident", showRerouteToast: true });
  };

  const handlePrioritySwitch = (mode) => {
    setPriorityMode(mode);
    const nextPersona = mode === "exam" ? "student" : mode === "emergency" ? "traveller" : persona;
    if (nextPersona !== persona) setPersona(nextPersona);
    if (source && destination) {
      runPlan({ priorityMode: mode, persona: nextPersona });
    }
  };

  const maxDeadline = Math.max(
    240,
    Math.min(
      1440,
      Math.ceil(((plan?.routes?.[0]?.p90Min || deadlineMinutes || 120) * 1.4) / 30) * 30
    )
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F7FA]">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        health={health}
        onRefreshHealth={() => api.getHealth().then(setHealth).catch(() => {})}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6">
        {activeTab === "planner" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Control Rail */}
            <aside className="space-y-4 lg:col-span-4 xl:col-span-3">
              <RoutePlannerForm
                personas={personas}
                persona={persona}
                onPersonaChange={setPersona}
                customPersona={customPersona}
                onCustomPersonaChange={setCustomPersona}
                source={source}
                destination={destination}
                onSourceChange={setSource}
                onDestinationChange={setDestination}
                onSwap={handleSwap}
                onUseCurrentLocation={handleUseCurrentLocation}
                locating={locating}
                deadlineMinutes={deadlineMinutes}
                maxDeadline={maxDeadline}
                onDeadlineChange={setDeadlineMinutes}
                scenario={scenario}
                onScenarioChange={(s) => {
                  setScenario(s);
                  if (source && destination) runPlan({ scenario: s });
                }}
                mapPickMode={mapPickMode}
                onMapPickModeChange={setMapPickMode}
                onSubmit={() => runPlan()}
                loading={loading}
                error={error}
              />

              <AlertsPanel routeIncidents={plan?.incidents || []} cityAlerts={cityAlerts} />
            </aside>

            {/* Right Interactive All-India Map & Intelligence Panel */}
            <section className="space-y-4 lg:col-span-8 xl:col-span-9">
              {/* Verdict Banner OR All-India Ready Banner */}
              {plan ? (
                <div
                  className={`flex flex-col gap-3 rounded-2xl border p-4 text-white shadow-md ${
                    priorityMode === "emergency"
                      ? "border-rose-300 bg-gradient-to-r from-rose-900 via-red-800 to-[#0F1F3A]"
                      : priorityMode === "exam"
                      ? "border-amber-300 bg-gradient-to-r from-[#0F1F3A] via-amber-900 to-[#0D6E6E]"
                      : "border-emerald-200 bg-gradient-to-r from-[#0F1F3A] via-[#13314A] to-[#0D6E6E]"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30">
                        {priorityMode === "emergency" ? (
                          <Siren className="h-5 w-5 text-rose-200" />
                        ) : priorityMode === "exam" ? (
                          <GraduationCap className="h-5 w-5 text-amber-200" />
                        ) : (
                          <ShieldCheck className="h-5 w-5 text-emerald-300" />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-teal-200">
                            {priorityMode === "emergency"
                              ? "Ambulance / Emergency Priority"
                              : priorityMode === "exam"
                              ? "Exam-Day Priority (≥95% Target)"
                              : "RouteSense AI Recommendation"}
                          </span>
                          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold">
                            {plan.trafficSummary?.label}
                          </span>
                          {plan.corridor?.label && (
                            <span className="rounded-full bg-teal-400/20 px-2 py-0.5 text-[10px] font-semibold text-teal-100">
                              {plan.corridor.label}
                            </span>
                          )}
                          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums">
                            Deadline: {plan.deadlineMinutes} min ({plan.deadlineClock})
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold leading-snug text-white">
                          {plan.verdict}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-xs">
                      <div className="text-right">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-200">
                          Best Score
                        </div>
                        <div className="text-2xl font-extrabold leading-none text-emerald-300 tabular-nums">
                          {plan.routes.find((r) => r.isRecommended)?.reliabilityScore ?? "--"}%
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Action Toolbar: Priority Modes · Voice Alert · Crash Auto-Reroute · Share / WhatsApp */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-2.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => activeRoute && setNavRoute(activeRoute)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-3 py-1 font-extrabold text-[#0F1F3A] shadow-sm hover:bg-emerald-300 cursor-pointer"
                      >
                        <Navigation className="h-3.5 w-3.5" /> Start Navigation
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrioritySwitch(priorityMode === "exam" ? "normal" : "exam")}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                          priorityMode === "exam"
                            ? "bg-amber-400 text-[#0F1F3A]"
                            : "bg-white/10 text-white hover:bg-white/20"
                        }`}
                      >
                        <GraduationCap className="h-3.5 w-3.5" /> Exam Mode
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handlePrioritySwitch(priorityMode === "emergency" ? "normal" : "emergency")
                        }
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                          priorityMode === "emergency"
                            ? "bg-rose-400 text-[#0F1F3A]"
                            : "bg-white/10 text-white hover:bg-white/20"
                        }`}
                      >
                        <Siren className="h-3.5 w-3.5" /> Emergency
                      </button>
                      <button
                        type="button"
                        onClick={handleSimulateCrash}
                        className="inline-flex items-center gap-1 rounded-lg bg-orange-500/85 px-2.5 py-1 font-bold text-white hover:bg-orange-500 cursor-pointer"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Simulate Crash Ahead
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (voiceEnabled) {
                            setVoiceState(false);
                          } else {
                            handleSpeakCurrent();
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                          voiceEnabled
                            ? "bg-teal-400 text-[#0F1F3A] hover:bg-teal-300"
                            : "bg-white/10 text-white hover:bg-white/20"
                        }`}
                      >
                        {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                        <span>{voiceEnabled ? "Voice On" : "Voice Off"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyShare}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-semibold text-white hover:bg-white/20 cursor-pointer"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copied ? "Copied!" : "Copy Card"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleWhatsAppShare}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 font-bold text-[#0F1F3A] hover:bg-emerald-400 cursor-pointer"
                      >
                        <Share2 className="h-3.5 w-3.5" /> WhatsApp
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200/80 bg-gradient-to-r from-[#0F1F3A] to-[#0D6E6E] px-4 py-3 text-white shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10">
                      <Globe2 className="h-5 w-5 text-teal-300" />
                    </div>
                    <div>
                      <div className="text-xs font-bold">All-India Reliability Routing Ready</div>
                      <div className="text-[11px] text-slate-200">
                        Search any starting point &amp; destination in India, tap{" "}
                        <strong className="text-teal-200">Current Location</strong>, or click directly on the map.
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Interactive All-India Leaflet Map */}
              <MapDashboard
                source={source}
                destination={destination}
                plan={plan}
                selectedRouteId={selectedRouteId}
                onSelectRoute={setSelectedRouteId}
                mapPickMode={mapPickMode}
                onMapClick={handleMapClick}
              />

              {/* Side-by-Side Route Comparison */}
              {plan?.routes?.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[#0F1F3A]">
                      <Sparkles className="h-4 w-4 text-teal-600" />
                      Alternative Routes — Time vs. Delay Risk Comparison
                    </h2>
                    <span className="text-[11px] font-medium text-slate-500">
                      Click any route card to inspect its Monte Carlo curve
                    </span>
                  </div>
                  <RouteComparison
                    routes={plan.routes}
                    selectedRouteId={selectedRouteId}
                    onSelectRoute={setSelectedRouteId}
                    onStartNavigation={(route) => setNavRoute(route)}
                    deadlineMinutes={plan.deadlineMinutes}
                  />
                </div>
              )}

              {/* Monte Carlo Uncertainty Distribution Chart */}
              {activeRoute && (
                <UncertaintyChart route={activeRoute} deadlineMinutes={plan.deadlineMinutes} />
              )}

              {/* Smart "Best Time to Leave" Optimizer (Next 2 Hours) */}
              {plan && activeRoute && <DepartureOptimizer plan={plan} route={activeRoute} />}
            </section>
          </div>
        )}

        {activeTab === "analytics" && <AnalyticsView />}
        {activeTab === "history" && <HistoryView />}
      </main>

      {/* Full-Screen Real-Time GPS Turn-by-Turn Navigation Overlay */}
      {navRoute && plan && (
        <NavigationOverlay
          route={navRoute}
          plan={plan}
          initialVoiceOn={voiceEnabled}
          onVoiceChange={setVoiceState}
          onClose={() => {
            stopSpeech();
            setNavRoute(null);
          }}
          onReroute={async (livePos) => {
            stopSpeech();
            if (livePos?.lat != null && livePos?.lng != null && destination) {
              try {
                const rev = await api.reverseGeocode(livePos.lat, livePos.lng);
                const newSrc = rev?.place || { name: source?.name || "Current Area", lat: livePos.lat, lng: livePos.lng };
                setSource(newSrc);
                const res = await runPlan({ source: newSrc, showRerouteToast: true });
                if (res?.routes?.length) {
                  setNavRoute(res.routes.find((r) => r.isRecommended) || res.routes[0]);
                  return;
                }
              } catch (_) {
                // fall back to closing overlay
              }
            }
            setNavRoute(null);
            await runPlan({ showRerouteToast: true });
          }}
        />
      )}

      {/* Auto-Re-Router Live Alert Toast */}
      {rerouteToast && (
        <div className="fixed bottom-5 right-5 z-[1100] flex max-w-sm items-start gap-3 rounded-2xl border border-orange-300 bg-[#0F1F3A] p-4 text-white shadow-2xl">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-300">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="flex-1 text-xs">
            <div className="font-extrabold text-orange-300">{rerouteToast.title}</div>
            <p className="mt-0.5 leading-snug text-slate-200">{rerouteToast.detail}</p>
          </div>
          <button
            type="button"
            onClick={() => setRerouteToast(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Footer */}
      <footer className="mt-8 border-t border-slate-200 bg-white py-4">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 text-[11px] text-slate-500 sm:px-6">
          <div className="flex items-center gap-2">
            <Users className="h-3.5 w-3.5 text-teal-600" />
            <span>
              <strong className="text-[#0F1F3A]">Team CODE NOVA</strong> (G. Pallavi · K. Wincy · M. Bindhu · P. Hemanth) · Sri Vasavi Engineering College · ABHINAVA 2K26
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <Activity className="h-3 w-3 text-emerald-600" /> AI in Transport
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3 text-amber-600" /> Pan-India Deadline-Safe Routing
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
