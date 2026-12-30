import React, { useEffect, useState } from "react";
import { Database, CheckCircle2, XCircle, MessageSquarePlus, RefreshCw } from "lucide-react";
import { api } from "../api/client";
import { formatClock, formatMin } from "../utils/formatters";

export default function HistoryView() {
  const [data, setData] = useState({ history: [], predictions: [], database: null });
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [actualInput, setActualInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getHistory();
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSaveFeedback = async (row) => {
    const val = Number(actualInput);
    if (!val || Number.isNaN(val) || val < 1 || val > 400) {
      setMsg("Please enter a valid travel time between 1 and 400 minutes.");
      return;
    }
    setSaving(true);
    setMsg("");
    try {
      await api.submitFeedback(row._id, val, "Logged from History & Feedback dashboard");
      setEditingId(null);
      setActualInput("");
      setMsg(`Saved actual travel time (${val} min) for ${row.selectedRouteName}.`);
      await load();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-[#0F1F3A]">
            Route History &amp; Prediction Feedback
          </h2>
          <p className="text-xs text-slate-500">
            Stored trips from the <strong className="text-slate-700">Route History</strong> &amp;{" "}
            <strong className="text-slate-700">Prediction Records</strong> collections — log actual arrival times to track real-world accuracy.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
            <Database className="h-3.5 w-3.5 text-teal-600" />
            {data.database?.label || "Database"}
          </span>
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading stored route records...</div>
        ) : data.history.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            No routes planned yet. Run a search on the Route Planner tab to populate history &amp; predictions!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4">Corridor</th>
                  <th className="py-3 px-3">Recommended Route</th>
                  <th className="py-3 px-3">Profile / Weather</th>
                  <th className="py-3 px-3">Deadline</th>
                  <th className="py-3 px-3">Predicted ETA</th>
                  <th className="py-3 px-3">Reliability</th>
                  <th className="py-3 px-4 text-right">Actual Arrival Feedback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.history.map((row) => {
                  const isEditing = editingId === row._id;
                  return (
                    <tr key={row._id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0F1F3A]">{row.city}</div>
                        <div className="max-w-[220px] truncate text-[11px] text-slate-500">
                          {row.source?.name} → {row.destination?.name}
                        </div>
                        <div className="text-[10px] text-slate-400">{formatClock(row.createdAt)}</div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-800">{row.selectedRouteName}</td>
                      <td className="py-3 px-3">
                        <span className="capitalize rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                          {row.persona}
                        </span>
                        <div className="mt-0.5 text-[10.5px] text-slate-500">{row.weatherCondition}</div>
                      </td>
                      <td className="py-3 px-3 font-semibold tabular-nums">{formatMin(row.deadlineMinutes)}</td>
                      <td className="py-3 px-3 tabular-nums">
                        <div className="font-bold text-[#0F1F3A]">{formatMin(row.predictedTotalMin)}</div>
                        <div className="text-[10px] text-slate-400">Base: {formatMin(row.baselineEtaMin)}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                            row.reliabilityScore >= 85
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                              : row.reliabilityScore >= 65
                              ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                              : "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                          }`}
                        >
                          {row.reliabilityScore}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              min="1"
                              max="400"
                              placeholder="min"
                              value={actualInput}
                              onChange={(e) => setActualInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSaveFeedback(row);
                                if (e.key === "Escape") setEditingId(null);
                              }}
                              className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs tabular-nums"
                            />
                            <button
                              disabled={saving}
                              onClick={() => handleSaveFeedback(row)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => setEditingId(null)}
                              className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : typeof row.actualTravelMin === "number" ? (
                          <div className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                            {row.arrivedOnTime ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <XCircle className="h-4 w-4 text-rose-500" />
                            )}
                            <span>{row.actualTravelMin} min</span>
                            <button
                              onClick={() => {
                                setEditingId(row._id);
                                setActualInput(String(row.actualTravelMin));
                              }}
                              className="ml-1 text-[10px] text-teal-600 hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setEditingId(row._id);
                              setActualInput(String(Math.round(row.predictedTotalMin || 25)));
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-400 hover:text-teal-700 cursor-pointer"
                          >
                            <MessageSquarePlus className="h-3.5 w-3.5" /> Log Actual
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
