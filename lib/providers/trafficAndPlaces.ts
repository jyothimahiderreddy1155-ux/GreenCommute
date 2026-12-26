import crypto from "node:crypto";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db";
import { distanceMeters } from "@/lib/domain/journey";

export type LiveTrafficFlow = {
  frc: string;
  currentSpeedKmh: number;
  freeFlowSpeedKmh: number;
  currentTravelTimeSec: number;
  freeFlowTravelTimeSec: number;
  delaySeconds: number;
  congestionRatio: number;
  confidence: number;
  roadClosure: boolean;
  provider: string;
  observedAt: string;
};

export type TrafficIncident = {
  id: string;
  category: number;
  categoryLabel: string;
  magnitudeOfDelay: number;
  delaySeconds: number | null;
  from: string | null;
  to: string | null;
  descriptions: string[];
  coordinates: Array<[number, number]>;
};

export type InfrastructureCategory =
  | "ev_charging"
  | "petrol"
  | "parking"
  | "bicycle_parking"
  | "transit_stop"
  | "metro_station"
  | "bicycle_rental";

export type NearbyPlace = {
  id: string;
  name: string;
  category: InfrastructureCategory;
  address: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  provider: string;
};

const INCIDENT_CATEGORY_LABELS: Record<number, string> = {
  0: "Unknown",
  1: "Accident",
  2: "Fog",
  3: "Dangerous Conditions",
  4: "Rain",
  5: "Ice",
  6: "Traffic Jam",
  7: "Lane Closed",
  8: "Road Closed",
  9: "Road Works",
  10: "Wind",
  11: "Flooding",
  14: "Broken Down Vehicle",
};

export async function fetchLiveTrafficFlow(lat: number, lon: number): Promise<LiveTrafficFlow> {
  if (!config.tomtomApiKey) {
    throw new Error("Live traffic flow requires TOMTOM_API_KEY in .env.");
  }
  const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=${lat},${lon}&unit=KMPH&key=${encodeURIComponent(config.tomtomApiKey)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!res.ok) {
    throw new Error(`TomTom Traffic Flow returned ${res.status}.`);
  }
  const payload = (await res.json()) as {
    flowSegmentData?: {
      frc?: string;
      currentSpeed?: number;
      freeFlowSpeed?: number;
      currentTravelTime?: number;
      freeFlowTravelTime?: number;
      confidence?: number;
      roadClosure?: boolean;
    };
  };
  const d = payload.flowSegmentData;
  if (!d || typeof d.currentSpeed !== "number" || typeof d.freeFlowSpeed !== "number") {
    throw new Error("TomTom Traffic Flow did not return segment speed data for this point.");
  }
  const delaySeconds = Math.max(0, (d.currentTravelTime ?? 0) - (d.freeFlowTravelTime ?? 0));
  const congestionRatio =
    d.freeFlowSpeed > 0 ? Math.max(0, Math.min(1, 1 - d.currentSpeed / d.freeFlowSpeed)) : 0;

  return {
    frc: d.frc ?? "UNKNOWN",
    currentSpeedKmh: d.currentSpeed,
    freeFlowSpeedKmh: d.freeFlowSpeed,
    currentTravelTimeSec: d.currentTravelTime ?? 0,
    freeFlowTravelTimeSec: d.freeFlowTravelTime ?? 0,
    delaySeconds,
    congestionRatio: Number(congestionRatio.toFixed(3)),
    confidence: d.confidence ?? 0,
    roadClosure: Boolean(d.roadClosure),
    provider: "TomTom Traffic Flow API",
    observedAt: new Date().toISOString(),
  };
}

