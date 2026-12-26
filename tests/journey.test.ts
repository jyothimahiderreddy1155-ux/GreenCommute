import test from "node:test";
import assert from "node:assert/strict";
import { applyPosition, lockRoute } from "../lib/domain/journey";
import { buildRouteAnalysisRequest } from "../lib/providers/tomtomTrafficStats";
import { estimatePetrolCarEmissions } from "../lib/domain/emissions";

test("live position updates cannot mutate a confirmed route", () => {
  const locked = lockRoute({ geometry: [[77.59, 12.97], [77.60, 12.98]], distanceMeters: 1500, durationSeconds: 300, mode: "car", provider: "OSRM" });
  const original = JSON.stringify(locked);
  const state = applyPosition(locked, { latitude: 12.971, longitude: 77.591 }, 8);
  assert.equal(JSON.stringify(locked), original);
  assert.equal(state.isOffRoute, false);
});

test("off-route positions warn without requesting a replacement route", () => {
  const locked = lockRoute({ geometry: [[77.59, 12.97], [77.60, 12.98]], distanceMeters: 1500, durationSeconds: 300, mode: "car", provider: "OSRM" });
  const state = applyPosition(locked, { latitude: 13.10, longitude: 77.80 }, 10);
  assert.equal(state.isOffRoute, true);
  assert.equal(locked.geometry.length, 2);
});

test("historical analysis request contains a real route and a matching weekday time window", () => {
  const payload = buildRouteAnalysisRequest({ origin: { latitude: 12.97, longitude: 77.59 }, destination: { latitude: 12.98, longitude: 77.60 }, via: [{ latitude: 12.975, longitude: 77.595 }], departureAt: new Date("2026-12-07T08:30:00.000Z"), timeZone: "UTC" });
  assert.equal(payload.routes[0].via.length, 1);
  assert.equal(payload.routes[0].zoneId, "UTC");
  assert.match(payload.timeSets[0].timeGroups[0].times[0], /^08:30-09:30$/);
  assert.equal(payload.timeSets[0].timeGroups[0].days[0], "MON");
});

test("petrol car emissions use the documented baseline with transparent units", () => {
  const estimate = estimatePetrolCarEmissions(10_000);
  assert.equal(estimate.grams, 1620);
  assert.equal(estimate.kilograms, 1.62);
  assert.equal(estimate.factor.unit, "gCO₂e/passenger-km");
});
