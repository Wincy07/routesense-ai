# RouteSense AI — Uncertainty-Aware Urban Route Planner

> **"Don't just find the fastest route. Find the most reliable route."**

- **Team:** CODE NOVA (G. Pallavi, K. Wincy, M. Bindhu, P. Hemanth)
- **Institution:** Sri Vasavi Engineering College — Computer Science & Technology
- **Hackathon / Track:** ABHINAVA 2K26 / ISTE Hackathon — **AI in Transport**

---

## What It Does

Traditional navigation apps optimize for a single optimistic ETA and hide travel-time variance caused by rush-hour congestion, rain, road closures, and sudden accidents. **RouteSense AI** evaluates alternative urban routes using:

1. **Random Forest Delay Prediction** (Python ML service): Predicts expected travel delay *and* inter-tree uncertainty from traffic, weather, rainfall, visibility, junction density, road type, time-of-day, and active incidents.
2. **Monte Carlo Reliability Simulation** (2,000 trials per route): Computes the right-skewed arrival-time distribution (`P10`, `P50` median, `P90` safe buffer, min–max spread) and exact **On-Time Arrival Probability** `P(Arrival ≤ Deadline)`.
3. **Deadline-Safe Recommendation Engine**: Compares Fastest Base ETA vs. Most Reliable Alternative across commuter personas (`Student`, `Employee`, `Traveller`, `Delivery`, `Daily Commuter`).
4. **Live API Integration + Smart Caching + Fallback Resilience**:
   - **OSRM** public routing API (with alternative polylines)
   - **Open-Meteo** live weather API (no API key required)
   - Optional **TomTom** & **OpenWeatherMap** keys via `backend/.env`
   - TTL Smart Caching + graceful urban fallback so demos never break offline
5. **MongoDB Persistence (All 5 SRS Collections)**: `Users`, `RouteHistory`, `TrafficData`, `WeatherData`, and `PredictionRecords` (with automatic local JSON store fallback if MongoDB isn't running).
6. **AI Validation & Feedback Loop**: Live MAE, RMSE, R², and condition-wise error comparison vs. a conventional baseline ETA estimator, plus actual-vs-predicted arrival logging.

---

## Architecture

```
User (React.js + Tailwind CSS + Leaflet)   [Port 5173]
            │
            ▼
Backend REST API (Node.js + Express.js)    [Port 5000]
  ├── Smart TTL Cache
  ├── OSRM / Open-Meteo / optional TomTom & OpenWeather
  ├── MongoDB Atlas / Local (5 SRS collections + fallback)
  └── ML Client ──► Python AI Microservice [Port 8000]
                      ├── Random Forest Regressor (delay + tree variance)
                      ├── Monte Carlo Simulator (2,000 trials)
                      └── Benchmark Evaluation (MAE vs Baseline ETA)
```

---

## Quick Start (Windows)

Run all three services together with one command:

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

Or start each service manually in separate terminals:

### 1. Python AI / ML Service (Port 8000)
```powershell
cd ml-service
C:\Users\wincy\AppData\Local\Programs\Python\Python314\python.exe train.py
C:\Users\wincy\AppData\Local\Programs\Python\Python314\python.exe app.py
```

### 2. Node.js + Express Backend (Port 5000)
```powershell
cd backend
npm.cmd install
npm.cmd start
```

### 3. React + Tailwind + Leaflet Frontend (Port 5173)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open **http://localhost:5173** in your browser.

---

## API Endpoints

| Service | Method | Endpoint | Description |
| --- | --- | --- | --- |
| Backend | `GET` | `/api/health` | Status of DB, ML service & smart cache |
| Backend | `GET` | `/api/cities` | Pilot cities (`Bengaluru`, `Tadepalligudem`, `Hyderabad`, `Chennai`) & personas |
| Backend | `POST` | `/api/plan` | Full routing + weather + AI delay + Monte Carlo reliability comparison |
| Backend | `GET` | `/api/alerts?city=bengaluru` | Live traffic, weather & incident alerts |
| Backend | `GET` | `/api/analytics` | RF vs Baseline ETA validation metrics & cache telemetry |
| Backend | `GET` | `/api/history` | Stored trips & prediction records |
| Backend | `POST` | `/api/history/:id/feedback` | Log actual arrival time for live accuracy tracking |
| ML Service | `GET` | `/health` | ML service health & trained model MAE |
| ML Service | `GET` | `/metrics` | Full evaluation JSON (MAE, RMSE, R², feature importances) |
| ML Service | `POST` | `/predict` | Batch Random Forest delay + Monte Carlo simulation |
| ML Service | `POST` | `/retrain` | Retrain the Random Forest model on demand |

---

## Pilot Cities Included

- **Bengaluru, Karnataka** *(Market Entry Case Pilot City)* — Indiranagar, Silk Board, Electronic City, Whitefield, Hebbal, Airport, PES & RV Colleges
- **Tadepalligudem, Andhra Pradesh** *(Campus Pilot)* — Sri Vasavi Engineering College, Railway Station, NIT AP, Tanuku, Eluru, Bhimavaram
- **Hyderabad, Telangana** — Secunderabad, HITEC City, Gachibowli, Banjara Hills, JNTUH, RGIA Airport
- **Chennai, Tamil Nadu** — Central, Guindy, Anna University, T. Nagar, Airport, OMR IT Park
