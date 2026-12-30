/**
 * Core orchestration engine for RouteSense AI:
 * Combines routing (OSRM), live weather (Open-Meteo), traffic/incidents,
 * Random Forest delay prediction & Monte Carlo reliability simulation,
 * persona-aware deadline recommendations, and MongoDB/local persistence.
 */

const crypto = require("crypto");
const { getCity, PERSONAS } = require("../data/cities");
const {
  fetchWeather,
  fetchRoutes,
  fetchTomTomTrafficFlow,
  fetchTomTomIncidents,
  diurnalPeakFactor,
  generateRouteIncidents,
  haversineKm,
} = require("./externalApis");
const { reverseGeocode, inferCorridorProfile } = require("./geocodingService");
const { predictRoutes } = require("./mlClient");
const {
  isMongoConnected,
  getLocalCollection,
  saveLocalCollection,
} = require("../config/db");
const {
  RouteHistory,
  TrafficData,
  WeatherData,
  PredictionRecord,
} = require("../models/schemas");

function formatTimeFromNow(minutesFromNow) {
  const d = new Date(Date.now() + minutesFromNow * 60000);
  return d.toTimeString().slice(0, 5);
}

function parseDeadlineMinutes(deadlineTime, deadlineMinutes) {
  if (typeof deadlineMinutes === "number" && !Number.isNaN(deadlineMinutes) && deadlineMinutes > 0) {
    return Math.min(1440, Math.max(5, deadlineMinutes));
  }
  if (typeof deadlineTime === "string" && /^\d{1,2}:\d{2}$/.test(deadlineTime.trim())) {
    const [hh, mm] = deadlineTime.trim().split(":").map(Number);
    const now = new Date();
    const target = new Date(now);
    target.setHours(hh, mm, 0, 0);
    let diffMin = (target.getTime() - now.getTime()) / 60000;
    if (diffMin < -30) diffMin += 24 * 60; // next day
    if (diffMin >= 5 && diffMin <= 360) {
      return Math.round(diffMin);
    }
  }
  return null;
}

async function persistRecord(model, localName, doc) {
  if (isMongoConnected()) {
    try {
      const saved = await model.create(doc);
      return saved.toObject ? saved.toObject() : saved;
    } catch (err) {
      console.warn(`[DB] Mongo write failed for ${localName}, using local:`, err.message);
    }
  }
  const items = getLocalCollection(localName);
  const record = {
    _id: doc._id || crypto.randomUUID(),
    ...doc,
    createdAt: doc.createdAt || new Date().toISOString(),
  };
  items.unshift(record);
  saveLocalCollection(localName, items);
  return record;
}

