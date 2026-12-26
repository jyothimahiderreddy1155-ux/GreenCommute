import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import { getGtfsProviderConfigs } from "@/lib/config";

export type LiveBusVehicle = {
  id: string;
  label: string;
  licensePlate: string | null;
  latitude: number;
  longitude: number;
  bearing: number | null;
  speed: number | null;
  tripId: string | null;
  routeId: string | null;
  timestamp: string | null;
};

export type LiveTripUpdate = {
  tripId: string;
  routeId: string | null;
  startDate: string | null;
  stopTimeUpdates: Array<{
    stopSequence: number | null;
    stopId: string | null;
    arrivalDelaySeconds: number | null;
    arrivalTimeIso: string | null;
    departureDelaySeconds: number | null;
    departureTimeIso: string | null;
  }>;
};

type RtCacheEntry<T> = { expiresAt: number; data: T };
const rtCache = new Map<string, RtCacheEntry<unknown>>();
const RT_TTL_MS = 15_000;

function toIsoFromUnix(val: number | LongLike | null | undefined): string | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === "number" ? val : Number(val.toString());
  if (!Number.isFinite(num) || num <= 0) return null;
  return new Date(num * 1000).toISOString();
}

type LongLike = { toString(): string };

export async function fetchRealtimeVehiclePositions(providerId: string): Promise<{
  supported: boolean;
  providerId: string;
  feedTimestamp: string | null;
  vehicles: LiveBusVehicle[];
  error?: string;
}> {
  const cfg = getGtfsProviderConfigs().find((p) => p.id === providerId);
  if (!cfg || !cfg.rtVehiclesUrl) {
    return {
      supported: false,
      providerId,
      feedTimestamp: null,
      vehicles: [],
      error: `${cfg?.name ?? providerId} does not publish GTFS-Realtime vehicle positions (static schedule only).`,
    };
  }

  const cacheKey = `vehicles:${providerId}`;
  const hit = rtCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAt) {
    return hit.data as {
      supported: boolean;
      providerId: string;
      feedTimestamp: string | null;
      vehicles: LiveBusVehicle[];
    };
  }

  try {
    const res = await fetch(cfg.rtVehiclesUrl, {
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`GTFS-RT VehiclePositions returned HTTP ${res.status}.`);
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    const feed = GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(buf);
    const feedTimestamp = toIsoFromUnix(feed.header?.timestamp);

    const vehicles: LiveBusVehicle[] = [];
    for (const entity of feed.entity) {
      const v = entity.vehicle;
      if (!v?.position) continue;
      const lat = v.position.latitude;
      const lon = v.position.longitude;
      if (typeof lat !== "number" || typeof lon !== "number") continue;

      vehicles.push({
        id: v.vehicle?.id || entity.id,
        label: v.vehicle?.label || v.vehicle?.id || entity.id,
        licensePlate: v.vehicle?.licensePlate || null,
        latitude: lat,
        longitude: lon,
        bearing: typeof v.position.bearing === "number" ? v.position.bearing : null,
        speed: typeof v.position.speed === "number" ? v.position.speed : null,
        tripId: v.trip?.tripId || null,
        routeId: v.trip?.routeId || null,
        timestamp: toIsoFromUnix(v.timestamp) ?? feedTimestamp,
      });
    }

    const result = { supported: true, providerId, feedTimestamp, vehicles };
    rtCache.set(cacheKey, { expiresAt: Date.now() + RT_TTL_MS, data: result });
    return result;
  } catch (error) {
    return {
      supported: true,
      providerId,
      feedTimestamp: null,
      vehicles: [],
      error: error instanceof Error ? error.message : "Failed to decode GTFS-RT vehicle positions.",
    };
  }
}

export async function fetchRealtimeTripUpdates(providerId: string): Promise<{
  supported: boolean;
  providerId: string;
  feedTimestamp: string | null;
  updates: LiveTripUpdate[];
  error?: string;
}> {
  const cfg = getGtfsProviderConfigs().find((p) => p.id === providerId);
  if (!cfg || !cfg.rtTripUpdatesUrl) {
    return {
      supported: false,
      providerId,
      feedTimestamp: null,
      updates: [],
      error: `${cfg?.name ?? providerId} does not publish GTFS-Realtime trip updates (static schedule only).`,
    };
  }

  const cacheKey = `trip_updates:${providerId}`;
  const hit = rtCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAt) {
    return hit.data as {
      supported: boolean;
      providerId: string;
      feedTimestamp: string | null;
      updates: LiveTripUpdate[];
    };
  }

  try {
    const res = await fetch(cfg.rtTripUpdatesUrl, {
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`GTFS-RT TripUpdates returned HTTP ${res.status}.`);
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    const feed = GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(buf);
    const feedTimestamp = toIsoFromUnix(feed.header?.timestamp);

    const updates: LiveTripUpdate[] = [];
    for (const entity of feed.entity) {
      const tu = entity.tripUpdate;
      if (!tu?.trip?.tripId) continue;

      updates.push({
        tripId: tu.trip.tripId,
        routeId: tu.trip.routeId || null,
        startDate: tu.trip.startDate || null,
        stopTimeUpdates: (tu.stopTimeUpdate ?? []).map((stu) => ({
          stopSequence: typeof stu.stopSequence === "number" ? stu.stopSequence : null,
          stopId: stu.stopId || null,
          arrivalDelaySeconds: typeof stu.arrival?.delay === "number" ? stu.arrival.delay : null,
          arrivalTimeIso: toIsoFromUnix(stu.arrival?.time),
          departureDelaySeconds:
            typeof stu.departure?.delay === "number" ? stu.departure.delay : null,
          departureTimeIso: toIsoFromUnix(stu.departure?.time),
        })),
      });
    }

    const result = { supported: true, providerId, feedTimestamp, updates };
    rtCache.set(cacheKey, { expiresAt: Date.now() + RT_TTL_MS, data: result });
    return result;
  } catch (error) {
    return {
      supported: true,
      providerId,
      feedTimestamp: null,
      updates: [],
      error: error instanceof Error ? error.message : "Failed to decode GTFS-RT trip updates.",
    };
  }
}
