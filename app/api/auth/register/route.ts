import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { MODE_META, TRANSPORT_MODES } from "@/lib/domain/modes";

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(100),
    email: z.string().trim().email("Enter a valid email address.").toLowerCase(),
    password: z.string().min(8, "Password must be at least 8 characters.").max(128),
    confirmPassword: z.string(),
    preferredMode: z.enum(TRANSPORT_MODES).default("car_petrol"),
    vehicleName: z.string().trim().max(80).optional(),
    vehicleEfficiency: z.coerce.number().positive().max(200).optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export async function POST(request: NextRequest) {
  const raw = await request.json().catch(() => null);
  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      { error: firstIssue?.message ?? "Invalid registration details." },
      { status: 400 },
    );
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(parsed.data.email) as { id: string } | undefined;
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 },
    );
  }

  const userId = crypto.randomUUID();
  const passwordHash = hashPassword(parsed.data.password);

  db.exec("BEGIN;");
  try {
    db.prepare(
      "INSERT INTO users (id, full_name, email, password_hash, preferred_mode) VALUES (?, ?, ?, ?, ?)",
    ).run(userId, parsed.data.fullName, parsed.data.email, passwordHash, parsed.data.preferredMode);

    db.prepare("INSERT INTO user_profiles (user_id) VALUES (?)").run(userId);

    if (parsed.data.vehicleName && parsed.data.vehicleName.length > 0) {
      const meta = MODE_META[parsed.data.preferredMode];
      const eff =
        parsed.data.vehicleEfficiency && parsed.data.vehicleEfficiency > 0
          ? parsed.data.vehicleEfficiency
          : meta.defaultEfficiencyKmPerUnit || 15;
      const effUnit = meta.efficiencyUnit === "km/kWh" ? "km/kWh" : "km/L";
      const fuelType =
        parsed.data.preferredMode === "car_diesel"
          ? "diesel"
          : parsed.data.preferredMode === "car_ev" || parsed.data.preferredMode === "e_scooter"
            ? "electric"
            : "petrol";

      db.prepare(
        `INSERT INTO vehicles (id, user_id, name, mode, fuel_type, efficiency_km_per_unit, efficiency_unit, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      ).run(
        crypto.randomUUID(),
        userId,
        parsed.data.vehicleName,
        parsed.data.preferredMode,
        fuelType,
        eff,
        effUnit,
      );
    }

    db.prepare(
      "INSERT INTO notifications (id, user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(
      crypto.randomUUID(),
      userId,
      "welcome",
      "Welcome to GreenCommute",
      "Your sustainable mobility workspace is ready. Plan your first multi-modal route to start tracking real CO2 and cost savings.",
      "/dashboard/plan",
    );

    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create account." },
      { status: 500 },
    );
  }

  const session = createSession(userId);
  await setSessionCookie(session.cookieValue, session.expiresAt);

  return NextResponse.json(
    {
      user: {
        id: userId,
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        preferredMode: parsed.data.preferredMode,
      },
    },
    { status: 201 },
  );
}
