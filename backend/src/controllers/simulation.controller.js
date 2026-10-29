const { fetchLlmExplanation } = require("../services/llm.service");
const { requestPrediction } = require("../services/ml.service");

function createSimulationController(io) {
  return async (req, res) => {
    const flow = req.body?.flow;

    if (!flow || typeof flow !== "object" || Array.isArray(flow)) {
      return res.status(400).json({
        status: "error",
        message:
          'Request body must include a "flow" object of feature key/value pairs.',
      });
    }

    const timestamp = new Date().toISOString();

    let mlResponse;
    try {
      mlResponse = await requestPrediction(flow);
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

    if (mlResponse.prediction === "BENIGN") {
      const payload = {
        timestamp,
        flow,
        prediction: "BENIGN",
      };
      io.emit("traffic_update", payload);
      return res.json({
        status: "success",
        emitted: "traffic_update",
        ...payload,
      });
    }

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
  };
}

module.exports = { createSimulationController };
