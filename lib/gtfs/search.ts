import { getDb } from "@/lib/db";
import { distanceMeters, type Coordinate } from "@/lib/domain/journey";
import { fetchRealtimeTripUpdates } from "@/lib/gtfs/realtime";
import { ensureGtfsFeedRows } from "@/lib/gtfs/sync";

export type GtfsStopMatch = {
  providerId: string;
  stopId: string;
  stopCode: string | null;
  stopName: string;
  latitude: number;
  longitude: number;
  zoneId: string | null;
  distanceMeters: number;
};

export type GtfsRouteSummary = {
  providerId: string;
  providerName: string;
  mode: string;
  routeId: string;
  shortName: string | null;
  longName: string | null;
  description: string | null;
  routeType: number;
  routeColor: string | null;
};

export type ScheduledDeparture = {
  tripId: string;
  routeId: string;
  routeShortName: string | null;
  routeLongName: string | null;
  headsign: string | null;
  stopId: string;
  stopName: string;
  scheduledDeparture: string;
  scheduledArrival: string;
  realtimeDelaySeconds: number | null;
  realtimePredictedDeparture: string | null;
  isRealtime: boolean;
};

export type TransitJourneyOption = {
  providerId: string;
  providerName: string;
  sourceType: string;
  attribution: string;
  mode: "bus" | "metro";
  routeId: string;
  routeShortName: string | null;
  routeLongName: string | null;
  routeColor: string | null;
  tripId: string;
  originStop: GtfsStopMatch;
  destinationStop: GtfsStopMatch;
  departureTime: string;
  arrivalTime: string;
  durationSeconds: number;
  distanceMeters: number;
  stopsCount: number;
  fareAmount: number | null;
  fareCurrency: string | null;
  fareNote: string;
  realtimeSupported: boolean;
  realtimeDelaySeconds: number | null;
  geometry: Array<[number, number]>;
};

function currentKolkataDayInfo(): { yyyymmdd: string; weekdayCol: string; secondsOfDay: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const yyyymmdd = `${map.year}${map.month}${map.day}`;
  const weekdayCol = (map.weekday ?? "monday").toLowerCase();
  const secondsOfDay =
    Number(map.hour ?? 0) * 3600 + Number(map.minute ?? 0) * 60 + Number(map.second ?? 0);

  return { yyyymmdd, weekdayCol, secondsOfDay };
}

function getActiveServiceIds(providerId: string): Set<string> {
  const db = getDb();
  const { yyyymmdd, weekdayCol } = currentKolkataDayInfo();

  const validCols = new Set([
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ]);
  const safeCol = validCols.has(weekdayCol) ? weekdayCol : "monday";

  const baseRows = db
    .prepare(
      `SELECT service_id FROM gtfs_calendar
       WHERE provider_id = ? AND ${safeCol} = 1 AND start_date <= ? AND end_date >= ?`,
    )
    .all(providerId, yyyymmdd, yyyymmdd) as Array<{ service_id: string }>;

  const active = new Set(baseRows.map((r) => r.service_id));

  const exceptions = db
    .prepare(
      "SELECT service_id, exception_type FROM gtfs_calendar_dates WHERE provider_id = ? AND date = ?",
    )
    .all(providerId, yyyymmdd) as Array<{ service_id: string; exception_type: number }>;

  for (const ex of exceptions) {
    if (ex.exception_type === 1) active.add(ex.service_id);
    if (ex.exception_type === 2) active.delete(ex.service_id);
  }

  return active;
}

