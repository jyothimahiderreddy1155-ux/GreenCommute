import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";
import { TRANSPORT_MODES } from "@/lib/domain/modes";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  preferredMode: z.enum(TRANSPORT_MODES).optional(),
  theme: z.enum(["light", "dark"]).optional(),
  currency: z.string().trim().min(1).max(8).optional(),
  petrolPricePerL: z.coerce.number().nonnegative().max(10_000).optional(),
  dieselPricePerL: z.coerce.number().nonnegative().max(10_000).optional(),
  electricityPricePerKwh: z.coerce.number().nonnegative().max(1_000).optional(),
  busFareFlat: z.coerce.number().nonnegative().max(10_000).optional(),
  metroFareFlat: z.coerce.number().nonnegative().max(10_000).optional(),
  trainFareFlat: z.coerce.number().nonnegative().max(10_000).optional(),
  gridEmissionFactorKgPerKwh: z.coerce.number().nonnegative().max(5).optional(),
  notifyUpcomingTrips: z.boolean().optional(),
  notifyTrafficIncidents: z.boolean().optional(),
  notifyMonthlySummary: z.boolean().optional(),
  notifyAchievements: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const db = getDb();
  const profile = db
    .prepare("SELECT * FROM user_profiles WHERE user_id = ?")
    .get(auth.user.id);
  const vehicles = db
    .prepare("SELECT * FROM vehicles WHERE user_id = ? ORDER BY is_default DESC, created_at DESC")
    .all(auth.user.id);

  return NextResponse.json({ user: auth.user, profile, vehicles });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid profile update." },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const db = getDb();

  if (d.fullName || d.preferredMode) {
    db.prepare(
      `UPDATE users SET
        full_name = COALESCE(?, full_name),
        preferred_mode = COALESCE(?, preferred_mode),
        updated_at = datetime('now')
       WHERE id = ?`,
    ).run(d.fullName ?? null, d.preferredMode ?? null, auth.user.id);
  }

  db.prepare(
    `UPDATE user_profiles SET
      theme = COALESCE(?, theme),
      currency = COALESCE(?, currency),
      petrol_price_per_l = COALESCE(?, petrol_price_per_l),
      diesel_price_per_l = COALESCE(?, diesel_price_per_l),
      electricity_price_per_kwh = COALESCE(?, electricity_price_per_kwh),
      bus_fare_flat = COALESCE(?, bus_fare_flat),
      metro_fare_flat = COALESCE(?, metro_fare_flat),
      train_fare_flat = COALESCE(?, train_fare_flat),
      grid_emission_factor_kg_per_kwh = COALESCE(?, grid_emission_factor_kg_per_kwh),
      notify_upcoming_trips = COALESCE(?, notify_upcoming_trips),
      notify_traffic_incidents = COALESCE(?, notify_traffic_incidents),
      notify_monthly_summary = COALESCE(?, notify_monthly_summary),
      notify_achievements = COALESCE(?, notify_achievements),
      updated_at = datetime('now')
     WHERE user_id = ?`,
  ).run(
    d.theme ?? null,
    d.currency ?? null,
    d.petrolPricePerL ?? null,
    d.dieselPricePerL ?? null,
    d.electricityPricePerKwh ?? null,
    d.busFareFlat ?? null,
    d.metroFareFlat ?? null,
    d.trainFareFlat ?? null,
    d.gridEmissionFactorKgPerKwh ?? null,
    d.notifyUpcomingTrips === undefined ? null : d.notifyUpcomingTrips ? 1 : 0,
    d.notifyTrafficIncidents === undefined ? null : d.notifyTrafficIncidents ? 1 : 0,
    d.notifyMonthlySummary === undefined ? null : d.notifyMonthlySummary ? 1 : 0,
    d.notifyAchievements === undefined ? null : d.notifyAchievements ? 1 : 0,
    auth.user.id,
  );

  const profile = db
    .prepare("SELECT * FROM user_profiles WHERE user_id = ?")
    .get(auth.user.id);
  return NextResponse.json({ ok: true, profile });
}
