import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";
import type { TrafficCondition } from "@/lib/domain/emissions";
import { compareGroupEmissions } from "@/lib/domain/groupEmissions";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  removeUserId: z.string().optional(),
  status: z.enum(["planned", "active", "completed", "cancelled"]).optional(),
  carCapacity: z.coerce.number().int().min(2).max(9).optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;
  const capacity = Number(request.nextUrl.searchParams.get("capacity") ?? 5);

  const db = getDb();
  const membership = db
    .prepare("SELECT role FROM group_trip_participants WHERE group_trip_id = ? AND user_id = ?")
    .get(id, auth.user.id) as { role: string } | undefined;

  if (!membership) {
    return NextResponse.json(
      { error: "Access denied. Only group participants can view this group trip." },
      { status: 403 },
    );
  }

  const group = db.prepare("SELECT * FROM group_trips WHERE id = ?").get(id) as
    | {
        id: string;
        creator_user_id: string;
        title: string;
        origin_label: string;
        destination_label: string;
        invite_code: string;
        distance_meters: number;
        duration_seconds: number;
        no_traffic_duration_seconds: number;
        traffic_level: TrafficCondition;
        provider: string;
        departure_at: string | null;
        status: string;
      }
    | undefined;

  if (!group) {
    return NextResponse.json({ error: "Group trip not found." }, { status: 404 });
  }

  const participants = db
    .prepare(
      `SELECT u.id AS user_id, u.full_name, u.email, u.preferred_mode, gp.role, gp.joined_at
       FROM group_trip_participants gp
       JOIN users u ON u.id = gp.user_id
       WHERE gp.group_trip_id = ?
       ORDER BY gp.role DESC, gp.joined_at ASC`,
    )
    .all(id);

  const emissionComparison = compareGroupEmissions({
    distanceMeters: group.distance_meters,
    participantCount: participants.length,
    carCapacity: Number.isFinite(capacity) ? capacity : 5,
    trafficCondition: group.traffic_level,
    durationSeconds: group.duration_seconds,
    noTrafficDurationSeconds: group.no_traffic_duration_seconds,
  });

  return NextResponse.json({
    group,
    myRole: membership.role,
    participants,
    emissionComparison,
  });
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
    return NextResponse.json({ error: "Invalid group update." }, { status: 400 });
  }

  const db = getDb();
  const group = db
    .prepare("SELECT creator_user_id FROM group_trips WHERE id = ?")
    .get(id) as { creator_user_id: string } | undefined;

  if (!group) {
    return NextResponse.json({ error: "Group trip not found." }, { status: 404 });
  }
  if (group.creator_user_id !== auth.user.id) {
    return NextResponse.json(
      { error: "Only the group creator can manage participants or status." },
      { status: 403 },
    );
  }

  if (parsed.data.removeUserId) {
    if (parsed.data.removeUserId === auth.user.id) {
      return NextResponse.json({ error: "Creator cannot remove themselves." }, { status: 400 });
    }
    db.prepare("DELETE FROM group_trip_participants WHERE group_trip_id = ? AND user_id = ?").run(
      id,
      parsed.data.removeUserId,
    );
  }

  if (parsed.data.status) {
    db.prepare("UPDATE group_trips SET status = ? WHERE id = ?").run(parsed.data.status, id);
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
  const group = db
    .prepare("SELECT creator_user_id FROM group_trips WHERE id = ?")
    .get(id) as { creator_user_id: string } | undefined;

  if (!group) {
    return NextResponse.json({ error: "Group trip not found." }, { status: 404 });
  }

  if (group.creator_user_id === auth.user.id) {
    db.prepare("DELETE FROM group_trips WHERE id = ?").run(id);
    return NextResponse.json({ ok: true, deletedGroup: true });
  }

  const res = db
    .prepare("DELETE FROM group_trip_participants WHERE group_trip_id = ? AND user_id = ?")
    .run(id, auth.user.id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "Not a participant of this group." }, { status: 403 });
  }

  return NextResponse.json({ ok: true, leftGroup: true });
}
