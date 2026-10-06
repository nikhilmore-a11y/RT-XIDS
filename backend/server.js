/**
 * RT-XIDS Orchestration Server
 * ============================
 * Express + Socket.IO hub that:
 *   1. Receives simulated network flows from simulator.js (/simulate)
 *   2. Forwards features to the Python FastAPI ML service
 *   3. Streams benign traffic updates immediately to the React dashboard
 *   4. For attacks, requests a plain-language LLM explanation and emits rich alerts
 *
 * Environment variables (see .env.example):
 *   PORT, ML_SERVICE_URL, LLM_API_KEY, LLM_PROVIDER, LLM_MODEL, LLM_TIMEOUT_MS
 */

require("./env");

const express = require("express");
const http = require("http");
const cors = require("cors");
const axios = require("axios");
const { Server } = require("socket.io");
const {
  fetchLlmExplanation,
  LLM_PROVIDER,
  LLM_MODEL,
} = require("./llm_service");

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT) || 5000;
const ML_SERVICE_URL =
  process.env.ML_SERVICE_URL || "http://127.0.0.1:8000/predict";
const FRONTEND_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

// Axios instance for ML calls (separate from LLM SDK timeouts)
const mlClient = axios.create({
  timeout: Number(process.env.ML_TIMEOUT_MS) || 15_000,
  headers: { "Content-Type": "application/json" },
});

// ---------------------------------------------------------------------------
// Express + Socket.IO
// ---------------------------------------------------------------------------
const app = express();
app.use(
  cors({
    origin: FRONTEND_ORIGINS,
    methods: ["GET", "POST", "OPTIONS"],
  })
);
app.use(express.json({ limit: "2mb" }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: FRONTEND_ORIGINS,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

io.on("connection", (socket) => {
  console.log(`[Socket.IO] Client connected: ${socket.id}`);
  socket.on("disconnect", (reason) => {
    console.log(`[Socket.IO] Client disconnected (${socket.id}): ${reason}`);
  });
});

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "rt-xids-orchestration" });
});

/**
 * POST /simulate
 * Body: { "flow": { ...feature key/values... } }
 *
 * Orchestrates ML inference and pushes real-time events to connected dashboards.
 */
app.post("/simulate", async (req, res) => {
  const flow = req.body?.flow;

  if (!flow || typeof flow !== "object" || Array.isArray(flow)) {
    return res.status(400).json({
      status: "error",
      message: 'Request body must include a "flow" object of feature key/value pairs.',
    });
  }

  const timestamp = new Date().toISOString();

  let mlResponse;
  try {
    const { data } = await mlClient.post(ML_SERVICE_URL, { flow });
    mlResponse = data;
  } catch (error) {
    const detail =
      error.response?.data?.detail ||
      error.response?.data?.message ||
      error.message;
    console.error("[ML] Inference request failed:", detail);
    return res.status(502).json({
      status: "error",
      message: "ML service unavailable or returned an error.",
      detail,
    });
  }

  if (mlResponse.status !== "success" || !mlResponse.prediction) {
    return res.status(502).json({
      status: "error",
      message: "Unexpected ML response shape.",
      mlResponse,
    });
  }

  // Benign traffic — low-latency path (no LLM)
  if (mlResponse.prediction === "BENIGN") {
    const payload = {
      timestamp,
      flow,
      prediction: "BENIGN",
    };
    io.emit("traffic_update", payload);
    return res.json({ status: "success", emitted: "traffic_update", ...payload });
  }

  // Attack — SHAP features already computed by Python; enrich with LLM narrative
  if (mlResponse.prediction === "ATTACK") {
    const topFeatures = mlResponse.top_features || [];
    const explanation = await fetchLlmExplanation(topFeatures);

    const alertPayload = {
      timestamp,
      flow,
      prediction: "ATTACK",
      topFeatures,
      explanation,
    };

    io.emit("alert_update", alertPayload);
    return res.json({
      status: "success",
      emitted: "alert_update",
      ...alertPayload,
    });
  }

  return res.status(502).json({
    status: "error",
    message: `Unknown prediction label: ${mlResponse.prediction}`,
  });
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
server.listen(PORT, () => {
  console.log(`RT-XIDS orchestration server listening on http://localhost:${PORT}`);
  console.log(`ML service target: ${ML_SERVICE_URL}`);
  console.log(`LLM provider: ${LLM_PROVIDER} (model: ${LLM_MODEL})`);
});
