"use client";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { applyPosition, lockRoute, type Coordinate, type LockedRoute, type TrackingState } from "@/lib/domain/journey";
import type { Place } from "@/lib/providers/nominatim";
import type { RoadRoute } from "@/lib/providers/osrm";
import { estimatePetrolCarEmissions } from "@/lib/domain/emissions";

const RouteMap = dynamic(() => import("./RouteMap").then((mod) => mod.RouteMap), { ssr: false, loading: () => <div className="h-80 animate-pulse rounded-2xl bg-slate-200" /> });
type Status = { integrations: Record<string, { configured: boolean; provider: string | null; note: string }> };
const fieldClass = "w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-slate-900 shadow-sm";

function formatDuration(seconds: number) { return `${Math.round(seconds / 60)} min`; }
function formatDistance(meters: number) { return `${(meters / 1000).toFixed(1)} km`; }

export function JourneyPlanner() {
  const [originText, setOriginText] = useState(""); const [destinationText, setDestinationText] = useState("");
  const [originChoices, setOriginChoices] = useState<Place[]>([]); const [destinationChoices, setDestinationChoices] = useState<Place[]>([]);
  const [origin, setOrigin] = useState<Place | null>(null); const [destination, setDestination] = useState<Place | null>(null);
  const [route, setRoute] = useState<RoadRoute | null>(null); const [locked, setLocked] = useState<LockedRoute | null>(null);
  const [tracking, setTracking] = useState<TrackingState>({ position: null, accuracyMeters: null, lastUpdatedAt: null, isOffRoute: false });
  const [watchId, setWatchId] = useState<number | null>(null); const [message, setMessage] = useState("Search real places to begin.");
  const [status, setStatus] = useState<Status | null>(null);
  const [departureAt, setDepartureAt] = useState("");
  const routeCoordinates = useMemo(() => locked ?? (route ? { ...route, id: "preview", confirmedAt: route.retrievedAt, mode: "car" as const } : null), [locked, route]);

  async function search(text: string, target: "origin" | "destination") {
    if (text.trim().length < 3) return;
    setMessage("Searching OpenStreetMap…");
    const response = await fetch(`/api/geocode?q=${encodeURIComponent(text)}`); const data = await response.json();
    if (!response.ok) { setMessage(data.error ?? "Place search is unavailable."); return; }
    target === "origin" ? setOriginChoices(data.results) : setDestinationChoices(data.results); setMessage(`${data.results.length} result(s) from ${data.provider}.`);
  }
  async function compare() {
    if (!origin || !destination) { setMessage("Choose both an origin and a destination from real search results."); return; }
    setMessage("Requesting a road route…");
    const response = await fetch("/api/route", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origin, destination }) }); const data = await response.json();
    if (!response.ok) { setMessage(data.error ?? "Routing is unavailable."); return; }
    setRoute(data.route); setLocked(null); setTracking({ position: null, accuracyMeters: null, lastUpdatedAt: null, isOffRoute: false }); setMessage(`Road route retrieved from ${data.route.provider}.`);
  }
  function confirm() {
    if (!route) return; setLocked(lockRoute({ geometry: route.geometry, distanceMeters: route.distanceMeters, durationSeconds: route.durationSeconds, mode: "car", provider: route.provider })); setMessage("Route locked for this browser session. Persistence requires DATABASE_URL.");
  }
  function startTracking() {
    if (!locked) { setMessage("Confirm the route before starting a journey."); return; }
    if (!navigator.geolocation) { setMessage("This browser does not provide geolocation."); return; }
    const id = navigator.geolocation.watchPosition((position) => setTracking(applyPosition(locked, { latitude: position.coords.latitude, longitude: position.coords.longitude }, position.coords.accuracy)), (error) => setMessage(`Location unavailable: ${error.message}`), { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 });
    setWatchId(id); setMessage("Location tracking is active and updates only your position against the locked route.");
  }
  function stopTracking() { if (watchId !== null) navigator.geolocation.clearWatch(watchId); setWatchId(null); setMessage("Location tracking stopped."); }
  async function inspectIntegrations() { const response = await fetch("/api/status"); setStatus(await response.json()); }
  async function analyseHistoricalTraffic() {
    if (!origin || !destination || !route) { setMessage("Choose locations and retrieve a road route before analysing a planned departure."); return; }
    if (!departureAt) { setMessage("Select a planned departure date and time first."); return; }
    const points = route.geometry;
    const step = Math.max(1, Math.ceil(points.length / 20));
    const via = points.filter((_, index) => index > 0 && index < points.length - 1 && index % step === 0).map(([longitude, latitude]) => ({ latitude, longitude }));
    setMessage("Submitting a historical Traffic Stats analysis job…");
    const response = await fetch("/api/traffic/historical", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origin, destination, via, departureAt: new Date(departureAt).toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
    const data = await response.json();
    if (!response.ok) { setMessage(data.error ?? "Historical analysis is unavailable."); return; }
    setMessage(`Historical analysis job ${data.jobId} was created. It may take minutes; this app does not invent an estimate while it processes.`);
  }
  function choose(place: Place, target: "origin" | "destination") { if (target === "origin") { setOrigin(place); setOriginText(place.label); setOriginChoices([]); } else { setDestination(place); setDestinationText(place.label); setDestinationChoices([]); } }
  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
    <header className="mb-8"><p className="mb-2 text-sm font-semibold tracking-widest text-teal-700">GREENER JOURNEY PLANNING</p><h1 className="text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">GreenCommute</h1><p className="mt-3 max-w-2xl text-lg text-slate-700">Compare verified travel data without invented routes, fares, traffic, or live positions.</p></header>
    <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]"><section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-7"><h2 className="text-xl font-bold">Plan a journey</h2><p className="mt-1 text-sm text-slate-600">Search origin → destination → compare → confirm → start journey.</p><div className="mt-5 space-y-4"><label className="block text-sm font-semibold">Origin<input className={fieldClass} value={originText} onChange={(e) => setOriginText(e.target.value)} onBlur={() => search(originText, "origin")} placeholder="Search a place or address" /></label>{originChoices.length > 0 && <Choices choices={originChoices} onChoose={(place) => choose(place, "origin")} />}<label className="block text-sm font-semibold">Destination<input className={fieldClass} value={destinationText} onChange={(e) => setDestinationText(e.target.value)} onBlur={() => search(destinationText, "destination")} placeholder="Search a place or address" /></label>{destinationChoices.length > 0 && <Choices choices={destinationChoices} onChoose={(place) => choose(place, "destination")} />}<button onClick={compare} className="w-full rounded-xl bg-teal-700 px-4 py-3 font-bold text-white hover:bg-teal-800">Compare available routes</button></div>
      <p className="mt-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-950" role="status">{message}</p>
      {route && <div className="mt-5 rounded-xl border border-slate-200 p-4"><p className="font-bold">Available: car road route</p><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-slate-500">Distance</dt><dd className="font-semibold">{formatDistance(route.distanceMeters)}</dd></div><div><dt className="text-slate-500">Base duration</dt><dd className="font-semibold">{formatDuration(route.durationSeconds)}</dd></div><div><dt className="text-slate-500">Source</dt><dd className="font-semibold">{route.provider}</dd></div><div><dt className="text-slate-500">Traffic</dt><dd className="font-semibold">Not included</dd></div><div><dt className="text-slate-500">Car CO₂e</dt><dd className="font-semibold">{estimatePetrolCarEmissions(route.distanceMeters).kilograms.toFixed(2)} kg</dd></div><div><dt className="text-slate-500">Cost</dt><dd className="font-semibold">Unavailable</dd></div></dl><p className="mt-3 text-xs text-slate-600">CO₂e uses the documented 162 gCO₂e/passenger-km petrol-car baseline. It is an average operational estimate, not a direct measurement. OSRM routing does not provide current or predicted traffic. Verified fare and transit inputs are not configured.</p><label className="mt-4 block text-sm font-semibold">Planned departure<input className={fieldClass} type="datetime-local" value={departureAt} onChange={(event) => setDepartureAt(event.target.value)} /></label><button onClick={analyseHistoricalTraffic} className="mt-3 w-full rounded-xl border-2 border-amber-600 px-4 py-2 font-bold text-amber-900 hover:bg-amber-50">Analyse historical traffic</button>{!locked ? <button onClick={confirm} className="mt-4 w-full rounded-xl border-2 border-teal-700 px-4 py-2 font-bold text-teal-800 hover:bg-teal-50">Confirm and lock route</button> : <JourneyControls active={watchId !== null} onStart={startTracking} onStop={stopTracking} />}</div>}
      <button onClick={inspectIntegrations} className="mt-5 text-sm font-semibold text-teal-800 underline">Check configured data integrations</button>{status && <IntegrationStatus status={status} />}</section>
      <section className="min-h-96 rounded-2xl bg-slate-200 p-1 shadow-sm">{routeCoordinates ? <RouteMap route={routeCoordinates} position={tracking.position} /> : <div className="flex h-96 items-center justify-center rounded-2xl bg-slate-100 p-8 text-center text-slate-600">The map appears after a real route has been returned. No decorative or fabricated markers are shown.</div>}{locked && <div className="m-3 rounded-xl bg-white p-3 text-sm shadow"><strong>Locked route:</strong> {locked.id.slice(0, 8)} · confirmed {new Date(locked.confirmedAt).toLocaleTimeString()}<br />{tracking.lastUpdatedAt ? <>Last GPS: {new Date(tracking.lastUpdatedAt).toLocaleTimeString()} · accuracy {Math.round(tracking.accuracyMeters ?? 0)}m {tracking.isOffRoute ? <span className="font-bold text-red-700">· Off route — no rerouting occurs.</span> : ""}</> : "GPS not started."}</div>}</section></div>
    <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><h2 className="font-bold">Data transparency</h2><p className="mt-1">Only OpenStreetMap Nominatim search and OSRM car routing are active by default. No public traffic, fare, GTFS, vehicle-cost, or historical-traffic data is assumed. OpenStreetMap attribution is shown on the map; public service terms apply.</p></section>
  </main>;
}
function Choices({ choices, onChoose }: { choices: Place[]; onChoose: (place: Place) => void }) { return <ul className="-mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">{choices.map((place) => <li key={`${place.latitude}:${place.longitude}`}><button className="w-full border-b border-slate-100 p-3 text-left hover:bg-teal-50" onClick={() => onChoose(place)}>{place.label}</button></li>)}</ul>; }
function JourneyControls({ active, onStart, onStop }: { active: boolean; onStart: () => void; onStop: () => void }) { return <div className="mt-4 grid grid-cols-2 gap-3"><button disabled={active} onClick={onStart} className="rounded-xl bg-teal-700 px-3 py-2 font-bold text-white disabled:bg-slate-400">Start journey</button><button disabled={!active} onClick={onStop} className="rounded-xl border-2 border-slate-500 px-3 py-2 font-bold text-slate-700 disabled:border-slate-300 disabled:text-slate-400">Stop tracking</button></div>; }
function IntegrationStatus({ status }: { status: Status }) { return <ul className="mt-3 space-y-2 text-sm">{Object.entries(status.integrations).map(([name, integration]) => <li key={name} className="rounded-lg bg-slate-100 p-3"><strong className="capitalize">{name.replace(/([A-Z])/g, " $1")}:</strong> {integration.configured ? integration.provider : "Not configured"}<br /><span className="text-slate-600">{integration.note}</span></li>)}</ul>; }