export function findNearbyGtfsStops(
  lat: number,
  lon: number,
  radiusMeters = 1500,
  providerId?: string,
  limit = 15,
): GtfsStopMatch[] {
  ensureGtfsFeedRows();
  const db = getDb();
  const latDelta = radiusMeters / 111_320;
  const lonDelta = radiusMeters / (111_320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

  const whereProvider = providerId ? "AND s.provider_id = ?" : "";
  const args: Array<string | number> = [
    lat - latDelta,
    lat + latDelta,
    lon - lonDelta,
    lon + lonDelta,
  ];
  if (providerId) args.push(providerId);

  const rows = db
    .prepare(
      `SELECT s.provider_id, s.stop_id, s.stop_code, s.stop_name, s.stop_lat, s.stop_lon, s.zone_id
       FROM gtfs_stops s
       JOIN gtfs_feeds f ON f.provider_id = s.provider_id
       WHERE f.status = 'active'
         AND s.stop_lat BETWEEN ? AND ?
         AND s.stop_lon BETWEEN ? AND ?
         ${whereProvider}`,
    )
    .all(...args) as Array<{
    provider_id: string;
    stop_id: string;
    stop_code: string | null;
    stop_name: string;
    stop_lat: number;
    stop_lon: number;
    zone_id: string | null;
  }>;

  return rows
    .map((r) => ({
      providerId: r.provider_id,
      stopId: r.stop_id,
      stopCode: r.stop_code,
      stopName: r.stop_name,
      latitude: r.stop_lat,
      longitude: r.stop_lon,
      zoneId: r.zone_id,
      distanceMeters: Math.round(
        distanceMeters({ latitude: lat, longitude: lon }, { latitude: r.stop_lat, longitude: r.stop_lon }),
      ),
    }))
    .filter((s) => s.distanceMeters <= radiusMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit);
}

export function searchGtfsRoutes(query: string, providerId?: string, limit = 25): GtfsRouteSummary[] {
  ensureGtfsFeedRows();
  const db = getDb();
  const like = `%${query.trim()}%`;
  const whereProvider = providerId ? "AND r.provider_id = ?" : "";
  const args: Array<string | number> = [like, like, like];
  if (providerId) args.push(providerId);
  args.push(limit);

  const rows = db
    .prepare(
      `SELECT r.provider_id, f.provider_name, f.mode, r.route_id, r.route_short_name,
              r.route_long_name, r.route_desc, r.route_type, r.route_color
       FROM gtfs_routes r
       JOIN gtfs_feeds f ON f.provider_id = r.provider_id
       WHERE f.status = 'active'
         AND (r.route_short_name LIKE ? OR r.route_long_name LIKE ? OR r.route_id LIKE ?)
         ${whereProvider}
       ORDER BY r.provider_id ASC, r.route_short_name ASC
       LIMIT ?`,
    )
    .all(...args) as Array<{
    provider_id: string;
    provider_name: string;
    mode: string;
    route_id: string;
    route_short_name: string | null;
    route_long_name: string | null;
    route_desc: string | null;
    route_type: number;
    route_color: string | null;
  }>;

  return rows.map((r) => ({
    providerId: r.provider_id,
    providerName: r.provider_name,
    mode: r.mode,
    routeId: r.route_id,
    shortName: r.route_short_name,
    longName: r.route_long_name,
    description: r.route_desc,
    routeType: r.route_type,
    routeColor: r.route_color,
  }));
}

export async function getUpcomingDepartures(params: {
  providerId: string;
  stopId?: string;
  routeId?: string;
  limit?: number;
}): Promise<{
  departures: ScheduledDeparture[];
  realtimeSupported: boolean;
  realtimeFeedTimestamp: string | null;
}> {
  const db = getDb();
  const { secondsOfDay } = currentKolkataDayInfo();
  const activeServices = getActiveServiceIds(params.providerId);
  const limit = params.limit ?? 20;

  let sql = `
    SELECT st.trip_id, t.route_id, r.route_short_name, r.route_long_name, t.trip_headsign,
           t.service_id, st.stop_id, s.stop_name, st.departure_time, st.arrival_time, st.departure_seconds
    FROM gtfs_stop_times st
    JOIN gtfs_trips t ON t.provider_id = st.provider_id AND t.trip_id = st.trip_id
    JOIN gtfs_routes r ON r.provider_id = t.provider_id AND r.route_id = t.route_id
    JOIN gtfs_stops s ON s.provider_id = st.provider_id AND s.stop_id = st.stop_id
    WHERE st.provider_id = ? AND st.departure_seconds >= ?
  `;
  const args: Array<string | number> = [params.providerId, secondsOfDay - 300];

  if (params.stopId) {
    sql += " AND st.stop_id = ?";
    args.push(params.stopId);
  }
  if (params.routeId) {
    sql += " AND t.route_id = ?";
    args.push(params.routeId);
  }
  sql += " ORDER BY st.departure_seconds ASC LIMIT 120";

  const rows = db.prepare(sql).all(...args) as Array<{
    trip_id: string;
    route_id: string;
    route_short_name: string | null;
    route_long_name: string | null;
    trip_headsign: string | null;
    service_id: string;
    stop_id: string;
    stop_name: string;
    departure_time: string;
    arrival_time: string;
  }>;

  const filtered = rows
    .filter((r) => activeServices.size === 0 || activeServices.has(r.service_id))
    .slice(0, limit);

  const rt = await fetchRealtimeTripUpdates(params.providerId);
  const rtByTrip = new Map(rt.updates.map((u) => [u.tripId, u]));

  const departures: ScheduledDeparture[] = filtered.map((r) => {
    const tu = rtByTrip.get(r.trip_id);
    const stu = tu?.stopTimeUpdates.find((u) => u.stopId === r.stop_id) ?? tu?.stopTimeUpdates[0];
    const delay = stu?.departureDelaySeconds ?? stu?.arrivalDelaySeconds ?? null;
    const predictedIso = stu?.departureTimeIso ?? stu?.arrivalTimeIso ?? null;

    return {
      tripId: r.trip_id,
      routeId: r.route_id,
      routeShortName: r.route_short_name,
      routeLongName: r.route_long_name,
      headsign: r.trip_headsign,
      stopId: r.stop_id,
      stopName: r.stop_name,
      scheduledDeparture: r.departure_time,
      scheduledArrival: r.arrival_time,
      realtimeDelaySeconds: delay,
      realtimePredictedDeparture: predictedIso,
      isRealtime: Boolean(tu),
    };
  });

  return {
    departures,
    realtimeSupported: rt.supported,
    realtimeFeedTimestamp: rt.feedTimestamp,
  };
}

export async function findTransitJourneys(
  origin: Coordinate,
  destination: Coordinate,
): Promise<TransitJourneyOption[]> {
  ensureGtfsFeedRows();
  const db = getDb();
  const feeds = db
    .prepare("SELECT * FROM gtfs_feeds WHERE status = 'active'")
    .all() as Array<{
    provider_id: string;
    provider_name: string;
    mode: "bus" | "metro";
    source_type: string;
    attribution: string;
    rt_trip_updates_url: string | null;
  }>;

  const { secondsOfDay } = currentKolkataDayInfo();
  const results: TransitJourneyOption[] = [];

  for (const feed of feeds) {
    const radius = feed.mode === "metro" ? 2500 : 1200;
    const originStops = findNearbyGtfsStops(origin.latitude, origin.longitude, radius, feed.provider_id, 8);
    const destStops = findNearbyGtfsStops(
      destination.latitude,
      destination.longitude,
      radius,
      feed.provider_id,
      8,
    );
    if (originStops.length === 0 || destStops.length === 0) continue;

    const originMap = new Map(originStops.map((s) => [s.stopId, s]));
    const destMap = new Map(destStops.map((s) => [s.stopId, s]));
    const oPlaceholders = originStops.map(() => "?").join(",");
    const dPlaceholders = destStops.map(() => "?").join(",");
    const activeServices = getActiveServiceIds(feed.provider_id);

    const rows = db
      .prepare(
        `SELECT a.trip_id, a.stop_id AS origin_stop_id, b.stop_id AS dest_stop_id,
                a.departure_time, a.departure_seconds, b.arrival_time, b.arrival_seconds,
                (b.stop_sequence - a.stop_sequence) AS stops_count,
                t.route_id, t.service_id, r.route_short_name, r.route_long_name, r.route_color
         FROM gtfs_stop_times a
         JOIN gtfs_stop_times b
           ON b.provider_id = a.provider_id AND b.trip_id = a.trip_id AND b.stop_sequence > a.stop_sequence
         JOIN gtfs_trips t ON t.provider_id = a.provider_id AND t.trip_id = a.trip_id
         JOIN gtfs_routes r ON r.provider_id = t.provider_id AND r.route_id = t.route_id
         WHERE a.provider_id = ?
           AND a.stop_id IN (${oPlaceholders})
           AND b.stop_id IN (${dPlaceholders})
           AND a.departure_seconds >= ?
         ORDER BY a.departure_seconds ASC
         LIMIT 40`,
      )
      .all(
        feed.provider_id,
        ...originStops.map((s) => s.stopId),
        ...destStops.map((s) => s.stopId),
        secondsOfDay - 300,
      ) as Array<{
      trip_id: string;
      origin_stop_id: string;
      dest_stop_id: string;
      departure_time: string;
      departure_seconds: number;
      arrival_time: string;
      arrival_seconds: number;
      stops_count: number;
      route_id: string;
      service_id: string;
      route_short_name: string | null;
      route_long_name: string | null;
      route_color: string | null;
    }>;

    // Pick best upcoming trip per route
    const seenRoutes = new Set<string>();
    const rt = feed.rt_trip_updates_url
      ? await fetchRealtimeTripUpdates(feed.provider_id)
      : { supported: false, updates: [] };
    const rtMap = new Map(rt.updates.map((u) => [u.tripId, u]));

    for (const row of rows) {
      if (activeServices.size > 0 && !activeServices.has(row.service_id)) continue;
      if (seenRoutes.has(row.route_id)) continue;
      seenRoutes.add(row.route_id);

      const oStop = originMap.get(row.origin_stop_id);
      const dStop = destMap.get(row.dest_stop_id);
      if (!oStop || !dStop) continue;

      // Get ordered stop geometry along this trip segment
      const segStops = db
        .prepare(
          `SELECT s.stop_lon, s.stop_lat
           FROM gtfs_stop_times st
           JOIN gtfs_stops s ON s.provider_id = st.provider_id AND s.stop_id = st.stop_id
           WHERE st.provider_id = ? AND st.trip_id = ?
             AND st.departure_seconds >= ? AND st.arrival_seconds <= ?
           ORDER BY st.stop_sequence ASC`,
        )
        .all(feed.provider_id, row.trip_id, row.departure_seconds, row.arrival_seconds) as Array<{
        stop_lon: number;
        stop_lat: number;
      }>;

      const geometry: Array<[number, number]> =
        segStops.length >= 2
          ? segStops.map((s) => [s.stop_lon, s.stop_lat])
          : [
              [oStop.longitude, oStop.latitude],
              [dStop.longitude, dStop.latitude],
            ];

      let segDistance = 0;
      for (let i = 0; i < geometry.length - 1; i += 1) {
        segDistance += distanceMeters(
          { latitude: geometry[i][1], longitude: geometry[i][0] },
          { latitude: geometry[i + 1][1], longitude: geometry[i + 1][0] },
        );
      }

      // Look up exact fare from gtfs_fare_rules + gtfs_fare_attributes (available for BMRCL)
      let fareAmount: number | null = null;
      let fareCurrency: string | null = null;
      let fareNote = "Official fare rule unavailable in static feed.";

      if (oStop.zoneId && dStop.zoneId) {
        const fareRow = db
          .prepare(
            `SELECT fa.price, fa.currency_type
             FROM gtfs_fare_rules fr
             JOIN gtfs_fare_attributes fa
               ON fa.provider_id = fr.provider_id AND fa.fare_id = fr.fare_id
             WHERE fr.provider_id = ? AND fr.origin_id = ? AND fr.destination_id = ?
             LIMIT 1`,
          )
          .get(feed.provider_id, oStop.zoneId, dStop.zoneId) as
          | { price: number; currency_type: string }
          | undefined;
        if (fareRow) {
          fareAmount = fareRow.price;
          fareCurrency = fareRow.currency_type;
          fareNote = `Official GTFS fare (${fareRow.currency_type} ${fareRow.price.toFixed(2)})`;
        }
      }

      if (fareAmount === null) {
        const range = db
          .prepare(
            `SELECT MIN(price) AS min_p, MAX(price) AS max_p, MIN(currency_type) AS cur
             FROM gtfs_fare_attributes WHERE provider_id = ?`,
          )
          .get(feed.provider_id) as { min_p: number | null; max_p: number | null; cur: string | null } | undefined;
        if (range && range.min_p !== null && range.max_p !== null) {
          fareNote = `GTFS fare slabs range ${range.cur ?? "INR"} ${range.min_p.toFixed(0)}–${range.max_p.toFixed(0)} (exact OD rule not loaded).`;
        }
      }

      const tu = rtMap.get(row.trip_id);
      const stu = tu?.stopTimeUpdates[0];
      const delay = stu?.departureDelaySeconds ?? stu?.arrivalDelaySeconds ?? null;

      results.push({
        providerId: feed.provider_id,
        providerName: feed.provider_name,
        sourceType: feed.source_type,
        attribution: feed.attribution,
        mode: feed.mode,
        routeId: row.route_id,
        routeShortName: row.route_short_name,
        routeLongName: row.route_long_name,
        routeColor: row.route_color,
        tripId: row.trip_id,
        originStop: oStop,
        destinationStop: dStop,
        departureTime: row.departure_time,
        arrivalTime: row.arrival_time,
        durationSeconds: Math.max(60, row.arrival_seconds - row.departure_seconds),
        distanceMeters: Math.round(segDistance),
        stopsCount: row.stops_count,
        fareAmount,
        fareCurrency,
        fareNote,
        realtimeSupported: Boolean(feed.rt_trip_updates_url),
        realtimeDelaySeconds: delay,
        geometry,
      });

      if (seenRoutes.size >= 4) break;
    }
  }

  return results;
}