async function planRoutes(input) {
  const personaObj =
    PERSONAS.find((p) => p.id === input.persona) || {
      id: input.persona || "general",
      label: input.customPersona ? String(input.customPersona).trim().slice(0, 40) : "trip",
      targetReliability: 85,
      bufferPriority: "balanced",
    };
  const scenarioMode = input.scenario || "normal"; // normal | rush_storm | incident | clear_offpeak
  const weatherOverride =
    input.weatherOverride ||
    (scenarioMode === "rush_storm" ? "heavy_rain" : scenarioMode === "clear_offpeak" ? "clear" : "live");

  const source = input.source;
  const destination = input.destination;
  if (
    !source ||
    !destination ||
    typeof source.lat !== "number" ||
    typeof source.lng !== "number" ||
    typeof destination.lat !== "number" ||
    typeof destination.lng !== "number"
  ) {
    throw new Error("Please select valid starting point and destination places across India.");
  }

  // Always resolve human-readable names (never leave raw coordinates)
  let cleanSource = { ...source };
  let cleanDest = { ...destination };
  const looksLikeCoords = (s) => !s || /pinned\s*\(|current location|^-?\d+\.\d+/i.test(String(s).trim());

  const [revSrc, revDst] = await Promise.all([
    looksLikeCoords(cleanSource.name) ? reverseGeocode(cleanSource.lat, cleanSource.lng) : Promise.resolve(null),
    looksLikeCoords(cleanDest.name) ? reverseGeocode(cleanDest.lat, cleanDest.lng) : Promise.resolve(null),
  ]);
  if (revSrc) cleanSource = { ...cleanSource, name: revSrc.name, city: revSrc.city, state: revSrc.state };
  if (revDst) cleanDest = { ...cleanDest, name: revDst.name, city: revDst.city, state: revDst.state };

  const regionLabel =
    cleanSource.city ||
    cleanDest.city ||
    input.regionName ||
    getCity(input.city)?.name ||
    "India";
  const regionState = cleanSource.state || cleanDest.state || "India";
  const approxKm = haversineKm(cleanSource, cleanDest);
  const corridor = inferCorridorProfile(cleanSource.lat, cleanSource.lng, cleanDest.lat, cleanDest.lng, approxKm);
  const city = {
    id: regionLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name: regionLabel,
    state: regionState,
    congestionBase: corridor.congestionBase,
    corridorKind: corridor.kind,
    corridorLabel: corridor.label,
  };

  const now = new Date();
  let hourOfDay = now.getHours() + now.getMinutes() / 60;
  let isWeekend = [0, 6].includes(now.getDay());
  if (scenarioMode === "rush_storm") {
    hourOfDay = 18.5;
    isWeekend = false;
  } else if (scenarioMode === "clear_offpeak") {
    hourOfDay = 11.2;
    isWeekend = true;
  }

  // Parallel external data fetch (smart cached — live OpenWeather, OSRM & TomTom when keys are configured)
  const [weather, routeResp, liveFlow, liveTomTomIncidents] = await Promise.all([
    fetchWeather(cleanSource.lat, cleanSource.lng, city.id, weatherOverride),
    fetchRoutes(cleanSource, cleanDest, corridor.kind),
    scenarioMode === "normal" ? fetchTomTomTrafficFlow(cleanSource.lat, cleanSource.lng) : Promise.resolve(null),
    scenarioMode === "normal" ? fetchTomTomIncidents(cleanSource, cleanDest) : Promise.resolve([]),
  ]);

  const rawRoutes = routeResp.routes;
  const peak = diurnalPeakFactor(hourOfDay, isWeekend);
  const weatherBoost =
    weather.condition === "thunderstorm"
      ? 0.18
      : weather.condition === "heavy_rain"
      ? 0.13
      : weather.condition === "light_rain"
      ? 0.06
      : weather.condition === "fog"
      ? 0.09
      : 0.0;

  // Keep village / rural / intercity traffic realistically lighter than metro gridlock; blend real TomTom flow when live
  const peakWeight = corridor.kind === "metro" ? 0.36 : corridor.kind === "rural" ? 0.22 : 0.16;
  const modeledTraffic = Math.min(
    corridor.kind === "metro" ? 0.94 : 0.72,
    Math.max(0.12, city.congestionBase * 0.56 + peak * peakWeight + weatherBoost + (scenarioMode === "rush_storm" ? 0.08 : 0))
  );
  const baseTraffic = liveFlow
    ? Number(Math.min(0.95, Math.max(0.08, liveFlow.trafficLevel * 0.65 + modeledTraffic * 0.35)).toFixed(3))
    : modeledTraffic;

  // Combine real TomTom incidents (when available) with route risk modeling
  const incidents =
    Array.isArray(liveTomTomIncidents) && liveTomTomIncidents.length > 0
      ? liveTomTomIncidents
      : generateRouteIncidents(rawRoutes, city, baseTraffic, weather, scenarioMode);

  // Build ML feature payload per route
  const mlPayload = rawRoutes.map((route, idx) => {
    const routeIncidents = incidents.filter((inc) => inc.routeId === route.id);
    const incCount = routeIncidents.length;
    const incSeverity =
      incCount > 0
        ? Math.max(
            ...routeIncidents.map((i) =>
              i.severity === "HIGH" ? 0.85 : i.severity === "MODERATE" ? 0.55 : 0.3
            )
          )
        : 0.0;

    // Direct corridor gets slightly more exposure than bypasses (calibrated by corridor kind)
    const roadBias =
      corridor.kind === "metro"
        ? route.roadType === "urban_core" ? 0.12 : route.roadType === "arterial" ? -0.06 : -0.14
        : route.roadType === "local_mixed" ? 0.07 : route.roadType === "arterial" ? -0.04 : -0.10;
    const trafficLevel = Number(Math.min(0.95, Math.max(0.08, baseTraffic + roadBias)).toFixed(3));

    return {
      routeId: route.id,
      distanceKm: route.distanceKm,
      baseEtaMin: route.baseEtaMin,
      hourOfDay: Number(hourOfDay.toFixed(2)),
      isWeekend,
      trafficLevel,
      weatherCondition: weather.condition,
      rainfallMmH: weather.rainfallMmH,
      visibilityKm: weather.visibilityKm,
      incidentCount: incCount,
      incidentSeverity: incSeverity,
      roadType: route.roadType,
      junctionDensity: route.junctionDensity,
      historicalVolatility: route.historicalVolatility,
      _incidents: routeIncidents,
      _idx: idx,
    };
  });

  // Compute user deadline budget (minutes from now)
  let deadlineMinutes = parseDeadlineMinutes(input.deadlineTime, input.deadlineMinutes);
  if (!deadlineMinutes) {
    // Default realistic tight urban deadline to clearly highlight reliability trade-off!
    const fastestBase = Math.min(...rawRoutes.map((r) => r.baseEtaMin));
    deadlineMinutes = Math.round(fastestBase * (1.28 + baseTraffic * 0.38) + (personaObj.id === "traveller" ? 8 : 5));
  }

  const mlResult = await predictRoutes(
    mlPayload.map(({ _incidents, _idx, ...rest }) => rest),
    deadlineMinutes
  );

  // Merge route geometry, ML delay prediction & Monte Carlo simulation
  const enrichedRoutes = rawRoutes.map((route, idx) => {
    const feat = mlPayload[idx];
    const pred = mlResult.predictions.find((p) => p.routeId === route.id) || mlResult.predictions[idx];
    const sim = pred.simulation;
    const baselineEtaMin = Number((route.baseEtaMin * 1.12).toFixed(1));
    const avgSpeedKmh = Number(((route.distanceKm / Math.max(sim.p50Min, 1)) * 60).toFixed(1));
    const leaveInMin = Math.round(deadlineMinutes - sim.p90Min);

    return {
      id: route.id,
      name: route.name,
      roadType: route.roadType,
      distanceKm: route.distanceKm,
      baseEtaMin: route.baseEtaMin,
      baselineEtaMin,
      predictedDelayMin: pred.predictedDelayMin,
      predictedTotalMin: sim.predictedTotalMin,
      p10Min: sim.p10Min,
      p50Min: sim.p50Min,
      p90Min: sim.p90Min,
      p95Min: sim.p95Min,
      minTravelMin: sim.minTravelMin,
      maxTravelMin: sim.maxTravelMin,
      reliabilityScore: sim.reliabilityScore,
      riskLevel: sim.riskLevel,
      trafficLevel: feat.trafficLevel,
      congestionLabel: feat.trafficLevel >= 0.72 ? "Heavy" : feat.trafficLevel >= 0.48 ? "Moderate" : "Light",
      avgSpeedKmh,
      junctionDensity: route.junctionDensity,
      historicalVolatility: route.historicalVolatility,
      incidents: feat._incidents,
      attribution: pred.attribution,
      simulation: sim,
      recommendedDepartureLabel:
        leaveInMin >= 2
          ? `Leave within ${leaveInMin} min`
          : leaveInMin >= -5
          ? "Leave immediately"
          : `Leave ASAP (${Math.abs(leaveInMin)} min tight)`,
      recommendedDepartureTime: formatTimeFromNow(Math.max(0, leaveInMin)),
      coordinates: route.coordinates,
      steps: Array.isArray(route.steps) ? route.steps : [],
      source: route.source,
    };
  });

  // Identify Fastest (lowest base/median ETA) vs Most Reliable (highest on-time probability)
  const sortedByFastest = [...enrichedRoutes].sort((a, b) => a.baseEtaMin - b.baseEtaMin);
  const fastestRoute = sortedByFastest[0];

  const sortedByReliable = [...enrichedRoutes].sort((a, b) => {
    const scoreDiff = b.reliabilityScore - a.reliabilityScore;
    if (Math.abs(scoreDiff) > 2.5) return scoreDiff;
    return a.p90Min - b.p90Min;
  });
  const recommendedRoute = sortedByReliable[0];

  enrichedRoutes.forEach((r) => {
    r.isRecommended = r.id === recommendedRoute.id;
    r.isFastest = r.id === fastestRoute.id;
    r.tags = [];
    if (r.isRecommended) r.tags.push("Most Reliable");
    if (r.isFastest) r.tags.push("Fastest Base ETA");
    if (!r.isRecommended && !r.isFastest) r.tags.push("Alternative");
    if (r.incidents.length > 0) r.tags.push(`${r.incidents.length} Alert${r.incidents.length > 1 ? "s" : ""}`);
  });

  // Human-friendly verdict matching the core tagline
  let verdict = "";
  if (recommendedRoute.id !== fastestRoute.id) {
    const relGain = (recommendedRoute.reliabilityScore - fastestRoute.reliabilityScore).toFixed(1);
    const p50Diff = (recommendedRoute.p50Min - fastestRoute.p50Min).toFixed(1);
    const diffText =
      Number(p50Diff) > 0
        ? `+${p50Diff} min median travel time`
        : `${Math.abs(Number(p50Diff)).toFixed(1)} min faster median travel time`;
    verdict = `${recommendedRoute.name} beats ${fastestRoute.name} for your ${personaObj.label.toLowerCase()} deadline: ${relGain}% higher on-time probability (${fastestRoute.reliabilityScore}% → ${recommendedRoute.reliabilityScore}%) with ${diffText}.`;
  } else {
    verdict = `${recommendedRoute.name} is both the fastest and most reliable option right now with a ${recommendedRoute.reliabilityScore}% probability of beating your ${deadlineMinutes}-minute deadline.`;
  }

  // Persist records across the SRS collections (History, Traffic, Weather, Predictions)
  const historyRecord = await persistRecord(RouteHistory, "routeHistory", {
    userId: input.userId || "guest",
    city: city.name,
    source: cleanSource,
    destination: cleanDest,
    persona: personaObj.id,
    deadlineTime: input.deadlineTime || formatTimeFromNow(deadlineMinutes),
    deadlineMinutes,
    selectedRouteId: recommendedRoute.id,
    selectedRouteName: recommendedRoute.name,
    fastestRouteId: fastestRoute.id,
    predictedTotalMin: recommendedRoute.predictedTotalMin,
    baselineEtaMin: recommendedRoute.baselineEtaMin,
    reliabilityScore: recommendedRoute.reliabilityScore,
    weatherCondition: weather.label,
    trafficLevel: Number(baseTraffic.toFixed(2)),
  });

  await Promise.all([
    persistRecord(WeatherData, "weatherData", {
      city: city.name,
      lat: cleanSource.lat,
      lng: cleanSource.lng,
      ...weather,
    }),
    persistRecord(TrafficData, "trafficData", {
      city: city.name,
      corridorKey: `${cleanSource.name} -> ${cleanDest.name}`,
      trafficLevel: Number(baseTraffic.toFixed(2)),
      congestionLabel: baseTraffic >= 0.72 ? "Heavy" : baseTraffic >= 0.48 ? "Moderate" : "Light",
      averageSpeedKmh: recommendedRoute.avgSpeedKmh,
      incidents,
      source: process.env.TOMTOM_API_KEY ? "tomtom" : "routesense_live_model",
    }),
    ...enrichedRoutes.map((r) =>
      persistRecord(PredictionRecord, "predictionRecords", {
        historyId: String(historyRecord._id),
        city: city.name,
        routeId: r.id,
        routeName: r.name,
        distanceKm: r.distanceKm,
        baseEtaMin: r.baseEtaMin,
        baselineEtaMin: r.baselineEtaMin,
        predictedDelayMin: r.predictedDelayMin,
        predictedTotalMin: r.predictedTotalMin,
        p50Min: r.p50Min,
        p90Min: r.p90Min,
        reliabilityScore: r.reliabilityScore,
        riskLevel: r.riskLevel,
        isRecommended: r.isRecommended,
        modelBackend: mlResult.model,
        features: {
          trafficLevel: r.trafficLevel,
          weatherCondition: weather.condition,
          incidentCount: r.incidents.length,
        },
      })
    ),
  ]);

  return {
    historyId: String(historyRecord._id),
    city: { id: city.id, name: city.name, state: city.state },
    corridor: { kind: corridor.kind, label: corridor.label },
    source: cleanSource,
    destination: cleanDest,
    persona: personaObj,
    scenario: scenarioMode,
    deadlineMinutes,
    deadlineClock: input.deadlineTime || formatTimeFromNow(deadlineMinutes),
    weather,
    trafficSummary: {
      level: Number(baseTraffic.toFixed(2)),
      label: baseTraffic >= 0.72 ? "Heavy Congestion" : baseTraffic >= 0.48 ? "Moderate Traffic" : "Smooth Flow",
      peakFactor: Number(peak.toFixed(2)),
      activeIncidents: incidents.length,
    },
    incidents,
    routes: enrichedRoutes,
    recommendedRouteId: recommendedRoute.id,
    fastestRouteId: fastestRoute.id,
    verdict,
    modelInfo: {
      backend: mlResult.model,
      nSimulations: mlResult.nSimulations,
      usedFallback: Boolean(mlResult.fallback),
      routingSource: routeResp.source,
      trafficSource: liveFlow ? "tomtom_live" : "routesense_model",
    },
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Smart "Best Time to Leave" Optimizer:
 * Evaluates the best corridor across the next 2 hours in 15-minute intervals
 * using the live Random Forest + Monte Carlo engine and diurnal rush-hour curve.
 */
async function optimizeDeparture(input) {
  const { source, destination, weather, corridor, route } = input || {};
  if (!source || !destination || !route) {
    throw new Error("Plan a route first to optimize departure time.");
  }

  const now = new Date();
  const baseDeadlineMin = Number(input.deadlineMinutes || route.p90Min || 45);
  const weatherCond = weather?.condition || "clear";
  const rainMm = Number(weather?.rainfallMmH || 0);
  const visKm = Number(weather?.visibilityKm || 9.0);
  const corridorKind = corridor?.kind || "rural";
  const congestionBase = Number(corridor?.congestionBase || (corridorKind === "metro" ? 0.56 : 0.30));

  const offsets = [0, 15, 30, 45, 60, 75, 90, 105, 120];
  const slotPayload = offsets.map((offMin, idx) => {
    const depTime = new Date(now.getTime() + offMin * 60000);
    const hourOfDay = depTime.getHours() + depTime.getMinutes() / 60;
    const isWeekend = [0, 6].includes(depTime.getDay());
    const peak = diurnalPeakFactor(hourOfDay, isWeekend);
    const peakWeight = corridorKind === "metro" ? 0.36 : corridorKind === "rural" ? 0.22 : 0.16;
    const wxBoost =
      weatherCond === "thunderstorm" ? 0.16 : weatherCond === "heavy_rain" ? 0.12 : weatherCond === "light_rain" ? 0.05 : 0;
    const trafficLevel = Number(
      Math.min(corridorKind === "metro" ? 0.94 : 0.72, Math.max(0.10, congestionBase * 0.56 + peak * peakWeight + wxBoost)).toFixed(3)
    );

    return {
      routeId: `slot-${offMin}`,
      distanceKm: Number(route.distanceKm),
      baseEtaMin: Number(route.baseEtaMin),
      hourOfDay: Number(hourOfDay.toFixed(2)),
      isWeekend,
      trafficLevel,
      weatherCondition: weatherCond,
      rainfallMmH: rainMm,
      visibilityKm: visKm,
      incidentCount: idx === 0 ? Number(route.incidents?.length || 0) : 0,
      incidentSeverity: idx === 0 && route.incidents?.length ? 0.55 : 0.0,
      roadType: route.roadType || "arterial",
      junctionDensity: Number(route.junctionDensity || 0.8),
      historicalVolatility: Number(route.historicalVolatility || 0.16),
      _offsetMin: offMin,
      _clock: depTime.toTimeString().slice(0, 5),
    };
  });

  const mlResult = await predictRoutes(
    slotPayload.map(({ _offsetMin, _clock, ...rest }) => rest),
    baseDeadlineMin
  );

  const slots = slotPayload.map((s, idx) => {
    const pred = mlResult.predictions[idx];
    const sim = pred.simulation;
    return {
      offsetMin: s._offsetMin,
      label: s._offsetMin === 0 ? `Now (${s._clock})` : `+${s._offsetMin}m (${s._clock})`,
      clock: s._clock,
      trafficLevel: s.trafficLevel,
      predictedDelayMin: pred.predictedDelayMin,
      p50Min: sim.p50Min,
      p90Min: sim.p90Min,
      reliabilityScore: sim.reliabilityScore,
      riskLevel: sim.riskLevel,
    };
  });

  const best = [...slots].sort((a, b) => {
    const diff = b.reliabilityScore - a.reliabilityScore;
    if (Math.abs(diff) > 1.5) return diff;
    return a.p50Min - b.p50Min;
  })[0];

  const worst = [...slots].sort((a, b) => a.reliabilityScore - b.reliabilityScore)[0];

  return {
    routeName: route.name,
    deadlineMinutes: baseDeadlineMin,
    bestSlot: best,
    worstSlot: worst,
    recommendation:
      best.offsetMin === 0
        ? `Leaving now (${best.clock}) gives your strongest arrival reliability (${best.reliabilityScore}% on-time, median ${best.p50Min} min).`
        : `Wait until ${best.clock} (+${best.offsetMin} min) to boost on-time probability to ${best.reliabilityScore}% (vs. ${worst.reliabilityScore}% at ${worst.clock}).`,
    slots,
    modelBackend: mlResult.model,
  };
}

module.exports = { planRoutes, optimizeDeparture, persistRecord };
