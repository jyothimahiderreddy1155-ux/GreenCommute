import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const range = request.nextUrl.searchParams.get("range") ?? "7d";
  const fromParam = request.nextUrl.searchParams.get("from");
  const toParam = request.nextUrl.searchParams.get("to");

  const now = new Date();
  let startDate: Date;
  let endDate: Date = now;

  switch (range) {
    case "today": {
      startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));
      break;
    }
    case "yesterday": {
      const y = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
      startDate = y;
      endDate = new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate(), 23, 59, 59, 999));
      break;
    }
    case "30d": {
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      break;
    }
    case "custom": {
      startDate = fromParam ? new Date(`${fromParam}T00:00:00.000Z`) : new Date(now.getTime() - 7 * 86_400_000);
      endDate = toParam ? new Date(`${toParam}T23:59:59.999Z`) : now;
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
        return NextResponse.json({ error: "Invalid custom date range." }, { status: 400 });
      }
      break;
    }
    case "7d":
    default: {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    }
  }

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, location_label, latitude, longitude, current_speed_kmh, free_flow_speed_kmh,
              delay_seconds, congestion_ratio, incident_count, road_closure, provider, observed_at
       FROM traffic_observations
       WHERE observed_at >= ? AND observed_at <= ?
       ORDER BY observed_at DESC
       LIMIT 500`,
    )
    .all(startDate.toISOString(), endDate.toISOString()) as Array<{
    id: string;
    location_label: string;
    latitude: number;
    longitude: number;
    current_speed_kmh: number;
    free_flow_speed_kmh: number;
    delay_seconds: number;
    congestion_ratio: number;
    incident_count: number;
    road_closure: number;
    provider: string;
    observed_at: string;
  }>;

  const count = rows.length;
  const avgSpeedKmh =
    count > 0 ? Number((rows.reduce((s, r) => s + r.current_speed_kmh, 0) / count).toFixed(1)) : null;
  const avgFreeFlowKmh =
    count > 0 ? Number((rows.reduce((s, r) => s + r.free_flow_speed_kmh, 0) / count).toFixed(1)) : null;
  const avgCongestionPercent =
    count > 0 ? Math.round((rows.reduce((s, r) => s + r.congestion_ratio, 0) / count) * 100) : null;

  // Time-of-day trends strictly from collected observations
  const byHour = new Map<number, { count: number; speedSum: number; congestionSum: number }>();
  const byLocation = new Map<string, { count: number; congestionSum: number; delaySum: number; speedSum: number }>();

  for (const r of rows) {
    const hr = new Date(r.observed_at).getHours();
    const hEntry = byHour.get(hr) ?? { count: 0, speedSum: 0, congestionSum: 0 };
    hEntry.count += 1;
    hEntry.speedSum += r.current_speed_kmh;
    hEntry.congestionSum += r.congestion_ratio;
    byHour.set(hr, hEntry);

    const locEntry = byLocation.get(r.location_label) ?? {
      count: 0,
      congestionSum: 0,
      delaySum: 0,
      speedSum: 0,
    };
    locEntry.count += 1;
    locEntry.congestionSum += r.congestion_ratio;
    locEntry.delaySum += r.delay_seconds;
    locEntry.speedSum += r.current_speed_kmh;
    byLocation.set(r.location_label, locEntry);
  }

  const hourlyTrends = [...byHour.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([hour, v]) => ({
      hour: `${String(hour).padStart(2, "0")}:00`,
      hourNum: hour,
      avgSpeedKmh: Number((v.speedSum / v.count).toFixed(1)),
      congestionPercent: Math.round((v.congestionSum / v.count) * 100),
      observations: v.count,
    }));

  const morningPeak = hourlyTrends
    .filter((h) => h.hourNum >= 6 && h.hourNum <= 11)
    .sort((a, b) => b.congestionPercent - a.congestionPercent)[0] ?? null;
  const eveningPeak = hourlyTrends
    .filter((h) => h.hourNum >= 16 && h.hourNum <= 21)
    .sort((a, b) => b.congestionPercent - a.congestionPercent)[0] ?? null;

  const congestedCorridors = [...byLocation.entries()]
    .map(([locationLabel, v]) => ({
      locationLabel,
      observations: v.count,
      avgSpeedKmh: Number((v.speedSum / v.count).toFixed(1)),
      avgDelaySeconds: Math.round(v.delaySum / v.count),
      congestionPercent: Math.round((v.congestionSum / v.count) * 100),
    }))
    .sort((a, b) => b.congestionPercent - a.congestionPercent)
    .slice(0, 10);

  return NextResponse.json({
    range,
    startIso: startDate.toISOString(),
    endIso: endDate.toISOString(),
    observationCount: count,
    avgSpeedKmh,
    avgFreeFlowKmh,
    avgCongestionPercent,
    morningPeak,
    eveningPeak,
    hourlyTrends,
    congestedCorridors,
    recentObservations: rows.slice(0, 25),
    dataSourceNote:
      "Computed exclusively from real collected TomTom Traffic Flow observations stored in your database. No synthetic historical records are generated.",
  });
}
