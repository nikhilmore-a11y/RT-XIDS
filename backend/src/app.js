const cors = require("cors");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { FRONTEND_ORIGINS } = require("./config");
const { createSimulationRouter } = require("./routes/simulation.routes");

function createServer() {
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

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "rt-xids-orchestration" });
  });
  app.use(createSimulationRouter(io));

  return server;
}

module.exports = { createServer };
