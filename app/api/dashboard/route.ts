import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";
import { isSustainableMode, MODE_META, normalizeMode } from "@/lib/domain/modes";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const db = getDb();
  const trips = db
    .prepare(
      `SELECT t.id, t.origin_label, t.destination_label, t.mode, t.provider, t.distance_meters,
              t.duration_seconds, t.actual_duration_seconds, t.traffic_condition, t.traffic_delay_seconds, t.started_at,
              COALESCE(e.total_co2_kg, 0) AS co2_kg,
              COALESCE(e.co2_saved_kg, 0) AS co2_saved_kg,
              COALESCE(e.co_g, 0) AS co_g,
              COALESCE(e.nox_g, 0) AS nox_g,
              COALESCE(e.pm25_g, 0) AS pm25_g,
              COALESCE(e.pm10_g, 0) AS pm10_g,
              COALESCE(e.voc_g, 0) AS voc_g,
              COALESCE(e.direct_co2_kg, 0) AS direct_co2_kg,
              COALESCE(e.indirect_co2_kg, 0) AS indirect_co2_kg,
              COALESCE(c.total_cost, 0) AS cost,
              COALESCE(c.currency, 'INR') AS currency
       FROM trips t
       LEFT JOIN emission_records e ON e.trip_id = t.id
       LEFT JOIN cost_records c ON c.trip_id = t.id
       WHERE t.user_id = ? AND t.status IN ('completed', 'active')
       ORDER BY t.started_at ASC`,
    )
    .all(auth.user.id) as Array<{
    id: string;
    origin_label: string;
    destination_label: string;
    mode: string;
    provider: string;
    distance_meters: number;
    duration_seconds: number;
    actual_duration_seconds: number | null;
    traffic_condition: string | null;
    traffic_delay_seconds: number;
    started_at: string;
    co2_kg: number;
    co2_saved_kg: number;
    co_g: number;
    nox_g: number;
    pm25_g: number;
    pm10_g: number;
    voc_g: number;
    direct_co2_kg: number;
    indirect_co2_kg: number;
    cost: number;
    currency: string;
  }>;

  const profile = db
    .prepare("SELECT currency FROM user_profiles WHERE user_id = ?")
    .get(auth.user.id) as { currency: string } | undefined;

  const upcomingCountRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM scheduled_trips WHERE user_id = ? AND status = 'scheduled'")
    .get(auth.user.id) as { cnt: number };

  const unreadNotificationsRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0")
    .get(auth.user.id) as { cnt: number };

  const groupRows = db
    .prepare(
      `SELECT g.id, g.title, g.origin_label, g.destination_label, g.distance_meters, g.traffic_level, g.invite_code,
              (SELECT COUNT(*) FROM group_trip_participants gp WHERE gp.group_trip_id = g.id) AS participant_count
       FROM group_trips g
       JOIN group_trip_participants p ON p.group_trip_id = g.id
       WHERE p.user_id = ?
       ORDER BY g.created_at DESC
       LIMIT 3`,
    )
    .all(auth.user.id) as Array<{
    id: string;
    title: string;
    origin_label: string;
    destination_label: string;
    distance_meters: number;
    traffic_level: string;
    invite_code: string;
    participant_count: number;
  }>;

  const totalTrips = trips.length;
  const totalDistanceKm = trips.reduce((s, t) => s + t.distance_meters / 1_000, 0);
  const totalTravelMinutes = trips.reduce(
    (s, t) => s + (t.actual_duration_seconds ?? t.duration_seconds) / 60,
    0,
  );
  const totalCost = trips.reduce((s, t) => s + t.cost, 0);
  const totalCo2Kg = trips.reduce((s, t) => s + t.co2_kg, 0);
  const totalCo2SavedKg = trips.reduce((s, t) => s + t.co2_saved_kg, 0);
  const avgCo2PerTrip = totalTrips > 0 ? totalCo2Kg / totalTrips : 0;

  const pollutants = {
    co2Kg: Number(totalCo2Kg.toFixed(3)),
    directCo2Kg: Number(trips.reduce((s, t) => s + t.direct_co2_kg, 0).toFixed(3)),
    indirectCo2Kg: Number(trips.reduce((s, t) => s + t.indirect_co2_kg, 0).toFixed(3)),
    coGrams: Number(trips.reduce((s, t) => s + t.co_g, 0).toFixed(2)),
    noxGrams: Number(trips.reduce((s, t) => s + t.nox_g, 0).toFixed(2)),
    pm25Grams: Number(trips.reduce((s, t) => s + t.pm25_g, 0).toFixed(3)),
    pm10Grams: Number(trips.reduce((s, t) => s + t.pm10_g, 0).toFixed(3)),
    vocGrams: Number(trips.reduce((s, t) => s + t.voc_g, 0).toFixed(2)),
  };

  const now = new Date();
  const currentMonthKey = now.toISOString().slice(0, 7);
  const monthlyCo2Kg = trips
    .filter((t) => t.started_at.startsWith(currentMonthKey))
    .reduce((s, t) => s + t.co2_kg, 0);

  const modeCounts = new Map<string, { trips: number; distanceKm: number; co2Kg: number; cost: number }>();
  const monthlySeriesMap = new Map<string, { month: string; co2Kg: number; savedKg: number; cost: number; trips: number }>();
  const weeklySeriesMap = new Map<string, { day: string; co2Kg: number; distanceKm: number }>();

  let transitTrips = 0;
  let evTrips = 0;
  let activeKm = 0;
  let sustainableTrips = 0;

  for (const t of trips) {
    const mode = normalizeMode(t.mode);
    if (isSustainableMode(mode)) sustainableTrips += 1;
    const cur = modeCounts.get(mode) ?? { trips: 0, distanceKm: 0, co2Kg: 0, cost: 0 };
    cur.trips += 1;
    cur.distanceKm += t.distance_meters / 1_000;
    cur.co2Kg += t.co2_kg;
    cur.cost += t.cost;
    modeCounts.set(mode, cur);

    if (mode === "bus" || mode === "metro" || mode === "train") transitTrips += 1;
    if (mode === "car_ev" || mode === "e_scooter") evTrips += 1;
    if (mode === "walking" || mode === "bicycle") activeKm += t.distance_meters / 1_000;

    const month = t.started_at.slice(0, 7);
    const mEntry = monthlySeriesMap.get(month) ?? { month, co2Kg: 0, savedKg: 0, cost: 0, trips: 0 };
    mEntry.co2Kg += t.co2_kg;
    mEntry.savedKg += t.co2_saved_kg;
    mEntry.cost += t.cost;
    mEntry.trips += 1;
    monthlySeriesMap.set(month, mEntry);

    const day = t.started_at.slice(0, 10);
    const wEntry = weeklySeriesMap.get(day) ?? { day, co2Kg: 0, distanceKm: 0 };
    wEntry.co2Kg += t.co2_kg;
    wEntry.distanceKm += t.distance_meters / 1_000;
    weeklySeriesMap.set(day, wEntry);
  }

  const modeBreakdown = [...modeCounts.entries()]
    .map(([mode, stats]) => ({
      mode,
      label: MODE_META[normalizeMode(mode)].label,
      trips: stats.trips,
      percentage: totalTrips > 0 ? Math.round((stats.trips / totalTrips) * 100) : 0,
      distanceKm: Number(stats.distanceKm.toFixed(1)),
      co2Kg: Number(stats.co2Kg.toFixed(2)),
      cost: Number(stats.cost.toFixed(2)),
      sustainable: isSustainableMode(mode),
    }))
    .sort((a, b) => b.trips - a.trips);

  const mostFrequentMode = modeBreakdown[0]?.label ?? null;
  const latestTrip = trips.length > 0 ? trips[trips.length - 1] : null;
  const sustainableShare = totalTrips > 0 ? Math.round((sustainableTrips / totalTrips) * 100) : 0;

  const recommendedTransport = !latestTrip
    ? "Plan a trip to receive a route-specific recommendation."
    : latestTrip.distance_meters <= 5_000
      ? "Distance ≤ 5 km: Walking, Bicycle, or E-Scooter produces zero tailpipe pollutants."
      : latestTrip.distance_meters <= 10_000
        ? "Distance 5–10 km: Bicycle, Namma Metro, or Electric Vehicle minimizes CO2, NOx, and PM2.5."
        : "Distance > 10 km: Namma Metro, Bus, or Shared EV cuts per-person emissions significantly vs solo ICE driving.";

  return NextResponse.json({
    overview: {
      totalTrips,
      totalDistanceKm: Number(totalDistanceKm.toFixed(1)),
      totalTravelMinutes: Math.round(totalTravelMinutes),
      totalCost: Number(totalCost.toFixed(2)),
      currency: profile?.currency ?? "INR",
      upcomingScheduledCount: upcomingCountRow.cnt,
      unreadNotifications: unreadNotificationsRow.cnt,
      sustainableShare,
    },
    carbon: {
      totalCo2Kg: Number(totalCo2Kg.toFixed(2)),
      totalCo2SavedKg: Number(totalCo2SavedKg.toFixed(2)),
      avgCo2PerTripKg: Number(avgCo2PerTrip.toFixed(2)),
      monthlyCo2Kg: Number(monthlyCo2Kg.toFixed(2)),
    },
    pollutants,
    latestTrip: latestTrip
      ? {
          id: latestTrip.id,
          originLabel: latestTrip.origin_label,
          destinationLabel: latestTrip.destination_label,
          modeLabel: MODE_META[normalizeMode(latestTrip.mode)].label,
          distanceKm: Number((latestTrip.distance_meters / 1000).toFixed(1)),
          durationMinutes: Math.round(latestTrip.duration_seconds / 60),
          trafficCondition: latestTrip.traffic_condition ?? "Normal",
          co2Kg: Number(latestTrip.co2_kg.toFixed(2)),
          provider: latestTrip.provider,
        }
      : null,
    recommendedTransport,
    groupSummary: {
      count: groupRows.length,
      groups: groupRows,
    },
    transportStats: {
      mostFrequentMode,
      publicTransportPercent: totalTrips > 0 ? Math.round((transitTrips / totalTrips) * 100) : 0,
      evUsagePercent: totalTrips > 0 ? Math.round((evTrips / totalTrips) * 100) : 0,
      activeMobilityKm: Number(activeKm.toFixed(1)),
      modeBreakdown,
    },
    charts: {
      monthlyTrends: [...monthlySeriesMap.values()].map((m) => ({
        ...m,
        co2Kg: Number(m.co2Kg.toFixed(2)),
        savedKg: Number(m.savedKg.toFixed(2)),
        cost: Number(m.cost.toFixed(2)),
      })),
      dailyTrends: [...weeklySeriesMap.values()].slice(-14).map((d) => ({
        ...d,
        co2Kg: Number(d.co2Kg.toFixed(2)),
        distanceKm: Number(d.distanceKm.toFixed(1)),
      })),
    },
  });
}
