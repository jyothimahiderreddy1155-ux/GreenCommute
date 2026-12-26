import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const joinSchema = z.object({
  inviteCode: z.string().trim().min(4).max(24),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = joinSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid group invite code." }, { status: 400 });
  }

  const code = parsed.data.inviteCode.toUpperCase();
  const db = getDb();
  const group = db
    .prepare("SELECT id, title, creator_user_id FROM group_trips WHERE invite_code = ?")
    .get(code) as { id: string; title: string; creator_user_id: string } | undefined;

  if (!group) {
    return NextResponse.json(
      { error: "No group trip found with that invite code." },
      { status: 404 },
    );
  }

  const existing = db
    .prepare("SELECT id FROM group_trip_participants WHERE group_trip_id = ? AND user_id = ?")
    .get(group.id, auth.user.id);

  if (!existing) {
    db.prepare(
      "INSERT INTO group_trip_participants (id, group_trip_id, user_id, role) VALUES (?, ?, ?, 'member')",
    ).run(crypto.randomUUID(), group.id, auth.user.id);

    db.prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(
      crypto.randomUUID(),
      group.creator_user_id,
      "group",
      `New participant joined "${group.title}"`,
      `${auth.user.fullName} joined your group trip using code ${code}.`,
      "/dashboard/groups",
    );
  }

  return NextResponse.json({ ok: true, groupId: group.id, title: group.title });
}
