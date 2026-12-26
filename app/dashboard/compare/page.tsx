"use client";

import { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PlaceSearchInput } from "@/components/PlaceSearchInput";
import type { Place } from "@/lib/providers/nominatim";
import type { ModeComparisonOption } from "@/lib/domain/recommendations";

export default function TransportComparisonPage() {
  const [origin, setOrigin] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [passengers, setPassengers] = useState(1);
  const [options, setOptions] = useState<ModeComparisonOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runComparison = useCallback(async () => {
    if (!origin || !destination) {
      setError("Select origin and destination places first.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/routes/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin, destination, passengers }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Comparison failed.");
      setOptions(json.options ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to compare modes.");
    } finally {
      setLoading(false);
    }
  }, [origin, destination, passengers]);

  useEffect(() => {
    if (!origin || !destination) {
      return;
    }
    const timer = setTimeout(() => {
      runComparison();
    }, 50);
    return () => clearTimeout(timer);
  }, [origin, destination, passengers, runComparison]);

  const available = options.filter((o) => o.available);
  const cheapest = [...available].sort((a, b) => a.cost - b.cost)[0];
  const greenest = [...available].sort((a, b) => a.co2Kg - b.co2Kg)[0];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <h2 className="text-base font-bold">Multi-Modal Transportation Comparison</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-emerald-200/60">
          Compares all 11 transport options using real mode-specific routing where available, never inventing metro or rail corridors.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1fr_120px_auto] md:items-end">
          <PlaceSearchInput label="Origin" value={origin} onSelect={setOrigin} allowGps />
          <PlaceSearchInput label="Destination" value={destination} onSelect={setDestination} />
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
              Passengers
            </label>
            <input
              type="number"
              min={1}
              max={8}
              value={passengers}
              onChange={(e) => setPassengers(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            />
          </div>
          <button
            type="button"
            onClick={runComparison}
            disabled={loading}
            className="rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {loading ? "Comparing..." : "Compare Modes"}
          </button>
        </div>

        {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
      </div>

      {available.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {cheapest && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800/60 dark:bg-amber-950/30">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  Cheapest Option
                </p>
                <p className="mt-1 text-lg font-bold">
                  {cheapest.label} — {cheapest.currency} {cheapest.cost.toFixed(2)}
                </p>
                <p className="text-xs text-amber-900/80 dark:text-amber-200/70">
                  Emissions: {cheapest.co2Kg.toFixed(2)} kg CO₂e · {Math.round(cheapest.durationSeconds / 60)} min
                </p>
              </div>
            )}
            {greenest && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/40">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Greenest Option
                </p>
                <p className="mt-1 text-lg font-bold">
                  {greenest.label} — {greenest.co2Kg.toFixed(2)} kg CO₂e
                </p>
                <p className="text-xs text-emerald-900/80 dark:text-emerald-200/70">
                  Cost: {greenest.currency} {greenest.cost.toFixed(2)} · {Math.round(greenest.durationSeconds / 60)} min
                </p>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <h3 className="text-sm font-bold">CO₂e (kg) vs Travel Cost ({available[0].currency})</h3>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={available}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="co2Kg" name="CO2e (kg)" fill="#059669" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="cost" name={`Cost (${available[0].currency})`} fill="#d97706" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-emerald-900/50 dark:bg-[#0b1412]">
                <tr>
                  <th className="px-4 py-3">Transport</th>
                  <th className="px-4 py-3">Distance</th>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Traffic</th>
                  <th className="px-4 py-3">CO₂e</th>
                  <th className="px-4 py-3">CO (g)</th>
                  <th className="px-4 py-3">NOx (g)</th>
                  <th className="px-4 py-3">PM2.5 (g)</th>
                  <th className="px-4 py-3">PM10 (g)</th>
                  <th className="px-4 py-3">VOC (g)</th>
                  <th className="px-4 py-3">Cost</th>
                  <th className="px-4 py-3">Fuel / Energy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-emerald-950">
                {options.map((o) => (
                  <tr key={o.mode}>
                    <td className="px-4 py-3 font-semibold">{o.label}</td>
                    <td className="px-4 py-3">
                      {o.available ? `${(o.distanceMeters / 1000).toFixed(1)} km` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {o.available ? `${Math.round(o.durationSeconds / 60)} min` : "—"}
                    </td>
                    <td className="px-4 py-3">{o.available ? o.trafficLabel : "—"}</td>
                    <td className="px-4 py-3 font-semibold">{o.available ? `${o.co2Kg.toFixed(2)} kg` : "—"}</td>
                    <td className="px-4 py-3">{o.available ? o.coGrams : "—"}</td>
                    <td className="px-4 py-3">{o.available ? o.noxGrams : "—"}</td>
                    <td className="px-4 py-3">{o.available ? o.pm25Grams : "—"}</td>
                    <td className="px-4 py-3">{o.available ? o.pm10Grams : "—"}</td>
                    <td className="px-4 py-3">{o.available ? o.vocGrams : "—"}</td>
                    <td className="px-4 py-3">
                      {o.available ? `${o.currency} ${o.cost.toFixed(2)}` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {o.available && o.energyUnit !== "n/a"
                        ? `${o.energyOrFuelUsed.toFixed(2)} ${o.energyUnit}`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
