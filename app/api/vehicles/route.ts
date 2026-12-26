import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { getDb } from "@/lib/db";
import { TRANSPORT_MODES } from "@/lib/domain/modes";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  mode: z.enum(TRANSPORT_MODES),
  fuelType: z.enum(["petrol", "diesel", "electric", "hybrid", "none"]),
  efficiencyKmPerUnit: z.coerce.number().positive().max(250),
  efficiencyUnit: z.enum(["km/L", "km/kWh"]),
  isDefault: z.boolean().default(false),
});

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;
  const db = getDb();
  const vehicles = db
    .prepare("SELECT * FROM vehicles WHERE user_id = ? ORDER BY is_default DESC, created_at DESC")
    .all(auth.user.id);
  return NextResponse.json({ vehicles });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid vehicle details." },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const db = getDb();
  if (d.isDefault) {
    db.prepare("UPDATE vehicles SET is_default = 0 WHERE user_id = ?").run(auth.user.id);
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO vehicles (id, user_id, name, mode, fuel_type, efficiency_km_per_unit, efficiency_unit, is_default)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, auth.user.id, d.name, d.mode, d.fuelType, d.efficiencyKmPerUnit, d.efficiencyUnit, d.isDefault ? 1 : 0);

  return NextResponse.json({ id }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Vehicle ID required." }, { status: 400 });

  const db = getDb();
  db.prepare("DELETE FROM vehicles WHERE id = ? AND user_id = ?").run(id, auth.user.id);
  return NextResponse.json({ ok: true });
}
