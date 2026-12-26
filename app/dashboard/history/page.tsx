"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Printer, Trash2 } from "lucide-react";
import { MODE_META, normalizeMode, TRANSPORT_MODES } from "@/lib/domain/modes";

type TripRow = {
  id: string;
  origin_label: string;
  destination_label: string;
  mode: string;
  provider: string;
  distance_meters: number;
  duration_seconds: number;
  status: string;
  traffic_condition: string | null;
  started_at: string;
  total_co2_kg: number | null;
  co2_saved_kg: number | null;
  factor_source: string | null;
  total_cost: number | null;
  currency: string | null;
};

export default function TripHistoryPage() {
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [mode, setMode] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [maxCo2, setMaxCo2] = useState("");
  const [maxCost, setMaxCost] = useState("");
  const [selected, setSelected] = useState<TripRow | null>(null);
  const [loading, setLoading] = useState(true);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (mode !== "all") params.set("mode", mode);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (maxCo2) params.set("maxCo2", maxCo2);
    if (maxCost) params.set("maxCost", maxCost);
    return params.toString();
  }, [mode, from, to, maxCo2, maxCost]);

  const loadTrips = useCallback(async () => {
    const res = await fetch(`/api/trips?${buildQuery()}`);
    const json = await res.json();
    if (res.ok) setTrips(json.trips ?? []);
    setLoading(false);
  }, [buildQuery]);

  useEffect(() => {
    let active = true;
    fetch(`/api/trips?${buildQuery()}`)
      .then((r) => (r.ok ? r.json() : { trips: [] }))
      .then((json) => {
        if (active) {
          setTrips(json.trips ?? []);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [buildQuery]);

  async function deleteTrip(id: string) {
    await fetch(`/api/trips/${id}`, { method: "DELETE" });
    if (selected?.id === id) setSelected(null);
    await loadTrips();
  }

  return (
    <div className="space-y-6">
      <div className="no-print rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Trip History & Exports</h2>
            <p className="text-xs text-slate-500">Private to your authenticated account.</p>
          </div>
          <div className="flex gap-2">
            <a
              href="/api/reports/export?format=csv"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-900"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold hover:bg-slate-50 dark:border-emerald-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#0d1815]"
          >
            <option value="all">All Modes</option>
            {TRANSPORT_MODES.map((m) => (
              <option key={m} value={m}>
                {MODE_META[m].label}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            placeholder="From date"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#0d1815]"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="To date"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#0d1815]"
          />
          <input
            type="number"
            step="0.1"
            value={maxCo2}
            onChange={(e) => setMaxCo2(e.target.value)}
            placeholder="Max CO2e (kg)"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#0d1815]"
          />
          <input
            type="number"
            step="1"
            value={maxCost}
            onChange={(e) => setMaxCost(e.target.value)}
            placeholder="Max Cost"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#0d1815]"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        {loading ? (
          <p className="p-6 text-xs text-slate-500">Loading trip records...</p>
        ) : trips.length === 0 ? (
          <p className="p-6 text-xs text-slate-500">
            No matching trips found. Plan and save a journey in &ldquo;Plan a Trip&rdquo; or &ldquo;Live Map&rdquo;.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-[#0b1412]">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Origin → Destination</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Distance</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">CO₂e</th>
                <th className="px-4 py-3">Cost</th>
                <th className="px-4 py-3">Traffic</th>
                <th className="no-print px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-emerald-950">
              {trips.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => setSelected(t)}
                  className="cursor-pointer hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30"
                >
                  <td className="px-4 py-3 whitespace-nowrap">
                    {new Date(t.started_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {t.origin_label.split(",")[0]} → {t.destination_label.split(",")[0]}
                  </td>
                  <td className="px-4 py-3">{MODE_META[normalizeMode(t.mode)].label}</td>
                  <td className="px-4 py-3">{(t.distance_meters / 1000).toFixed(1)} km</td>
                  <td className="px-4 py-3">{Math.round(t.duration_seconds / 60)} min</td>
                  <td className="px-4 py-3 font-semibold">{(t.total_co2_kg ?? 0).toFixed(2)} kg</td>
                  <td className="px-4 py-3">
                    {t.currency ?? "INR"} {(t.total_cost ?? 0).toFixed(2)}
                  </td>
                  <td className="px-4 py-3">{t.traffic_condition ?? "Normal"}</td>
                  <td className="no-print px-4 py-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteTrip(t.id);
                      }}
                      className="text-red-600 hover:text-red-800"
                      aria-label="Delete trip"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selected && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-5 text-xs shadow-sm dark:border-emerald-800 dark:bg-[#111c19]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Trip Details</h3>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-slate-500 hover:underline"
            >
              Close
            </button>
          </div>
          <dl className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-slate-500">Origin</dt>
              <dd className="font-semibold">{selected.origin_label}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Destination</dt>
              <dd className="font-semibold">{selected.destination_label}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Routing Provider</dt>
              <dd className="font-semibold">{selected.provider}</dd>
            </div>
            <div>
              <dt className="text-slate-500">CO₂e Saved vs Petrol</dt>
              <dd className="font-semibold">{(selected.co2_saved_kg ?? 0).toFixed(3)} kg</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Emission Factor Source</dt>
              <dd className="font-semibold">{selected.factor_source ?? "Documented baseline"}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
