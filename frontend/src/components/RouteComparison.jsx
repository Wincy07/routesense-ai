import React from "react";
import { ShieldCheck, Zap, AlertTriangle, Clock, Route as RouteIcon, CheckCircle2, Navigation } from "lucide-react";
import { formatMin, getReliabilityColor, getRiskStyle } from "../utils/formatters";

function ReliabilityGauge({ score }) {
  const color = getReliabilityColor(score);
  const r = 24;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(100, Math.max(0, score)) / 100) * circ;

  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-16 w-16 -rotate-90" viewBox="0 0 60 60">
        <circle cx="30" cy="30" r={r} fill="none" stroke="#e2e8f0" strokeWidth="6" />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute flex flex-col items-center justify-center leading-none">
        <span className="text-sm font-extrabold text-[#0F1F3A] tabular-nums">{Math.round(score)}%</span>
        <span className="text-[8px] font-bold uppercase tracking-wider text-slate-400">On-Time</span>
      </div>
    </div>
  );
}

const DRIVER_COLORS = {
  "Traffic Congestion": "bg-amber-500",
  "Signals & Bottlenecks": "bg-indigo-500",
  "Weather & Visibility": "bg-sky-500",
  "Incidents & Closures": "bg-rose-500",
};

export default function RouteComparison({
  routes,
  selectedRouteId,
  onSelectRoute,
  onStartNavigation,
  deadlineMinutes,
}) {
  if (!routes?.length) return null;

  return (
    <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
      {routes.map((route) => {
        const isSelected = route.id === selectedRouteId;
        const isRec = route.isRecommended;
        const risk = getRiskStyle(route.riskLevel);

        return (
          <div
            key={route.id}
            onMouseEnter={() => onSelectRoute(route.id)}
            onClick={() => onSelectRoute(route.id)}
            className={`group relative flex cursor-pointer flex-col rounded-2xl border p-4 transition-all ${
              isSelected
                ? isRec
                  ? "border-emerald-500 bg-emerald-50/30 shadow-md ring-2 ring-emerald-500/20"
                  : "border-[#0F1F3A] bg-white shadow-md ring-2 ring-[#0F1F3A]/15"
                : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"
            }`}
          >
            {/* Top Tag Row */}
            <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
              {isRec && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-xs">
                  <ShieldCheck className="h-3 w-3" /> Recommended
                </span>
              )}
              {route.isFastest && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-orange-800">
                  <Zap className="h-3 w-3" /> Fastest Base
                </span>
              )}
              <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold ${risk.bg} ${risk.text} border ${risk.border}`}>
                {risk.label}
              </span>
            </div>

            {/* Header + Gauge */}
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display truncate text-sm font-bold text-[#0F1F3A]">
                  {route.name}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                  <span className="flex items-center gap-1">
                    <RouteIcon className="h-3 w-3" /> {route.distanceKm} km
                  </span>
                  <span>·</span>
                  <span className="capitalize">{route.roadType.replace("_", " ")}</span>
                  <span>·</span>
                  <span>{route.congestionLabel}</span>
                </div>
              </div>
              <ReliabilityGauge score={route.reliabilityScore} />
            </div>

            {/* Key ETA Metrics Grid */}
            <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-50 p-2.5 text-center border border-slate-100">
              <div>
                <div className="text-[10px] font-medium text-slate-500">Base ETA</div>
                <div className="text-xs font-bold text-slate-600 tabular-nums">{formatMin(route.baseEtaMin)}</div>
              </div>
              <div className="border-x border-slate-200">
                <div className="text-[10px] font-medium text-slate-500">AI Median</div>
                <div className="text-xs font-extrabold text-[#0F1F3A] tabular-nums">{formatMin(route.p50Min)}</div>
              </div>
              <div>
                <div className="text-[10px] font-medium text-slate-500">P90 Safe</div>
                <div
                  className={`text-xs font-extrabold tabular-nums ${
                    route.p90Min <= deadlineMinutes ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {formatMin(route.p90Min)}
                </div>
              </div>
            </div>

            {/* Predicted Delay Summary */}
            <div className="mb-3 flex items-center justify-between text-[11px]">
              <span className="text-slate-600">
                AI Predicted Delay: <strong className="text-amber-700 tabular-nums">+{route.predictedDelayMin}m</strong>
              </span>
              <span className="text-slate-500 tabular-nums">
                Range {Math.round(route.p10Min)}–{Math.round(route.p90Min)}m
              </span>
            </div>

            {/* Delay Attribution Mini Bars */}
            <div className="mb-3 space-y-1">
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                {route.attribution?.map((a) =>
                  a.share > 0 ? (
                    <div
                      key={a.factor}
                      title={`${a.factor}: +${a.minutes}m (${a.share}%)`}
                      style={{ width: `${a.share}%` }}
                      className={`${DRIVER_COLORS[a.factor] || "bg-slate-400"} h-full`}
                    />
                  ) : null
                )}
              </div>
              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[9.5px] text-slate-500">
                {route.attribution
                  ?.filter((a) => a.minutes >= 0.4)
                  .slice(0, 3)
                  .map((a) => (
                    <span key={a.factor} className="flex items-center gap-1 tabular-nums">
                      <span className={`h-1.5 w-1.5 rounded-full ${DRIVER_COLORS[a.factor] || "bg-slate-400"}`} />
                      {a.factor.split(" ")[0]} +{a.minutes}m
                    </span>
                  ))}
              </div>
            </div>

            {/* Leave-by Recommendation & Start Navigation */}
            <div className="mt-auto space-y-2 border-t border-slate-100 pt-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1 font-semibold text-[#0F1F3A]">
                  <Clock className="h-3.5 w-3.5 text-teal-600" />
                  {route.recommendedDepartureLabel}
                </span>
                {route.incidents?.length > 0 ? (
                  <span className="flex items-center gap-1 font-bold text-rose-600">
                    <AlertTriangle className="h-3.5 w-3.5" /> {route.incidents.length} Alert{route.incidents.length > 1 ? "s" : ""}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 font-semibold text-emerald-600">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Clear
                  </span>
                )}
              </div>
              {onStartNavigation && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectRoute(route.id);
                    onStartNavigation(route);
                  }}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    isRec
                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                      : "bg-[#0F1F3A] text-white hover:bg-[#19325a]"
                  }`}
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>Start Navigation</span>
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
