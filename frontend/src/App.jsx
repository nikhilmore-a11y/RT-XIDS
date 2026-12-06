import React, { useEffect, useState } from "react";
import { useSocket } from "./hooks/useSocket";
import { Header } from "./components/Header";
import { MetricsCards } from "./components/MetricsCards";
import { TrafficChart } from "./components/TrafficChart";
import { ExplainabilityCard } from "./components/ExplainabilityCard";
import { LiveTelemetryTable } from "./components/LiveTelemetryTable";

export default function App() {
  const [isDark, setIsDark] = useState(() => {
    try {
      return localStorage.getItem("rt-xids-theme") === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    try {
      localStorage.setItem("rt-xids-theme", isDark ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  const {
    isConnected,
    flows,
    selectedAlert,
    setSelectedAlert,
    stats,
    chartData,
    isPaused,
    togglePause,
    clearData,
  } = useSocket();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 flex flex-col">
      <Header
        isConnected={isConnected}
        isPaused={isPaused}
        togglePause={togglePause}
        clearData={clearData}
        isDark={isDark}
        toggleTheme={() => setIsDark((d) => !d)}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 space-y-5">
        <MetricsCards stats={stats} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5">
            <TrafficChart data={chartData} isDark={isDark} />
          </div>
          <div className="lg:col-span-7">
            <ExplainabilityCard alert={selectedAlert} isDark={isDark} />
          </div>
        </div>

        <LiveTelemetryTable
          flows={flows}
          selectedAlert={selectedAlert}
          onSelectAlert={setSelectedAlert}
        />
      </main>
    </div>
  );
}
