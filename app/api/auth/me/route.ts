import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";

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
