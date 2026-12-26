import { NextResponse } from "next/server";
import { getCurrentUser, type AuthUser } from "@/lib/auth/session";

export async function requireApiUser(): Promise<
  { user: AuthUser; errorResponse?: never } | { user?: never; errorResponse: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Authentication required. Please sign in." },
        { status: 401 },
      ),
    };
  }
  return { user };
}
