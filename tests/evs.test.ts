import test from "node:test";
import assert from "node:assert/strict";
import { filterModesByDistance, TRANSPORT_MODES } from "../lib/domain/modes";
import { calculateEmissions } from "../lib/domain/emissions";
import { compareGroupEmissions } from "../lib/domain/groupEmissions";
import { isEvsRelevantQuestion, OFF_TOPIC_RESPONSE } from "../lib/domain/assistant";
import { fetchGoogleRoutes } from "../lib/providers/googleMaps";

test("TEST 1-3: distance-based transportation filtering follows exact 4km/5km/5.1km/8km/10km/10.1km thresholds", () => {
  // 4 km & 5 km -> walking and bicycle available
  for (const d of [4_000, 5_000]) {
    const modes = filterModesByDistance(d, TRANSPORT_MODES);
    assert.equal(modes.includes("walking"), true, `${d}m should include walking`);
    assert.equal(modes.includes("bicycle"), true, `${d}m should include bicycle`);
  }

  // 5.1 km, 8 km, 10 km -> walking removed, bicycle available
  for (const d of [5_100, 8_000, 10_000]) {
    const modes = filterModesByDistance(d, TRANSPORT_MODES);
    assert.equal(modes.includes("walking"), false, `${d}m must remove walking`);
    assert.equal(modes.includes("bicycle"), true, `${d}m should keep bicycle`);
  }

  // 10.1 km & 12 km -> both walking and bicycle removed
  for (const d of [10_100, 12_000]) {
    const modes = filterModesByDistance(d, TRANSPORT_MODES);
    assert.equal(modes.includes("walking"), false, `${d}m must remove walking`);
    assert.equal(modes.includes("bicycle"), false, `${d}m must remove bicycle`);
  }
});

test("TEST 6-8: traffic conditions influence fuel consumption and calculate 6 pollutants separately", () => {
  const freeFlow = calculateEmissions({
    distanceMeters: 15_000,
    mode: "car_petrol",
    efficiencyKmPerUnit: 15,
    trafficCondition: "free_flow",
  });
  const stopAndGo = calculateEmissions({
    distanceMeters: 15_000,
    mode: "car_petrol",
    efficiencyKmPerUnit: 15,
    trafficCondition: "stop_and_go",
  });

  assert.ok(stopAndGo.energyOrFuelConsumed > freeFlow.energyOrFuelConsumed);
  assert.ok(stopAndGo.totalCo2Kg > freeFlow.totalCo2Kg);
  assert.ok(stopAndGo.totalPollutants.coGrams > freeFlow.totalPollutants.coGrams);
  assert.ok(stopAndGo.totalPollutants.noxGrams > freeFlow.totalPollutants.noxGrams);
  assert.ok(stopAndGo.totalPollutants.pm25Grams > freeFlow.totalPollutants.pm25Grams);
  assert.ok(stopAndGo.totalPollutants.pm10Grams > freeFlow.totalPollutants.pm10Grams);
  assert.ok(stopAndGo.totalPollutants.vocGrams > freeFlow.totalPollutants.vocGrams);

  // EV produces zero direct tailpipe pollutants
  const ev = calculateEmissions({
    distanceMeters: 15_000,
    mode: "car_ev",
    gridEmissionFactorKgPerKwh: 0.716,
  });
  assert.equal(ev.directTailpipe.co2Kg, 0);
  assert.equal(ev.directTailpipe.coGrams, 0);
  assert.equal(ev.directTailpipe.noxGrams, 0);
  assert.ok(ev.indirectElectricity.co2Kg > 0);

  // Diesel has higher NOx/PM than CNG
  const diesel = calculateEmissions({ distanceMeters: 15_000, mode: "car_diesel" });
  const cng = calculateEmissions({ distanceMeters: 15_000, mode: "car_cng" });
  assert.ok(diesel.totalPollutants.noxGrams > cng.totalPollutants.noxGrams);
  assert.ok(diesel.totalPollutants.pm25Grams > cng.totalPollutants.pm25Grams);
});

test("TEST 11: group trip compares 5 individual cars vs 1 shared 5-seater car vs public transit", () => {
  const scenarios = compareGroupEmissions({
    distanceMeters: 20_000,
    participantCount: 5,
    carCapacity: 5,
    trafficCondition: "moderate",
  });

  const solo = scenarios.find((s) => s.id === "individual_cars")!;
  const shared = scenarios.find((s) => s.id === "shared_petrol")!;
  const metro = scenarios.find((s) => s.id === "public_metro")!;

  assert.equal(solo.vehiclesRequired, 5);
  assert.equal(shared.vehiclesRequired, 1);
  assert.ok(Math.abs(solo.totalGroupPollutants.co2Kg - shared.totalGroupPollutants.co2Kg * 5) < 0.05);
  assert.ok(shared.individualPollutants.co2Kg < solo.individualPollutants.co2Kg);
  assert.ok(metro.totalGroupPollutants.co2Kg < shared.totalGroupPollutants.co2Kg);
});

test("TEST 14: Google Routes API fails gracefully when GOOGLE_MAPS_API_KEY is missing", async () => {
  await assert.rejects(
    () =>
      fetchGoogleRoutes(
        { latitude: 12.9716, longitude: 77.5946 },
        { latitude: 12.9352, longitude: 77.6245 },
      ),
    /GOOGLE_MAPS_API_KEY/i,
  );
});

test("EVS Assistant scope guard accepts EVS queries and rejects unrelated questions", () => {
  assert.equal(isEvsRelevantQuestion("Which transportation option is best for my current trip?"), true);
  assert.equal(isEvsRelevantQuestion("How much CO2 did my previous trip produce?"), true);
  assert.equal(isEvsRelevantQuestion("Which option produces the least emissions for our group?"), true);
  assert.equal(isEvsRelevantQuestion("Compare petrol and EV fuel consumption"), true);

  assert.equal(isEvsRelevantQuestion("Who won the FIFA World Cup?"), false);
  assert.equal(isEvsRelevantQuestion("Write a poem about rain"), false);
  assert.equal(isEvsRelevantQuestion("What is the capital of France?"), false);
  assert.ok(OFF_TOPIC_RESPONSE.includes("EVS Assistant"));
});
