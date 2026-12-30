import React, { useState, useEffect, useRef } from "react";
import {
  Compass,
  BarChart3,
  History,
  ShieldCheck,
  Activity,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

const TABS = [
  { id: "planner", label: "Route Planner", icon: Compass },
  { id: "analytics", label: "AI Validation", icon: BarChart3 },
  { id: "history", label: "History & Feedback", icon: History },
];

export default function Header({ activeTab, onTabChange, health, onRefreshHealth }) {
  const [statusOpen, setStatusOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const wrapRef = useRef(null);

  const mlOnline = health?.mlService?.status === "ok";
  const dbMongo = health?.database?.mongoConnected;
  const cache = health?.cache || { entries: 0, hits: 0, misses: 0, fallbackServes: 0, hitRatePct: 0 };
  const allGood = mlOnline && dbMongo;

  useEffect(() => {
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setStatusOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const handleToggleStatus = async () => {
    const next = !statusOpen;
    setStatusOpen(next);
    if (next && onRefreshHealth) {
      setRefreshing(true);
      try {
        await onRefreshHealth();
      } finally {
        setRefreshing(false);
      }
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#0F1F3A] text-white shadow-sm">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-lg shadow-emerald-950/40">
            <ShieldCheck className="h-5 w-5 text-white" strokeWidth={2.5} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-lg font-extrabold leading-none tracking-tight text-white">
                RouteSense <span className="text-teal-300">AI</span>
              </h1>
              <span className="hidden rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200 sm:inline-block">
                CODE NOVA
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-300">
              Don&apos;t just find the fastest route. Find the most reliable route.
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 rounded-xl bg-white/10 p-1 backdrop-blur-sm">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? "bg-white text-[#0F1F3A] shadow-sm"
                    : "text-slate-200 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Compact Unified System Status Pill */}
        <div ref={wrapRef} className="relative flex items-center">
          <button
            type="button"
            onClick={handleToggleStatus}
            title="View backend, AI model & cache health"
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
              allGood
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25"
                : "border-amber-400/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${allGood ? "bg-emerald-400" : "bg-amber-400"}`} />
            <span className="hidden sm:inline">{allGood ? "System Live" : "Partial Mode"}</span>
            <Activity className="h-3 w-3 sm:hidden" />
          </button>

          {statusOpen && (
            <div className="absolute right-0 top-full z-[600] mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-4 text-slate-800 shadow-2xl">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#0F1F3A]">Live System Health</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
                  Cache {cache.hitRatePct ?? 0}%
                </span>
              </div>
              <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-[11px] tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Random Forest ML</span>
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      mlOnline ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {mlOnline ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                    {mlOnline ? `Live (${health?.mlService?.mae}m MAE)` : "Fallback"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Database</span>
                  <span className={`font-bold ${dbMongo ? "text-teal-700" : "text-slate-600"}`}>
                    {dbMongo ? "MongoDB Connected" : "Local Fallback"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Smart API Cache</span>
                  <span className="font-bold text-[#0F1F3A]">
                    {cache.hits ?? 0} hits / {cache.misses ?? 0} misses
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={refreshing}
                onClick={async () => {
                  if (!onRefreshHealth) return;
                  setRefreshing(true);
                  try {
                    await onRefreshHealth();
                  } finally {
                    setRefreshing(false);
                  }
                }}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0F1F3A] hover:bg-slate-50 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                <span>{refreshing ? "Refreshing..." : "Refresh Status"}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
