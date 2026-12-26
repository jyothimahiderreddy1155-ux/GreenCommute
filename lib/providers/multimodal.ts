import { config } from "@/lib/config";
import type { Coordinate } from "@/lib/domain/journey";
import {
  calculateEmissions,
  classifyTrafficCondition,
  TRAFFIC_LABELS,
} from "@/lib/domain/emissions";
import { calculateTravelCost, type CostConfig } from "@/lib/domain/costs";
import {
  filterModesByDistance,
  MODE_META,
  TRANSPORT_MODES,
  type TransportMode,
} from "@/lib/domain/modes";
import type { ModeComparisonOption } from "@/lib/domain/recommendations";
import { findTransitJourneys } from "@/lib/gtfs/search";
import { fetchGoogleRoutes } from "@/lib/providers/googleMaps";
import { routeCar as osrmRouteCar } from "@/lib/providers/osrm";

export type TomTomRouteVariant = {
  distanceMeters: number;
  durationSeconds: number;
  noTrafficDurationSeconds: number;
  trafficDelaySeconds: number;
  geometry: Array<[number, number]>;
  provider: string;
  retrievedAt: string;
};

type TomTomRoutingMode = "car" | "motorcycle" | "bicycle" | "pedestrian" | "bus";

const routeCache = new Map<string, { expiresAt: number; data: TomTomRouteVariant[] }>();

export async function fetchTomTomRoute(
  from: Coordinate,
  to: Coordinate,
  travelMode: TomTomRoutingMode,
  maxAlternatives = 0,
): Promise<TomTomRouteVariant[]> {
  if (!config.tomtomApiKey) {
    throw new Error("TOMTOM_API_KEY is not configured.");
  }

  const cacheKey = `${travelMode}:${maxAlternatives}:${from.latitude.toFixed(4)},${from.longitude.toFixed(4)}->${to.latitude.toFixed(4)},${to.longitude.toFixed(4)}`;
  const cached = routeCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const url = new URL(
    `https://api.tomtom.com/routing/1/calculateRoute/${from.latitude},${from.longitude}:${to.latitude},${to.longitude}/json`,
  );
  url.searchParams.set("travelMode", travelMode);
  url.searchParams.set("traffic", "true");
  url.searchParams.set("routeRepresentation", "polyline");
  if (maxAlternatives > 0) {
    url.searchParams.set("maxAlternatives", String(maxAlternatives));
  }
  url.searchParams.set("key", config.tomtomApiKey);

  const response = await fetch(url, { signal: AbortSignal.timeout(12_000), cache: "no-store" });
  if (!response.ok) {
    throw new Error(`TomTom Routing returned ${response.status} for ${travelMode}.`);
  }

  const payload = (await response.json()) as {
    routes?: Array<{
      summary: {
        lengthInMeters: number;
        travelTimeInSeconds: number;
        noTrafficTravelTimeInSeconds?: number;
        trafficDelayInSeconds?: number;
      };
      legs?: Array<{ points?: Array<{ latitude: number; longitude: number }> }>;
    }>;
  };

  if (!payload.routes || payload.routes.length === 0) {
    throw new Error(`TomTom Routing returned no routes for ${travelMode}.`);
  }

  const retrievedAt = new Date().toISOString();
  const variants: TomTomRouteVariant[] = payload.routes.map((r) => {
    const geometry: Array<[number, number]> = [];
    for (const leg of r.legs ?? []) {
      for (const pt of leg.points ?? []) {
        geometry.push([pt.longitude, pt.latitude]);
      }
    }
    return {
      distanceMeters: r.summary.lengthInMeters,
      durationSeconds: r.summary.travelTimeInSeconds,
      noTrafficDurationSeconds:
        r.summary.noTrafficTravelTimeInSeconds ?? r.summary.travelTimeInSeconds,
      trafficDelaySeconds: r.summary.trafficDelayInSeconds ?? 0,
      geometry,
      provider: `TomTom Routing (${travelMode}${r.summary.trafficDelayInSeconds ? " + traffic" : ""})`,
      retrievedAt,
    };
  });

  if (routeCache.size > 150) {
    const first = routeCache.keys().next().value;
    if (first) routeCache.delete(first);
  }
  routeCache.set(cacheKey, { expiresAt: Date.now() + 60_000, data: variants });
  return variants;
}

