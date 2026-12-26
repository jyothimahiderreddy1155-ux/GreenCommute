import { config } from "@/lib/config";
import { reverseGeocodeGoogle, searchGooglePlaces } from "@/lib/providers/googleMaps";

export type Place = {
  label: string;
  latitude: number;
  longitude: number;
  provider: string;
};

const searchCache = new Map<string, { expiresAt: number; data: unknown }>();
const CACHE_TTL_MS = 120_000;

function getCached<T>(key: string): T | null {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCached(key: string, data: unknown, ttlMs = CACHE_TTL_MS): void {
  if (searchCache.size > 300) {
    const firstKey = searchCache.keys().next().value;
    if (firstKey) searchCache.delete(firstKey);
  }
  searchCache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

export async function searchPlaces(query: string): Promise<Place[]> {
  const normalized = query.trim().toLowerCase();
  const cached = getCached<Place[]>(`search:${normalized}`);
  if (cached) return cached;

  if (config.googleMapsApiKey) {
    try {
      const googlePlaces = await searchGooglePlaces(query);
      if (googlePlaces.length > 0) {
        setCached(`search:${normalized}`, googlePlaces);
        return googlePlaces;
      }
    } catch {
      // Fall through to secondary provider without exposing keys
    }
  }

  if (config.tomtomApiKey) {
    const url = new URL(
      `https://api.tomtom.com/search/2/search/${encodeURIComponent(query.trim())}.json`,
    );
    url.searchParams.set("limit", "6");
    url.searchParams.set("key", config.tomtomApiKey);

    const res = await fetch(url, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
    if (res.ok) {
      const payload = (await res.json()) as {
        results?: Array<{
          poi?: { name?: string };
          address?: { freeformAddress?: string; country?: string };
          position?: { lat: number; lon: number };
        }>;
      };
      const places: Place[] = (payload.results ?? [])
        .filter((r) => r.position && typeof r.position.lat === "number")
        .map((r) => {
          const parts = [r.poi?.name, r.address?.freeformAddress].filter(Boolean);
          return {
            label: parts.join(" — ") || `${r.position!.lat.toFixed(4)}, ${r.position!.lon.toFixed(4)}`,
            latitude: r.position!.lat,
            longitude: r.position!.lon,
            provider: "TomTom Search API",
          };
        });
      setCached(`search:${normalized}`, places);
      return places;
    }
  }

  // Fallback to OpenStreetMap Nominatim
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query.trim());
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "6");

  const response = await fetch(url, {
    headers: { "User-Agent": "GreenCommute/1.0 (sustainable-mobility)" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Geocoding provider returned ${response.status}.`);
  }
  const items = (await response.json()) as Array<{
    display_name: string;
    lat: string;
    lon: string;
  }>;
  const places: Place[] = items.map((item) => ({
    label: item.display_name,
    latitude: Number(item.lat),
    longitude: Number(item.lon),
    provider: "OpenStreetMap Nominatim",
  }));
  setCached(`search:${normalized}`, places);
  return places;
}

export async function reverseGeocode(latitude: number, longitude: number): Promise<Place> {
  const key = `rev:${latitude.toFixed(4)}:${longitude.toFixed(4)}`;
  const cached = getCached<Place>(key);
  if (cached) return cached;

  if (config.googleMapsApiKey) {
    try {
      const gp = await reverseGeocodeGoogle(latitude, longitude);
      setCached(key, gp);
      return gp;
    } catch {
      // Fall through to secondary provider
    }
  }

  if (config.tomtomApiKey) {
    const url = new URL(
      `https://api.tomtom.com/search/2/reverseGeocode/${latitude},${longitude}.json`,
    );
    url.searchParams.set("key", config.tomtomApiKey);
    const res = await fetch(url, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
    if (res.ok) {
      const payload = (await res.json()) as {
        addresses?: Array<{ address?: { freeformAddress?: string } }>;
      };
      const label =
        payload.addresses?.[0]?.address?.freeformAddress ||
        `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      const result: Place = {
        label,
        latitude,
        longitude,
        provider: "TomTom Reverse Geocode API",
      };
      setCached(key, result);
      return result;
    }
  }

  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));
  url.searchParams.set("format", "jsonv2");
  const res = await fetch(url, {
    headers: { "User-Agent": "GreenCommute/1.0 (sustainable-mobility)" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!res.ok) {
    return {
      label: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
      latitude,
      longitude,
      provider: "Coordinates",
    };
  }
  const item = (await res.json()) as { display_name?: string };
  const result: Place = {
    label: item.display_name ?? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
    latitude,
    longitude,
    provider: "OpenStreetMap Nominatim",
  };
  setCached(key, result);
  return result;
}
