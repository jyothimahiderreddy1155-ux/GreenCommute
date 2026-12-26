"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { MapPin, Navigation } from "lucide-react";
import type { MapPoiMarker, MapRouteLayer } from "@/components/InteractiveMap";
import { PlaceSearchInput } from "@/components/PlaceSearchInput";
import type { Place } from "@/lib/providers/nominatim";
import type { InfrastructureCategory, NearbyPlace } from "@/lib/providers/trafficAndPlaces";

const InteractiveMap = dynamic(
  () => import("@/components/InteractiveMap").then((m) => m.InteractiveMap),
  { ssr: false, loading: () => <div className="h-[460px] animate-pulse rounded-xl bg-slate-200 dark:bg-emerald-950" /> },
);

const CATEGORIES: Array<{ id: InfrastructureCategory; label: string }> = [
  { id: "ev_charging", label: "EV Charging" },
  { id: "metro_station", label: "Metro / Rail Stations" },
  { id: "transit_stop", label: "Bus / Transit Stops" },
  { id: "bicycle_parking", label: "Bicycle Parking" },
  { id: "bicycle_rental", label: "Bicycle Rental" },
  { id: "parking", label: "Parking Facilities" },
  { id: "petrol", label: "Petrol Stations" },
];

export default function NearbyStationsPage() {
  const [centerPlace, setCenterPlace] = useState<Place | null>({
    label: "Bengaluru Central",
    latitude: 12.9716,
    longitude: 77.5946,
    provider: "Coordinates",
  });
  const [category, setCategory] = useState<InfrastructureCategory>("ev_charging");
  const [radius, setRadius] = useState(5000);
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [provider, setProvider] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [navRoute, setNavRoute] = useState<MapRouteLayer[]>([]);

  async function searchNearby(cat = category) {
    if (!centerPlace) return;
    setCategory(cat);
    setLoading(true);
    setError(null);
    setNavRoute([]);
    try {
      const res = await fetch(
        `/api/places/nearby?lat=${centerPlace.latitude}&lon=${centerPlace.longitude}&category=${cat}&radius=${radius}`,
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Lookup failed.");
      setPlaces(json.places ?? []);
      setProvider(json.provider ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load nearby places.");
    } finally {
      setLoading(false);
    }
  }

  async function navigateToPlace(poi: { latitude: number; longitude: number; name: string }) {
    if (!centerPlace) return;
    const res = await fetch("/api/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        origin: { latitude: centerPlace.latitude, longitude: centerPlace.longitude },
        destination: { latitude: poi.latitude, longitude: poi.longitude },
        travelMode: "car",
      }),
    });
    const json = await res.json();
    if (res.ok && json.route) {
      setNavRoute([
        {
          id: `nav-${poi.name}`,
          label: poi.name,
          geometry: json.route.geometry,
          selected: true,
          color: "#059669",
        },
      ]);
    }
  }

  const markers: MapPoiMarker[] = places.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    address: p.address,
    latitude: p.latitude,
    longitude: p.longitude,
    distanceMeters: p.distanceMeters,
  }));

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="grid gap-4 md:grid-cols-[1fr_160px_auto] md:items-end">
          <PlaceSearchInput label="Search Center" value={centerPlace} onSelect={setCenterPlace} allowGps />
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
              Radius
            </label>
            <select
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            >
              <option value={2000}>2 km</option>
              <option value={5000}>5 km</option>
              <option value={10000}>10 km</option>
              <option value={15000}>15 km</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => searchNearby(category)}
            disabled={loading}
            className="rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {loading ? "Searching..." : "Find Nearby"}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => searchNearby(c.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                category === c.id
                  ? "bg-emerald-800 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-emerald-50 dark:bg-[#0b1412] dark:text-emerald-200"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-2 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <InteractiveMap
            center={centerPlace ? [centerPlace.latitude, centerPlace.longitude] : [12.9716, 77.5946]}
            origin={centerPlace ?? undefined}
            pois={markers}
            routes={navRoute}
            heightClass="h-[480px]"
            onSelectPoi={(poi) => navigateToPlace(poi)}
          />
        </div>

        <div className="max-h-[500px] overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold">Returned Locations ({places.length})</h3>
            {provider && <span className="text-[11px] text-slate-500">{provider}</span>}
          </div>

          {places.length === 0 ? (
            <p className="text-xs text-slate-500">
              Click a category or &ldquo;Find Nearby&rdquo; to query actual infrastructure from TomTom / OpenStreetMap. Zero stations are invented when none are returned.
            </p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {places.map((p) => (
                <li
                  key={p.id}
                  className="rounded-xl border border-slate-100 p-3 dark:border-emerald-950"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{p.name}</p>
                      <p className="mt-0.5 text-slate-500">{p.address}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                      <MapPin className="h-3 w-3" />
                      {(p.distanceMeters / 1000).toFixed(2)} km
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateToPlace(p)}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    <Navigation className="h-3 w-3" />
                    Show route on map
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
