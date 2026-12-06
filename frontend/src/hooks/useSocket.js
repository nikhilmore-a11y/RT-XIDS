import { useState, useEffect, useRef, useCallback } from "react";
import { io } from "socket.io-client";

const SOCKET_SERVER_URL = "http://localhost:5000";

export function useSocket() {
  const [isConnected, setIsConnected] = useState(false);
  const [flows, setFlows] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [selectedAlert, setSelectedAlert] = useState(null);
  const [isPaused, setIsPaused] = useState(false);
  const [stats, setStats] = useState({
    total: 0,
    benign: 0,
    attack: 0,
  });
  const [chartData, setChartData] = useState([]);

  const isPausedRef = useRef(isPaused);
  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  // Rolling chart accumulator
  const bucketRef = useRef({ benign: 0, attack: 0 });

  // Update chart data every 2 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setChartData((prev) => {
        const next = [
          ...prev.slice(-19),
          {
            time: now,
            benign: bucketRef.current.benign,
            attack: bucketRef.current.attack,
          },
        ];
        bucketRef.current = { benign: 0, attack: 0 };
        return next;
      });
    }, 2000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const socket = io(SOCKET_SERVER_URL, {
      transports: ["websocket", "polling"],
      withCredentials: true,
      reconnectionAttempts: 20,
      reconnectionDelay: 1000,
    });

    socket.on("connect", () => {
      setIsConnected(true);
      console.log("[Socket.IO] Connected to RT-XIDS backend");
    });

    socket.on("disconnect", (reason) => {
      setIsConnected(false);
      console.log(`[Socket.IO] Disconnected: ${reason}`);
    });

    socket.on("traffic_update", (data) => {
      if (isPausedRef.current) return;

      const flowItem = {
        ...data,
        id: Math.random().toString(36).substring(2, 9),
        receivedAt: new Date(),
      };

      bucketRef.current.benign += 1;

      setStats((prev) => ({
        ...prev,
        total: prev.total + 1,
        benign: prev.benign + 1,
      }));

      setFlows((prev) => [flowItem, ...prev.slice(0, 79)]);
    });

    socket.on("alert_update", (data) => {
      if (isPausedRef.current) return;

      const alertItem = {
        ...data,
        id: Math.random().toString(36).substring(2, 9),
        receivedAt: new Date(),
      };

      bucketRef.current.attack += 1;

      setStats((prev) => ({
        ...prev,
        total: prev.total + 1,
        attack: prev.attack + 1,
      }));

      setAlerts((prev) => [alertItem, ...prev.slice(0, 49)]);
      setFlows((prev) => [alertItem, ...prev.slice(0, 79)]);
      setSelectedAlert(alertItem);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const clearData = useCallback(() => {
    setFlows([]);
    setAlerts([]);
    setSelectedAlert(null);
    setStats({ total: 0, benign: 0, attack: 0 });
    setChartData([]);
  }, []);

  const togglePause = useCallback(() => {
    setIsPaused((p) => !p);
  }, []);

  return {
    isConnected,
    flows,
    alerts,
    selectedAlert,
    setSelectedAlert,
    stats,
    chartData,
    isPaused,
    togglePause,
    clearData,
  };
}
