"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, LocateFixed, Play, Save, Square } from "lucide-react";
import type { MapIncidentMarker, MapRouteLayer } from "@/components/InteractiveMap";
import { PlaceSearchInput } from "@/components/PlaceSearchInput";
import { applyPosition, distanceMeters, lockRoute, type Coordinate, type LockedRoute } from "@/lib/domain/journey";
import { calculateEmissions } from "@/lib/domain/emissions";
import { MODE_META, TRANSPORT_MODES, type TransportMode } from "@/lib/domain/modes";
import type { Place } from "@/lib/providers/nominatim";

const InteractiveMap = dynamic(
  () => import("@/components/InteractiveMap").then((m) => m.InteractiveMap),
  { ssr: false, loading: () => <div className="h-[480px] animate-pulse rounded-xl bg-slate-200 dark:bg-emerald-950" /> },
);

export default function LiveMapPage() {
  const [origin, setOrigin] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [mode, setMode] = useState<TransportMode>("car_ev");
  const [locked, setLocked] = useState<LockedRoute | null>(null);

  const [position, setPosition] = useState<Coordinate | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [trackingActive, setTrackingActive] = useState(false);
  const [gpsDenied, setGpsDenied] = useState<string | null>(null);
  const [manualSelectMode, setManualSelectMode] = useState(false);

  const [travelledMeters, setTravelledMeters] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isOffRoute, setIsOffRoute] = useState(false);
  const [deviationMeters, setDeviationMeters] = useState<number | null>(null);

  const [incidents, setIncidents] = useState<MapIncidentMarker[]>([]);
  const [statusMessage, setStatusMessage] = useState("Load a route or start browser GPS tracking.");
  const [trail, setTrail] = useState<Array<[number, number]>>([]);

  const watchIdRef = useRef<number | null>(null);
  const lastCoordRef = useRef<Coordinate | null>(null);

  useEffect(() => {
    if (!trackingActive || !startedAtMs) return;
    const timer = setInterval(() => {
      setElapsedSeconds(Math.round((Date.now() - startedAtMs) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [trackingActive, startedAtMs]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  async function loadRoute() {
    if (!origin || !destination) {
      setStatusMessage("Select both origin and destination first.");
      return;
    }
    setStatusMessage("Fetching real route and live traffic incidents...");
    const travelMode =
      mode === "bicycle" || mode === "e_scooter"
        ? "bicycle"
        : mode === "walking"
          ? "pedestrian"
          : mode === "motorcycle"
            ? "motorcycle"
            : mode === "bus"
              ? "bus"
              : "car";
    const res = await fetch("/api/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origin, destination, travelMode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMessage(data.error ?? "Route failed.");
      return;
    }
    const r = data.route;
    setLocked(
      lockRoute({
        geometry: r.geometry,
        distanceMeters: r.distanceMeters,
        durationSeconds: r.durationSeconds,
        mode,
        provider: r.provider,
      }),
    );
    setStatusMessage(`Route locked (${(r.distanceMeters / 1000).toFixed(1)} km via ${r.provider}).`);
    await loadNearbyTraffic(origin.latitude, origin.longitude);
  }

  async function loadNearbyTraffic(lat: number, lon: number) {
    try {
      const res = await fetch(`/api/traffic/live?lat=${lat}&lon=${lon}`);
      const json = await res.json();
      if (res.ok && json.incidents) {
        const mapped: MapIncidentMarker[] = json.incidents
          .filter((i: { coordinates: Array<[number, number]> }) => i.coordinates.length > 0)
          .map(
            (i: {
              id: string;
              categoryLabel: string;
              descriptions: string[];
              coordinates: Array<[number, number]>;
            }) => ({
              id: i.id,
              categoryLabel: i.categoryLabel,
              description: i.descriptions[0] ?? i.categoryLabel,
              latitude: i.coordinates[0][1],
              longitude: i.coordinates[0][0],
            }),
          );
        setIncidents(mapped);
      }
    } catch {
      // ignore non-fatal traffic layer error
    }
  }

  function startGpsTracking() {
    if (!navigator.geolocation) {
      setGpsDenied("This browser does not support the Geolocation API. Use manual map click below.");
      setManualSelectMode(true);
      return;
    }
    setGpsDenied(null);
    setStartedAtMs(Date.now());
    setElapsedSeconds(0);
    setTravelledMeters(0);
    setTrail([]);
    lastCoordRef.current = null;

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const next: Coordinate = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
        setPosition(next);
        setAccuracy(pos.coords.accuracy);
        setTrail((prev) => [...prev, [next.longitude, next.latitude]]);
        if (lastCoordRef.current) {
          const step = distanceMeters(lastCoordRef.current, next);
          if (step >= 2) {
            setTravelledMeters((m) => m + step);
            lastCoordRef.current = next;
          }
        } else {
          lastCoordRef.current = next;
          loadNearbyTraffic(next.latitude, next.longitude);
        }

        if (locked) {
          const check = applyPosition(locked, next, pos.coords.accuracy);
          setIsOffRoute(check.isOffRoute);
          setDeviationMeters(check.deviationMeters ?? null);
        }
      },
      (err) => {
        setTrackingActive(false);
        setGpsDenied(
          `GPS permission denied or unavailable (${err.message}). Click "Select Location on Map" to set your current position manually.`,
        );
        setManualSelectMode(true);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 5_000 },
    );

    watchIdRef.current = id;
    setTrackingActive(true);
    setStatusMessage("Live GPS tracking active. Movement updates travelled distance and CO2e.");
  }

  function stopGpsTracking() {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setTrackingActive(false);
    setStatusMessage("Live tracking stopped.");
  }

  async function saveTrackedJourney() {
    const dist = travelledMeters > 20 ? travelledMeters : locked?.distanceMeters ?? 0;
    if (dist <= 0) {
      setStatusMessage("Record movement or lock a route before saving.");
      return;
    }
    const geometry: Array<[number, number]> =
      trail.length >= 2
        ? trail
        : locked
          ? locked.geometry.map(([lon, lat]) => [lon, lat] as [number, number])
          : [[position?.longitude ?? 77.5946, position?.latitude ?? 12.9716]];
    const startPt = geometry[0];
    const endPt = geometry[geometry.length - 1];

    const res = await fetch("/api/trips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        originLabel: origin?.label ?? `GPS Start (${startPt[1].toFixed(4)}, ${startPt[0].toFixed(4)})`,
        originLat: origin?.latitude ?? startPt[1],
        originLon: origin?.longitude ?? startPt[0],
        destinationLabel: destination?.label ?? `GPS End (${endPt[1].toFixed(4)}, ${endPt[0].toFixed(4)})`,
        destinationLat: destination?.latitude ?? endPt[1],
        destinationLon: destination?.longitude ?? endPt[0],
        mode,
        provider: locked?.provider ?? "Live Browser GPS Tracking",
        distanceMeters: dist,
        durationSeconds: elapsedSeconds || locked?.durationSeconds || 0,
        actualDurationSeconds: elapsedSeconds || undefined,
        status: "completed",
        geometry,
        isLocked: true,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setStatusMessage(
        `Saved journey (${(dist / 1000).toFixed(2)} km, ${json.emissions.totalCo2Kg.toFixed(2)} kg CO2e) to Trip History.`,
      );
    } else {
      setStatusMessage(json.error ?? "Failed to save journey.");
    }
  }

  const activeDistance = travelledMeters > 0 ? travelledMeters : locked?.distanceMeters ?? 0;
  const liveEmissions = calculateEmissions({ distanceMeters: activeDistance, mode });
  const progressPct =
    locked && locked.distanceMeters > 0
      ? Math.min(100, Math.round((travelledMeters / locked.distanceMeters) * 100))
      : 0;

  const routes: MapRouteLayer[] = [
    ...(locked
      ? [{ id: locked.id, label: "Locked Route", geometry: locked.geometry, selected: true, color: "#059669" }]
      : []),
    ...(trail.length >= 2
      ? [{ id: "gps-trail", label: "Recorded Trail", geometry: trail, selected: true, color: "#0284c7" }]
      : []),
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <h2 className="text-base font-bold">Live TomTom Map & GPS Tracker</h2>

        <div className="space-y-3">
          <PlaceSearchInput label="Origin" value={origin} onSelect={setOrigin} allowGps />
          <PlaceSearchInput label="Destination" value={destination} onSelect={setDestination} />

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
              Transportation Mode
            </label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as TransportMode)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            >
              {TRANSPORT_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_META[m].label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={loadRoute}
            className="w-full rounded-xl border border-emerald-700 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
          >
            Load & Lock Route
          </button>
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-emerald-900/50">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={trackingActive}
              onClick={startGpsTracking}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-800 py-2.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Start Tracking
            </button>
            <button
              type="button"
              disabled={!trackingActive}
              onClick={stopGpsTracking}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 py-2.5 text-xs font-bold hover:bg-slate-100 disabled:opacity-50 dark:border-emerald-800"
            >
              <Square className="h-3.5 w-3.5" />
              Stop Tracking
            </button>
          </div>

          <button
            type="button"
            onClick={() => setManualSelectMode((v) => !v)}
            className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
              manualSelectMode
                ? "border-sky-600 bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200"
                : "border-slate-200 text-slate-600 dark:border-emerald-900/60 dark:text-emerald-200"
            }`}
          >
            <LocateFixed className="h-3.5 w-3.5" />
            {manualSelectMode ? "Click on map to set location" : "Manual Location Fallback"}
          </button>
        </div>

        {gpsDenied && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>{gpsDenied}</span>
            </div>
          </div>
        )}

        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs dark:bg-[#0b1412]">
          <div>
            <dt className="text-slate-500">Travelled</dt>
            <dd className="font-bold">{(travelledMeters / 1000).toFixed(2)} km</dd>
          </div>
          <div>
            <dt className="text-slate-500">Duration</dt>
            <dd className="font-bold">{Math.floor(elapsedSeconds / 60)}m {elapsedSeconds % 60}s</dd>
          </div>
          <div>
            <dt className="text-slate-500">Est. CO₂e</dt>
            <dd className="font-bold">{liveEmissions.totalCo2Kg.toFixed(3)} kg</dd>
          </div>
          <div>
            <dt className="text-slate-500">GPS Accuracy</dt>
            <dd className="font-bold">{accuracy ? `${Math.round(accuracy)} m` : "—"}</dd>
          </div>
        </dl>

        {locked && (
          <div>
            <div className="flex justify-between text-xs">
              <span>Route Progress</span>
              <span className="font-bold">{progressPct}%</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-emerald-950">
              <div className="h-full bg-emerald-600" style={{ width: `${progressPct}%` }} />
            </div>
            {isOffRoute && (
              <p className="mt-2 text-xs font-semibold text-red-600">
                Off locked route by ~{deviationMeters} m (no automatic rerouting).
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={saveTrackedJourney}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-emerald-700"
        >
          <Save className="h-3.5 w-3.5" />
          Save Journey to History
        </button>

        <p className="text-xs text-slate-500 dark:text-emerald-200/70">{statusMessage}</p>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-2.5 text-xs dark:border-emerald-900/60 dark:bg-[#111c19]">
          <span>
            Live Map · {incidents.length} nearby traffic incident(s)
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-2 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <InteractiveMap
            routes={routes}
            origin={origin ?? undefined}
            destination={destination ?? undefined}
            position={position}
            accuracyMeters={accuracy}
            incidents={incidents}
            heightClass="h-[540px]"
            onMapClick={
              manualSelectMode
                ? (coord) => {
                    setPosition(coord);
                    setAccuracy(15);
                    if (lastCoordRef.current) {
                      setTravelledMeters((m) => m + distanceMeters(lastCoordRef.current!, coord));
                    }
                    lastCoordRef.current = coord;
                    setTrail((prev) => [...prev, [coord.longitude, coord.latitude]]);
                    if (locked) {
                      const check = applyPosition(locked, coord, 15);
                      setIsOffRoute(check.isOffRoute);
                      setDeviationMeters(check.deviationMeters ?? null);
                    }
                    loadNearbyTraffic(coord.latitude, coord.longitude);
                    setStatusMessage(
                      `Manual position set (${coord.latitude.toFixed(5)}, ${coord.longitude.toFixed(5)}).`,
                    );
                  }
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
}
