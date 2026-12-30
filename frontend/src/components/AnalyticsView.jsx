import React, { useEffect, useState } from "react";
import { Award, Cpu, Activity, RefreshCw, Target, CheckCircle2 } from "lucide-react";
import { api } from "../api/client";
import { formatFeatureLabel } from "../utils/formatters";

function ScatterPlot({ samples = [] }) {
  if (!samples.length) return null;
  const width = 540;
  const height = 250;
  const pad = { top: 20, right: 20, bottom: 38, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    ...samples.flatMap((s) => [s.actual, s.predicted, s.baseline]),
    30
  );
  const toX = (v) => pad.left + (v / maxVal) * plotW;
  const toY = (v) => pad.top + plotH - (v / maxVal) * plotH;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const v = maxVal * t;
        return (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={toY(v)} y2={toY(v)} stroke="#eef2f6" />
            <text x={pad.left - 8} y={toY(v) + 3} textAnchor="end" fontSize="9.5" fill="#64748b">
              {Math.round(v)}m
            </text>
            <text x={toX(v)} y={height - 18} textAnchor="middle" fontSize="9.5" fill="#64748b">
              {Math.round(v)}m
            </text>
          </g>
        );
      })}
      {/* Perfect prediction diagonal */}
      <line
        x1={toX(0)}
        y1={toY(0)}
        x2={toX(maxVal)}
        y2={toY(maxVal)}
        stroke="#0F1F3A"
        strokeWidth="1.5"
        strokeDasharray="5 4"
        opacity="0.5"
      />
      {/* Baseline dots */}
      {samples.map((s, i) => (
        <circle
          key={`b-${i}`}
          cx={toX(s.actual)}
          cy={toY(s.baseline)}
          r="3.2"
          fill="#f97316"
          fillOpacity="0.48"
        >
          <title>Baseline ETA: Actual {s.actual}m vs Baseline {s.baseline}m</title>
        </circle>
      ))}
      {/* Random Forest dots */}
      {samples.map((s, i) => (
        <circle
          key={`r-${i}`}
          cx={toX(s.actual)}
          cy={toY(s.predicted)}
          r="3.8"
          fill="#059669"
          fillOpacity="0.85"
          stroke="white"
          strokeWidth="0.6"
        >
          <title>Random Forest: Actual {s.actual}m vs Predicted {s.predicted}m</title>
        </circle>
      ))}
      <text x={width / 2} y={height - 4} textAnchor="middle" fontSize="10" fill="#475569" fontWeight="600">
        Actual Travel Time (minutes)
      </text>
      <text
        x={12}
        y={height / 2}
        textAnchor="middle"
        fontSize="10"
        fill="#475569"
        fontWeight="600"
        transform={`rotate(-90 12 ${height / 2})`}
      >
        Predicted ETA
      </text>
    </svg>
  );
}

