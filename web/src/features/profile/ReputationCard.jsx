"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";

/**
 * ReputationCard — Skill Reputation Score breakdown card.
 *
 * Shows the large score (85/100), a teal "Top 10% in UI/UX" pill,
 * and individual metric progress bars with labels/percentages.
 */
export default function ReputationCard({ data }) {
  const [showDetails, setShowDetails] = useState(false);
  const metrics = Array.isArray(data?.metrics) ? data.metrics.filter((m) => m && m.label) : [];
  const score = Number(data?.reputationScore) || 0;

  if (score <= 0 && metrics.length === 0) return null;

  return (
    <section
      id="reputation-card"
      className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8"
    >
      {/* ──── Title Row ──── */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900">
            Skill Reputation Score
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Based on verified projects, endorsements &amp; activity
          </p>
        </div>

        {/* Score + Percentile */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-3xl sm:text-4xl font-extrabold text-gray-900 tabular-nums leading-none">
            {score}
            <span className="text-lg font-semibold text-gray-400">
              /{data.reputationMax}
            </span>
          </span>
          {data?.topPercentile && (
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#E6F9F5] text-[#4B9C93] border border-[#4B9C93]/15">
              {data.topPercentile}
            </span>
          )}
        </div>
      </div>

      {/* ──── Metric Bars ──── */}
      {metrics.length > 0 && (
        <>
          <div id="reputation-details" hidden={!showDetails} className="space-y-4 mt-6">
            {metrics.map((metric) => (
              <div key={metric.label}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm font-semibold text-gray-700">
                    {metric.label}
                  </span>
                  <span className="text-sm font-bold text-gray-500 tabular-nums">
                    {metric.value}%
                  </span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-700 ease-out"
                    style={{
                      width: `${metric.value}%`,
                      backgroundColor: metric.color || "#4B9C93",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* ──── View Details Link ──── */}
          <div className="flex justify-end mt-5 pt-4 border-t border-gray-50">
            <button
              type="button"
              aria-expanded={showDetails}
              aria-controls="reputation-details"
              onClick={() => setShowDetails((visible) => !visible)}
              className="text-sm font-semibold text-[#4B9C93] hover:text-[#3d867e] flex items-center gap-1 transition-colors"
            >
              {showDetails ? "Hide Details" : "View Details"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
