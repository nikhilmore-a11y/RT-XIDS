const express = require("express");
const { createSimulationController } = require("../controllers/simulation.controller");

function createSimulationRouter(io) {
  const router = express.Router();
  router.post("/simulate", createSimulationController(io));
  return router;
}

module.exports = { createSimulationRouter };
