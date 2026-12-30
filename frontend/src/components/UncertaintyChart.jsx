import React from "react";
import { TrendingUp } from "lucide-react";

/**
 * Custom crisp SVG Monte Carlo travel-time probability distribution chart.
 * Colors bins green (<= user deadline -> on-time) and rose (> deadline -> late)
 * with vertical P50 median and dashed Deadline cutoff lines.
 */
export default function UncertaintyChart({ route, deadlineMinutes }) {
  const sim = route?.simulation;
  const bins = sim?.histogram || [];
  if (!bins.length) return null;

  const width = 640;
  const height = 220;
  const pad = { top: 28, right: 20, bottom: 38, left: 38 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minX = Math.min(bins[0].binStart, deadlineMinutes - 4);
  const maxX = Math.max(bins[bins.length - 1].binEnd, deadlineMinutes + 4);
  const spanX = Math.max(maxX - minX, 5);
  const toX = (val) => pad.left + ((val - minX) / spanX) * plotW;

  const maxProb = Math.max(...bins.map((b) => b.probability), 5);
  const toY = (prob) => pad.top + plotH - (prob / (maxProb * 1.15)) * plotH;

  const deadlineX = toX(Math.min(maxX, Math.max(minX, deadlineMinutes)));
  const p50X = toX(sim.p50Min);
  const p90X = toX(sim.p90Min);

  const ticks = 6;
  const xTicks = Array.from({ length: ticks }, (_, i) => minX + (spanX * i) / (ticks - 1));

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[#0F1F3A]">
            <TrendingUp className="h-4 w-4 text-teal-600" />
            Monte Carlo Arrival Distribution — {route.name}
          </h3>
          <p className="text-xs text-slate-500">
            {sim.nSimulations.toLocaleString()} simulated trips combining Random Forest variance, weather shock &amp; incident risk
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-semibold">
          <span className="flex items-center gap-1.5 text-emerald-700">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> On Time ({sim.reliabilityScore}%)
          </span>
          <span className="flex items-center gap-1.5 text-rose-700">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" /> Late ({(100 - sim.reliabilityScore).toFixed(1)}%)
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[460px] h-auto">
          {/* Subtle grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = pad.top + plotH * (1 - t);
            return (
              <line
                key={t}
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="#eef2f6"
                strokeWidth="1"
              />
            );
          })}

          {/* Histogram Bars */}
          {bins.map((b, idx) => {
            const x1 = toX(b.binStart);
            const x2 = toX(b.binEnd);
            const barW = Math.max(2, x2 - x1 - 2);
            const y = toY(b.probability);
            const barH = Math.max(1, pad.top + plotH - y);
            const isOnTime = b.midpoint <= deadlineMinutes;
            return (
              <g key={idx}>
                <rect
                  x={x1 + 1}
                  y={y}
                  width={barW}
                  height={barH}
                  rx="3"
                  fill={isOnTime ? "#10b981" : "#fb7185"}
                  fillOpacity={isOnTime ? "0.82" : "0.78"}
                >
                  <title>
                    {b.binStart}–{b.binEnd} min: {b.probability}% probability ({isOnTime ? "On Time" : "Late"})
                  </title>
                </rect>
              </g>
            );
          })}

          {/* X Axis */}
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={pad.top + plotH}
            y2={pad.top + plotH}
            stroke="#cbd5e1"
            strokeWidth="1.2"
          />

          {/* X Ticks */}
          {xTicks.map((val, i) => (
            <text
              key={i}
              x={toX(val)}
              y={height - 14}
              textAnchor="middle"
              fontSize="10.5"
              fill="#64748b"
              fontWeight="600"
            >
              {Math.round(val)}m
            </text>
          ))}

          {/* P50 Median marker */}
          <line x1={p50X} x2={p50X} y1={pad.top} y2={pad.top + plotH} stroke="#0F1F3A" strokeWidth="1.8" />
          <rect x={p50X - 24} y={6} width="48" height="16" rx="4" fill="#0F1F3A" />
          <text x={p50X} y={17} textAnchor="middle" fontSize="9.5" fill="white" fontWeight="700">
            P50 {Math.round(sim.p50Min)}m
          </text>

          {/* P90 Marker */}
          {Math.abs(p90X - p50X) > 42 && (
            <>
              <line x1={p90X} x2={p90X} y1={pad.top + 8} y2={pad.top + plotH} stroke="#6366f1" strokeWidth="1.5" strokeDasharray="3 3" />
              <text x={p90X} y={pad.top + 4} textAnchor="middle" fontSize="9.5" fill="#4f46e5" fontWeight="700">
                P90 {Math.round(sim.p90Min)}m
              </text>
            </>
          )}

          {/* Deadline Cutoff Line */}
          <line
            x1={deadlineX}
            x2={deadlineX}
            y1={pad.top}
            y2={pad.top + plotH}
            stroke="#c2410c"
            strokeWidth="2.4"
            strokeDasharray="6 4"
          />
          <rect x={Math.min(width - 82, Math.max(8, deadlineX - 38))} y={pad.top + 6} width="76" height="18" rx="4" fill="#c2410c" />
          <text
            x={Math.min(width - 44, Math.max(46, deadlineX))}
            y={pad.top + 18}
            textAnchor="middle"
            fontSize="9.5"
            fill="white"
            fontWeight="700"
          >
            Deadline {deadlineMinutes}m
          </text>
        </svg>
      </div>

      {/* Summary Stats Footer */}
      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-4">
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <div className="text-[10px] font-medium text-slate-500">Min – Max Spread</div>
          <div className="text-xs font-bold text-[#0F1F3A] tabular-nums">
            {Math.round(sim.minTravelMin)}m – {Math.round(sim.maxTravelMin)}m
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <div className="text-[10px] font-medium text-slate-500">RF Tree Uncertainty</div>
          <div className="text-xs font-bold text-[#0F1F3A] tabular-nums">±{sim.treeUncertaintyMin} min</div>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <div className="text-[10px] font-medium text-slate-500">Sudden Shock Risk</div>
          <div className="text-xs font-bold text-amber-700 tabular-nums">{sim.shockProbabilityPct}%</div>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <div className="text-[10px] font-medium text-slate-500">Recommended Buffer</div>
          <div className="text-xs font-bold text-emerald-700 tabular-nums">+{Math.round(sim.recommendedBufferMin)} min</div>
        </div>
      </div>
    </div>
  );
}
