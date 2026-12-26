import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";
import { calculateTravelCost } from "@/lib/domain/costs";
import { calculateEmissions } from "@/lib/domain/emissions";
import type { TransportMode } from "@/lib/domain/modes";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  status: z.enum(["active", "completed", "cancelled"]).optional(),
  actualDurationSeconds: z.number().nonnegative().optional(),
  distanceMeters: z.number().positive().optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const db = getDb();
  const trip = db
    .prepare(
      `SELECT t.*, r.geometry_json, e.total_co2_kg, e.co2_saved_kg, e.factor_source,
              c.total_cost, c.currency, c.assumptions
       FROM trips t
       LEFT JOIN routes r ON r.id = t.route_id
       LEFT JOIN emission_records e ON e.trip_id = t.id
       LEFT JOIN cost_records c ON c.trip_id = t.id
       WHERE t.id = ? AND t.user_id = ?`,
    )
    .get(id, auth.user.id);

  if (!trip) {
    return NextResponse.json({ error: "Trip not found." }, { status: 404 });
  }
  return NextResponse.json({ trip });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid trip update." }, { status: 400 });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM trips WHERE id = ? AND user_id = ?")
    .get(id, auth.user.id) as
    | {
        id: string;
        mode: TransportMode;
        distance_meters: number;
        duration_seconds: number;
        passengers: number;
      }
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: "Trip not found." }, { status: 404 });
  }

  const nextDistance = parsed.data.distanceMeters ?? existing.distance_meters;
  const nextStatus = parsed.data.status ?? "completed";
  const completedAt = nextStatus === "completed" ? new Date().toISOString() : null;

  db.prepare(
    `UPDATE trips
     SET status = ?, actual_duration_seconds = COALESCE(?, actual_duration_seconds),
         distance_meters = ?, completed_at = COALESCE(?, completed_at)
     WHERE id = ? AND user_id = ?`,
  ).run(
    nextStatus,
    parsed.data.actualDurationSeconds ?? null,
    nextDistance,
    completedAt,
    id,
    auth.user.id,
  );

  if (parsed.data.distanceMeters) {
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

    const emissions = calculateEmissions({
      distanceMeters: nextDistance,
      mode: existing.mode,
      passengers: existing.passengers,
      gridEmissionFactorKgPerKwh: profile?.grid_emission_factor_kg_per_kwh,
    });
    const cost = calculateTravelCost(nextDistance, existing.mode, existing.passengers, {
      currency: profile?.currency,
      petrolPricePerLitre: profile?.petrol_price_per_l,
      dieselPricePerLitre: profile?.diesel_price_per_l,
      electricityPricePerKwh: profile?.electricity_price_per_kwh,
      busFareFlat: profile?.bus_fare_flat,
      metroFareFlat: profile?.metro_fare_flat,
      trainFareFlat: profile?.train_fare_flat,
    });

    db.prepare(
      `UPDATE emission_records
       SET distance_km = ?, total_co2_kg = ?, co2_per_km_kg = ?, co2_per_passenger_kg = ?,
           baseline_co2_kg = ?, co2_saved_kg = ?
       WHERE trip_id = ? AND user_id = ?`,
    ).run(
      emissions.distanceKm,
      emissions.totalCo2Kg,
      emissions.co2PerKmKg,
      emissions.co2PerPassengerKg,
      emissions.baselineCo2Kg,
      emissions.co2SavedKg,
      id,
      auth.user.id,
    );

    db.prepare(
      `UPDATE cost_records
       SET total_cost = ?, cost_per_km = ?, cost_per_passenger = ?, energy_or_fuel_used = ?
       WHERE trip_id = ? AND user_id = ?`,
    ).run(
      cost.totalCost,
      cost.costPerKm,
      cost.costPerPassenger,
      cost.energyOrFuelUsed,
      id,
      auth.user.id,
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
  const res = db.prepare("DELETE FROM trips WHERE id = ? AND user_id = ?").run(id, auth.user.id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "Trip not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
