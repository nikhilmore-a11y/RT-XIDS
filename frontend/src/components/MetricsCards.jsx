import React from "react";

export function MetricsCards({ stats }) {
  const attackRate =
    stats.total > 0 ? ((stats.attack / stats.total) * 100).toFixed(1) : "0.0";

  const cards = [
    {
      label: "Total Flows",
      value: stats.total.toLocaleString(),
      color: "text-gray-900 dark:text-gray-100",
    },
    {
      label: "Benign",
      value: stats.benign.toLocaleString(),
      color: "text-green-700 dark:text-green-400",
    },
    {
      label: "Attacks",
      value: stats.attack.toLocaleString(),
      color: "text-red-600 dark:text-red-400",
    },
    {
      label: "Attack Rate",
      value: `${attackRate}%`,
      color: "text-gray-900 dark:text-gray-100",
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4"
        >
          <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
            {card.label}
          </div>
          <div className={`mt-1 text-2xl font-semibold ${card.color}`}>
            {card.value}
          </div>
        </div>
      ))}
    </div>
  );
}
