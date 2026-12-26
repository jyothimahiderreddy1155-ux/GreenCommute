import path from "node:path";

export type GtfsProviderConfig = {
  id: string;
  name: string;
  mode: "bus" | "metro" | "train";
  sourceType: "community" | "official";
  attribution: string;
  staticUrl: string | undefined;
  rtVehiclesUrl?: string | undefined;
  rtTripUpdatesUrl?: string | undefined;
};

export const config = {
  appBaseUrl: process.env.APP_BASE_URL ?? "http://localhost:3000",
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY?.trim() || undefined,
  googleMapsPublicApiKey:
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    undefined,
  tomtomApiKey: process.env.TOMTOM_API_KEY?.trim() || undefined,
  tomtomMovePortalKey: process.env.TOMTOM_MOVE_PORTAL_KEY?.trim() || undefined,
  hereApiKey: process.env.HERE_API_KEY?.trim() || undefined,
  databaseUrl: process.env.DATABASE_URL?.trim() || undefined,
  databasePath:
    process.env.SQLITE_DB_PATH?.trim() ||
    path.join(process.cwd(), "data", "greencommute.db"),
  authSecret: process.env.AUTH_SECRET?.trim() || undefined,
  transitFeedUrl: process.env.TRANSIT_FEED_URL?.trim() || undefined,
  bmtcStaticUrl: process.env.BMTC_GTFS_STATIC_URL?.trim() || undefined,
  bmtcRtVehiclesUrl: process.env.BMTC_GTFS_RT_VEHICLES_URL?.trim() || undefined,
  bmtcRtTripUpdatesUrl: process.env.BMTC_GTFS_RT_TRIP_UPDATES_URL?.trim() || undefined,
  bmrclStaticUrl: process.env.BMRCL_GTFS_STATIC_URL?.trim() || undefined,
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() || undefined,
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || undefined,
  smtpUrl: process.env.SMTP_URL?.trim() || undefined,
} as const;

export function getGtfsProviderConfigs(): GtfsProviderConfig[] {
  const list: GtfsProviderConfig[] = [
    {
      id: "bmtc",
      name: "BMTC — Bengaluru Bus Transit",
      mode: "bus",
      sourceType: "community",
      attribution: "Community-maintained GTFS & GTFS-RT (Vonter / maps.reclaim.city)",
      staticUrl: config.bmtcStaticUrl,
      rtVehiclesUrl: config.bmtcRtVehiclesUrl,
      rtTripUpdatesUrl: config.bmtcRtTripUpdatesUrl,
    },
    {
      id: "bmrcl",
      name: "Namma Metro — BMRCL",
      mode: "metro",
      sourceType: "community",
      attribution: "Community-packaged GTFS from BMRCL data (Vonter/bmrcl-gtfs; static only)",
      staticUrl: config.bmrclStaticUrl,
    },
  ];

  if (config.transitFeedUrl) {
    list.push({
      id: "custom",
      name: "Configured Transit Feed",
      mode: "bus",
      sourceType: "official",
      attribution: "Configured via TRANSIT_FEED_URL",
      staticUrl: config.transitFeedUrl,
    });
  }

  return list;
}

