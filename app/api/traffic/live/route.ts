import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  fetchLiveTrafficFlow,
  fetchLiveTrafficIncidents,
  saveTrafficObservation,
} from "@/lib/providers/trafficAndPlaces";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  lat: z.coerce.number().gte(-90).lte(90),
  lon: z.coerce.number().gte(-180).lte(180),
  label: z.string().trim().max(200).optional(),
  radiusDeg: z.coerce.number().min(0.01).max(0.25).default(0.05),
});

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse({
    lat: request.nextUrl.searchParams.get("lat"),
    lon: request.nextUrl.searchParams.get("lon"),
    label: request.nextUrl.searchParams.get("label") ?? undefined,
    radiusDeg: request.nextUrl.searchParams.get("radiusDeg") ?? 0.05,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid lat and lon parameters are required." },
      { status: 400 },
    );
  }

  const { lat, lon, radiusDeg } = parsed.data;
  const label = parsed.data.label || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

  try {
    const [flow, incidents] = await Promise.all([
      fetchLiveTrafficFlow(lat, lon),
      fetchLiveTrafficIncidents({
        minLon: lon - radiusDeg,
        minLat: lat - radiusDeg,
        maxLon: lon + radiusDeg,
        maxLat: lat + radiusDeg,
      }),
    ]);

    const user = await getCurrentUser();
    saveTrafficObservation({
      userId: user?.id ?? null,
      locationLabel: label,
      latitude: lat,
      longitude: lon,
      flow,
      incidentCount: incidents.length,
    });

    if (user && (flow.roadClosure || flow.congestionRatio >= 0.45)) {
      const db = getDb();
      const pref = db
        .prepare("SELECT notify_traffic_incidents FROM user_profiles WHERE user_id = ?")
        .get(user.id) as { notify_traffic_incidents: number } | undefined;
      if ((pref?.notify_traffic_incidents ?? 1) === 1) {
        db.prepare(
          "INSERT INTO notifications (id, user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?, ?)",
        ).run(
          crypto.randomUUID(),
          user.id,
          "traffic",
          flow.roadClosure ? `Road closure near ${label}` : `Heavy congestion near ${label}`,
          `Live speed ${flow.currentSpeedKmh} km/h vs ${flow.freeFlowSpeedKmh} km/h free-flow (${incidents.length} nearby incident(s)).`,
          "/dashboard/traffic",
        );
      }
    }

    return NextResponse.json({
      flow,
      incidents,
      observationSaved: true,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Live traffic query failed." },
      { status: 502 },
    );
  }
}
