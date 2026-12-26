"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Navigation, Sparkles } from "lucide-react";
import { useAssistant } from "@/components/AssistantContext";
import { PlaceSearchInput } from "@/components/PlaceSearchInput";
import type { Place } from "@/lib/providers/nominatim";
import type { ModeComparisonOption, RouteRecommendation } from "@/lib/domain/recommendations";
import type { TomTomRouteVariant } from "@/lib/providers/multimodal";

const InteractiveMap = dynamic(
  () => import("@/components/InteractiveMap").then((m) => m.InteractiveMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[420px] animate-pulse rounded-xl bg-slate-200 dark:bg-emerald-950" />
    ),
  },
);

type CompareApiResponse = {
  carAlternatives: TomTomRouteVariant[];
  selectedCarAltIndex?: number;
  options: ModeComparisonOption[];
  recommendations: RouteRecommendation[];
  referenceDistanceMeters?: number;
  filteredOutModes?: string[];
  providerSummary: string;
  transitFeedConfigured: boolean;
};

export default function PlanTripPage() {
  const [origin, setOrigin] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [passengers, setPassengers] = useState(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [data, setData] = useState<CompareApiResponse | null>(null);
  const [selectedMode, setSelectedMode] = useState<string>("car_ev");
  const [selectedCarAltIndex, setSelectedCarAltIndex] = useState(0);
  const { setPlanTripContext } = useAssistant();

  const runCompare = useCallback(
    async (altIdx: number) => {
      if (!origin || !destination) return;
      setLoading(true);
      setError(null);
      setStatusMsg(null);
      try {
        const res = await fetch("/api/routes/compare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            origin,
            destination,
            passengers,
            selectedCarAltIndex: altIdx,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Route calculation failed.");
        setData(json);
        const greenest = json.recommendations?.find(
          (r: RouteRecommendation) => r.category === "greenest",
        );
        if (
          greenest?.option?.mode &&
          !json.options?.some((o: ModeComparisonOption) => o.mode === selectedMode)
        ) {
          setSelectedMode(greenest.option.mode);
        } else if (
          json.options?.length > 0 &&
          !json.options?.some((o: ModeComparisonOption) => o.mode === selectedMode)
        ) {
          setSelectedMode(json.options[0].mode);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to calculate routes.");
      } finally {
        setLoading(false);
      }
    },
    [origin, destination, passengers, selectedMode],
  );

  // Automatically recalculate whenever source, destination, or passenger count changes
  useEffect(() => {
    if (!origin || !destination) {
      return;
    }
    const timer = setTimeout(() => {
      runCompare(selectedCarAltIndex);
    }, 50);
    return () => clearTimeout(timer);
  }, [origin, destination, passengers, selectedCarAltIndex, runCompare]);

  // Keep global EVS Assistant synced with current Plan a Trip state
  useEffect(() => {
    setPlanTripContext({
      originLabel: origin?.label,
      destinationLabel: destination?.label,
      distanceMeters: data?.referenceDistanceMeters,
      durationSeconds: data?.carAlternatives?.[selectedCarAltIndex]?.durationSeconds,
      selectedMode,
      passengers,
      filteredOutModes: data?.filteredOutModes,
      options: data?.options.map((o) => ({
        mode: o.mode,
        label: o.label,
        distanceMeters: o.distanceMeters,
        durationSeconds: o.durationSeconds,
        trafficLabel: o.trafficLabel,
        co2Kg: o.co2Kg,
        coGrams: o.coGrams,
        noxGrams: o.noxGrams,
        pm25Grams: o.pm25Grams,
        pm10Grams: o.pm10Grams,
        vocGrams: o.vocGrams,
        cost: o.cost,
        currency: o.currency,
        energyOrFuelUsed: o.energyOrFuelUsed,
        energyUnit: o.energyUnit,
      })),
    });
  }, [origin, destination, data, selectedCarAltIndex, selectedMode, passengers, setPlanTripContext]);

  function handleSelectOrigin(place: Place) {
    setSelectedCarAltIndex(0);
    setOrigin(place);
  }

  function handleSelectDestination(place: Place) {
    setSelectedCarAltIndex(0);
    setDestination(place);
  }

  function handleSelectAlternative(idx: number) {
    setSelectedCarAltIndex(idx);
  }

  async function saveTrip(option: ModeComparisonOption, status: "completed" | "active") {
    if (!origin || !destination || !option.available) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const isCarMode = [
        "car_petrol",
        "car_diesel",
        "car_cng",
        "car_ev",
        "car_hybrid",
      ].includes(option.mode);
      const carAlt = isCarMode && data?.carAlternatives[selectedCarAltIndex];
      const geometry = carAlt ? carAlt.geometry : option.geometry;
      const distanceMeters = carAlt ? carAlt.distanceMeters : option.distanceMeters;
      const durationSeconds = carAlt ? carAlt.durationSeconds : option.durationSeconds;

      const res = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originLabel: origin.label,
          originLat: origin.latitude,
          originLon: origin.longitude,
          destinationLabel: destination.label,
          destinationLat: destination.latitude,
          destinationLon: destination.longitude,
          mode: option.mode,
          provider: option.provider,
          distanceMeters,
          durationSeconds,
          passengers,
          status,
          trafficCondition: option.trafficLabel,
          trafficDelaySeconds: option.trafficDelaySeconds,
          geometry,
          isLocked: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to save trip.");
      setStatusMsg(
        status === "completed"
          ? `Trip saved to My Trips (${option.label}: ${(distanceMeters / 1000).toFixed(1)} km, ${json.emissions.totalCo2Kg.toFixed(2)} kg CO2e).`
          : `Route locked & started (${option.label}). Open Live Map to track GPS movement.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save trip.");
    } finally {
      setSaving(false);
    }
  }

  const activeOption =
    data?.options.find((o) => o.mode === selectedMode) ?? data?.options[0] ?? null;

  const mapRoutes = (() => {
    if (!data) return [];
    const isCarMode =
      activeOption &&
      ["car_petrol", "car_diesel", "car_cng", "car_ev", "car_hybrid"].includes(activeOption.mode);
    if (isCarMode && data.carAlternatives.length > 0) {
      return data.carAlternatives.map((alt, idx) => ({
        id: `car-alt-${idx}`,
        label: idx === 0 ? "Primary route" : `Alternative ${idx}`,
        geometry: alt.geometry,
        selected: idx === selectedCarAltIndex,
        color: idx === selectedCarAltIndex ? "#059669" : "#64748b",
      }));
    }
    if (activeOption && activeOption.geometry.length > 0) {
      return [
        {
          id: activeOption.mode,
          label: activeOption.label,
          geometry: activeOption.geometry,
          selected: true,
          color: "#059669",
        },
      ];
    }
    return [];
  })();

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <h2 className="text-base font-bold">Plan a Trip</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-emerald-200/60">
            Powered by Google Maps Routes &amp; Places with automatic background traffic-aware emission calculations.
          </p>

          <div className="mt-4 space-y-4">
            <PlaceSearchInput
              label="Source"
              value={origin}
              onSelect={handleSelectOrigin}
              allowGps
            />
            <PlaceSearchInput
              label="Destination"
              value={destination}
              onSelect={handleSelectDestination}
            />

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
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

            <button
              type="button"
              onClick={() => {
                if (!origin || !destination) {
                  setError("Select both a source and destination from real search results.");
                  return;
                }
                runCompare(selectedCarAltIndex);
              }}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-900 disabled:opacity-60"
            >
              <Navigation className="h-4 w-4" />
              {loading ? "Calculating Road Routes..." : "Refresh Route & Compare"}
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-100">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{statusMsg}</span>
            </div>
          )}

          {data && data.carAlternatives.length > 0 && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-emerald-900/50 dark:bg-[#0b1412]">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-emerald-300">
                Route Alternatives ({data.carAlternatives.length})
              </p>
              <div className="mt-2 space-y-1.5">
                {data.carAlternatives.map((alt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectAlternative(idx)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs ${
                      idx === selectedCarAltIndex
                        ? "bg-emerald-700 font-semibold text-white"
                        : "bg-white text-slate-700 hover:bg-emerald-50 dark:bg-[#111c19] dark:text-emerald-100"
                    }`}
                  >
                    <span>{idx === 0 ? "Recommended Route" : `Alternative ${idx}`}</span>
                    <span>
                      {(alt.distanceMeters / 1000).toFixed(1)} km ·{" "}
                      {Math.round(alt.durationSeconds / 60)} min
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <InteractiveMap
              routes={mapRoutes}
              origin={origin ?? undefined}
              destination={destination ?? undefined}
              heightClass="h-[420px]"
              onSelectRoute={(id) => {
                if (id.startsWith("car-alt-")) {
                  handleSelectAlternative(Number(id.replace("car-alt-", "")));
                }
              }}
            />
            {activeOption && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 text-xs dark:bg-[#0b1412]">
                <div>
                  <span className="font-bold text-emerald-800 dark:text-emerald-300">
                    Selected: {activeOption.label}
                  </span>{" "}
                  · {(activeOption.distanceMeters / 1000).toFixed(1)} km ·{" "}
                  {Math.round(activeOption.durationSeconds / 60)} min ·{" "}
                  {activeOption.co2Kg.toFixed(2)} kg CO₂e ({Math.round(activeOption.co2Kg * 1000)} g) ·{" "}
                  {activeOption.currency} {activeOption.cost.toFixed(2)}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveTrip(activeOption, "completed")}
                    className="rounded-lg bg-emerald-800 px-3 py-1.5 font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    Save to My Trips
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveTrip(activeOption, "active")}
                    className="rounded-lg border border-emerald-700 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                  >
                    Lock &amp; Start
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Smart Recommendations */}
      {data && data.recommendations.length > 0 && (
        <section>
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600 dark:text-emerald-300">
              Recommended Low-Emission &amp; Optimal Options
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.recommendations.map((rec) => (
              <button
                key={rec.category}
                type="button"
                onClick={() => setSelectedMode(rec.option.mode)}
                className={`rounded-2xl border p-4 text-left transition ${
                  selectedMode === rec.option.mode
                    ? "border-emerald-600 bg-emerald-50/70 shadow-sm dark:border-emerald-500 dark:bg-emerald-950/60"
                    : "border-slate-200 bg-white hover:border-emerald-400 dark:border-emerald-900/60 dark:bg-[#111c19]"
                }`}
              >
                <span className="inline-block rounded-full bg-emerald-800 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  {rec.title}
                </span>
                <p className="mt-2 text-base font-bold">{rec.option.label}</p>
                <p className="mt-1 text-xs text-slate-600 dark:text-emerald-100/75">
                  {rec.reason}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Distance-Filtered Multi-Pollutant Mode Comparison */}
      {data && (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600 dark:text-emerald-300">
              Available Transportation Options ({((data.referenceDistanceMeters ?? 0) / 1000).toFixed(1)} km · {data.providerSummary})
            </h2>
            {data.filteredOutModes && data.filteredOutModes.length > 0 && (
              <span className="text-xs text-slate-500">
                Filtered by distance threshold: {data.filteredOutModes.join(", ")} removed
              </span>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.options.map((opt) => (
              <div
                key={opt.mode}
                onClick={() => setSelectedMode(opt.mode)}
                className={`cursor-pointer rounded-2xl border p-4 transition ${
                  selectedMode === opt.mode
                    ? "border-emerald-600 bg-white ring-2 ring-emerald-500/30 dark:bg-[#111c19]"
                    : "border-slate-200 bg-white hover:border-emerald-400 dark:border-emerald-900/60 dark:bg-[#111c19]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold">{opt.label}</h3>
                    <p className="text-[11px] text-slate-500 dark:text-emerald-200/60">
                      {opt.provider}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      opt.isApproximate
                        ? "bg-sky-100 text-sky-900"
                        : "bg-emerald-100 text-emerald-900"
                    }`}
                  >
                    {opt.isApproximate ? "Estimated" : "Verified Route"}
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-500">Distance · Time</dt>
                    <dd className="font-semibold">
                      {(opt.distanceMeters / 1000).toFixed(1)} km ·{" "}
                      {Math.round(opt.durationSeconds / 60)} min
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Traffic Factor</dt>
                    <dd className="font-semibold">{opt.trafficLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">CO₂e · Fuel/Energy</dt>
                    <dd className="font-semibold">
                      {Math.round(opt.co2Kg * 1000)} g ({opt.co2Kg.toFixed(2)} kg)
                      {opt.energyUnit !== "n/a" ? ` · ${opt.energyOrFuelUsed} ${opt.energyUnit}` : ""}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Est. Cost</dt>
                    <dd className="font-semibold">
                      {opt.currency} {opt.cost.toFixed(2)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-2.5 grid grid-cols-6 gap-1 rounded-lg bg-slate-50 p-2 text-center text-[10px] dark:bg-[#0b1412]">
                  <div>
                    <span className="block text-slate-400">CO₂</span>
                    <strong>{Math.round(opt.co2Kg * 1000)}g</strong>
                  </div>
                  <div>
                    <span className="block text-slate-400">CO</span>
                    <strong>{opt.coGrams}g</strong>
                  </div>
                  <div>
                    <span className="block text-slate-400">NOx</span>
                    <strong>{opt.noxGrams}g</strong>
                  </div>
                  <div>
                    <span className="block text-slate-400">PM2.5</span>
                    <strong>{opt.pm25Grams}g</strong>
                  </div>
                  <div>
                    <span className="block text-slate-400">PM10</span>
                    <strong>{opt.pm10Grams}g</strong>
                  </div>
                  <div>
                    <span className="block text-slate-400">VOCs</span>
                    <strong>{opt.vocGrams}g</strong>
                  </div>
                </div>

                <p className="mt-2 text-[10px] text-slate-500 dark:text-emerald-200/70">
                  Direct tailpipe CO₂: {Math.round(opt.directCo2Kg * 1000)} g · Indirect electricity CO₂:{" "}
                  {Math.round(opt.indirectCo2Kg * 1000)} g
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-emerald-200/65">
                  {opt.availabilityNote}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
