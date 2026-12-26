import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  id: z.string().optional(),
  markAllRead: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const db = getDb();

  // Check for upcoming scheduled trips within next 24h and surface a reminder if none exists today
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const upcoming = db
    .prepare(
      `SELECT id, origin_label, destination_label, travel_date, departure_time
       FROM scheduled_trips
       WHERE user_id = ? AND status = 'scheduled' AND travel_date IN (?, ?)`,
    )
    .all(auth.user.id, today, tomorrow) as Array<{
    id: string;
    origin_label: string;
    destination_label: string;
    travel_date: string;
    departure_time: string;
  }>;

  const pref = db
    .prepare("SELECT notify_upcoming_trips FROM user_profiles WHERE user_id = ?")
    .get(auth.user.id) as { notify_upcoming_trips: number } | undefined;

  if ((pref?.notify_upcoming_trips ?? 1) === 1 && upcoming.length > 0) {
    for (const s of upcoming) {
      const title = `Reminder: Trip on ${s.travel_date} at ${s.departure_time}`;
      const existing = db
        .prepare("SELECT id FROM notifications WHERE user_id = ? AND title = ?")
        .get(auth.user.id, title);
      if (!existing) {
        db.prepare(
          "INSERT INTO notifications (id, user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?, ?)",
        ).run(
          crypto.randomUUID(),
          auth.user.id,
          "reminder",
          title,
          `${s.origin_label.split(",")[0]} -> ${s.destination_label.split(",")[0]}`,
          "/dashboard/schedule",
        );
      }
    }
  }

  const notifications = db
    .prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100")
    .all(auth.user.id);

  return NextResponse.json({ notifications });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const db = getDb();
  if (parsed.data.markAllRead) {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ?").run(auth.user.id);
  } else if (parsed.data.id) {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?").run(
      parsed.data.id,
      auth.user.id,
    );
  }

  return NextResponse.json({ ok: true });
}
