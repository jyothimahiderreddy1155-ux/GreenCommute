import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db";
import type { TransportMode } from "@/lib/domain/modes";

export const SESSION_COOKIE_NAME = "gc_session";
const SESSION_TTL_DAYS = 14;

export type AuthUser = {
  id: string;
  fullName: string;
  email: string;
  preferredMode: TransportMode;
  createdAt: string;
};

function getAuthSecret(): string {
  if (config.authSecret) return config.authSecret;
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_secrets WHERE key = ?")
    .get("auth_secret") as { value: string } | undefined;
  if (row?.value) return row.value;

  const generated = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT OR IGNORE INTO app_secrets (key, value) VALUES (?, ?)").run(
    "auth_secret",
    generated,
  );
  const saved = db
    .prepare("SELECT value FROM app_secrets WHERE key = ?")
    .get("auth_secret") as { value: string };
  return saved.value;
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function signToken(rawToken: string): string {
  const sig = crypto.createHmac("sha256", getAuthSecret()).update(rawToken).digest("hex");
  return `${rawToken}.${sig}`;
}

function verifySignedToken(cookieValue: string): string | null {
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return null;
  const [rawToken, sig] = parts;
  if (!rawToken || !sig) return null;
  const expected = crypto.createHmac("sha256", getAuthSecret()).update(rawToken).digest("hex");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return rawToken;
}

export function createSession(userId: string): { cookieValue: string; expiresAt: Date } {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  db.prepare(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
  ).run(crypto.randomUUID(), userId, tokenHash, expiresAt.toISOString());

  return { cookieValue: signToken(rawToken), expiresAt };
}

export function revokeSessionCookie(cookieValue: string | undefined): void {
  if (!cookieValue) return;
  const rawToken = verifySignedToken(cookieValue);
  if (!rawToken) return;
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(rawToken));
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const cookieValue = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!cookieValue) return null;

  const rawToken = verifySignedToken(cookieValue);
  if (!rawToken) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.preferred_mode, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(sha256(rawToken)) as
    | {
        id: string;
        full_name: string;
        email: string;
        preferred_mode: TransportMode;
        created_at: string;
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(rawToken));
    return null;
  }

  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    preferredMode: row.preferred_mode,
    createdAt: row.created_at,
  };
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

export async function setSessionCookie(cookieValue: string, expiresAt: Date): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}
