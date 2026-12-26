"use client";

import { useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { MODE_META, normalizeMode } from "@/lib/domain/modes";

type ReportTrip = {
  started_at: string;
  origin_label: string;
  destination_label: string;
  mode: string;
  distance_meters: number;
  duration_seconds: number;
  total_co2_kg: number;
  co2_saved_kg: number;
  total_cost: number;
  currency: string;
};

export default function SustainabilityReportsPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [allTime, setAllTime] = useState(false);
  const [trips, setTrips] = useState<ReportTrip[]>([]);

  useEffect(() => {
    const query = allTime ? "format=json" : `format=json&month=${encodeURIComponent(month)}`;
    fetch(`/api/reports/export?${query}`)
      .then((r) => (r.ok ? r.json() : { trips: [] }))
      .then((d) => setTrips(d.trips ?? []));
  }, [month, allTime]);

  const totalDistanceKm = trips.reduce((s, t) => s + t.distance_meters / 1_000, 0);
  const totalCo2Kg = trips.reduce((s, t) => s + t.total_co2_kg, 0);
  const totalSavedKg = trips.reduce((s, t) => s + t.co2_saved_kg, 0);
  const totalCost = trips.reduce((s, t) => s + t.total_cost, 0);
  const currency = trips[0]?.currency ?? "INR";

  const csvHref = allTime
    ? "/api/reports/export?format=csv"
    : `/api/reports/export?format=csv&month=${encodeURIComponent(month)}`;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="month"
            disabled={allTime}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-emerald-800/60 dark:bg-[#0d1815]"
          />
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              checked={allTime}
              onChange={(e) => setAllTime(e.target.checked)}
            />
            All-Time Report
          </label>
        </div>

        <div className="flex gap-2">
          <a
            href={csvHref}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold hover:bg-slate-50 dark:border-emerald-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Export PDF (Print)
          </button>
        </div>
      </div>

      {/* Printable Report Sheet */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="border-b border-slate-200 pb-4 dark:border-emerald-900/50">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
            GreenCommute Monthly Sustainability Report
          </p>
          <h2 className="mt-1 text-xl font-bold">
            Period: {allTime ? "All Recorded Activity" : month}
          </h2>
          <p className="text-xs text-slate-500">
            Generated {new Date().toLocaleString()} from verified user trip, emission, and cost records.
          </p>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-5">
          <ReportStat label="Trips" value={String(trips.length)} />
          <ReportStat label="Distance" value={`${totalDistanceKm.toFixed(1)} km`} />
          <ReportStat label="CO₂e Emitted" value={`${totalCo2Kg.toFixed(2)} kg`} />
          <ReportStat label="CO₂e Saved" value={`${totalSavedKg.toFixed(2)} kg`} />
          <ReportStat label="Total Cost" value={`${currency} ${totalCost.toFixed(2)}`} />
        </div>

        <div className="mt-6 overflow-x-auto">
          {trips.length === 0 ? (
            <p className="text-xs text-slate-500">
              No trips recorded in this reporting period.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-[#0b1412]">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Corridor</th>
                  <th className="px-3 py-2">Mode</th>
                  <th className="px-3 py-2">Distance</th>
                  <th className="px-3 py-2">CO₂e</th>
                  <th className="px-3 py-2">Saved</th>
                  <th className="px-3 py-2">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-emerald-950">
                {trips.map((t, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2">{t.started_at.slice(0, 10)}</td>
                    <td className="px-3 py-2">
                      {t.origin_label.split(",")[0]} → {t.destination_label.split(",")[0]}
                    </td>
                    <td className="px-3 py-2">{MODE_META[normalizeMode(t.mode)].label}</td>
                    <td className="px-3 py-2">{(t.distance_meters / 1000).toFixed(1)} km</td>
                    <td className="px-3 py-2">{t.total_co2_kg.toFixed(2)} kg</td>
                    <td className="px-3 py-2">{t.co2_saved_kg.toFixed(2)} kg</td>
                    <td className="px-3 py-2">
                      {t.currency} {t.total_cost.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function ReportStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0b1412]">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </div>
  );
}
