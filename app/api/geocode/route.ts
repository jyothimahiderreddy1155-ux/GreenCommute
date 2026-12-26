import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { geocode } from "@/lib/providers/nominatim";
export const dynamic = "force-dynamic";
const querySchema = z.object({ q: z.string().trim().min(3).max(160) });
export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse({ q: request.nextUrl.searchParams.get("q") });
  if (!parsed.success) return NextResponse.json({ error: "Enter at least three characters to search." }, { status: 400 });
  try { return NextResponse.json({ results: await geocode(parsed.data.q), provider: "OpenStreetMap Nominatim", retrievedAt: new Date().toISOString() }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Geocoding is unavailable." }, { status: 502 }); }
}
