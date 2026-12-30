const express = require("express");
const crypto = require("crypto");
const { getCityList, getCity, PERSONAS } = require("../data/cities");
const { fetchWeather, fetchCityAlerts } = require("../services/externalApis");
const { searchPlaces, reverseGeocode } = require("../services/geocodingService");
const { fetchMlHealth, fetchMlMetrics } = require("../services/mlClient");
const { planRoutes, optimizeDeparture, persistRecord } = require("../services/routeEngine");
const cache = require("../services/cacheService");
const {
  getDbStatus,
  isMongoConnected,
  getLocalCollection,
  saveLocalCollection,
} = require("../config/db");
const { User, RouteHistory, PredictionRecord } = require("../models/schemas");

const router = express.Router();

// Health & live status across DB, ML, Cache, APIs
router.get("/health", async (req, res) => {
  const ml = await fetchMlHealth();
  res.json({
    status: "ok",
    service: "RouteSense AI Backend API",
    team: "CODE NOVA",
    database: getDbStatus(),
    mlService: ml,
    cache: cache.getStats(),
    timestamp: new Date().toISOString(),
  });
});

// Cities, landmarks & target personas
router.get("/cities", (req, res) => {
  res.json({
    cities: getCityList(),
    personas: PERSONAS,
  });
});

// All-India autocomplete place search (no hardcoded city restriction)
router.get("/search", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.json({ results: [] });
    const results = await searchPlaces(q);
    res.json({ results });
  } catch (err) {
    res.status(500).json({ error: "Place search failed", details: err.message });
  }
});

// Reverse-geocode GPS current location or map click to a readable Indian place name
router.get("/reverse-geocode", async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return res.status(400).json({ error: "Valid location is required." });
    }
    const place = await reverseGeocode(lat, lng);
    res.json({ place });
  } catch (err) {
    res.status(500).json({ error: "Unable to resolve location name.", details: err.message });
  }
});

// Live weather & alerts for any location across India
router.get("/alerts", async (req, res) => {
  try {
    const lat = req.query.lat != null ? Number(req.query.lat) : null;
    const lng = req.query.lng != null ? Number(req.query.lng) : null;
    const name = req.query.name ? String(req.query.name) : null;

    let loc;
    if (lat != null && lng != null && !Number.isNaN(lat) && !Number.isNaN(lng)) {
      loc = { id: name || "india", name: name || "Selected Area", center: { lat, lng } };
    } else {
      const city = getCity(req.query.city || "bengaluru");
      loc = city;
    }

    const weather = await fetchWeather(loc.center.lat, loc.center.lng, loc.id, req.query.weather || "live");
    const alerts = await fetchCityAlerts(loc, weather);
    res.json({ location: { name: loc.name }, weather, alerts });
  } catch (err) {
    res.status(500).json({ error: "Unable to fetch live alerts", details: err.message });
  }
});

// Core RouteSense AI planning endpoint
router.post("/plan", async (req, res) => {
  try {
    const result = await planRoutes(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || "Failed to compute reliable routes." });
  }
});

// Smart "Best Time to Leave" Optimizer (next 2 hours in 15-min intervals)
router.post("/departure-optimizer", async (req, res) => {
  try {
    const result = await optimizeDeparture(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || "Failed to optimize departure time." });
  }
});

