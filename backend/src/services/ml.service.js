const axios = require("axios");
const { ML_SERVICE_URL, ML_TIMEOUT_MS } = require("../config");

const mlClient = axios.create({
  timeout: ML_TIMEOUT_MS,
  headers: { "Content-Type": "application/json" },
});

async function requestPrediction(flow) {
  const { data } = await mlClient.post(ML_SERVICE_URL, { flow });
  return data;
}

module.exports = { requestPrediction };
