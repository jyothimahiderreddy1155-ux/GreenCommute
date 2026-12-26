"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Bus, Clock, MapPin, Radio, RefreshCw, Search, TrainFront } from "lucide-react";
import type { MapPoiMarker, MapTransitVehicleMarker } from "@/components/InteractiveMap";
import { PlaceSearchInput } from "@/components/PlaceSearchInput";
import type { Place } from "@/lib/providers/nominatim";
import type { GtfsFeedTelemetry } from "@/lib/gtfs/sync";
import type { GtfsRouteSummary, GtfsStopMatch, ScheduledDeparture } from "@/lib/gtfs/search";

const InteractiveMap = dynamic(
  () => import("@/components/InteractiveMap").then((m) => m.InteractiveMap),
  { ssr: false, loading: () => <div className="h-[420px] animate-pulse rounded-xl bg-slate-200 dark:bg-emerald-950" /> },
);

export default function PublicTransitPage() {
  const [feeds, setFeeds] = useState<GtfsFeedTelemetry[]>([]);
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [routeQuery, setRouteQuery] = useState("Green");
  const [routes, setRoutes] = useState<GtfsRouteSummary[]>([]);
  const [selectedRoute, setSelectedRoute] = useState<GtfsRouteSummary | null>(null);

  const [centerPlace, setCenterPlace] = useState<Place | null>({
    label: "Majestic / Kempegowda Bus Station, Bengaluru",
    latitude: 12.9767,
    longitude: 77.5713,
    provider: "Coordinates",
  });
  const [nearbyStops, setNearbyStops] = useState<GtfsStopMatch[]>([]);
  const [selectedStop, setSelectedStop] = useState<GtfsStopMatch | null>(null);

  const [departures, setDepartures] = useState<ScheduledDeparture[]>([]);
  const [scheduleRtSupported, setScheduleRtSupported] = useState(false);
  const [scheduleRtTimestamp, setScheduleRtTimestamp] = useState<string | null>(null);

  const [liveBuses, setLiveBuses] = useState<MapTransitVehicleMarker[]>([]);
  const [liveTotalCount, setLiveTotalCount] = useState(0);
  const [liveFeedTimestamp, setLiveFeedTimestamp] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/transit/sync")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.feeds) setFeeds(d.feeds);
      });
    return () => {
      active = false;
    };
  }, []);

  async function syncFeeds(providerId: "all" | "bmtc" | "bmrcl", force = false) {
    setSyncing(true);
    try {
      const res = await fetch("/api/transit/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId, force }),
      });
      const json = await res.json();
      if (res.ok && json.feeds) {
        const refreshed = await fetch("/api/transit/sync").then((r) => r.json());
        if (refreshed?.feeds) setFeeds(refreshed.feeds);
      }
    } finally {
      setSyncing(false);
    }
  }

  async function searchRoutesAndStops() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (routeQuery.trim()) params.set("q", routeQuery.trim());
      if (providerFilter !== "all") params.set("providerId", providerFilter);
      if (centerPlace) {
        params.set("lat", String(centerPlace.latitude));
        params.set("lon", String(centerPlace.longitude));
        params.set("radius", "1500");
      }
      const res = await fetch(`/api/transit/search?${params.toString()}`);
      const json = await res.json();
      if (res.ok) {
        setRoutes(json.routes ?? []);
        setNearbyStops(json.stops ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadRouteSchedule(route: GtfsRouteSummary) {
    setSelectedRoute(route);
    setSelectedStop(null);
    const res = await fetch(
      `/api/transit/schedules?providerId=${encodeURIComponent(route.providerId)}&routeId=${encodeURIComponent(route.routeId)}&limit=20`,
    );
    const json = await res.json();
    if (res.ok) {
      setDepartures(json.departures ?? []);
      setScheduleRtSupported(Boolean(json.realtimeSupported));
      setScheduleRtTimestamp(json.realtimeFeedTimestamp ?? null);
    }
    if (route.providerId === "bmtc") {
      await loadLiveBuses(route.routeId);
    } else {
      setLiveBuses([]);
      setLiveTotalCount(0);
    }
  }

  async function loadStopSchedule(stop: GtfsStopMatch) {
    setSelectedStop(stop);
    setSelectedRoute(null);
    const res = await fetch(
      `/api/transit/schedules?providerId=${encodeURIComponent(stop.providerId)}&stopId=${encodeURIComponent(stop.stopId)}&limit=20`,
    );
    const json = await res.json();
    if (res.ok) {
      setDepartures(json.departures ?? []);
      setScheduleRtSupported(Boolean(json.realtimeSupported));
      setScheduleRtTimestamp(json.realtimeFeedTimestamp ?? null);
    }
  }

  async function loadLiveBuses(routeId?: string) {
    const params = new URLSearchParams({ providerId: "bmtc" });
    if (routeId) {
      params.set("routeId", routeId);
    } else if (centerPlace) {
      params.set("lat", String(centerPlace.latitude));
      params.set("lon", String(centerPlace.longitude));
      params.set("radius", "4000");
    }
    const res = await fetch(`/api/transit/realtime?${params.toString()}`);
    const json = await res.json();
    if (res.ok) {
      setLiveBuses(json.vehicles ?? []);
      setLiveTotalCount(json.totalCount ?? 0);
      setLiveFeedTimestamp(json.feedTimestamp ?? null);
    }
  }

  const stopMarkers: MapPoiMarker[] = nearbyStops.map((s) => ({
    id: `${s.providerId}:${s.stopId}`,
    name: `${s.providerId.toUpperCase()}: ${s.stopName}`,
    category: s.providerId === "bmrcl" ? "metro_station" : "transit_stop",
    address: `Stop ID ${s.stopId}`,
    latitude: s.latitude,
    longitude: s.longitude,
    distanceMeters: s.distanceMeters,
  }));

  return (
    <div className="space-y-6">
      {/* Provider Telemetry Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {feeds.map((f) => (
          <div
            key={f.provider_id}
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-800 text-white">
                  {f.mode === "metro" ? <TrainFront className="h-4 w-4" /> : <Bus className="h-4 w-4" />}
                </span>
                <div>
                  <h2 className="text-sm font-bold">{f.provider_name}</h2>
                  <p className="text-[11px] text-slate-500">
                    {f.agency_name ?? "Not synced yet"} ·{" "}
                    <span className="font-semibold capitalize">{f.source_type}-maintained</span>
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                  f.status === "active"
                    ? "bg-emerald-100 text-emerald-900"
                    : f.status === "updating"
                      ? "bg-sky-100 text-sky-900"
                      : f.status === "error" || f.status === "expired"
                        ? "bg-red-100 text-red-900"
                        : "bg-amber-100 text-amber-900"
                }`}
              >
                {f.status}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-[#0b1412]">
              <div>
                <p className="text-[10px] text-slate-500">Routes</p>
                <p className="font-bold">{f.routes_count.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500">Stops</p>
                <p className="font-bold">{f.stops_count.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500">Realtime</p>
                <p className="font-bold">{f.rt_vehicles_url ? "GTFS-RT" : "Static Only"}</p>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Valid: {f.feed_start_date ?? "—"} → {f.feed_end_date ?? "—"} · Synced:{" "}
                {f.last_sync_at ? new Date(f.last_sync_at).toLocaleString() : "Never"}
              </span>
              <button
                type="button"
                disabled={syncing}
                onClick={() => syncFeeds(f.provider_id as "bmtc" | "bmrcl", true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 dark:border-emerald-800 dark:text-emerald-200"
              >
                <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
                Sync
              </button>
            </div>
            <p className="mt-1 text-[10px] text-slate-400">{f.attribution}</p>
            {f.error_message && <p className="mt-1 text-xs text-red-600">{f.error_message}</p>}
          </div>
        ))}
      </div>

      {/* Search Controls */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="grid gap-4 md:grid-cols-[1fr_200px_1fr_auto] md:items-end">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
              Search Route (Bus # or Metro Line)
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={routeQuery}
                onChange={(e) => setRouteQuery(e.target.value)}
                placeholder="e.g. 500D, 335E, Green, Purple, Yellow"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
              Agency
            </label>
            <select
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            >
              <option value="all">All Agencies (BMTC + BMRCL)</option>
              <option value="bmtc">BMTC (Bus)</option>
              <option value="bmrcl">Namma Metro (BMRCL)</option>
            </select>
          </div>

          <PlaceSearchInput
            label="Nearby Stops Center"
            value={centerPlace}
            onSelect={setCenterPlace}
            allowGps
          />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={searchRoutesAndStops}
              disabled={loading}
              className="rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {loading ? "Searching..." : "Search GTFS"}
            </button>
            <button
              type="button"
              onClick={() => loadLiveBuses()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-600 px-3 py-2.5 text-xs font-bold text-sky-800 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950"
            >
              <Radio className="h-3.5 w-3.5" />
              Live BMTC Buses
            </button>
          </div>
        </div>
      </div>

      {/* Results & Live Map */}
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          <div className="max-h-72 overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <h3 className="text-xs font-bold uppercase text-slate-500">
              Matching Routes ({routes.length})
            </h3>
            {routes.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Click &ldquo;Search GTFS&rdquo; to find BMTC bus routes or Namma Metro lines.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs">
                {routes.map((r) => (
                  <li key={`${r.providerId}:${r.routeId}`}>
                    <button
                      type="button"
                      onClick={() => loadRouteSchedule(r)}
                      className={`w-full rounded-xl border p-2.5 text-left transition ${
                        selectedRoute?.routeId === r.routeId
                          ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60"
                          : "border-slate-100 hover:bg-slate-50 dark:border-emerald-950"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold">
                          {r.shortName || r.routeId}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase dark:bg-emerald-950">
                          {r.providerId}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">{r.longName}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <h3 className="text-xs font-bold uppercase text-slate-500">
              Nearby Stops & Stations ({nearbyStops.length})
            </h3>
            {nearbyStops.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Click &ldquo;Search GTFS&rdquo; to list BMTC bus stops &amp; BMRCL metro stations within 1.5 km.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs">
                {nearbyStops.map((s) => (
                  <li key={`${s.providerId}:${s.stopId}`}>
                    <button
                      type="button"
                      onClick={() => loadStopSchedule(s)}
                      className={`w-full rounded-xl border p-2.5 text-left ${
                        selectedStop?.stopId === s.stopId
                          ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60"
                          : "border-slate-100 hover:bg-slate-50 dark:border-emerald-950"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{s.stopName}</span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                          <MapPin className="h-3 w-3" /> {s.distanceMeters} m ({s.providerId.toUpperCase()})
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">
                Transit Map · {nearbyStops.length} stop(s) · {liveBuses.length} live BMTC bus(es) shown
                {liveTotalCount > liveBuses.length ? ` (of ${liveTotalCount} total active)` : ""}
              </span>
              {liveFeedTimestamp && (
                <span className="text-[11px] text-slate-500">
                  GTFS-RT Feed: {new Date(liveFeedTimestamp).toLocaleTimeString()}
                </span>
              )}
            </div>
            <InteractiveMap
              center={centerPlace ? [centerPlace.latitude, centerPlace.longitude] : [12.9767, 77.5713]}
              origin={centerPlace ?? undefined}
              pois={stopMarkers}
              transitVehicles={liveBuses}
              heightClass="h-[380px]"
            />
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-emerald-700" />
                <h3 className="text-sm font-bold">
                  {selectedRoute
                    ? `Upcoming Departures: ${selectedRoute.shortName ?? selectedRoute.routeId}`
                    : selectedStop
                      ? `Upcoming Departures at ${selectedStop.stopName}`
                      : "Upcoming Scheduled Departures"}
                </h3>
              </div>
              <span className="text-[11px] text-slate-500">
                {scheduleRtSupported
                  ? `GTFS-RT TripUpdates active${scheduleRtTimestamp ? ` (${new Date(scheduleRtTimestamp).toLocaleTimeString()})` : ""}`
                  : "Static GTFS Schedule Only (No Realtime)"}
              </span>
            </div>

            {departures.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Select a route or stop on the left to view real GTFS departure times.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-[#0b1412]">
                    <tr>
                      <th className="px-3 py-2">Route</th>
                      <th className="px-3 py-2">Stop</th>
                      <th className="px-3 py-2">Scheduled</th>
                      <th className="px-3 py-2">Data Type</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-emerald-950">
                    {departures.map((d, i) => (
                      <tr key={`${d.tripId}:${d.stopId}:${i}`}>
                        <td className="px-3 py-2 font-bold">
                          {d.routeShortName || d.routeId}
                          {d.headsign ? ` → ${d.headsign}` : ""}
                        </td>
                        <td className="px-3 py-2">{d.stopName}</td>
                        <td className="px-3 py-2 font-mono">{d.scheduledDeparture}</td>
                        <td className="px-3 py-2">
                          {d.isRealtime ? (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                              Realtime ({d.realtimeDelaySeconds !== null ? `${Math.round(d.realtimeDelaySeconds / 60)}m delay` : "Live"})
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-emerald-950 dark:text-emerald-200">
                              Scheduled (Static GTFS)
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
