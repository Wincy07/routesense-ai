import React, { useState, useEffect, useRef } from "react";
import {
  MapPin,
  Navigation,
  ArrowUpDown,
  Clock,
  Sparkles,
  CloudRain,
  AlertTriangle,
  Sun,
  Crosshair,
  LocateFixed,
  Search,
  Loader2,
  X,
  GraduationCap,
  Briefcase,
  Plane,
  Truck,
  Car,
  UserPlus,
  Globe2,
} from "lucide-react";
import { api } from "../api/client";

const PERSONA_ICONS = {
  student: GraduationCap,
  employee: Briefcase,
  traveller: Plane,
  delivery: Truck,
  commuter: Car,
  others: UserPlus,
};

const SCENARIOS = [
  { id: "normal", label: "Live", icon: Sparkles, desc: "Current time & live Open-Meteo weather" },
  { id: "rush_storm", label: "Rush + Rain", icon: CloudRain, desc: "Evening peak + heavy rain" },
  { id: "incident", label: "Accident", icon: AlertTriangle, desc: "Active crash on direct route" },
  { id: "clear_offpeak", label: "Off-Peak", icon: Sun, desc: "Weekend clear-sky flow" },
];

function PlaceSearchInput({
  label,
  dotColor,
  placeholder,
  value,
  onSelect,
  icon: Icon,
  iconColor,
  pickActive,
  onPickToggle,
  showCurrentLocation = false,
  onUseCurrentLocation,
  locating = false,
}) {
  const [query, setQuery] = useState(value?.name || "");
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const wrapRef = useRef(null);
  const debounceRef = useRef(null);
  const userTypingRef = useRef(false);

  // Sync input display whenever parent updates location (e.g., GPS, map click, swap)
  useEffect(() => {
    userTypingRef.current = false;
    setQuery(value?.name || "");
  }, [value?.name, value?.lat, value?.lng]);

  // Close dropdown on outside click
  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Debounced pan-India autocomplete search
  useEffect(() => {
    if (!userTypingRef.current) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.searchPlaces(q);
        setResults(res.results || []);
        setOpen(true);
      } catch (_) {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 320);

    return () => clearTimeout(debounceRef.current);
  }, [query]);

  const handleChoose = (place) => {
    userTypingRef.current = false;
    setQuery(place.name);
    setOpen(false);
    setResults([]);
    onSelect(place);
  };

  const handleClear = () => {
    userTypingRef.current = true;
    setQuery("");
    setResults([]);
    setOpen(false);
    onSelect(null);
  };

  return (
    <div ref={wrapRef} className="relative">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
        <label className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <span className={`h-2 w-2 rounded-full ${dotColor}`} /> {label}
        </label>
        <div className="flex items-center gap-1">
          {showCurrentLocation && (
            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={locating}
              className="flex items-center gap-1 rounded-md bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700 transition hover:bg-teal-100 disabled:opacity-60 cursor-pointer"
            >
              {locating ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <LocateFixed className="h-3 w-3" />
              )}
              <span>{locating ? "Locating..." : "Current Location"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onPickToggle}
            className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
              pickActive
                ? "bg-[#0F1F3A] text-white"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            }`}
          >
            <Crosshair className="h-3 w-3" />
            <span>{pickActive ? "Click Map..." : "Pick on Map"}</span>
          </button>
        </div>
      </div>

      <div className="relative">
        <Icon className={`pointer-events-none absolute left-3 top-2.5 h-4 w-4 ${iconColor}`} />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            userTypingRef.current = true;
            setQuery(e.target.value);
            if (!open && e.target.value.trim().length >= 2) setOpen(true);
          }}
          onKeyDown={async (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (results.length > 0) {
                handleChoose(results[0]);
              } else if (query.trim().length >= 2) {
                setSearching(true);
                try {
                  const res = await api.searchPlaces(query.trim());
                  if (res.results?.length) handleChoose(res.results[0]);
                } finally {
                  setSearching(false);
                }
              }
            }
          }}
          onFocus={() => {
            if (results.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        />
        {searching ? (
          <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-teal-600" />
        ) : query ? (
          <button
            type="button"
            onClick={handleClear}
            title="Clear"
            className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
        )}
      </div>

      {/* Autocomplete Suggestions Dropdown */}
      {open && (results.length > 0 || (query.trim().length >= 2 && !searching)) && (
        <div className="absolute left-0 right-0 top-full z-[500] mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          {results.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-500">
              No matching places found in India. Try adding the city or state name.
            </div>
          ) : (
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handleChoose(r)}
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-teal-50 cursor-pointer"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-[#0F1F3A]">{r.name}</span>
                    {r.category && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">
                        {r.category}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[10.5px] text-slate-500">{r.subtitle}</div>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default function RoutePlannerForm({
  personas,
  persona,
  onPersonaChange,
  customPersona = "",
  onCustomPersonaChange,
  source,
  destination,
  onSourceChange,
  onDestinationChange,
  onSwap,
  onUseCurrentLocation,
  locating,
  deadlineMinutes,
  maxDeadline = 240,
  onDeadlineChange,
  scenario,
  onScenarioChange,
  mapPickMode,
  onMapPickModeChange,
  onSubmit,
  loading,
  error,
}) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-[#0F1F3A]">Plan Reliable Trip</h2>
          <p className="text-xs text-slate-500">
            Search any village, town, campus, station, or city across India.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-teal-700 ring-1 ring-teal-200">
          <Globe2 className="h-3 w-3" /> All India
        </span>
      </div>

      {/* Source & Destination Search Inputs */}
      <div className="relative mb-4 space-y-2.5">
        <PlaceSearchInput
          label="Starting Point"
          dotColor="bg-emerald-500"
          placeholder="Search any place or click Current Location"
          value={source}
          onSelect={onSourceChange}
          icon={MapPin}
          iconColor="text-emerald-600"
          pickActive={mapPickMode === "source"}
          onPickToggle={() => onMapPickModeChange(mapPickMode === "source" ? null : "source")}
          showCurrentLocation
          onUseCurrentLocation={onUseCurrentLocation}
          locating={locating}
        />

        {/* Swap button */}
        <div className="relative z-10 -my-1.5 flex justify-end pr-2">
          <button
            type="button"
            disabled={!source && !destination}
            onClick={onSwap}
            title="Swap Starting Point and Destination"
            className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-teal-400 hover:text-teal-700 disabled:opacity-40 cursor-pointer"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
          </button>
        </div>

        <PlaceSearchInput
          label="Destination"
          dotColor="bg-orange-500"
          placeholder="Search destination anywhere in India"
          value={destination}
          onSelect={onDestinationChange}
          icon={Navigation}
          iconColor="text-orange-600"
          pickActive={mapPickMode === "destination"}
          onPickToggle={() =>
            onMapPickModeChange(mapPickMode === "destination" ? null : "destination")
          }
        />
      </div>

      {/* Persona Selector (none pre-selected by default) */}
      <div className="mb-4">
        <label className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <span>Commuter Profile</span>
          {persona && (
            <button
              type="button"
              onClick={() => {
                onPersonaChange("");
                onCustomPersonaChange?.("");
              }}
              className="text-[10px] font-semibold normal-case text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              Clear
            </button>
          )}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {personas.map((p) => {
            const Icon = PERSONA_ICONS[p.id] || UserPlus;
            const active = p.id === persona;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onPersonaChange(active ? "" : p.id)}
                title={`${p.subtitle} (Target: ${p.targetReliability}% on-time)`}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                  active
                    ? "border-teal-600 bg-teal-50 text-teal-800 ring-1 ring-teal-500/30"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>
        {persona === "others" && (
          <input
            type="text"
            value={customPersona}
            onChange={(e) => onCustomPersonaChange?.(e.target.value)}
            placeholder="Optional: e.g., Hospital visit, Event, Shopping..."
            className="mt-2 w-full rounded-xl border border-teal-200 bg-teal-50/40 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        )}
      </div>

      {/* Arrival Deadline Budget */}
      <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="mb-1.5 flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
            <Clock className="h-3.5 w-3.5 text-teal-600" /> Arrival Deadline Budget
          </label>
          <span className="rounded-md bg-[#0F1F3A] px-2 py-0.5 text-xs font-bold text-white tabular-nums">
            {deadlineMinutes >= 60
              ? `${Math.floor(deadlineMinutes / 60)}h ${deadlineMinutes % 60 ? `${deadlineMinutes % 60}m` : ""}`
              : `${deadlineMinutes} min`}
          </span>
        </div>
        <input
          type="range"
          min={10}
          max={maxDeadline}
          step={maxDeadline > 300 ? 10 : 5}
          value={Math.min(deadlineMinutes, maxDeadline)}
          onChange={(e) => onDeadlineChange(Number(e.target.value))}
          className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-teal-600"
        />
        <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-500 tabular-nums">
          <span>10m</span>
          <span>{Math.round(maxDeadline / 3) >= 60 ? `${Math.round(maxDeadline / 180)}h` : `${Math.round(maxDeadline / 3)}m`}</span>
          <span>{Math.round((maxDeadline * 2) / 3) >= 60 ? `${Math.round((maxDeadline * 2) / 180)}h` : `${Math.round((maxDeadline * 2) / 3)}m`}</span>
          <span>{maxDeadline >= 60 ? `${Math.round(maxDeadline / 60)}h` : `${maxDeadline}m`}</span>
        </div>
      </div>

      {/* Scenario Simulator */}
      <div className="mb-4">
        <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Condition Scenario
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          {SCENARIOS.map((s) => {
            const Icon = s.icon;
            const active = scenario === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onScenarioChange(s.id)}
                title={s.desc}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                  active
                    ? "border-amber-500 bg-amber-50 text-amber-900 ring-1 ring-amber-400/40"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-amber-600" : "text-slate-400"}`} />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Primary Action */}
      <button
        type="button"
        onClick={onSubmit}
        disabled={loading || !source || !destination}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F1F3A] to-[#0D6E6E] px-4 py-3 text-sm font-bold text-white shadow-md shadow-teal-900/20 transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
      >
        {loading ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            <span>Running Random Forest &amp; Monte Carlo...</span>
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4 text-teal-300" />
            <span>Find Most Reliable Route</span>
          </>
        )}
      </button>
    </div>
  );
}
