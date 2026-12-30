const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    persona: {
      type: String,
      enum: ["student", "employee", "traveller", "delivery", "commuter"],
      default: "student",
    },
    preferredCity: { type: String, default: "bengaluru" },
    passwordHash: { type: String, required: true },
  },
  { timestamps: true }
);

const routeHistorySchema = new mongoose.Schema(
  {
    sessionId: { type: String, index: true },
    userId: { type: String, default: "guest" },
    city: { type: String, required: true },
    source: {
      name: String,
      lat: Number,
      lng: Number,
    },
    destination: {
      name: String,
      lat: Number,
      lng: Number,
    },
    persona: { type: String, default: "student" },
    deadlineTime: { type: String },
    deadlineMinutes: { type: Number },
    selectedRouteId: { type: String },
    selectedRouteName: { type: String },
    fastestRouteId: { type: String },
    predictedTotalMin: { type: Number },
    baselineEtaMin: { type: Number },
    reliabilityScore: { type: Number },
    weatherCondition: { type: String },
    trafficLevel: { type: Number },
    actualTravelMin: { type: Number, default: null },
    arrivedOnTime: { type: Boolean, default: null },
    feedbackNotes: { type: String, default: "" },
  },
  { timestamps: true }
);

const trafficDataSchema = new mongoose.Schema(
  {
    city: { type: String, index: true },
    corridorKey: { type: String, index: true },
    trafficLevel: { type: Number },
    congestionLabel: { type: String },
    averageSpeedKmh: { type: Number },
    incidents: [
      {
        id: String,
        type: String,
        title: String,
        severity: String,
        lat: Number,
        lng: Number,
        delayImpactMin: Number,
        description: String,
      },
    ],
    source: { type: String, default: "simulation" },
    fetchedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const weatherDataSchema = new mongoose.Schema(
  {
    city: { type: String, index: true },
    lat: { type: Number },
    lng: { type: Number },
    condition: { type: String },
    label: { type: String },
    temperatureC: { type: Number },
    rainfallMmH: { type: Number },
    humidityPct: { type: Number },
    windKmh: { type: Number },
    visibilityKm: { type: Number },
    source: { type: String, default: "open-meteo" },
    fetchedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const predictionRecordSchema = new mongoose.Schema(
  {
    historyId: { type: String, index: true },
    city: { type: String },
    routeId: { type: String },
    routeName: { type: String },
    distanceKm: { type: Number },
    baseEtaMin: { type: Number },
    baselineEtaMin: { type: Number },
    predictedDelayMin: { type: Number },
    predictedTotalMin: { type: Number },
    p50Min: { type: Number },
    p90Min: { type: Number },
    reliabilityScore: { type: Number },
    riskLevel: { type: String },
    isRecommended: { type: Boolean, default: false },
    modelBackend: { type: String },
    features: { type: Object },
  },
  { timestamps: true }
);

module.exports = {
  User: mongoose.model("User", userSchema),
  RouteHistory: mongoose.model("RouteHistory", routeHistorySchema),
  TrafficData: mongoose.model("TrafficData", trafficDataSchema),
  WeatherData: mongoose.model("WeatherData", weatherDataSchema),
  PredictionRecord: mongoose.model("PredictionRecord", predictionRecordSchema),
};
