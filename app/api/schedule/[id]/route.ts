import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";
import { calculateTravelCost } from "@/lib/domain/costs";
import { calculateEmissions } from "@/lib/domain/emissions";
import { TRANSPORT_MODES, type TransportMode } from "@/lib/domain/modes";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  departureTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  mode: z.enum(TRANSPORT_MODES).optional(),
  passengers: z.coerce.number().int().min(1).max(8).optional(),
  returnJourney: z.boolean().optional(),
  returnTime: z.string().optional().nullable(),
  recurrence: z.enum(["once", "daily", "weekly", "custom"]).optional(),
  customDays: z.array(z.string()).optional(),
  status: z.enum(["scheduled", "completed", "cancelled"]).optional(),
  notes: z.string().max(400).optional().nullable(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid update payload." },
      { status: 400 },
    );
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM scheduled_trips WHERE id = ? AND user_id = ?")
    .get(id, auth.user.id) as
    | {
        id: string;
        origin_label: string;
        origin_lat: number;
        origin_lon: number;
        destination_label: string;
        destination_lat: number;
        destination_lon: number;
        travel_date: string;
        departure_time: string;
        mode: TransportMode;
        passengers: number;
        return_journey: number;
        return_time: string | null;
        recurrence: string;
        custom_days_json: string | null;
        distance_meters: number;
        duration_seconds: number;
        status: string;
        notes: string | null;
      }
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: "Scheduled trip not found." }, { status: 404 });
  }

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

  const nextMode = parsed.data.mode ?? existing.mode;
  const nextPassengers = parsed.data.passengers ?? existing.passengers;
  const nextReturn = parsed.data.returnJourney ?? Boolean(existing.return_journey);
  const legMultiplier = nextReturn ? 2 : 1;

  const emissions = calculateEmissions({
    distanceMeters: existing.distance_meters * legMultiplier,
    mode: nextMode,
    passengers: nextPassengers,
    gridEmissionFactorKgPerKwh: profile?.grid_emission_factor_kg_per_kwh,
  });
  const cost = calculateTravelCost(
    existing.distance_meters * legMultiplier,
    nextMode,
    nextPassengers,
    {
      currency: profile?.currency,
      petrolPricePerLitre: profile?.petrol_price_per_l,
      dieselPricePerLitre: profile?.diesel_price_per_l,
      electricityPricePerKwh: profile?.electricity_price_per_kwh,
      busFareFlat: profile?.bus_fare_flat,
      metroFareFlat: profile?.metro_fare_flat,
      trainFareFlat: profile?.train_fare_flat,
    },
  );

  const nextStatus = parsed.data.status ?? existing.status;

  db.prepare(
    `UPDATE scheduled_trips SET
      travel_date = ?, departure_time = ?, mode = ?, passengers = ?,
      return_journey = ?, return_time = ?, recurrence = ?, custom_days_json = ?,
      estimated_co2_kg = ?, estimated_cost = ?, status = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
  ).run(
    parsed.data.travelDate ?? existing.travel_date,
    parsed.data.departureTime ?? existing.departure_time,
    nextMode,
    nextPassengers,
    nextReturn ? 1 : 0,
    parsed.data.returnTime !== undefined ? parsed.data.returnTime : existing.return_time,
    parsed.data.recurrence ?? existing.recurrence,
    parsed.data.customDays ? JSON.stringify(parsed.data.customDays) : existing.custom_days_json,
    Number(emissions.totalCo2Kg.toFixed(3)),
    Number(cost.totalCost.toFixed(2)),
    nextStatus,
    parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
    id,
    auth.user.id,
  );

  // If transitioning to completed, also record it as a real completed trip + emission + cost record
  if (existing.status !== "completed" && nextStatus === "completed" && existing.distance_meters > 0) {
    const tripId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const singleEmissions = calculateEmissions({
      distanceMeters: existing.distance_meters,
      mode: nextMode,
      passengers: nextPassengers,
      gridEmissionFactorKgPerKwh: profile?.grid_emission_factor_kg_per_kwh,
    });
    const singleCost = calculateTravelCost(existing.distance_meters, nextMode, nextPassengers, {
      currency: profile?.currency,
      petrolPricePerLitre: profile?.petrol_price_per_l,
      dieselPricePerLitre: profile?.diesel_price_per_l,
      electricityPricePerKwh: profile?.electricity_price_per_kwh,
      busFareFlat: profile?.bus_fare_flat,
      metroFareFlat: profile?.metro_fare_flat,
      trainFareFlat: profile?.train_fare_flat,
    });

    db.prepare(
      `INSERT INTO trips (
        id, user_id, origin_label, origin_lat, origin_lon, destination_label, destination_lat, destination_lon,
        mode, provider, distance_meters, duration_seconds, actual_duration_seconds, passengers, status,
        traffic_condition, started_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled Trip Completion', ?, ?, ?, ?, 'completed', 'Scheduled', ?, ?)`,
    ).run(
      tripId,
      auth.user.id,
      existing.origin_label,
      existing.origin_lat,
      existing.origin_lon,
      existing.destination_label,
      existing.destination_lat,
      existing.destination_lon,
      nextMode,
      existing.distance_meters,
      existing.duration_seconds,
      existing.duration_seconds,
      nextPassengers,
      nowIso,
      nowIso,
    );

    db.prepare(
      `INSERT INTO emission_records (
        id, user_id, trip_id, mode, distance_km, passengers, total_co2_kg, co2_per_km_kg,
        co2_per_passenger_kg, baseline_co2_kg, co2_saved_kg, factor_source, factor_value, factor_unit, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      auth.user.id,
      tripId,
      nextMode,
      singleEmissions.distanceKm,
      singleEmissions.passengers,
      singleEmissions.totalCo2Kg,
      singleEmissions.co2PerKmKg,
      singleEmissions.co2PerPassengerKg,
      singleEmissions.baselineCo2Kg,
      singleEmissions.co2SavedKg,
      singleEmissions.factor.source,
      singleEmissions.factor.value,
      singleEmissions.factor.unit,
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
      nextMode,
      singleCost.currency,
      singleCost.totalCost,
      singleCost.costPerKm,
      singleCost.costPerPassenger,
      singleCost.energyOrFuelUsed,
      singleCost.energyUnit,
      singleCost.assumptions,
      nowIso,
    );
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const db = getDb();
  const res = db
    .prepare("DELETE FROM scheduled_trips WHERE id = ? AND user_id = ?")
    .run(id, auth.user.id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "Scheduled trip not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
