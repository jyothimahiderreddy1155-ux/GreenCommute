import { config } from "@/lib/config";
import type { Coordinate } from "@/lib/domain/journey";

export type GoogleRouteVariant = {
  distanceMeters: number;
  durationSeconds: number;
  noTrafficDurationSeconds: number;
  trafficDelaySeconds: number;
  geometry: Array<[number, number]>;
  provider: string;
  retrievedAt: string;
};

export type GooglePlace = {
  label: string;
  latitude: number;
  longitude: number;
  provider: string;
};

/**
 * Decodes a Google Maps encoded polyline string into [longitude, latitude] pairs.
 */
export function decodePolyline(encoded: string): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push([lng / 1e5, lat / 1e5]);
  }
  return points;
}

function parseDurationSeconds(durationStr: string | undefined): number {
  if (!durationStr) return 0;
  const num = Number(durationStr.replace(/s$/i, ""));
  return Number.isFinite(num) ? num : 0;
}

export async function searchGooglePlaces(query: string): Promise<GooglePlace[]> {
  if (!config.googleMapsApiKey) {
    throw new Error("GOOGLE_MAPS_API_KEY is not configured.");
  }

  // Try Places Autocomplete + Text Search for rich multi-suggestion autocomplete
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": config.googleMapsApiKey,
      "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.location",
    },
    body: JSON.stringify({ textQuery: query.trim(), maxResultCount: 6, languageCode: "en" }),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Places API returned ${res.status}: ${errText.slice(0, 120)}`);
  }

  const payload = (await res.json()) as {
    places?: Array<{
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude: number; longitude: number };
    }>;
  };

  return (payload.places ?? [])
    .filter((p) => p.location && typeof p.location.latitude === "number")
    .map((p) => ({
      label: [p.displayName?.text, p.formattedAddress].filter(Boolean).join(" — "),
      latitude: p.location!.latitude,
      longitude: p.location!.longitude,
      provider: "Google Places API",
    }));
}

export async function reverseGeocodeGoogle(lat: number, lon: number): Promise<GooglePlace> {
  if (!config.googleMapsApiKey) {
    throw new Error("GOOGLE_MAPS_API_KEY is not configured.");
  }

  const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lon}&key=${encodeURIComponent(config.googleMapsApiKey)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Google Geocoding API returned ${res.status}.`);
  }
  const payload = (await res.json()) as {
    status: string;
    results?: Array<{ formatted_address?: string }>;
  };
  if (payload.status !== "OK" && payload.status !== "ZERO_RESULTS") {
    throw new Error(`Google Geocoding status: ${payload.status}`);
  }
  return {
    label: payload.results?.[0]?.formatted_address || `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
    latitude: lat,
    longitude: lon,
    provider: "Google Geocoding API",
  };
}

export type GoogleTravelMode = "DRIVE" | "TWO_WHEELER" | "BICYCLE" | "WALK" | "TRANSIT";

export async function fetchGoogleRoutes(
  origin: Coordinate,
  destination: Coordinate,
  travelMode: GoogleTravelMode = "DRIVE",
  computeAlternativeRoutes = false,
): Promise<GoogleRouteVariant[]> {
  if (!config.googleMapsApiKey) {
    throw new Error("GOOGLE_MAPS_API_KEY is not configured.");
  }

  const body: Record<string, unknown> = {
    origin: { location: { latLng: { latitude: origin.latitude, longitude: origin.longitude } } },
    destination: {
      location: { latLng: { latitude: destination.latitude, longitude: destination.longitude } },
    },
    travelMode,
    computeAlternativeRoutes:
      computeAlternativeRoutes && (travelMode === "DRIVE" || travelMode === "TWO_WHEELER"),
    polylineQuality: "HIGH_QUALITY",
    languageCode: "en-US",
    units: "METRIC",
  };

  if (travelMode === "DRIVE" || travelMode === "TWO_WHEELER") {
    body.routingPreference = "TRAFFIC_AWARE";
  }

  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": config.googleMapsApiKey,
      "X-Goog-FieldMask":
        "routes.distanceMeters,routes.duration,routes.staticDuration,routes.polyline.encodedPolyline",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Routes API returned ${res.status}: ${errText.slice(0, 140)}`);
  }

  const payload = (await res.json()) as {
    routes?: Array<{
      distanceMeters?: number;
      duration?: string;
      staticDuration?: string;
      polyline?: { encodedPolyline?: string };
    }>;
  };

  if (!payload.routes || payload.routes.length === 0) {
    throw new Error(`Google Routes API returned no routes for ${travelMode}.`);
  }

  const retrievedAt = new Date().toISOString();
  return payload.routes.map((r) => {
    const durationSec = parseDurationSeconds(r.duration);
    const staticSec = parseDurationSeconds(r.staticDuration) || durationSec;
    const delaySec = Math.max(0, durationSec - staticSec);
    const geometry: Array<[number, number]> = r.polyline?.encodedPolyline
      ? decodePolyline(r.polyline.encodedPolyline)
      : [
          [origin.longitude, origin.latitude] as [number, number],
          [destination.longitude, destination.latitude] as [number, number],
        ];

    return {
      distanceMeters: r.distanceMeters ?? 0,
      durationSeconds: durationSec,
      noTrafficDurationSeconds: staticSec,
      trafficDelaySeconds: delaySec,
      geometry,
      provider: `Google Routes API (${travelMode}${travelMode === "DRIVE" || travelMode === "TWO_WHEELER" ? " · Traffic-Aware" : ""})`,
      retrievedAt,
    };
  });
}

export async function fetchGoogleRouteMatrix(
  origins: Coordinate[],
  destinations: Coordinate[],
  travelMode: GoogleTravelMode = "DRIVE",
): Promise<Array<{ originIndex: number; destinationIndex: number; distanceMeters: number; durationSeconds: number }>> {
  if (!config.googleMapsApiKey) {
    throw new Error("GOOGLE_MAPS_API_KEY is not configured.");
  }

  const res = await fetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": config.googleMapsApiKey,
      "X-Goog-FieldMask": "originIndex,destinationIndex,distanceMeters,duration,condition",
    },
    body: JSON.stringify({
      origins: origins.map((o) => ({
        waypoint: { location: { latLng: { latitude: o.latitude, longitude: o.longitude } } },
      })),
      destinations: destinations.map((d) => ({
        waypoint: { location: { latLng: { latitude: d.latitude, longitude: d.longitude } } },
      })),
      travelMode,
      routingPreference: travelMode === "DRIVE" ? "TRAFFIC_AWARE" : undefined,
    }),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Google Route Matrix API returned ${res.status}.`);
  }

  const rows = (await res.json()) as Array<{
    originIndex?: number;
    destinationIndex?: number;
    distanceMeters?: number;
    duration?: string;
    condition?: string;
  }>;

  return rows
    .filter((r) => r.condition === "ROUTE_EXISTS")
    .map((r) => ({
      originIndex: r.originIndex ?? 0,
      destinationIndex: r.destinationIndex ?? 0,
      distanceMeters: r.distanceMeters ?? 0,
      durationSeconds: parseDurationSeconds(r.duration),
    }));
}