export function integrationStatus() {
  const hasGoogleMaps = Boolean(config.googleMapsApiKey);
  const hasGoogleMapsJs = Boolean(config.googleMapsPublicApiKey);
  const hasTomTom = Boolean(config.tomtomApiKey);
  const usingPostgres = Boolean(config.databaseUrl?.startsWith("postgres"));
  const gtfsConfigs = getGtfsProviderConfigs();
  const anyGtfsConfigured = gtfsConfigs.some((p) => Boolean(p.staticUrl));

  return {
    googleMaps: {
      configured: hasGoogleMaps && hasGoogleMapsJs,
      provider: hasGoogleMaps ? "Google Maps Platform (Routes, Places, Maps JS)" : null,
      note:
        hasGoogleMaps && hasGoogleMapsJs
          ? "Google Maps JS, Places Autocomplete, Routes API (traffic-aware), and Route Matrix active."
          : "Requires GOOGLE_MAPS_API_KEY and NEXT_PUBLIC_GOOGLE_MAPS_API_KEY in .env with Maps JS, Places, and Routes APIs enabled.",
    },
    geocoding: {
      configured: hasGoogleMaps || hasTomTom || true,
      provider: hasGoogleMaps
        ? "Google Places & Geocoding API (primary)"
        : hasTomTom
          ? "TomTom Search API + OpenStreetMap Nominatim"
          : "OpenStreetMap Nominatim",
      note: hasGoogleMaps
        ? "Google Places Autocomplete & Geocoding active server-side."
        : hasTomTom
          ? "Using TomTom/Nominatim fallback until GOOGLE_MAPS_API_KEY is configured."
          : "Using public OpenStreetMap Nominatim; set GOOGLE_MAPS_API_KEY for Google Places.",
    },
    routing: {
      configured: true,
      provider: hasGoogleMaps
        ? "Google Routes API (TRAFFIC_AWARE)"
        : hasTomTom
          ? "TomTom Routing API v1 (fallback)"
          : "OSRM public demo service",
      note: hasGoogleMaps
        ? "Traffic-aware road routing, alternative routes, and Route Matrix active."
        : hasTomTom
          ? "TomTom fallback active until GOOGLE_MAPS_API_KEY is configured."
          : "OSRM car routing only; no traffic prediction.",
    },
    liveTraffic: {
      configured: Boolean(config.tomtomApiKey || config.hereApiKey),
      provider: config.tomtomApiKey
        ? "TomTom Traffic Flow & Incidents API"
        : config.hereApiKey
          ? "HERE Traffic API"
          : null,
      note: config.tomtomApiKey
        ? "Real-time traffic flow segments, incidents, and traffic raster tiles enabled."
        : "Requires TOMTOM_API_KEY or HERE_API_KEY.",
    },
    historicalTraffic: {
      configured: Boolean(config.tomtomMovePortalKey),
      provider: config.tomtomMovePortalKey ? "TomTom Traffic Stats (Move Portal) + Local Observations" : "Local Collected Observations",
      note: config.tomtomMovePortalKey
        ? "TOMTOM_MOVE_PORTAL_KEY is present; endpoint entitlement depends on your TomTom Traffic Stats subscription. Collected live observations are stored locally."
        : "No Traffic Stats portal key; daily analytics uses only real collected TrafficObservation records.",
    },
    places: {
      configured: hasTomTom,
      provider: hasTomTom ? "TomTom Places & Category Search API" : null,
      note: hasTomTom
        ? "Nearby EV chargers, petrol stations, parking, and transit stations active."
        : "Requires TOMTOM_API_KEY for nearby sustainable infrastructure search.",
    },
    transit: {
      configured: anyGtfsConfigured,
      provider: anyGtfsConfigured ? "BMTC (Bus + GTFS-RT) & BMRCL Namma Metro (GTFS Static)" : null,
      note: anyGtfsConfigured
        ? "Configured via multi-provider GTFS. Sync & validation status determines Active vs Updating vs Error."
        : "Not configured. Set BMTC_GTFS_STATIC_URL, BMRCL_GTFS_STATIC_URL, or TRANSIT_FEED_URL.",
    },
    persistence: {
      configured: true,
      provider: usingPostgres ? "PostgreSQL (DATABASE_URL)" : "SQLite (node:sqlite local persistence)",
      note: usingPostgres
        ? "Using configured PostgreSQL connection."
        : "Active out-of-the-box via local SQLite database (data/greencommute.db). Set DATABASE_URL for PostgreSQL.",
    },
    aiAssistant: {
      configured: Boolean(config.openaiApiKey || config.geminiApiKey),
      provider: config.geminiApiKey
        ? "Google Gemini API"
        : config.openaiApiKey
          ? "OpenAI API"
          : "GreenCommute Rule-Based Insights Engine",
      note:
        config.geminiApiKey || config.openaiApiKey
          ? "External AI model connected securely server-side using your real trip records."
          : "No external LLM API key configured; running transparent deterministic rule-based insights on your actual trip records.",
    },
  };
}
