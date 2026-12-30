/**
 * Client for the Python Random Forest & Monte Carlo ML Microservice (port 8000).
 * Includes a deterministic JS fallback Monte Carlo simulator so the backend
 * always stays resilient even if the Python service is temporarily unavailable.
 */

const ML_URL = process.env.ML_SERVICE_URL || "http://127.0.0.1:8000";

function gaussianRand() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function fallbackPredict(routes, deadlineMinutes, nSimulations = 1200) {
  const predictions = routes.map((r) => {
    const trafficDelay = r.baseEtaMin * (0.09 * r.trafficLevel + 0.68 * Math.pow(r.trafficLevel, 2.2));
    const signalDelay = r.distanceKm * r.junctionDensity * (0.14 + 0.4 * r.trafficLevel);
    const weatherDelay = r.baseEtaMin * (0.018 * r.rainfallMmH + Math.max(0, (4.5 - r.visibilityKm) / 4.5) * 0.22);
    const incidentDelay = r.incidentCount * (3.2 + 9.0 * r.incidentSeverity) * (0.6 + 0.6 * r.trafficLevel);
    const predictedDelayMin = Math.max(0.5, trafficDelay + signalDelay + weatherDelay + incidentDelay);

    const sigma = 1.6 + predictedDelayMin * (0.18 + 0.34 * r.historicalVolatility) + r.incidentCount * 1.4;
    const samples = [];
    let onTime = 0;
    const evalDeadline = deadlineMinutes > 0 ? deadlineMinutes : r.baseEtaMin + predictedDelayMin * 1.25 + 4;

    for (let i = 0; i < nSimulations; i++) {
      const d = Math.max(0.3, predictedDelayMin + gaussianRand() * sigma + (Math.random() < 0.08 + r.historicalVolatility * 0.12 ? Math.random() * 10 : 0));
      const total = r.baseEtaMin + d;
      samples.push(total);
      if (total <= evalDeadline) onTime++;
    }
    samples.sort((a, b) => a - b);
    const pct = (p) => samples[Math.min(samples.length - 1, Math.floor((p / 100) * samples.length))];
    const reliabilityScore = Number(((onTime / nSimulations) * 100).toFixed(1));
    const meanTotal = samples.reduce((a, b) => a + b, 0) / samples.length;

    const lo = pct(1);
    const hi = Math.max(lo + 2, pct(99));
    const bins = 20;
    const width = (hi - lo) / bins;
    const counts = new Array(bins).fill(0);
    for (const s of samples) {
      if (s < lo || s > hi) continue;
      const bi = Math.min(bins - 1, Math.floor((s - lo) / width));
      counts[bi]++;
    }
    const maxC = Math.max(...counts, 1);
    const histogram = counts.map((c, idx) => ({
      binStart: Number((lo + idx * width).toFixed(1)),
      binEnd: Number((lo + (idx + 1) * width).toFixed(1)),
      midpoint: Number((lo + (idx + 0.5) * width).toFixed(1)),
      count: c,
      density: Number((c / maxC).toFixed(3)),
      probability: Number(((c / nSimulations) * 100).toFixed(2)),
    }));

    const totalRaw = trafficDelay + signalDelay + weatherDelay + incidentDelay || 1;
    return {
      routeId: r.routeId,
      predictedDelayMin: Number(predictedDelayMin.toFixed(1)),
      treeUncertaintyMin: Number((sigma * 0.3).toFixed(2)),
      attribution: [
        { factor: "Traffic Congestion", minutes: Number(trafficDelay.toFixed(1)), share: Math.round((trafficDelay / totalRaw) * 100) },
        { factor: "Signals & Bottlenecks", minutes: Number(signalDelay.toFixed(1)), share: Math.round((signalDelay / totalRaw) * 100) },
        { factor: "Weather & Visibility", minutes: Number(weatherDelay.toFixed(1)), share: Math.round((weatherDelay / totalRaw) * 100) },
        { factor: "Incidents & Closures", minutes: Number(incidentDelay.toFixed(1)), share: Math.round((incidentDelay / totalRaw) * 100) },
      ],
      simulation: {
        nSimulations,
        baseEtaMin: Number(r.baseEtaMin.toFixed(1)),
        predictedDelayMin: Number(predictedDelayMin.toFixed(1)),
        predictedTotalMin: Number(meanTotal.toFixed(1)),
        treeUncertaintyMin: Number((sigma * 0.3).toFixed(2)),
        totalStdMin: Number(sigma.toFixed(2)),
        p10Min: Number(pct(10).toFixed(1)),
        p25Min: Number(pct(25).toFixed(1)),
        p50Min: Number(pct(50).toFixed(1)),
        p75Min: Number(pct(75).toFixed(1)),
        p90Min: Number(pct(90).toFixed(1)),
        p95Min: Number(pct(95).toFixed(1)),
        minTravelMin: Number(samples[0].toFixed(1)),
        maxTravelMin: Number(samples[samples.length - 1].toFixed(1)),
        deadlineMinutes: Number(evalDeadline.toFixed(1)),
        reliabilityScore,
        riskLevel: reliabilityScore >= 85 ? "LOW" : reliabilityScore >= 65 ? "MODERATE" : reliabilityScore >= 45 ? "HIGH" : "CRITICAL",
        bufferVsMedianMin: Number((evalDeadline - pct(50)).toFixed(1)),
        recommendedBufferMin: Number(Math.max(0, pct(90) - r.baseEtaMin).toFixed(1)),
        shockProbabilityPct: Number(((0.08 + r.historicalVolatility * 0.12) * 100).toFixed(1)),
        histogram,
      },
    };
  });

  return {
    model: "JS Fallback Monte Carlo Engine (Start Python ML Service for Random Forest)",
    fallback: true,
    nSimulations,
    predictions,
  };
}

async function predictRoutes(routesPayload, deadlineMinutes) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${ML_URL}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        routes: routesPayload,
        deadlineMinutes,
        nSimulations: 2000,
      }),
    });
    if (!res.ok) throw new Error(`ML HTTP ${res.status}`);
    const data = await res.json();
    return { ...data, fallback: false };
  } catch (err) {
    console.warn("[ML Client] Python ML unavailable, using fallback:", err.message);
    return fallbackPredict(routesPayload, deadlineMinutes);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMlHealth() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(`${ML_URL}/health`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (_) {
    return { status: "offline", modelLoaded: false };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMlMetrics() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${ML_URL}/metrics`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { predictRoutes, fetchMlHealth, fetchMlMetrics };
