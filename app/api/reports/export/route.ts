import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

function csvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const month = request.nextUrl.searchParams.get("month"); // YYYY-MM optional
  const db = getDb();

  const where = month
    ? "WHERE t.user_id = ? AND t.started_at LIKE ?"
    : "WHERE t.user_id = ?";
  const params = month ? [auth.user.id, `${month}%`] : [auth.user.id];

  const rows = db
    .prepare(
      `SELECT t.started_at, t.origin_label, t.destination_label, t.mode, t.distance_meters,
              t.duration_seconds, t.status, t.traffic_condition,
              COALESCE(e.total_co2_kg, 0) AS total_co2_kg,
              COALESCE(e.co2_saved_kg, 0) AS co2_saved_kg,
              COALESCE(c.total_cost, 0) AS total_cost,
              COALESCE(c.currency, 'INR') AS currency
       FROM trips t
       LEFT JOIN emission_records e ON e.trip_id = t.id
       LEFT JOIN cost_records c ON c.trip_id = t.id
       ${where}
       ORDER BY t.started_at DESC`,
    )
    .all(...params) as Array<{
    started_at: string;
    origin_label: string;
    destination_label: string;
    mode: string;
    distance_meters: number;
    duration_seconds: number;
    status: string;
    traffic_condition: string | null;
    total_co2_kg: number;
    co2_saved_kg: number;
    total_cost: number;
    currency: string;
  }>;

  const format = request.nextUrl.searchParams.get("format") ?? "csv";
  if (format === "json") {
    return NextResponse.json({ trips: rows, month: month ?? "all" });
  }

  const header = [
    "Date",
    "Origin",
    "Destination",
    "Mode",
    "Distance (km)",
    "Duration (min)",
    "CO2e (kg)",
    "CO2e Saved vs Petrol (kg)",
    "Cost",
    "Currency",
    "Traffic",
    "Status",
  ].join(",");

  const body = rows.map((r) =>
    [
      csvCell(r.started_at),
      csvCell(r.origin_label),
      csvCell(r.destination_label),
      csvCell(r.mode),
      csvCell((r.distance_meters / 1_000).toFixed(2)),
      csvCell(Math.round(r.duration_seconds / 60)),
      csvCell(r.total_co2_kg.toFixed(3)),
      csvCell(r.co2_saved_kg.toFixed(3)),
      csvCell(r.total_cost.toFixed(2)),
      csvCell(r.currency),
      csvCell(r.traffic_condition ?? "Normal"),
      csvCell(r.status),
    ].join(","),
  );

  const csv = [header, ...body].join("\n");
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="greencommute-report-${month ?? "all"}.csv"`,
    },
  });
}
