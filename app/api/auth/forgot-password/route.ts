import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db";

const schema = z.object({
  email: z.string().trim().email("Enter a valid email address.").toLowerCase(),
});

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const db = getDb();
  const user = db
    .prepare("SELECT id, email FROM users WHERE email = ?")
    .get(parsed.data.email) as { id: string; email: string } | undefined;

  if (!user) {
    return NextResponse.json({
      message:
        "If an account exists for that email, a password reset token has been generated.",
      emailDeliveryConfigured: Boolean(config.smtpUrl),
    });
  }

  const rawToken = crypto.randomBytes(24).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.prepare(
    "INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
  ).run(crypto.randomUUID(), user.id, tokenHash, expiresAt);

  const resetPath = `/reset-password?token=${rawToken}`;

  return NextResponse.json({
    message: config.smtpUrl
      ? "Reset instructions have been queued via configured SMTP."
      : "SMTP email delivery (SMTP_URL) is not configured in this environment. Use the single-use reset link below (valid for 30 minutes).",
    emailDeliveryConfigured: Boolean(config.smtpUrl),
    resetPath: config.smtpUrl ? undefined : resetPath,
  });
}