export type MultiModalComparisonResult = {
  carAlternatives: TomTomRouteVariant[];
  selectedCarAltIndex: number;
  options: ModeComparisonOption[];
  referenceDistanceMeters: number;
  filteredOutModes: TransportMode[];
  providerSummary: string;
  transitFeedConfigured: boolean;
};

export async function compareMultiModalRoutes(params: {
  origin: Coordinate;
  destination: Coordinate;
  passengers?: number;
  selectedCarAltIndex?: number;
  gridEmissionFactorKgPerKwh?: number;
  costConfig?: CostConfig;
}): Promise<MultiModalComparisonResult> {
  const {
    origin,
    destination,
    passengers = 1,
    selectedCarAltIndex = 0,
    gridEmissionFactorKgPerKwh,
    costConfig,
  } = params;
  const hasGoogle = Boolean(config.googleMapsApiKey);
  const hasTomTom = Boolean(config.tomtomApiKey);

  let carRoutes: TomTomRouteVariant[] = [];
  let motorcycleRoute: TomTomRouteVariant | null = null;
  let bicycleRoute: TomTomRouteVariant | null = null;
  let walkingRoute: TomTomRouteVariant | null = null;
  let busRoute: TomTomRouteVariant | null = null;

  if (hasGoogle) {
    const results = await Promise.allSettled([
      fetchGoogleRoutes(origin, destination, "DRIVE", true),
      fetchGoogleRoutes(origin, destination, "TWO_WHEELER", false),
      fetchGoogleRoutes(origin, destination, "BICYCLE", false),
      fetchGoogleRoutes(origin, destination, "WALK", false),
      fetchGoogleRoutes(origin, destination, "TRANSIT", false),
    ]);
    if (results[0].status === "fulfilled") carRoutes = results[0].value;
    if (results[1].status === "fulfilled") motorcycleRoute = results[1].value[0] ?? null;
    if (results[2].status === "fulfilled") bicycleRoute = results[2].value[0] ?? null;
    if (results[3].status === "fulfilled") walkingRoute = results[3].value[0] ?? null;
    if (results[4].status === "fulfilled") busRoute = results[4].value[0] ?? null;
  }

  if (carRoutes.length === 0 && hasTomTom) {
    const results = await Promise.allSettled([
      fetchTomTomRoute(origin, destination, "car", 2),
      fetchTomTomRoute(origin, destination, "motorcycle", 0),
      fetchTomTomRoute(origin, destination, "bicycle", 0),
      fetchTomTomRoute(origin, destination, "pedestrian", 0),
      fetchTomTomRoute(origin, destination, "bus", 0),
    ]);

    if (results[0].status === "fulfilled") carRoutes = results[0].value;
    if (results[1].status === "fulfilled") motorcycleRoute = results[1].value[0] ?? null;
    if (results[2].status === "fulfilled") bicycleRoute = results[2].value[0] ?? null;
    if (results[3].status === "fulfilled") walkingRoute = results[3].value[0] ?? null;
    if (results[4].status === "fulfilled") busRoute = results[4].value[0] ?? null;
  } else if (hasTomTom && (!bicycleRoute || !walkingRoute)) {
    const extra = await Promise.allSettled([
      !bicycleRoute ? fetchTomTomRoute(origin, destination, "bicycle", 0) : Promise.resolve(null),
      !walkingRoute ? fetchTomTomRoute(origin, destination, "pedestrian", 0) : Promise.resolve(null),
    ]);
    if (!bicycleRoute && extra[0].status === "fulfilled" && extra[0].value) {
      bicycleRoute = extra[0].value[0] ?? null;
    }
    if (!walkingRoute && extra[1].status === "fulfilled" && extra[1].value) {
      walkingRoute = extra[1].value[0] ?? null;
    }
  }

  if (carRoutes.length === 0) {
    const fallback = await osrmRouteCar(origin, destination);
    carRoutes = [
      {
        distanceMeters: fallback.distanceMeters,
        durationSeconds: fallback.durationSeconds,
        noTrafficDurationSeconds: fallback.durationSeconds,
        trafficDelaySeconds: 0,
        geometry: fallback.geometry,
        provider: fallback.provider,
        retrievedAt: fallback.retrievedAt,
      },
    ];
  }

  const transitJourneys = await findTransitJourneys(origin, destination).catch(() => []);
  const gtfsBus = transitJourneys.find((j) => j.mode === "bus");
  const gtfsMetro = transitJourneys.find((j) => j.mode === "metro");

  const safeAltIdx =
    selectedCarAltIndex >= 0 && selectedCarAltIndex < carRoutes.length ? selectedCarAltIndex : 0;
  const primaryCar = carRoutes[safeAltIdx];
  const referenceDistanceMeters = primaryCar.distanceMeters;
  const allowedModes = filterModesByDistance(referenceDistanceMeters, TRANSPORT_MODES);
  const filteredOutModes = TRANSPORT_MODES.filter((m) => !allowedModes.includes(m));
  const currency = costConfig?.currency ?? "INR";

  const buildOption = (
    mode: TransportMode,
    route: TomTomRouteVariant | null,
    opts: { available: boolean; isApproximate: boolean; availabilityNote: string },
  ): ModeComparisonOption => {
    if (!opts.available || !route) {
      return {
        mode,
        label: MODE_META[mode].label,
        available: false,
        isApproximate: true,
        availabilityNote: opts.availabilityNote,
        provider: "Unavailable (GTFS transit feed required)",
        distanceMeters: 0,
        durationSeconds: 0,
        noTrafficDurationSeconds: 0,
        trafficDelaySeconds: 0,
        trafficCondition: "free_flow",
        trafficLabel: TRAFFIC_LABELS.free_flow,
        co2Kg: 0,
        directCo2Kg: 0,
        indirectCo2Kg: 0,
        co2PerKmKg: 0,
        coGrams: 0,
        noxGrams: 0,
        pm25Grams: 0,
        pm10Grams: 0,
        vocGrams: 0,
        cost: 0,
        costPerKm: 0,
        currency,
        energyOrFuelUsed: 0,
        energyUnit: "n/a",
        calculationExplanation: opts.availabilityNote,
        geometry: [],
      };
    }

    const trafficCondition = classifyTrafficCondition(
      route.durationSeconds,
      route.noTrafficDurationSeconds,
    );

    const emissions = calculateEmissions({
      distanceMeters: route.distanceMeters,
      mode,
      passengers,
      gridEmissionFactorKgPerKwh,
      trafficCondition,
      durationSeconds: route.durationSeconds,
      noTrafficDurationSeconds: route.noTrafficDurationSeconds,
    });
    const cost = calculateTravelCost(route.distanceMeters, mode, passengers, costConfig);

    return {
      mode,
      label: MODE_META[mode].label,
      available: true,
      isApproximate: opts.isApproximate,
      availabilityNote: opts.availabilityNote,
      provider: route.provider,
      distanceMeters: route.distanceMeters,
      durationSeconds: route.durationSeconds,
      noTrafficDurationSeconds: route.noTrafficDurationSeconds,
      trafficDelaySeconds: route.trafficDelaySeconds,
      trafficCondition: emissions.trafficCondition,
      trafficLabel: TRAFFIC_LABELS[emissions.trafficCondition],
      co2Kg: Number(emissions.totalCo2Kg.toFixed(3)),
      directCo2Kg: Number(emissions.directTailpipe.co2Kg.toFixed(3)),
      indirectCo2Kg: Number(emissions.indirectElectricity.co2Kg.toFixed(3)),
      co2PerKmKg: Number(emissions.co2PerKmKg.toFixed(4)),
      coGrams: Number(emissions.totalPollutants.coGrams.toFixed(2)),
      noxGrams: Number(emissions.totalPollutants.noxGrams.toFixed(2)),
      pm25Grams: Number(emissions.totalPollutants.pm25Grams.toFixed(3)),
      pm10Grams: Number(emissions.totalPollutants.pm10Grams.toFixed(3)),
      vocGrams: Number(emissions.totalPollutants.vocGrams.toFixed(2)),
      cost: Number(cost.totalCost.toFixed(2)),
      costPerKm: Number(cost.costPerKm.toFixed(2)),
      currency: cost.currency,
      energyOrFuelUsed: Number(emissions.energyOrFuelConsumed.toFixed(2)),
      energyUnit: emissions.energyUnit,
      calculationExplanation: emissions.calculationExplanation,
      geometry: route.geometry,
    };
  };

  const options: ModeComparisonOption[] = allowedModes.map((mode) => {
    switch (mode) {
      case "car_petrol":
      case "car_diesel":
      case "car_cng":
      case "car_ev":
      case "car_hybrid":
        return buildOption(mode, primaryCar, {
          available: true,
          isApproximate: false,
          availabilityNote: `Real ${primaryCar.provider} road geometry and traffic-aware duration.`,
        });
      case "motorcycle":
        return buildOption(mode, motorcycleRoute ?? primaryCar, {
          available: true,
          isApproximate: !motorcycleRoute,
          availabilityNote: motorcycleRoute
            ? `Real ${motorcycleRoute.provider} two-wheeler routing.`
            : "Using car road geometry (dedicated motorcycle route unavailable).",
        });
      case "bicycle": {
        const bikeRoute =
          bicycleRoute ??
          (walkingRoute ?? primaryCar
            ? {
                ...(walkingRoute ?? primaryCar),
                durationSeconds: Math.round((walkingRoute ?? primaryCar).distanceMeters / (15_000 / 3600)),
                noTrafficDurationSeconds: Math.round((walkingRoute ?? primaryCar).distanceMeters / (15_000 / 3600)),
                trafficDelaySeconds: 0,
                provider: `${(walkingRoute ?? primaryCar).provider} (Bicycle speed estimate)`,
              }
            : null);
        return buildOption(mode, bikeRoute, {
          available: Boolean(bikeRoute),
          isApproximate: !bicycleRoute,
          availabilityNote: bicycleRoute
            ? `Real ${bicycleRoute.provider} bicycle routing.`
            : "Road distance with 15 km/h urban cycling estimate (dedicated cycle routing unavailable here).",
        });
      }
      case "e_scooter": {
        const ref = bicycleRoute ?? primaryCar;
        const adjusted = ref
          ? {
              ...ref,
              durationSeconds: Math.round(ref.distanceMeters / (22_000 / 3600)),
              noTrafficDurationSeconds: Math.round(ref.distanceMeters / (22_000 / 3600)),
              provider: bicycleRoute
                ? `${bicycleRoute.provider} (E-Scooter speed profile)`
                : `${ref.provider} (E-Scooter approximation)`,
            }
          : null;
        return buildOption(mode, adjusted, {
          available: Boolean(adjusted),
          isApproximate: true,
          availabilityNote:
            "Uses bicycle/light-mobility distance with 22 km/h e-scooter travel time & battery estimate.",
        });
      }
      case "walking": {
        const walkRoute =
          walkingRoute ??
          (primaryCar
            ? {
                ...primaryCar,
                durationSeconds: Math.round(primaryCar.distanceMeters / (4_800 / 3600)),
                noTrafficDurationSeconds: Math.round(primaryCar.distanceMeters / (4_800 / 3600)),
                trafficDelaySeconds: 0,
                provider: `${primaryCar.provider} (Walking speed estimate)`,
              }
            : null);
        return buildOption(mode, walkRoute, {
          available: Boolean(walkRoute),
          isApproximate: !walkingRoute,
          availabilityNote: walkingRoute
            ? `Real ${walkingRoute.provider} pedestrian routing.`
            : "Road distance with 4.8 km/h walking speed estimate.",
        });
      }
      case "bus": {
        if (gtfsBus) {
          const busOpt = buildOption(
            mode,
            {
              distanceMeters: gtfsBus.distanceMeters,
              durationSeconds: gtfsBus.durationSeconds,
              noTrafficDurationSeconds: gtfsBus.durationSeconds,
              trafficDelaySeconds: gtfsBus.realtimeDelaySeconds ?? 0,
              geometry: gtfsBus.geometry,
              provider: `${gtfsBus.providerName} (Route ${gtfsBus.routeShortName ?? gtfsBus.routeId})`,
              retrievedAt: new Date().toISOString(),
            },
            {
              available: true,
              isApproximate: false,
              availabilityNote: `${gtfsBus.attribution}. ${gtfsBus.originStop.stopName} → ${gtfsBus.destinationStop.stopName} (${gtfsBus.departureTime}–${gtfsBus.arrivalTime}). ${gtfsBus.fareNote}`,
            },
          );
          if (gtfsBus.fareAmount !== null) {
            busOpt.cost = Number((gtfsBus.fareAmount * passengers).toFixed(2));
            busOpt.costPerKm =
              busOpt.distanceMeters > 0
                ? Number((busOpt.cost / (busOpt.distanceMeters / 1000)).toFixed(2))
                : 0;
          }
          return busOpt;
        }
        return buildOption(mode, busRoute, {
          available: Boolean(busRoute),
          isApproximate: true,
          availabilityNote: busRoute
            ? "Road alignment via routing provider (no direct single-bus GTFS trip matched nearby stops)."
            : "Bus road routing unavailable.",
        });
      }
      case "metro": {
        if (gtfsMetro) {
          const metroOpt = buildOption(
            mode,
            {
              distanceMeters: gtfsMetro.distanceMeters,
              durationSeconds: gtfsMetro.durationSeconds,
              noTrafficDurationSeconds: gtfsMetro.durationSeconds,
              trafficDelaySeconds: 0,
              geometry: gtfsMetro.geometry,
              provider: `${gtfsMetro.providerName} (${gtfsMetro.routeShortName ?? gtfsMetro.routeId})`,
              retrievedAt: new Date().toISOString(),
            },
            {
              available: true,
              isApproximate: false,
              availabilityNote: `${gtfsMetro.attribution}. ${gtfsMetro.originStop.stopName} → ${gtfsMetro.destinationStop.stopName} (${gtfsMetro.departureTime}–${gtfsMetro.arrivalTime}, Static GTFS). ${gtfsMetro.fareNote}`,
            },
          );
          if (gtfsMetro.fareAmount !== null) {
            metroOpt.cost = Number((gtfsMetro.fareAmount * passengers).toFixed(2));
            metroOpt.costPerKm =
              metroOpt.distanceMeters > 0
                ? Number((metroOpt.cost / (metroOpt.distanceMeters / 1000)).toFixed(2))
                : 0;
          }
          return metroOpt;
        }
        return buildOption(mode, null, {
          available: false,
          isApproximate: true,
          availabilityNote:
            "No direct Namma Metro GTFS trip matched within 2.5 km of both origin and destination.",
        });
      }
      case "train":
        return buildOption(mode, null, {
          available: Boolean(config.transitFeedUrl),
          isApproximate: true,
          availabilityNote: config.transitFeedUrl
            ? "Configured GTFS feed active."
            : "Unavailable: Official GTFS rail feed (TRANSIT_FEED_URL) required. GreenCommute never invents rail routes or schedules.",
        });
    }
  });

  const availableOptions = options.filter((o) => o.available);

  return {
    carAlternatives: carRoutes,
    selectedCarAltIndex: safeAltIdx,
    options: availableOptions,
    referenceDistanceMeters,
    filteredOutModes,
    providerSummary:
      hasGoogle && carRoutes[0]?.provider.startsWith("Google")
        ? "Google Routes API (TRAFFIC_AWARE multi-modal)"
        : hasTomTom
          ? "TomTom Routing API v1 (traffic-aware multi-modal)"
          : "OSRM public car routing",
    transitFeedConfigured: Boolean(config.transitFeedUrl) || transitJourneys.length > 0,
  };
}
