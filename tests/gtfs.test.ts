import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { resetDbForTests } from "../lib/db";
import { openAndParseGtfsZip, parseGtfsTimeToSeconds, validateFeedDateRange } from "../lib/gtfs/parser";
import { fetchRealtimeVehiclePositions } from "../lib/gtfs/realtime";
import { findNearbyGtfsStops, searchGtfsRoutes } from "../lib/gtfs/search";

test("GTFS time parsing handles 24h+ service times accurately", () => {
  assert.equal(parseGtfsTimeToSeconds("08:30:00"), 8 * 3600 + 30 * 60);
  assert.equal(parseGtfsTimeToSeconds("25:15:30"), 25 * 3600 + 15 * 60 + 30);
});

test("GTFS feed date validation detects expired and valid schedules", () => {
  const valid = validateFeedDateRange({
    startDate: "20260817",
    endDate: "20270817",
    today: "20261202",
  });
  assert.equal(valid.valid, true);

  const expired = validateFeedDateRange({
    startDate: "20250101",
    endDate: "20251231",
    today: "20261202",
  });
  assert.equal(expired.valid, false);
  assert.match(expired.reason ?? "", /expired/i);
});

test("BMRCL static GTFS ZIP parses agencies, routes, stops, and fares", () => {
  const bmrclZip = path.join(process.cwd(), "data", "gtfs-cache", "bmrcl.zip");
  if (!fs.existsSync(bmrclZip)) return;

  const parsed = openAndParseGtfsZip(bmrclZip);
  assert.ok(parsed.agencies.length >= 1);
  assert.equal(parsed.routes.length, 3);
  assert.ok(parsed.stops.length >= 100);
  assert.ok(parsed.fareRules.length > 0);
  assert.equal(parsed.feedStartDate, "20260817");
  assert.equal(parsed.feedEndDate, "20270817");
});

test("GTFS SQLite queries return nearby stops and matching routes when active", () => {
  const db = resetDbForTests(":memory:");
  db.prepare(
    `INSERT INTO gtfs_feeds (provider_id, provider_name, mode, source_type, attribution, static_url, status)
     VALUES ('bmrcl', 'Namma Metro — BMRCL', 'metro', 'community', 'Vonter/bmrcl-gtfs', 'https://example.com/bmrcl.zip', 'active')`,
  ).run();
  db.prepare(
    `INSERT INTO gtfs_routes (provider_id, route_id, route_short_name, route_long_name, route_type)
     VALUES ('bmrcl', 'PURPLE', 'Purple', 'Challaghatta - Whitefield', 1)`,
  ).run();
  db.prepare(
    `INSERT INTO gtfs_stops (provider_id, stop_id, stop_name, stop_lat, stop_lon)
     VALUES ('bmrcl', 'MJS', 'Majestic', 12.9756, 77.5728)`,
  ).run();

  const routes = searchGtfsRoutes("Purple", "bmrcl");
  assert.equal(routes.length, 1);
  assert.equal(routes[0].routeId, "PURPLE");

  const stops = findNearbyGtfsStops(12.976, 77.573, 1000, "bmrcl");
  assert.equal(stops.length, 1);
  assert.equal(stops[0].stopName, "Majestic");
});

test("Namma Metro honestly reports realtime unsupported without fabricating vehicles", async () => {
  const res = await fetchRealtimeVehiclePositions("bmrcl");
  assert.equal(res.supported, false);
  assert.equal(res.vehicles.length, 0);
  assert.match(res.error ?? "", /static schedule only/i);
});
