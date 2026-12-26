import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db";
import { classifyTrafficCondition } from "@/lib/domain/emissions";
import { fetchGoogleRoutes } from "@/lib/providers/googleMaps";
import { fetchTomTomRoute } from "@/lib/providers/multimodal";
import { routeCar as osrmRouteCar } from "@/lib/providers/osrm";

export const dynamic = "force-dynamic";

const pointSchema = z.object({
  label: z.string().trim().min(1).max(200),
  latitude: z.number().gte(-90).lte(90),
  longitude: z.number().gte(-180).lte(180),
});

const createGroupSchema = z.object({
  title: z.string().trim().min(2).max(120),
  origin: pointSchema,
  destination: pointSchema,
  departureAt: z.string().optional(),
});

function generateInviteCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const db = getDb();
  const groups = db
    .prepare(
      `SELECT g.*, p.role AS my_role,
              (SELECT COUNT(*) FROM group_trip_participants gp WHERE gp.group_trip_id = g.id) AS participant_count
       FROM group_trips g
       JOIN group_trip_participants p ON p.group_trip_id = g.id
       WHERE p.user_id = ?
       ORDER BY g.created_at DESC`,
    )
    .all(auth.user.id);

  return NextResponse.json({ groups });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = createGroupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid group trip details." },
      { status: 400 },
    );
  }

  const d = parsed.data;
  let distanceMeters = 0;
  let durationSeconds = 0;
  let noTrafficDurationSeconds = 0;
  let provider = "OSRM / OpenStreetMap";

  try {
    if (config.googleMapsApiKey) {
      try {
        const routes = await fetchGoogleRoutes(d.origin, d.destination, "DRIVE", false);
        distanceMeters = routes[0].distanceMeters;
        durationSeconds = routes[0].durationSeconds;
        noTrafficDurationSeconds = routes[0].noTrafficDurationSeconds;
        provider = routes[0].provider;
      } catch {
        // Fallback below
      }
    }
    if (distanceMeters === 0 && config.tomtomApiKey) {
      const routes = await fetchTomTomRoute(d.origin, d.destination, "car", 0);
      distanceMeters = routes[0].distanceMeters;
      durationSeconds = routes[0].durationSeconds;
      noTrafficDurationSeconds = routes[0].noTrafficDurationSeconds;
      provider = routes[0].provider;
    }
    if (distanceMeters === 0) {
      const r = await osrmRouteCar(d.origin, d.destination);
      distanceMeters = r.distanceMeters;
      durationSeconds = r.durationSeconds;
      noTrafficDurationSeconds = r.durationSeconds;
      provider = r.provider;
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not calculate group route." },
      { status: 502 },
    );
  }

  const trafficLevel = classifyTrafficCondition(durationSeconds, noTrafficDurationSeconds);
  const groupId = crypto.randomUUID();
  const inviteCode = generateInviteCode();

  const db = getDb();
  db.exec("BEGIN;");
  try {
    db.prepare(
      `INSERT INTO group_trips (
        id, creator_user_id, title, origin_label, origin_lat, origin_lon,
        destination_label, destination_lat, destination_lon, invite_code,
        distance_meters, duration_seconds, no_traffic_duration_seconds, traffic_level, provider, departure_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      groupId,
      auth.user.id,
      d.title,
      d.origin.label,
      d.origin.latitude,
      d.origin.longitude,
      d.destination.label,
      d.destination.latitude,
      d.destination.longitude,
      inviteCode,
      distanceMeters,
      durationSeconds,
      noTrafficDurationSeconds,
      trafficLevel,
      provider,
      d.departureAt || null,
    );

    db.prepare(
      "INSERT INTO group_trip_participants (id, group_trip_id, user_id, role) VALUES (?, ?, ?, 'creator')",
    ).run(crypto.randomUUID(), groupId, auth.user.id);

    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create group trip." },
      { status: 500 },
    );
  }

  return NextResponse.json({ id: groupId, inviteCode }, { status: 201 });
}
