import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getUpcomingDepartures } from "@/lib/gtfs/search";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  providerId: z.string().min(1),
  routeId: z.string().optional(),
  stopId: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const parsed = querySchema.safeParse({
    providerId: sp.get("providerId"),
    routeId: sp.get("routeId") ?? undefined,
    stopId: sp.get("stopId") ?? undefined,
    limit: sp.get("limit") ?? 20,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "providerId is required." }, { status: 400 });
  }

  const data = await getUpcomingDepartures(parsed.data);
  return NextResponse.json({ ...data, retrievedAt: new Date().toISOString() });
}
