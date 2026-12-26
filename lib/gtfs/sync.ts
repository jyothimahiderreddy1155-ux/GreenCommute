import { getGtfsProviderConfigs, type GtfsProviderConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { downloadGtfsZip } from "@/lib/gtfs/downloader";
import {
  openAndParseGtfsZip,
  parseGtfsTimeToSeconds,
  validateFeedDateRange,
} from "@/lib/gtfs/parser";

export type GtfsFeedTelemetry = {
  provider_id: string;
  provider_name: string;
  mode: string;
  source_type: string;
  attribution: string;
  static_url: string;
  rt_vehicles_url: string | null;
  rt_trip_updates_url: string | null;
  status: "unconfigured" | "updating" | "active" | "error" | "expired";
  last_sync_started_at: string | null;
  last_sync_at: string | null;
  feed_start_date: string | null;
  feed_end_date: string | null;
  feed_version: string | null;
  agency_name: string | null;
  routes_count: number;
  stops_count: number;
  trips_count: number;
  stop_times_count: number;
  error_message: string | null;
};

const activeSyncLocks = new Map<string, Promise<GtfsFeedTelemetry>>();

export function ensureGtfsFeedRows(): void {
  const db = getDb();
  const providers = getGtfsProviderConfigs();
  const upsert = db.prepare(`
    INSERT INTO gtfs_feeds (
      provider_id, provider_name, mode, source_type, attribution,
      static_url, rt_vehicles_url, rt_trip_updates_url, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(provider_id) DO UPDATE SET
      provider_name = excluded.provider_name,
      mode = excluded.mode,
      source_type = excluded.source_type,
      attribution = excluded.attribution,
      static_url = excluded.static_url,
      rt_vehicles_url = excluded.rt_vehicles_url,
      rt_trip_updates_url = excluded.rt_trip_updates_url
  `);

  for (const p of providers) {
    upsert.run(
      p.id,
      p.name,
      p.mode,
      p.sourceType,
      p.attribution,
      p.staticUrl ?? "",
      p.rtVehiclesUrl ?? null,
      p.rtTripUpdatesUrl ?? null,
      p.staticUrl ? "unconfigured" : "unconfigured",
    );
  }
}

export function getGtfsTelemetry(): GtfsFeedTelemetry[] {
  ensureGtfsFeedRows();
  const db = getDb();
  return db
    .prepare("SELECT * FROM gtfs_feeds ORDER BY provider_id ASC")
    .all() as GtfsFeedTelemetry[];
}

export async function syncGtfsProvider(
  providerId: string,
  options: { force?: boolean } = {},
): Promise<GtfsFeedTelemetry> {
  const existingLock = activeSyncLocks.get(providerId);
  if (existingLock) return existingLock;

  const task = runSyncInternal(providerId, options).finally(() => {
    activeSyncLocks.delete(providerId);
  });
  activeSyncLocks.set(providerId, task);
  return task;
}

async function runSyncInternal(
  providerId: string,
  options: { force?: boolean },
): Promise<GtfsFeedTelemetry> {
  ensureGtfsFeedRows();
  const db = getDb();
  const providerConfig = getGtfsProviderConfigs().find((p) => p.id === providerId);

  if (!providerConfig || !providerConfig.staticUrl) {
    db.prepare(
      "UPDATE gtfs_feeds SET status = 'unconfigured', error_message = ? WHERE provider_id = ?",
    ).run("Static GTFS URL is not configured in .env.", providerId);
    return db
      .prepare("SELECT * FROM gtfs_feeds WHERE provider_id = ?")
      .get(providerId) as GtfsFeedTelemetry;
  }

  const startedAt = new Date().toISOString();
  db.prepare(
    "UPDATE gtfs_feeds SET status = 'updating', last_sync_started_at = ?, error_message = NULL WHERE provider_id = ?",
  ).run(startedAt, providerId);

  try {
    const dl = await downloadGtfsZip({
      providerId,
      url: providerConfig.staticUrl,
      force: options.force,
    });
    const parsed = openAndParseGtfsZip(dl.filePath);

    const dateCheck = validateFeedDateRange({
      startDate: parsed.feedStartDate,
      endDate: parsed.feedEndDate,
    });

    if (!dateCheck.valid) {
      db.prepare(
        `UPDATE gtfs_feeds SET
          status = 'expired',
          feed_start_date = ?,
          feed_end_date = ?,
          feed_version = ?,
          error_message = ?
         WHERE provider_id = ?`,
      ).run(
        parsed.feedStartDate,
        parsed.feedEndDate,
        parsed.feedVersion,
        dateCheck.reason,
        providerId,
      );
      return db
        .prepare("SELECT * FROM gtfs_feeds WHERE provider_id = ?")
        .get(providerId) as GtfsFeedTelemetry;
    }

    // Store parsed data atomically in SQLite
    db.exec("BEGIN;");
    try {
      db.prepare("DELETE FROM gtfs_stop_times WHERE provider_id = ?").run(providerId);
      db.prepare("DELETE FROM gtfs_trips WHERE provider_id = ?").run(providerId);
      db.prepare("DELETE FROM gtfs_calendar_dates WHERE provider_id = ?").run(providerId);
      db.prepare("DELETE FROM gtfs_calendar WHERE provider_id = ?").run(providerId);
      db.prepare("DELETE FROM gtfs_fare_rules WHERE provider_id = ?").run(providerId);
      db.prepare("DELETE FROM gtfs_fare_attributes WHERE provider_id = ?").run(providerId);
      db.prepare("DELETE FROM gtfs_stops WHERE provider_id = ?").run(providerId);
      db.prepare("DELETE FROM gtfs_routes WHERE provider_id = ?").run(providerId);
      db.prepare("DELETE FROM gtfs_agencies WHERE provider_id = ?").run(providerId);

      const insAgency = db.prepare(
        "INSERT OR REPLACE INTO gtfs_agencies (provider_id, agency_id, agency_name, agency_url, agency_timezone) VALUES (?, ?, ?, ?, ?)",
      );
      for (const a of parsed.agencies) {
        insAgency.run(
          providerId,
          a.agency_id || providerId.toUpperCase(),
          a.agency_name || providerConfig.name,
          a.agency_url || null,
          a.agency_timezone || "Asia/Kolkata",
        );
      }

      const insRoute = db.prepare(
        "INSERT OR REPLACE INTO gtfs_routes (provider_id, route_id, agency_id, route_short_name, route_long_name, route_desc, route_type, route_color) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const r of parsed.routes) {
        insRoute.run(
          providerId,
          r.route_id,
          r.agency_id || null,
          r.route_short_name || null,
          r.route_long_name || null,
          r.route_desc || null,
          Number(r.route_type ?? 3),
          r.route_color || null,
        );
      }

      const insStop = db.prepare(
        "INSERT OR REPLACE INTO gtfs_stops (provider_id, stop_id, stop_code, stop_name, stop_lat, stop_lon, location_type, parent_station, zone_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const s of parsed.stops) {
        const lat = Number(s.stop_lat);
        const lon = Number(s.stop_lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        insStop.run(
          providerId,
          s.stop_id,
          s.stop_code || null,
          s.stop_name || s.stop_id,
          lat,
          lon,
          s.location_type || null,
          s.parent_station || null,
          s.zone_id || null,
        );
      }

      const insCal = db.prepare(
        "INSERT OR REPLACE INTO gtfs_calendar (provider_id, service_id, monday, tuesday, wednesday, thursday, friday, saturday, sunday, start_date, end_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const c of parsed.calendar) {
        insCal.run(
          providerId,
          c.service_id,
          Number(c.monday || 0),
          Number(c.tuesday || 0),
          Number(c.wednesday || 0),
          Number(c.thursday || 0),
          Number(c.friday || 0),
          Number(c.saturday || 0),
          Number(c.sunday || 0),
          c.start_date,
          c.end_date,
        );
      }

      const insCalDate = db.prepare(
        "INSERT OR REPLACE INTO gtfs_calendar_dates (provider_id, service_id, date, exception_type) VALUES (?, ?, ?, ?)",
      );
      for (const cd of parsed.calendarDates) {
        insCalDate.run(
          providerId,
          cd.service_id,
          cd.date,
          Number(cd.exception_type || 1),
        );
      }

      const insTrip = db.prepare(
        "INSERT OR REPLACE INTO gtfs_trips (provider_id, trip_id, route_id, service_id, trip_headsign, direction_id, shape_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
      );
      for (const t of parsed.trips) {
        insTrip.run(
          providerId,
          t.trip_id,
          t.route_id,
          t.service_id,
          t.trip_headsign || null,
          t.direction_id !== undefined && t.direction_id !== "" ? Number(t.direction_id) : null,
          t.shape_id || null,
        );
      }

      const insFareAttr = db.prepare(
        "INSERT OR REPLACE INTO gtfs_fare_attributes (provider_id, fare_id, price, currency_type, payment_method, transfers) VALUES (?, ?, ?, ?, ?, ?)",
      );
      for (const fa of parsed.fareAttributes) {
        insFareAttr.run(
          providerId,
          fa.fare_id,
          Number(fa.price || 0),
          fa.currency_type || "INR",
          fa.payment_method !== undefined && fa.payment_method !== "" ? Number(fa.payment_method) : null,
          fa.transfers !== undefined && fa.transfers !== "" ? Number(fa.transfers) : null,
        );
      }

      const insFareRule = db.prepare(
        "INSERT INTO gtfs_fare_rules (provider_id, fare_id, route_id, origin_id, destination_id) VALUES (?, ?, ?, ?, ?)",
      );
      for (const fr of parsed.fareRules) {
        insFareRule.run(
          providerId,
          fr.fare_id,
          fr.route_id || null,
          fr.origin_id || null,
          fr.destination_id || null,
        );
      }

      db.exec("COMMIT;");
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }

    // Stream stop_times.txt in 5000-row transactions to keep heap usage low
    const insStopTime = db.prepare(
      "INSERT OR REPLACE INTO gtfs_stop_times (provider_id, trip_id, stop_id, stop_sequence, arrival_time, departure_time, arrival_seconds, departure_seconds) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const stopTimesCount = await parsed.streamStopTimes((batch) => {
      db.exec("BEGIN;");
      try {
        for (const st of batch) {
          const arr = st.arrival_time || st.departure_time || "00:00:00";
          const dep = st.departure_time || st.arrival_time || "00:00:00";
          insStopTime.run(
            providerId,
            st.trip_id,
            st.stop_id,
            Number(st.stop_sequence || 0),
            arr,
            dep,
            parseGtfsTimeToSeconds(arr),
            parseGtfsTimeToSeconds(dep),
          );
        }
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    });

    const agencyName = parsed.agencies[0]?.agency_name ?? providerConfig.name;
    db.prepare(
      `UPDATE gtfs_feeds SET
        status = 'active',
        last_sync_at = ?,
        feed_start_date = ?,
        feed_end_date = ?,
        feed_version = ?,
        agency_name = ?,
        routes_count = ?,
        stops_count = ?,
        trips_count = ?,
        stop_times_count = ?,
        error_message = NULL
       WHERE provider_id = ?`,
    ).run(
      new Date().toISOString(),
      parsed.feedStartDate,
      parsed.feedEndDate,
      parsed.feedVersion,
      agencyName,
      parsed.routes.length,
      parsed.stops.length,
      parsed.trips.length,
      stopTimesCount,
      providerId,
    );
  } catch (error) {
    db.prepare(
      "UPDATE gtfs_feeds SET status = 'error', error_message = ? WHERE provider_id = ?",
    ).run(error instanceof Error ? error.message : "GTFS synchronization failed.", providerId);
  }

  return db
    .prepare("SELECT * FROM gtfs_feeds WHERE provider_id = ?")
    .get(providerId) as GtfsFeedTelemetry;
}

export async function syncAllGtfsProviders(options: { force?: boolean } = {}): Promise<GtfsFeedTelemetry[]> {
  const configs: GtfsProviderConfig[] = getGtfsProviderConfigs().filter((p) => Boolean(p.staticUrl));
  const results: GtfsFeedTelemetry[] = [];
  for (const c of configs) {
    results.push(await syncGtfsProvider(c.id, options));
  }
  return results;
}