export async function fetchLiveTrafficIncidents(bbox: {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}): Promise<TrafficIncident[]> {
  if (!config.tomtomApiKey) {
    throw new Error("Live traffic incidents require TOMTOM_API_KEY in .env.");
  }
  const fields =
    "{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description,code},from,to,delay}}}";
  const url = `https://api.tomtom.com/traffic/services/5/incidentDetails?bbox=${bbox.minLon},${bbox.minLat},${bbox.maxLon},${bbox.maxLat}&fields=${encodeURIComponent(fields)}&language=en-GB&key=${encodeURIComponent(config.tomtomApiKey)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!res.ok) {
    throw new Error(`TomTom Traffic Incidents returned ${res.status}.`);
  }
  const payload = (await res.json()) as {
    incidents?: Array<{
      geometry?: { type?: string; coordinates?: unknown };
      properties?: {
        id?: string;
        iconCategory?: number;
        magnitudeOfDelay?: number;
        delay?: number | null;
        from?: string | null;
        to?: string | null;
        events?: Array<{ description?: string }>;
      };
    }>;
  };

  return (payload.incidents ?? []).map((inc, index) => {
    const props = inc.properties ?? {};
    const cat = props.iconCategory ?? 0;
    let coords: Array<[number, number]> = [];
    if (inc.geometry?.type === "Point" && Array.isArray(inc.geometry.coordinates)) {
      const c = inc.geometry.coordinates as number[];
      if (c.length >= 2) coords = [[c[0], c[1]]];
    } else if (inc.geometry?.type === "LineString" && Array.isArray(inc.geometry.coordinates)) {
      coords = (inc.geometry.coordinates as number[][])
        .filter((c) => Array.isArray(c) && c.length >= 2)
        .map((c) => [c[0], c[1]] as [number, number]);
    }
    return {
      id: props.id ?? `inc-${index}`,
      category: cat,
      categoryLabel: INCIDENT_CATEGORY_LABELS[cat] ?? "Traffic Incident",
      magnitudeOfDelay: props.magnitudeOfDelay ?? 0,
      delaySeconds: props.delay ?? null,
      from: props.from ?? null,
      to: props.to ?? null,
      descriptions: (props.events ?? []).map((e) => e.description ?? "").filter(Boolean),
      coordinates: coords,
    };
  });
}

export function saveTrafficObservation(params: {
  userId: string | null;
  locationLabel: string;
  latitude: number;
  longitude: number;
  flow: LiveTrafficFlow;
  incidentCount: number;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO traffic_observations (
      id, user_id, location_label, latitude, longitude, frc,
      current_speed_kmh, free_flow_speed_kmh, current_travel_time_sec, free_flow_travel_time_sec,
      delay_seconds, congestion_ratio, incident_count, road_closure, provider, observed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    params.userId,
    params.locationLabel,
    params.latitude,
    params.longitude,
    params.flow.frc,
    params.flow.currentSpeedKmh,
    params.flow.freeFlowSpeedKmh,
    params.flow.currentTravelTimeSec,
    params.flow.freeFlowTravelTimeSec,
    params.flow.delaySeconds,
    params.flow.congestionRatio,
    params.incidentCount,
    params.flow.roadClosure ? 1 : 0,
    params.flow.provider,
    params.flow.observedAt,
  );
}

const TOMTOM_CATEGORY_QUERIES: Record<InfrastructureCategory, string> = {
  ev_charging: "electric vehicle station",
  petrol: "petrol station",
  parking: "parking garage",
  bicycle_parking: "bicycle parking",
  transit_stop: "bus stop",
  metro_station: "railway station",
  bicycle_rental: "bicycle rental",
};

const OVERPASS_TAGS: Partial<Record<InfrastructureCategory, string>> = {
  bicycle_parking: 'node["amenity"="bicycle_parking"]',
  bicycle_rental: 'node["amenity"="bicycle_rental"]',
  transit_stop: 'node["highway"="bus_stop"]',
  metro_station: 'node["railway"~"station|subway_entrance"]',
};

export async function fetchNearbyInfrastructure(params: {
  latitude: number;
  longitude: number;
  category: InfrastructureCategory;
  radiusMeters?: number;
}): Promise<{ places: NearbyPlace[]; provider: string }> {
  const radius = Math.min(20_000, Math.max(500, params.radiusMeters ?? 5_000));

  if (config.tomtomApiKey) {
    const queryTerm = TOMTOM_CATEGORY_QUERIES[params.category];
    const url = new URL(
      `https://api.tomtom.com/search/2/categorySearch/${encodeURIComponent(queryTerm)}.json`,
    );
    url.searchParams.set("lat", String(params.latitude));
    url.searchParams.set("lon", String(params.longitude));
    url.searchParams.set("radius", String(radius));
    url.searchParams.set("limit", "15");
    url.searchParams.set("key", config.tomtomApiKey);

    const res = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (res.ok) {
      const payload = (await res.json()) as {
        results?: Array<{
          id?: string;
          dist?: number;
          poi?: { name?: string };
          address?: { freeformAddress?: string };
          position?: { lat: number; lon: number };
        }>;
      };
      const items = (payload.results ?? [])
        .filter((r) => r.position && typeof r.position.lat === "number")
        .map((r, i) => ({
          id: r.id ?? `${params.category}-${i}`,
          name: r.poi?.name ?? TOMTOM_CATEGORY_QUERIES[params.category],
          category: params.category,
          address: r.address?.freeformAddress ?? "Address unavailable",
          latitude: r.position!.lat,
          longitude: r.position!.lon,
          distanceMeters: Math.round(
            r.dist ??
              distanceMeters(
                { latitude: params.latitude, longitude: params.longitude },
                { latitude: r.position!.lat, longitude: r.position!.lon },
              ),
          ),
          provider: "TomTom Places API",
        }));

      if (items.length > 0 || !OVERPASS_TAGS[params.category]) {
        return { places: items, provider: "TomTom Places API" };
      }
    }
  }

  // Real OpenStreetMap Overpass query for categories like bicycle_parking, bicycle_rental, bus_stop
  const tag = OVERPASS_TAGS[params.category];
  if (tag) {
    const ql = `[out:json][timeout:10];(${tag}(around:${radius},${params.latitude},${params.longitude}););out center 15;`;
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(ql)}`,
      signal: AbortSignal.timeout(11_000),
      cache: "no-store",
    });
    if (res.ok) {
      const payload = (await res.json()) as {
        elements?: Array<{
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };
      const places: NearbyPlace[] = (payload.elements ?? [])
        .map((el) => {
          const lat = el.lat ?? el.center?.lat;
          const lon = el.lon ?? el.center?.lon;
          if (typeof lat !== "number" || typeof lon !== "number") return null;
          return {
            id: `osm-${el.id}`,
            name:
              el.tags?.name ||
              el.tags?.operator ||
              `${params.category.replace("_", " ")} (#${el.id})`,
            category: params.category,
            address:
              el.tags?.["addr:street"] ||
              el.tags?.network ||
              `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
            latitude: lat,
            longitude: lon,
            distanceMeters: Math.round(
              distanceMeters(
                { latitude: params.latitude, longitude: params.longitude },
                { latitude: lat, longitude: lon },
              ),
            ),
            provider: "OpenStreetMap Overpass API",
          };
        })
        .filter((x): x is NearbyPlace => Boolean(x))
        .sort((a, b) => a.distanceMeters - b.distanceMeters);

      return { places, provider: "OpenStreetMap Overpass API" };
    }
  }

  return {
    places: [],
    provider: config.tomtomApiKey ? "TomTom Places API" : "Unconfigured",
  };
}
