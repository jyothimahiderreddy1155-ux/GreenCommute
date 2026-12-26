"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertCircle, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PlaceSearchInput } from "@/components/PlaceSearchInput";
import type { Place } from "@/lib/providers/nominatim";

type LiveTrafficResponse = {
  flow: {
    frc: string;
    currentSpeedKmh: number;
    freeFlowSpeedKmh: number;
    delaySeconds: number;
    congestionRatio: number;
    confidence: number;
    roadClosure: boolean;
    provider: string;
    observedAt: string;
  };
  incidents: Array<{
    id: string;
    categoryLabel: string;
    magnitudeOfDelay: number;
    delaySeconds: number | null;
    from: string | null;
    to: string | null;
    descriptions: string[];
  }>;
};

type AnalyticsResponse = {
  range: string;
  observationCount: number;
  avgSpeedKmh: number | null;
  avgFreeFlowKmh: number | null;
  avgCongestionPercent: number | null;
  morningPeak: { hour: string; congestionPercent: number } | null;
  eveningPeak: { hour: string; congestionPercent: number } | null;
  hourlyTrends: Array<{ hour: string; avgSpeedKmh: number; congestionPercent: number; observations: number }>;
  congestedCorridors: Array<{
    locationLabel: string;
    observations: number;
    avgSpeedKmh: number;
    avgDelaySeconds: number;
    congestionPercent: number;
  }>;
  dataSourceNote: string;
};

