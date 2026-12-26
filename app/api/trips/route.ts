import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";
import { calculateTravelCost } from "@/lib/domain/costs";
import { calculateEmissions } from "@/lib/domain/emissions";
import { TRANSPORT_MODES } from "@/lib/domain/modes";

export const dynamic = "force-dynamic";

const createTripSchema = z.object({
  originLabel: z.string().trim().min(1).max(200),
  originLat: z.number().gte(-90).lte(90),
  originLon: z.number().gte(-180).lte(180),
  destinationLabel: z.string().trim().min(1).max(200),
  destinationLat: z.number().gte(-90).lte(90),
  destinationLon: z.number().gte(-180).lte(180),
  mode: z.enum(TRANSPORT_MODES),
  provider: z.string().trim().min(1).max(120),
  distanceMeters: z.number().positive(),
  durationSeconds: z.number().nonnegative(),
  actualDurationSeconds: z.number().nonnegative().optional(),
  passengers: z.coerce.number().int().min(1).max(8).default(1),
  status: z.enum(["active", "completed"]).default("completed"),
  trafficCondition: z.string().max(120).optional(),
  trafficDelaySeconds: z.number().nonnegative().default(0),
  geometry: z.array(z.tuple([z.number(), z.number()])).min(1),
  isLocked: z.boolean().default(true),
  vehicleId: z.string().optional(),
  efficiencyKmPerUnit: z.number().positive().optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = request.nextUrl.searchParams;
  const mode = sp.get("mode");
  const from = sp.get("from");
  const to = sp.get("to");
  const maxCo2 = sp.get("maxCo2");
  const maxCost = sp.get("maxCost");

  const conditions = ["t.user_id = ?"];
  const params: Array<string | number> = [auth.user.id];

  if (mode && mode !== "all") {
    conditions.push("t.mode = ?");
    params.push(mode);
  }
  if (from) {
    conditions.push("t.started_at >= ?");
    params.push(`${from}T00:00:00.000Z`);
  }
  if (to) {
    conditions.push("t.started_at <= ?");
    params.push(`${to}T23:59:59.999Z`);
  }
  if (maxCo2 && Number.isFinite(Number(maxCo2))) {
    conditions.push("COALESCE(e.total_co2_kg, 0) <= ?");
    params.push(Number(maxCo2));
  }
  if (maxCost && Number.isFinite(Number(maxCost))) {
    conditions.push("COALESCE(c.total_cost, 0) <= ?");
    params.push(Number(maxCost));
  }

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT t.*, r.geometry_json, r.is_locked,
              e.total_co2_kg, e.co2_per_km_kg, e.co2_saved_kg, e.factor_source,
              c.total_cost, c.cost_per_km, c.currency, c.energy_or_fuel_used, c.energy_unit
       FROM trips t
       LEFT JOIN routes r ON r.id = t.route_id
       LEFT JOIN emission_records e ON e.trip_id = t.id
       LEFT JOIN cost_records c ON c.trip_id = t.id
       WHERE ${conditions.join(" AND ")}
       ORDER BY t.started_at DESC
       LIMIT 200`,
    )
    .all(...params);

  return NextResponse.json({ trips: rows });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = createTripSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid trip payload." },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const db = getDb();
  const profile = db
    .prepare("SELECT * FROM user_profiles WHERE user_id = ?")
    .get(auth.user.id) as
    | {
        currency: string;
        petrol_price_per_l: number;
        diesel_price_per_l: number;
        electricity_price_per_kwh: number;
        bus_fare_flat: number;
        metro_fare_flat: number;
        train_fare_flat: number;
        grid_emission_factor_kg_per_kwh: number;
      }
    | undefined;

  let efficiency = d.efficiencyKmPerUnit;
  if (!efficiency && d.vehicleId) {
    const v = db
      .prepare("SELECT efficiency_km_per_unit FROM vehicles WHERE id = ? AND user_id = ?")
      .get(d.vehicleId, auth.user.id) as { efficiency_km_per_unit: number } | undefined;
    if (v) efficiency = v.efficiency_km_per_unit;
  }

  const emissions = calculateEmissions({
    distanceMeters: d.distanceMeters,
    mode: d.mode,
    passengers: d.passengers,
    efficiencyKmPerUnit: efficiency,
    gridEmissionFactorKgPerKwh: profile?.grid_emission_factor_kg_per_kwh,
    durationSeconds: d.durationSeconds,
  });

  const cost = calculateTravelCost(d.distanceMeters, d.mode, d.passengers, {
    currency: profile?.currency ?? "INR",
    petrolPricePerLitre: profile?.petrol_price_per_l,
    dieselPricePerLitre: profile?.diesel_price_per_l,
    electricityPricePerKwh: profile?.electricity_price_per_kwh,
    busFareFlat: profile?.bus_fare_flat,
    metroFareFlat: profile?.metro_fare_flat,
    trainFareFlat: profile?.train_fare_flat,
    efficiencyKmPerUnit: efficiency,
  });

  const routeId = crypto.randomUUID();
  const tripId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  db.exec("BEGIN;");
  try {
    db.prepare(
      `INSERT INTO routes (
        id, user_id, origin_label, origin_lat, origin_lon, destination_label, destination_lat, destination_lon,
        mode, provider, distance_meters, duration_seconds, traffic_delay_seconds, geometry_json, is_locked, confirmed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      routeId,
      auth.user.id,
      d.originLabel,
      d.originLat,
      d.originLon,
      d.destinationLabel,
      d.destinationLat,
      d.destinationLon,
      d.mode,
      d.provider,
      d.distanceMeters,
      d.durationSeconds,
      d.trafficDelaySeconds,
      JSON.stringify(d.geometry),
      d.isLocked ? 1 : 0,
      d.isLocked ? nowIso : null,
    );

    db.prepare(
      `INSERT INTO trips (
        id, user_id, route_id, vehicle_id, origin_label, origin_lat, origin_lon,
        destination_label, destination_lat, destination_lon, mode, provider,
        distance_meters, duration_seconds, actual_duration_seconds, passengers, status,
        traffic_condition, traffic_delay_seconds, started_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      tripId,
      auth.user.id,
      routeId,
      d.vehicleId ?? null,
      d.originLabel,
      d.originLat,
      d.originLon,
      d.destinationLabel,
      d.destinationLat,
      d.destinationLon,
      d.mode,
      d.provider,
      d.distanceMeters,
      d.durationSeconds,
      d.actualDurationSeconds ?? (d.status === "completed" ? d.durationSeconds : null),
      d.passengers,
      d.status,
      d.trafficCondition ?? (d.trafficDelaySeconds > 0 ? `Delay ${Math.round(d.trafficDelaySeconds / 60)} min` : "Normal"),
      d.trafficDelaySeconds,
      nowIso,
      d.status === "completed" ? nowIso : null,
    );

    db.prepare(
      `INSERT INTO emission_records (
        id, user_id, trip_id, mode, distance_km, passengers, total_co2_kg, co2_per_km_kg,
        co2_per_passenger_kg, baseline_co2_kg, co2_saved_kg, factor_source, factor_value, factor_unit,
        co_g, nox_g, pm25_g, pm10_g, voc_g, direct_co2_kg, indirect_co2_kg, traffic_level, adjusted_fuel_used,
        recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      auth.user.id,
      tripId,
      d.mode,
      emissions.distanceKm,
      emissions.passengers,
      emissions.totalCo2Kg,
      emissions.co2PerKmKg,
      emissions.co2PerPassengerKg,
      emissions.baselineCo2Kg,
      emissions.co2SavedKg,
      emissions.factor.source,
      emissions.factor.value,
      emissions.factor.unit,
      emissions.totalPollutants.coGrams,
      emissions.totalPollutants.noxGrams,
      emissions.totalPollutants.pm25Grams,
      emissions.totalPollutants.pm10Grams,
      emissions.totalPollutants.vocGrams,
      emissions.directTailpipe.co2Kg,
      emissions.indirectElectricity.co2Kg,
      emissions.trafficCondition,
      emissions.energyOrFuelConsumed,
      nowIso,
    );

    db.prepare(
      `INSERT INTO cost_records (
        id, user_id, trip_id, mode, currency, total_cost, cost_per_km, cost_per_passenger,
        energy_or_fuel_used, energy_unit, assumptions, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      auth.user.id,
      tripId,
      d.mode,
      cost.currency,
      cost.totalCost,
      cost.costPerKm,
      cost.costPerPassenger,
      cost.energyOrFuelUsed,
      cost.energyUnit,
      cost.assumptions,
      nowIso,
    );

    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save trip." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      tripId,
      routeId,
      emissions,
      cost,
    },
    { status: 201 },
  );
}
