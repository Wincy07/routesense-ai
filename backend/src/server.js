require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { connectDatabase } = require("./config/db");
const apiRouter = require("./routes/api");

const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Security headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  next();
});

app.get("/", (req, res) => {
  res.json({
    name: "RouteSense AI API",
    tagline: "Don't just find the fastest route. Find the most reliable route.",
    team: "CODE NOVA",
    endpoints: ["/api/health", "/api/cities", "/api/plan", "/api/alerts", "/api/analytics", "/api/history"],
  });
});

app.use("/api", apiRouter);

// Central error handler
app.use((err, req, res, next) => {
  console.error("[Server Error]", err);
  res.status(500).json({ error: "Internal server error" });
});

async function start() {
  await connectDatabase();
  app.listen(PORT, "127.0.0.1", () => {
    console.log(`[RouteSense AI Backend] Running at http://127.0.0.1:${PORT}`);
  });
}

start();