export default function TrafficAnalyticsPage() {
  const [place, setPlace] = useState<Place | null>({
    label: "Bengaluru Central",
    latitude: 12.9716,
    longitude: 77.5946,
    provider: "Coordinates",
  });
  const [live, setLive] = useState<LiveTrafficResponse | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [range, setRange] = useState<"today" | "yesterday" | "7d" | "30d" | "custom">("7d");
  const [customFrom, setCustomFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [customTo, setCustomTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [loadingLive, setLoadingLive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    const params = new URLSearchParams({ range });
    if (range === "custom") {
      params.set("from", customFrom);
      params.set("to", customTo);
    }
    const res = await fetch(`/api/traffic/analytics?${params.toString()}`);
    if (res.ok) setAnalytics(await res.json());
  }, [range, customFrom, customTo]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ range });
    if (range === "custom") {
      params.set("from", customFrom);
      params.set("to", customTo);
    }
    fetch(`/api/traffic/analytics?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json) setAnalytics(json);
      });
    return () => {
      active = false;
    };
  }, [range, customFrom, customTo]);

  async function checkLiveTraffic() {
    if (!place) return;
    setLoadingLive(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/traffic/live?lat=${place.latitude}&lon=${place.longitude}&label=${encodeURIComponent(place.label)}`,
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to fetch live traffic.");
      setLive(json);
      await loadAnalytics();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Live traffic unavailable.");
    } finally {
      setLoadingLive(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Live TomTom Traffic Control */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-[260px] flex-1">
            <PlaceSearchInput label="Observe Live Traffic At" value={place} onSelect={setPlace} allowGps />
          </div>
          <button
            type="button"
            onClick={checkLiveTraffic}
            disabled={loadingLive}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loadingLive ? "animate-spin" : ""}`} />
            {loadingLive ? "Polling TomTom..." : "Fetch Live Traffic & Record Observation"}
          </button>
        </div>

        {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

        {live && (
          <div className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-[#0b1412]">
                <p className="text-xs text-slate-500">Live Speed</p>
                <p className="mt-1 text-xl font-bold">{live.flow.currentSpeedKmh} km/h</p>
                <p className="text-[11px] text-slate-500">Free-flow: {live.flow.freeFlowSpeedKmh} km/h</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-[#0b1412]">
                <p className="text-xs text-slate-500">Congestion</p>
                <p className="mt-1 text-xl font-bold">{Math.round(live.flow.congestionRatio * 100)}%</p>
                <p className="text-[11px] text-slate-500">Road closure: {live.flow.roadClosure ? "Yes" : "No"}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-[#0b1412]">
                <p className="text-xs text-slate-500">Segment Delay</p>
                <p className="mt-1 text-xl font-bold">{Math.round(live.flow.delaySeconds / 60)} min</p>
                <p className="text-[11px] text-slate-500">Confidence: {Math.round(live.flow.confidence * 100)}%</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-[#0b1412]">
                <p className="text-xs text-slate-500">Nearby Incidents</p>
                <p className="mt-1 text-xl font-bold">{live.incidents.length}</p>
                <p className="text-[11px] text-slate-500">{live.flow.provider}</p>
              </div>
            </div>

            {live.incidents.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-800/60 dark:bg-amber-950/30">
                <p className="text-xs font-bold uppercase text-amber-900 dark:text-amber-200">
                  Live Traffic Incidents ({live.incidents.length})
                </p>
                <ul className="mt-2 space-y-1.5 text-xs">
                  {live.incidents.slice(0, 8).map((inc) => (
                    <li key={inc.id} className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                      <span>
                        <strong>{inc.categoryLabel}:</strong> {inc.descriptions.join("; ") || "Active incident"}
                        {inc.from ? ` (${inc.from}${inc.to ? ` → ${inc.to}` : ""})` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Daily Traffic Analytics from Real Collected Observations */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-700" />
            <div>
              <h3 className="text-sm font-bold">Daily Traffic Analytics (Collected Observations)</h3>
              <p className="text-[11px] text-slate-500">{analytics?.dataSourceNote}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: "today", label: "Today" },
                { id: "yesterday", label: "Yesterday" },
                { id: "7d", label: "Last 7 Days" },
                { id: "30d", label: "Last 30 Days" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 font-semibold ${
                  range === opt.id
                    ? "bg-emerald-800 text-white"
                    : "bg-slate-100 text-slate-700 dark:bg-[#0b1412] dark:text-emerald-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {range === "custom" && (
          <div className="mt-3 flex flex-wrap gap-3 text-xs">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-emerald-800 dark:bg-[#0d1815]"
            />
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-emerald-800 dark:bg-[#0d1815]"
            />
          </div>
        )}

        {analytics && (
          <div className="mt-5 space-y-5">
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-[#0b1412]">
                <p className="text-xs text-slate-500">Collected Observations</p>
                <p className="mt-1 text-xl font-bold">{analytics.observationCount}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-[#0b1412]">
                <p className="text-xs text-slate-500">Observed Avg Speed</p>
                <p className="mt-1 text-xl font-bold">
                  {analytics.avgSpeedKmh !== null ? `${analytics.avgSpeedKmh} km/h` : "—"}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-[#0b1412]">
                <p className="text-xs text-slate-500">Morning Peak (6–11h)</p>
                <p className="mt-1 text-xl font-bold">
                  {analytics.morningPeak
                    ? `${analytics.morningPeak.hour} (${analytics.morningPeak.congestionPercent}%)`
                    : "No morning data"}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-[#0b1412]">
                <p className="text-xs text-slate-500">Evening Peak (16–21h)</p>
                <p className="mt-1 text-xl font-bold">
                  {analytics.eveningPeak
                    ? `${analytics.eveningPeak.hour} (${analytics.eveningPeak.congestionPercent}%)`
                    : "No evening data"}
                </p>
              </div>
            </div>

            {analytics.hourlyTrends.length > 0 ? (
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="h-64">
                  <p className="mb-2 text-xs font-bold">Time-of-Day Congestion (%)</p>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analytics.hourlyTrends}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="congestionPercent" name="Congestion %" stroke="#d97706" strokeWidth={2.5} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="h-64">
                  <p className="mb-2 text-xs font-bold">Most Congested Observed Corridors</p>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.congestedCorridors}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="locationLabel" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="congestionPercent" name="Congestion %" fill="#059669" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-emerald-900">
                No traffic observations recorded for this range yet. Click &ldquo;Fetch Live Traffic &amp; Record Observation&rdquo; above to collect real TomTom observations without fabricating historical records.
              </div>
            )}
          </div>
        )}
      </div>

      {/* TomTom MOVE Historical Traffic Transparency */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 text-xs shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <h3 className="text-sm font-bold">Historical Traffic Data Access (TomTom MOVE / Traffic Stats)</h3>
        <p className="mt-1 text-slate-600 dark:text-emerald-200/75">
          TomTom Traffic Stats endpoints require a licensed TomTom MOVE portal subscription (currently returning <code>403 Forbidden</code> on the configured portal key). Rather than fabricating historical curves, GreenCommute records real live TomTom Traffic Flow observations into your <code>traffic_observations</code> table and computes daily, 7-day, and 30-day analytics strictly from collected measurements.
        </p>
      </div>
    </div>
  );
}
