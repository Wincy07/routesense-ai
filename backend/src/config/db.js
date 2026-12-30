const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const STORE_DIR = path.join(__dirname, "..", "..", "data");
const STORE_FILE = path.join(STORE_DIR, "local_store.json");

let dbMode = "initializing";
let mongoConnected = false;

const defaultStore = () => ({
  users: [],
  routeHistory: [],
  trafficData: [],
  weatherData: [],
  predictionRecords: [],
});

function readLocalStore() {
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_FILE)) {
      fs.writeFileSync(STORE_FILE, JSON.stringify(defaultStore(), null, 2), "utf-8");
      return defaultStore();
    }
    const raw = fs.readFileSync(STORE_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return { ...defaultStore(), ...parsed };
  } catch (err) {
    console.warn("[DB] Local store read warning:", err.message);
    return defaultStore();
  }
}

function writeLocalStore(data) {
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.warn("[DB] Local store write warning:", err.message);
  }
}

let memoryStore = readLocalStore();

async function connectDatabase() {
  const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/routesense_ai";
  try {
    mongoose.set("strictQuery", true);
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 2200,
      connectTimeoutMS: 2200,
    });
    mongoConnected = true;
    dbMode = "mongodb";
    console.log(`[DB] Connected to MongoDB at ${uri}`);
  } catch (err) {
    mongoConnected = false;
    dbMode = "local_fallback";
    console.warn(`[DB] MongoDB unavailable (${err.message}). Using persistent local JSON store.`);
  }
  return { mode: dbMode, mongoConnected };
}

function getDbStatus() {
  return {
    mode: dbMode,
    mongoConnected,
    label: mongoConnected ? "MongoDB Connected" : "Local Store (Fallback)",
  };
}

function getLocalCollection(name) {
  if (!Array.isArray(memoryStore[name])) {
    memoryStore[name] = [];
  }
  return memoryStore[name];
}

function saveLocalCollection(name, items, maxItems = 250) {
  memoryStore[name] = items.slice(0, maxItems);
  writeLocalStore(memoryStore);
}

module.exports = {
  connectDatabase,
  getDbStatus,
  isMongoConnected: () => mongoConnected,
  getLocalCollection,
  saveLocalCollection,
};
