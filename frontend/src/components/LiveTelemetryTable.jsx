import React, { useState } from "react";

export function LiveTelemetryTable({ flows, selectedAlert, onSelectAlert }) {
  const [filter, setFilter] = useState("all");

  const filteredFlows = flows.filter((f) => {
    if (filter === "attacks") return f.prediction === "ATTACK";
    if (filter === "benign") return f.prediction === "BENIGN";
    return true;
  });

  const handleInspect = (item) => {
    onSelectAlert(item);
    document
      .getElementById("explainability-section")
      ?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          Recent Flows ({filteredFlows.length})
        </h2>

        <div className="flex items-center gap-1 text-xs">
          {["all", "attacks", "benign"].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-2.5 py-1 rounded border capitalize ${
                filter === tab
                  ? "bg-gray-900 text-white border-gray-900 dark:bg-gray-100 dark:text-gray-900 dark:border-gray-100"
                  : "bg-white text-gray-600 border-gray-300 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 dark:hover:bg-gray-700"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded">
        <table className="w-full text-left text-xs">
          <thead className="bg-gray-50 dark:bg-gray-800/70 text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800">
            <tr>
              <th className="py-2 px-3 font-medium">Time</th>
              <th className="py-2 px-3 font-medium">Dest Port</th>
              <th className="py-2 px-3 font-medium">Duration (ms)</th>
              <th className="py-2 px-3 font-medium">Fwd Pkts</th>
              <th className="py-2 px-3 font-medium">Packets/s</th>
              <th className="py-2 px-3 font-medium">Status</th>
              <th className="py-2 px-3 font-medium text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
            {filteredFlows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-gray-500 dark:text-gray-400">
                  No flows received yet.
                </td>
              </tr>
            ) : (
              filteredFlows.map((item) => {
                const isAttack = item.prediction === "ATTACK";
                const isSelected = selectedAlert && selectedAlert.id === item.id;
                const flow = item.flow || {};
                const port = flow["Destination Port"] || flow["dest_port"] || "-";
                const duration = flow["Flow Duration"]
                  ? (Number(flow["Flow Duration"]) / 1000).toFixed(1)
                  : "-";
                const fwdPkts = flow["Total Fwd Packets"] ?? "-";
                const pktsPerSec = flow["Flow Packets/s"]
                  ? Number(flow["Flow Packets/s"]).toFixed(1)
                  : "-";
                const timeStr = item.timestamp
                  ? new Date(item.timestamp).toLocaleTimeString()
                  : "-";

                return (
                  <tr
                    key={item.id}
                    onClick={() => isAttack && handleInspect(item)}
                    className={
                      isAttack
                        ? isSelected
                          ? "bg-red-50 dark:bg-red-950/40 cursor-pointer"
                          : "hover:bg-red-50/50 dark:hover:bg-red-950/20 cursor-pointer"
                        : "hover:bg-gray-50 dark:hover:bg-gray-800/50"
                    }
                  >
                    <td className="py-2 px-3 text-gray-600 dark:text-gray-400">{timeStr}</td>
                    <td className="py-2 px-3 text-gray-900 dark:text-gray-100">{port}</td>
                    <td className="py-2 px-3 text-gray-600 dark:text-gray-400">{duration}</td>
                    <td className="py-2 px-3 text-gray-700 dark:text-gray-300">{fwdPkts}</td>
                    <td className="py-2 px-3 text-gray-600 dark:text-gray-400">{pktsPerSec}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                          isAttack
                            ? "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400"
                            : "bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-400"
                        }`}
                      >
                        {isAttack ? "ATTACK" : "BENIGN"}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right">
                      {isAttack && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInspect(item);
                          }}
                          className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                        >
                          Inspect
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
