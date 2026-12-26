import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, setSessionCookie } from "@/lib/auth/session";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").toLowerCase(),
  password: z.string().min(1, "Password is required."),
});

export async function POST(request: NextRequest) {
  const raw = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid credentials." },
      { status: 400 },
    );
  }

  const db = getDb();
  const user = db
    .prepare("SELECT id, full_name, email, password_hash, preferred_mode FROM users WHERE email = ?")
    .get(parsed.data.email) as
    | {
        id: string;
        full_name: string;
        email: string;
        password_hash: string;
        preferred_mode: string;
      }
    | undefined;

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const session = createSession(user.id);
  await setSessionCookie(session.cookieValue, session.expiresAt);

  return NextResponse.json({
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      preferredMode: user.preferred_mode,
    },
  });
}
