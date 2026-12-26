import crypto from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../lib/auth/password";
import { resetDbForTests } from "../lib/db";
import { calculateTravelCost } from "../lib/domain/costs";
import { calculateEmissions } from "../lib/domain/emissions";
import { evaluateAndSyncAchievements } from "../lib/domain/gamification";
import { recommendRoutes, type ModeComparisonOption } from "../lib/domain/recommendations";

test("password hashing uses salted scrypt and verifies securely", () => {
  const hash = hashPassword("StrongPass#2026");
  assert.ok(hash.includes(":"));
  assert.equal(verifyPassword("StrongPass#2026", hash), true);
  assert.equal(verifyPassword("WrongPass", hash), false);
});

test("multi-modal CO2 calculation handles petrol, EV, and zero-operational active modes", () => {
  const petrol = calculateEmissions({
    distanceMeters: 15_000,
    mode: "car_petrol",
    efficiencyKmPerUnit: 15,
  });
  // 15 km / 15 km/L = 1 L * 2.31 = 2.31 kgCO2e
  assert.equal(Number(petrol.totalCo2Kg.toFixed(2)), 2.31);

  const ev = calculateEmissions({
    distanceMeters: 12_400,
    mode: "car_ev",
    efficiencyKmPerUnit: 6.2,
    gridEmissionFactorKgPerKwh: 0.716,
  });
  // 12.4 km / 6.2 km/kWh = 2 kWh * 0.716 = 1.432 kgCO2e
  assert.equal(Number(ev.totalCo2Kg.toFixed(3)), 1.432);

  const bike = calculateEmissions({ distanceMeters: 10_000, mode: "bicycle" });
  assert.equal(bike.totalCo2Kg, 0);
  assert.match(bike.lifecycleDistinctionNote, /Lifecycle emissions/i);
});

test("travel cost calculation separates fuel, electricity, and active modes", () => {
  const petrolCost = calculateTravelCost(30_000, "car_petrol", 1, {
    currency: "INR",
    petrolPricePerLitre: 100,
    efficiencyKmPerUnit: 15,
  });
  assert.equal(petrolCost.totalCost, 200);
  assert.equal(petrolCost.energyUnit, "L");

  const walkCost = calculateTravelCost(3_000, "walking", 1, { currency: "INR" });
  assert.equal(walkCost.totalCost, 0);
});

test("smart route recommendation identifies fastest, cheapest, and greenest independently", () => {
  const mk = (
    mode: ModeComparisonOption["mode"],
    label: string,
    durationSeconds: number,
    cost: number,
    co2Kg: number,
  ): ModeComparisonOption => ({
    mode,
    label,
    available: true,
    isApproximate: false,
    availabilityNote: "Test",
    provider: "Test",
    distanceMeters: 10_000,
    durationSeconds,
    noTrafficDurationSeconds: durationSeconds,
    trafficDelaySeconds: 0,
    trafficCondition: "free_flow",
    trafficLabel: "Free-flow traffic",
    co2Kg,
    directCo2Kg: co2Kg,
    indirectCo2Kg: 0,
    co2PerKmKg: co2Kg / 10,
    coGrams: 0,
    noxGrams: 0,
    pm25Grams: 0,
    pm10Grams: 0,
    vocGrams: 0,
    cost,
    costPerKm: cost / 10,
    currency: "INR",
    energyOrFuelUsed: 1,
    energyUnit: "n/a",
    calculationExplanation: "Test",
    geometry: [
      [77.59, 12.97],
      [77.6, 12.98],
    ],
  });

  const recs = recommendRoutes([
    mk("car_petrol", "Petrol Car", 900, 120, 1.62), // fastest
    mk("bus", "Bus", 1800, 20, 0.89), // cheapest
    mk("bicycle", "Bicycle", 2400, 0, 0), // also cheapest & greenest, test separation:
    mk("car_ev", "Electric Vehicle", 1000, 18, 0.7),
  ]);

  const byCat = Object.fromEntries(recs.map((r) => [r.category, r.option.mode]));
  assert.equal(byCat.fastest, "car_petrol");
  assert.equal(byCat.greenest, "bicycle");
  assert.equal(byCat.cheapest, "bicycle");
  assert.ok(byCat.balanced);
});

test("database migrations and achievement unlocking work end-to-end", () => {
  const db = resetDbForTests(":memory:");
  const userId = crypto.randomUUID();
  db.prepare(
    "INSERT INTO users (id, full_name, email, password_hash, preferred_mode) VALUES (?, ?, ?, ?, ?)",
  ).run(userId, "Test User", "test@example.com", hashPassword("TestPass123"), "bicycle");
  db.prepare("INSERT INTO user_profiles (user_id) VALUES (?)").run(userId);

  const tripId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO trips (
      id, user_id, origin_label, origin_lat, origin_lon, destination_label, destination_lat, destination_lon,
      mode, provider, distance_meters, duration_seconds, status, started_at, completed_at
    ) VALUES (?, ?, 'A', 12.9, 77.5, 'B', 12.95, 77.6, 'bicycle', 'TomTom', 8000, 1500, 'completed', datetime('now'), datetime('now'))`,
  ).run(tripId, userId);

  db.prepare(
    `INSERT INTO emission_records (
      id, user_id, trip_id, mode, distance_km, passengers, total_co2_kg, co2_per_km_kg,
      co2_per_passenger_kg, baseline_co2_kg, co2_saved_kg, factor_source, factor_value, factor_unit
    ) VALUES (?, ?, ?, 'bicycle', 8, 1, 0, 0, 0, 1.296, 1.296, 'Zero', 0, 'kgCO2e/pkm')`,
  ).run(crypto.randomUUID(), userId, tripId);

  const summary = evaluateAndSyncAchievements(userId);
  assert.ok(summary.sustainableScore > 0);
  const firstGreen = summary.achievements.find((a) => a.code === "first_green_trip");
  const zeroEmission = summary.achievements.find((a) => a.code === "zero_emission_journey");
  assert.equal(firstGreen?.unlocked, true);
  assert.equal(zeroEmission?.unlocked, true);
});
