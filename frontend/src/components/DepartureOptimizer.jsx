import React, { useEffect, useState } from "react";
import { Clock, Sparkles, TrendingUp, Loader2 } from "lucide-react";
import { api } from "../api/client";

/**
 * Smart "Best Time to Leave" Optimizer
 * Runs the live Random Forest + Monte Carlo engine across the next 2 hours
 * in 15-minute intervals and recommends the highest-reliability departure slot.
 */
export default function DepartureOptimizer({ plan, route }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!plan || !route) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    api
      .optimizeDeparture({
        source: plan.source,
        destination: plan.destination,
        weather: plan.weather,
        corridor: plan.corridor,
        route,
        deadlineMinutes: plan.deadlineMinutes,
      })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Could not compute departure curve.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [plan?.historyId, route?.id, plan?.deadlineMinutes]);

  if (!plan || !route) return null;

  const slots = data?.slots || [];
  const bestOffset = data?.bestSlot?.offsetMin;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[#0F1F3A]">
            <Clock className="h-4 w-4 text-teal-600" />
            Smart &ldquo;Best Time to Leave&rdquo; Optimizer (Next 2 Hours)
          </h3>
          <p className="text-xs text-slate-500">
            Compares 9 departure windows every 15 min using Random Forest + Monte Carlo for{" "}
            <strong className="text-slate-700">{route.name}</strong>
          </p>
        </div>
        {data?.bestSlot && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200 tabular-nums">
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
            Best: {data.bestSlot.offsetMin === 0 ? "Leave Now" : data.bestSlot.clock} ({data.bestSlot.reliabilityScore}%)
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs font-semibold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
          Evaluating 9 departure windows across the next 2 hours...
        </div>
      ) : error ? (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>
      ) : slots.length > 0 ? (
        <>
          {/* Bar chart across 9 departure slots */}
          <div className="grid grid-cols-9 gap-1.5 sm:gap-2 items-end pt-4 pb-1 h-[150px]">
            {slots.map((slot) => {
              const isBest = slot.offsetMin === bestOffset;
              const hPct = Math.max(12, Math.round(slot.reliabilityScore));
              const barColor = isBest
                ? "bg-gradient-to-t from-emerald-600 to-teal-400 ring-2 ring-emerald-300"
                : slot.reliabilityScore >= 80
                ? "bg-emerald-500/80 hover:bg-emerald-500"
                : slot.reliabilityScore >= 60
                ? "bg-amber-400 hover:bg-amber-500"
                : "bg-rose-400 hover:bg-rose-500";
              return (
                <div
                  key={slot.offsetMin}
                  title={`Depart ${slot.clock}: ${slot.reliabilityScore}% on-time · Median ETA ${slot.p50Min}m · P90 ${slot.p90Min}m`}
                  className="group flex h-full flex-col items-center justify-end"
                >
                  <span
                    className={`mb-1 text-[10px] font-bold tabular-nums ${
                      isBest ? "text-emerald-700" : "text-slate-600"
                    }`}
                  >
                    {Math.round(slot.reliabilityScore)}%
                  </span>
                  <div className="relative flex w-full flex-1 items-end">
                    <div
                      style={{ height: `${hPct}%` }}
                      className={`w-full rounded-t-lg transition-all duration-500 ${barColor}`}
                    />
                  </div>
                  <span
                    className={`mt-1.5 text-[10px] font-semibold tabular-nums ${
                      isBest ? "text-emerald-800 font-extrabold" : "text-slate-500"
                    }`}
                  >
                    {slot.offsetMin === 0 ? "Now" : `+${slot.offsetMin}m`}
                  </span>
                  <span className="hidden text-[9px] text-slate-400 tabular-nums sm:block">
                    {slot.clock}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-900">
            <TrendingUp className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{data.recommendation}</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
