/**
 * RT-XIDS Traffic Simulator
 * =========================
 * Standalone script that replays rows from simulator_traffic.csv to the
 * orchestration server's /simulate endpoint, mimicking live network telemetry.
 *
 * Usage (with server running):
 *   npm run simulate
 *
 * Environment:
 *   ORCHESTRATOR_URL — base URL of Express server (default http://127.0.0.1:5000)
 *   SIMULATOR_INTERVAL_MS — delay between rows (default 2000)
 *   SIMULATOR_CSV — path to CSV file (default ./simulator_traffic.csv)
 */

require("./env");

const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");
const axios = require("axios");

const ORCHESTRATOR_URL =
  process.env.ORCHESTRATOR_URL || "http://127.0.0.1:5000";
const SIMULATE_ENDPOINT = `${ORCHESTRATOR_URL.replace(/\/$/, "")}/simulate`;
const INTERVAL_MS = Number(process.env.SIMULATOR_INTERVAL_MS) || 2000;
const CSV_PATH =
  process.env.SIMULATOR_CSV ||
  path.join(__dirname, "simulator_traffic.csv");

/** Columns stripped before inference (ground truth for offline evaluation only). */
const GROUND_TRUTH_COLUMN = "Actual_Label";

/**
 * Parse CSV string cells into numbers where possible (CICIDS flows are numeric).
 * @param {Record<string, string>} row
 * @returns {Record<string, number | string>}
 */
function normalizeFlowRow(row) {
  const flow = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === GROUND_TRUTH_COLUMN) continue;
    const trimmed = String(value).trim();
    if (trimmed === "") {
      flow[key] = 0;
      continue;
    }
    const asNumber = Number(trimmed);
    flow[key] = Number.isFinite(asNumber) ? asNumber : trimmed;
  }
  return flow;
}

/**
 * Load entire CSV into memory (1000-row academic subset — safe for demo scale).
 */
function loadCsvRows(filePath) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(filePath)) {
      reject(
        new Error(
          `CSV not found at ${filePath}. Place simulator_traffic.csv in the backend folder.`
        )
      );
      return;
    }

    const rows = [];
    fs.createReadStream(filePath)
      .pipe(csv())
      .on("data", (data) => rows.push(data))
      .on("end", () => resolve(rows))
      .on("error", reject);
  });
}

/**
 * POST one flow to the orchestrator; logs outcome for demo visibility.
 */
async function sendFlow(flow, index, total) {
  try {
    const { data } = await axios.post(
      SIMULATE_ENDPOINT,
      { flow },
      { timeout: 60_000 }
    );
    console.log(
      `[${index + 1}/${total}] ${data.prediction || data.emitted} — OK`
    );
  } catch (error) {
    const detail =
      error.response?.data?.message ||
      error.response?.data?.detail ||
      error.message;
    console.error(`[${index + 1}/${total}] Failed to simulate flow: ${detail}`);
  }
}

async function main() {
  console.log(`Loading traffic from: ${CSV_PATH}`);
  const rows = await loadCsvRows(CSV_PATH);
  console.log(`Loaded ${rows.length} rows. Interval: ${INTERVAL_MS}ms`);
  console.log(`Target orchestrator: ${SIMULATE_ENDPOINT}`);

  if (rows.length === 0) {
    console.log("No rows to replay. Exiting.");
    process.exit(0);
  }

  let index = 0;
  let intervalId = null;

  const shutdown = (signal) => {
    console.log(`\nReceived ${signal}. Stopping simulator...`);
    if (intervalId) clearInterval(intervalId);
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  intervalId = setInterval(async () => {
    if (index >= rows.length) {
      clearInterval(intervalId);
      console.log("All traffic rows processed. Simulator finished.");
      process.exit(0);
      return;
    }

    const flow = normalizeFlowRow(rows[index]);
    await sendFlow(flow, index, rows.length);
    index += 1;
  }, INTERVAL_MS);
}

main().catch((error) => {
  console.error("Simulator fatal error:", error.message);
  process.exit(1);
});