export default function AnalyticsView() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getAnalytics();
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-600">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-teal-600" />
          Loading Random Forest Validation Metrics...
        </div>
      </div>
    );
  }

  const m = data?.mlMetrics;
  const live = data?.liveStats;
  const cache = data?.cacheStats;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-[#0F1F3A]">
            AI Delay Model Validation &amp; Benchmarking
          </h2>
          <p className="text-xs text-slate-500">
            SRS Acceptance Verification: Evaluating Random Forest travel-delay prediction against a conventional baseline ETA
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Metrics
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>
      )}

      {!m ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-800">
          Python ML microservice is currently offline. Start <code className="font-bold">ml-service/app.py</code> to view live Random Forest evaluation benchmarks.
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-600 to-teal-700 p-4 text-white shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-100">
                <span>MAE Improvement</span>
                <Award className="h-4 w-4" />
              </div>
              <div className="mt-2 text-3xl font-extrabold tabular-nums">+{m.maeImprovementPct}%</div>
              <div className="mt-1 text-[11px] text-emerald-100">
                {m.baselineEta.mae}m baseline → {m.randomForest.mae}m RF
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Random Forest R²</span>
                <Target className="h-4 w-4 text-teal-600" />
              </div>
              <div className="mt-2 text-3xl font-extrabold text-[#0F1F3A] tabular-nums">{m.randomForest.r2}</div>
              <div className="mt-1 text-[11px] text-slate-500">
                RMSE: {m.randomForest.rmse}m (vs {m.baselineEta.rmse}m baseline)
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Within ±5 Min Accuracy</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-3xl font-extrabold text-[#0F1F3A] tabular-nums">
                {m.randomForest.within5MinPct}%
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Within ±10m: {m.randomForest.within10MinPct}% (baseline ±5m: {m.baselineEta.within5MinPct}%)
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Live Cache &amp; Usage</span>
                <Activity className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-2 text-3xl font-extrabold text-[#0F1F3A] tabular-nums">
                {cache?.hitRatePct ?? 0}%
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {live?.totalPlansComputed ?? 0} trips planned · {live?.feedbackCount ?? 0} feedback logs
              </div>
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Actual vs Predicted Scatter */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0F1F3A]">
                    Actual vs Predicted Travel Time
                  </h3>
                  <p className="text-[11px] text-slate-500">Held-out test set ({m.testSamples} trips)</p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="flex items-center gap-1 text-emerald-700">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Random Forest
                  </span>
                  <span className="flex items-center gap-1 text-orange-700">
                    <span className="h-2.5 w-2.5 rounded-full bg-orange-500/70" /> Baseline ETA
                  </span>
                </div>
              </div>
              <ScatterPlot samples={m.validationSamples} />
            </div>

            {/* Feature Importances */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0F1F3A]">
                    Random Forest Feature Importance
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Top factors driving travel-delay predictions
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                  <Cpu className="h-3 w-3" /> {m.nEstimators} Trees
                </span>
              </div>
              <div className="space-y-2.5">
                {m.featureImportances?.slice(0, 8).map((f) => {
                  const pct = Math.max(2, Math.round(f.importance * 100));
                  return (
                    <div key={f.feature}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-slate-700">{formatFeatureLabel(f.feature)}</span>
                        <span className="font-bold text-[#0F1F3A] tabular-nums">{(f.importance * 100).toFixed(1)}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0F1F3A] to-teal-500 transition-all duration-700"
                          style={{ width: `${Math.min(100, pct * 2.2)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Scenario Breakdown Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <h3 className="font-display mb-3 text-sm font-bold text-[#0F1F3A]">
              Condition-Wise Prediction Error (MAE in Minutes)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 pr-4">Road / Weather Condition</th>
                    <th className="py-2.5 px-3">Test Samples</th>
                    <th className="py-2.5 px-3">Baseline ETA MAE</th>
                    <th className="py-2.5 px-3">RouteSense RF MAE</th>
                    <th className="py-2.5 pl-3 text-right">Error Reduction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {m.scenarioBreakdown?.map((s) => (
                    <tr key={s.scenario} className="hover:bg-slate-50/80">
                      <td className="py-2.5 pr-4 font-bold text-[#0F1F3A]">{s.scenario}</td>
                      <td className="py-2.5 px-3 text-slate-600">{s.samples}</td>
                      <td className="py-2.5 px-3 font-medium text-orange-700">{s.baselineMae} min</td>
                      <td className="py-2.5 px-3 font-bold text-emerald-700">{s.rfMae} min</td>
                      <td className="py-2.5 pl-3 text-right">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                          ↓ {s.improvementPct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 text-[11px] text-slate-500">
              Model backend: <strong className="text-slate-700">{m.modelName}</strong> · Training rows:{" "}
              <strong className="text-slate-700">{m.trainingSamples}</strong> · Average inter-tree uncertainty:{" "}
              <strong className="text-slate-700">±{m.avgTreeUncertaintyMin} min</strong>.
            </div>
          </div>
        </>
      )}
    </div>
  );
}
