import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";

export function ExplainabilityCard({ alert, isDark }) {
  if (!alert) {
    return (
      <div
        id="explainability-section"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-6 text-center text-sm text-gray-500 dark:text-gray-400 flex items-center justify-center min-h-[304px]"
      >
        No attack selected. Alerts will appear here when detected.
      </div>
    );
  }

  const topFeatures = alert.topFeatures || [];
  const flow = alert.flow || {};
  const destPort = flow["Destination Port"] || flow["dest_port"] || "N/A";
  const duration = flow["Flow Duration"]
    ? `${(Number(flow["Flow Duration"]) / 1000).toFixed(1)} ms`
    : "N/A";

  const axisColor = isDark ? "#9ca3af" : "#6b7280";
  const labelColor = isDark ? "#d1d5db" : "#374151";

  return (
    <div
      id="explainability-section"
      className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-200 dark:border-gray-800">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400">
            ATTACK
          </span>
          <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
            Port {destPort}
          </span>
        </div>
        <div className="text-xs text-gray-500 dark:text-gray-400">
          {new Date(alert.timestamp).toLocaleTimeString()} • Duration: {duration}
        </div>
      </div>

      <div className="bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 rounded p-3">
        <div className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
          AI Explanation
        </div>
        <p className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed">
          {alert.explanation || "No explanation available."}
        </p>
      </div>

      <div>
        <div className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">
          Top Contributing Features (SHAP)
        </div>
        {topFeatures.length > 0 ? (
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={topFeatures}
                margin={{ top: 0, right: 20, left: 20, bottom: 0 }}
              >
                <XAxis type="number" stroke={axisColor} tick={{ fontSize: 11, fill: axisColor }} />
                <YAxis
                  dataKey="feature"
                  type="category"
                  stroke={axisColor}
                  tick={{ fontSize: 11, fill: labelColor }}
                  width={140}
                />
                <Tooltip
                  cursor={{ fill: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)" }}
                  contentStyle={{
                    backgroundColor: isDark ? "#111827" : "#ffffff",
                    borderColor: isDark ? "#374151" : "#e5e7eb",
                    color: isDark ? "#f3f4f6" : "#111827",
                    fontSize: "12px",
                    borderRadius: "6px",
                  }}
                  formatter={(val) => [Number(val).toFixed(4), "SHAP Value"]}
                />
                <Bar
                  dataKey="contribution"
                  fill={isDark ? "#f87171" : "#dc2626"}
                  radius={[0, 3, 3, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="text-xs text-gray-500 dark:text-gray-400">
            No SHAP feature attributions available.
          </div>
        )}
      </div>
    </div>
  );
}
