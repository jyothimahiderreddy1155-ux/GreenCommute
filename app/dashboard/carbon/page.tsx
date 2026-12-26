"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { calculateEmissions, EMISSION_FACTORS, TRAFFIC_LABELS, type TrafficCondition } from "@/lib/domain/emissions";
import { MODE_META, TRANSPORT_MODES, type TransportMode } from "@/lib/domain/modes";

export default function CarbonCalculatorPage() {
  const [distanceKm, setDistanceKm] = useState(15);
  const [mode, setMode] = useState<TransportMode>("car_ev");
  const [traffic, setTraffic] = useState<TrafficCondition>("moderate");
  const [efficiency, setEfficiency] = useState(MODE_META.car_ev.defaultEfficiencyKmPerUnit);
  const [passengers, setPassengers] = useState(1);
  const [gridFactor, setGridFactor] = useState(0.716);
  const [tripsPerWeek, setTripsPerWeek] = useState(10);

  const meta = MODE_META[mode];
  const result = calculateEmissions({
    distanceMeters: Math.max(0, distanceKm) * 1_000,
    mode,
    passengers,
    efficiencyKmPerUnit: meta.efficiencyUnit !== "n/a" ? efficiency : undefined,
    gridEmissionFactorKgPerKwh: gridFactor,
    tripsPerWeek,
    trafficCondition: traffic,
  });

  const comparisonSeries = TRANSPORT_MODES.map((m) => {
    const r = calculateEmissions({
      distanceMeters: Math.max(0, distanceKm) * 1_000,
      mode: m,
      passengers,
      gridEmissionFactorKgPerKwh: gridFactor,
    });
    return {
      name: MODE_META[m].shortLabel,
      co2Kg: Number(r.totalCo2Kg.toFixed(2)),
    };
  });

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <h2 className="text-base font-bold">Scientific CO₂e Calculator</h2>
          <p className="text-xs text-slate-500 dark:text-emerald-200/60">
            Fuel-based, electricity-grid, passenger-km, and zero-operational models.
          </p>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
              Trip Distance (km)
            </label>
            <input
              type="number"
              min={0}
              step={0.5}
              value={distanceKm}
              onChange={(e) => setDistanceKm(Math.max(0, Number(e.target.value) || 0))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
              Vehicle / Mode
            </label>
            <select
              value={mode}
              onChange={(e) => {
                const next = e.target.value as TransportMode;
                setMode(next);
                setEfficiency(MODE_META[next].defaultEfficiencyKmPerUnit);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            >
              {TRANSPORT_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_META[m].label}
                </option>
              ))}
            </select>
          </div>

          {meta.efficiencyUnit !== "n/a" && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Efficiency ({meta.efficiencyUnit})
              </label>
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={efficiency}
                onChange={(e) => setEfficiency(Math.max(0.5, Number(e.target.value) || 1))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
          )}

          {(mode === "car_ev" || mode === "e_scooter") && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Electricity Grid Factor (kgCO₂e/kWh)
              </label>
              <input
                type="number"
                min={0}
                step={0.01}
                value={gridFactor}
                onChange={(e) => setGridFactor(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
              Traffic Driving Condition
            </label>
            <select
              value={traffic}
              onChange={(e) => setTraffic(e.target.value as TrafficCondition)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            >
              {(Object.keys(TRAFFIC_LABELS) as TrafficCondition[]).map((t) => (
                <option key={t} value={t}>
                  {TRAFFIC_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Passengers
              </label>
              <input
                type="number"
                min={1}
                max={8}
                value={passengers}
                onChange={(e) => setPassengers(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Trips / Week
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={tripsPerWeek}
                onChange={(e) => setTripsPerWeek(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <MetricBox label="Trip CO₂e" value={`${result.totalCo2Kg.toFixed(3)} kg`} />
            <MetricBox label="CO₂e / km" value={`${(result.co2PerKmKg * 1000).toFixed(1)} g`} />
            <MetricBox label="CO₂e / Passenger" value={`${result.co2PerPassengerKg.toFixed(3)} kg`} />
            <MetricBox
              label="Saved vs Baseline"
              value={`${result.co2SavedKg.toFixed(3)} kg`}
              highlight
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <MetricBox label="Weekly Projection" value={`${result.weeklyCo2Kg.toFixed(2)} kg`} />
            <MetricBox label="Monthly Projection" value={`${result.monthlyCo2Kg.toFixed(2)} kg`} />
            <MetricBox label="Annual Projection" value={`${result.annualCo2Kg.toFixed(1)} kg`} />
          </div>

          <div className="grid gap-3 sm:grid-cols-5">
            <MetricBox label="CO" value={`${result.totalPollutants.coGrams.toFixed(2)} g`} />
            <MetricBox label="NOx" value={`${result.totalPollutants.noxGrams.toFixed(2)} g`} />
            <MetricBox label="PM2.5" value={`${result.totalPollutants.pm25Grams.toFixed(3)} g`} />
            <MetricBox label="PM10" value={`${result.totalPollutants.pm10Grams.toFixed(3)} g`} />
            <MetricBox label="VOCs" value={`${result.totalPollutants.vocGrams.toFixed(2)} g`} />
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-100">
            <p className="font-bold">
              Formula: {result.calculationExplanation}
            </p>
            <p className="mt-1">
              Direct tailpipe CO₂e: {result.directTailpipe.co2Kg.toFixed(3)} kg · Indirect electricity CO₂e: {result.indirectElectricity.co2Kg.toFixed(3)} kg
            </p>
            <p className="mt-1">
              Source: {result.factor.source} ({result.factor.value} {result.factor.unit} · updated {result.factor.lastUpdated})
            </p>
            <p className="mt-1 font-medium">{result.lifecycleDistinctionNote}</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <h3 className="text-sm font-bold">Cross-Mode Emissions for {distanceKm} km (kg CO₂e)</h3>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonSeries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="co2Kg" name="CO2e (kg)" fill="#059669" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Documented Factors Reference Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="border-b border-slate-100 px-5 py-3 dark:border-emerald-950">
          <h3 className="text-sm font-bold">Documented Emission Factors Reference</h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-[#0b1412]">
            <tr>
              <th className="px-4 py-2.5">Mode</th>
              <th className="px-4 py-2.5">Factor</th>
              <th className="px-4 py-2.5">Source</th>
              <th className="px-4 py-2.5">Assumptions</th>
              <th className="px-4 py-2.5">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-emerald-950">
            {TRANSPORT_MODES.map((m) => {
              const f = EMISSION_FACTORS[m];
              return (
                <tr key={m}>
                  <td className="px-4 py-2.5 font-semibold">{MODE_META[m].label}</td>
                  <td className="px-4 py-2.5 font-mono">
                    {f.value} {f.unit}
                  </td>
                  <td className="px-4 py-2.5">{f.source}</td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-emerald-200/70">{f.assumptions}</td>
                  <td className="px-4 py-2.5">{f.lastUpdated}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MetricBox({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border p-4 shadow-sm ${
        highlight
          ? "border-emerald-500/40 bg-emerald-800 text-white"
          : "border-slate-200/80 bg-white dark:border-emerald-900/60 dark:bg-[#111c19]"
      }`}
    >
      <p className={`text-xs ${highlight ? "text-emerald-100" : "text-slate-500"}`}>{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
    </div>
  );
}
