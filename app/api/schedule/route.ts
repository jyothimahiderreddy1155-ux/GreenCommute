import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";
import { calculateTravelCost } from "@/lib/domain/costs";
import { calculateEmissions } from "@/lib/domain/emissions";
import { TRANSPORT_MODES } from "@/lib/domain/modes";

export const dynamic = "force-dynamic";

const scheduleSchema = z.object({
  originLabel: z.string().trim().min(1).max(200),
  originLat: z.number().gte(-90).lte(90),
  originLon: z.number().gte(-180).lte(180),
  destinationLabel: z.string().trim().min(1).max(200),
  destinationLat: z.number().gte(-90).lte(90),
  destinationLon: z.number().gte(-180).lte(180),
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format."),
  departureTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM time format."),
  mode: z.enum(TRANSPORT_MODES),
  passengers: z.coerce.number().int().min(1).max(8).default(1),
  returnJourney: z.boolean().default(false),
  returnTime: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")),
  recurrence: z.enum(["once", "daily", "weekly", "custom"]).default("once"),
  customDays: z.array(z.string()).default([]),
  distanceMeters: z.number().nonnegative().default(0),
  durationSeconds: z.number().nonnegative().default(0),
  notes: z.string().max(400).optional(),
});

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM scheduled_trips WHERE user_id = ? ORDER BY travel_date ASC, departure_time ASC",
    )
    .all(auth.user.id);

  return NextResponse.json({ scheduledTrips: rows });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = scheduleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid scheduled trip data." },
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
        notify_upcoming_trips: number;
      }
    | undefined;

  const legMultiplier = d.returnJourney ? 2 : 1;
  const emissions = calculateEmissions({
    distanceMeters: d.distanceMeters * legMultiplier,
    mode: d.mode,
    passengers: d.passengers,
    gridEmissionFactorKgPerKwh: profile?.grid_emission_factor_kg_per_kwh,
  });
  const cost = calculateTravelCost(
    d.distanceMeters * legMultiplier,
    d.mode,
    d.passengers,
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

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO scheduled_trips (
      id, user_id, origin_label, origin_lat, origin_lon,
      destination_label, destination_lat, destination_lon,
      travel_date, departure_time, mode, passengers, return_journey, return_time,
      recurrence, custom_days_json, distance_meters, duration_seconds,
      estimated_co2_kg, estimated_cost, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)`,
  ).run(
    id,
    auth.user.id,
    d.originLabel,
    d.originLat,
    d.originLon,
    d.destinationLabel,
    d.destinationLat,
    d.destinationLon,
    d.travelDate,
    d.departureTime,
    d.mode,
    d.passengers,
    d.returnJourney ? 1 : 0,
    d.returnTime || null,
    d.recurrence,
    JSON.stringify(d.customDays),
    d.distanceMeters,
    d.durationSeconds,
    Number(emissions.totalCo2Kg.toFixed(3)),
    Number(cost.totalCost.toFixed(2)),
    d.notes ?? null,
  );

  if ((profile?.notify_upcoming_trips ?? 1) === 1) {
    db.prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(
      crypto.randomUUID(),
      auth.user.id,
      "schedule",
      `Trip scheduled for ${d.travelDate} at ${d.departureTime}`,
      `${d.originLabel.split(",")[0]} -> ${d.destinationLabel.split(",")[0]} (${emissions.totalCo2Kg.toFixed(2)} kg CO2e estimated).`,
      "/dashboard/schedule",
    );
  }

  return NextResponse.json({ id }, { status: 201 });
}
