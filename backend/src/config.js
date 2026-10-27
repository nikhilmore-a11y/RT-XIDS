require("../env");

module.exports = {
  PORT: Number(process.env.PORT) || 5000,
  ML_SERVICE_URL:
    process.env.ML_SERVICE_URL || "http://127.0.0.1:8000/predict",
  ML_TIMEOUT_MS: Number(process.env.ML_TIMEOUT_MS) || 15_000,
  FRONTEND_ORIGINS: [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ],
};