// AI model evaluation metrics & feature importances
router.get("/analytics", async (req, res) => {
  const mlMetrics = await fetchMlMetrics();
  let recentHistory = [];
  if (isMongoConnected()) {
    recentHistory = await RouteHistory.find().sort({ createdAt: -1 }).limit(100).lean();
  } else {
    recentHistory = getLocalCollection("routeHistory").slice(0, 100);
  }

  const withFeedback = recentHistory.filter((h) => typeof h.actualTravelMin === "number");
  const feedbackMae =
    withFeedback.length > 0
      ? Number(
          (
            withFeedback.reduce((s, h) => s + Math.abs(h.actualTravelMin - (h.predictedTotalMin || 0)), 0) /
            withFeedback.length
          ).toFixed(2)
        )
      : null;
  const onTimeRate =
    withFeedback.length > 0
      ? Math.round((withFeedback.filter((h) => h.arrivedOnTime).length / withFeedback.length) * 100)
      : null;

  res.json({
    mlMetrics,
    cacheStats: cache.getStats(),
    database: getDbStatus(),
    liveStats: {
      totalPlansComputed: recentHistory.length,
      feedbackCount: withFeedback.length,
      liveFeedbackMae: feedbackMae,
      actualOnTimeRatePct: onTimeRate,
      avgReliabilityPredicted:
        recentHistory.length > 0
          ? Number(
              (
                recentHistory.reduce((s, h) => s + (h.reliabilityScore || 0), 0) / recentHistory.length
              ).toFixed(1)
            )
          : 0,
    },
  });
});

// Route history & prediction records
router.get("/history", async (req, res) => {
  try {
    let history = [];
    let predictions = [];
    if (isMongoConnected()) {
      [history, predictions] = await Promise.all([
        RouteHistory.find().sort({ createdAt: -1 }).limit(50).lean(),
        PredictionRecord.find().sort({ createdAt: -1 }).limit(100).lean(),
      ]);
    } else {
      history = getLocalCollection("routeHistory").slice(0, 50);
      predictions = getLocalCollection("predictionRecords").slice(0, 100);
    }
    res.json({ history, predictions, database: getDbStatus() });
  } catch (err) {
    res.status(500).json({ error: "Failed to load route history." });
  }
});

// Actual vs predicted arrival feedback loop
router.post("/history/:id/feedback", async (req, res) => {
  const { id } = req.params;
  const actualTravelMin = Number(req.body?.actualTravelMin);
  const notes = String(req.body?.notes || "").slice(0, 240);

  if (Number.isNaN(actualTravelMin) || actualTravelMin < 1 || actualTravelMin > 400) {
    return res.status(400).json({ error: "Please enter a valid actual travel time in minutes (1–400)." });
  }

  try {
    if (isMongoConnected()) {
      const doc = await RouteHistory.findById(id);
      if (!doc) return res.status(404).json({ error: "Route history record not found." });
      doc.actualTravelMin = actualTravelMin;
      doc.arrivedOnTime = doc.deadlineMinutes ? actualTravelMin <= doc.deadlineMinutes : null;
      doc.feedbackNotes = notes;
      await doc.save();
      return res.json({ updated: doc.toObject() });
    }

    const items = getLocalCollection("routeHistory");
    const target = items.find((h) => String(h._id) === String(id));
    if (!target) return res.status(404).json({ error: "Route history record not found." });
    target.actualTravelMin = actualTravelMin;
    target.arrivedOnTime = target.deadlineMinutes ? actualTravelMin <= target.deadlineMinutes : null;
    target.feedbackNotes = notes;
    saveLocalCollection("routeHistory", items);
    return res.json({ updated: target });
  } catch (err) {
    return res.status(500).json({ error: "Could not save feedback." });
  }
});

// Lightweight anonymized user registration (SRS Users collection)
router.post("/auth/register", async (req, res) => {
  const { name, email, password, persona = "student", preferredCity = "bengaluru" } = req.body || {};
  if (!name || !email || !password || String(password).length < 6) {
    return res.status(400).json({ error: "Name, valid email, and password (6+ chars) are required." });
  }
  const passwordHash = crypto.createHash("sha256").update(`routesense:${password}`).digest("hex");
  const userDoc = await persistRecord(User, "users", {
    name: String(name).trim(),
    email: String(email).toLowerCase().trim(),
    persona,
    preferredCity,
    passwordHash,
  });
  res.status(201).json({
    user: { id: userDoc._id, name: userDoc.name, email: userDoc.email, persona: userDoc.persona, preferredCity: userDoc.preferredCity },
  });
});

module.exports = router;
