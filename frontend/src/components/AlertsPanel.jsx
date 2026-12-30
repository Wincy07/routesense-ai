import React from "react";
import { AlertTriangle, CloudRain, TrafficCone, Activity } from "lucide-react";
import { formatClock } from "../utils/formatters";

const TYPE_META = {
  accident: { icon: AlertTriangle, bg: "bg-rose-50", text: "text-rose-700", border: "border-rose-200" },
  road_closure: { icon: TrafficCone, bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
  waterlogging: { icon: CloudRain, bg: "bg-sky-50", text: "text-sky-700", border: "border-sky-200" },
  weather: { icon: CloudRain, bg: "bg-sky-50", text: "text-sky-700", border: "border-sky-200" },
  weather_advisory: { icon: CloudRain, bg: "bg-sky-50", text: "text-sky-700", border: "border-sky-200" },
  traffic: { icon: Activity, bg: "bg-orange-50", text: "text-orange-700", border: "border-orange-200" },
  congestion: { icon: Activity, bg: "bg-orange-50", text: "text-orange-700", border: "border-orange-200" },
  incident: { icon: AlertTriangle, bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
};

export default function AlertsPanel({ routeIncidents = [], cityAlerts = [] }) {
  const combined = [
    ...routeIncidents.map((i) => ({ ...i, scope: "On Route" })),
    ...cityAlerts.map((a) => ({ ...a, scope: "Citywide" })),
  ];

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-display text-sm font-bold text-[#0F1F3A]">
          Live Traffic, Weather &amp; Incident Alerts
        </h3>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
          {combined.length} Active
        </span>
      </div>

      {combined.length === 0 ? (
        <div className="rounded-xl bg-emerald-50 px-3 py-4 text-center text-xs font-medium text-emerald-700">
          No active incidents reported on your corridor right now.
        </div>
      ) : (
        <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
          {combined.map((item) => {
            const meta = TYPE_META[item.type] || TYPE_META.incident;
            const Icon = meta.icon;
            return (
              <div
                key={`${item.scope}-${item.id}`}
                className={`flex gap-2.5 rounded-xl border p-2.5 ${meta.bg} ${meta.border}`}
              >
                <div className={`mt-0.5 shrink-0 ${meta.text}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-xs font-bold text-[#0F1F3A]">{item.title}</span>
                    <span className="rounded bg-white/80 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600">
                      {item.scope}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{item.description}</p>
                  <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-slate-500 tabular-nums">
                    <span className={meta.text}>+{item.delayImpactMin || 0} min est. impact</span>
                    <span>{formatClock(item.timestamp)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
