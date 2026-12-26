import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  findNearbyGtfsStops,
  findTransitJourneys,
  searchGtfsRoutes,
} from "@/lib/gtfs/search";

export const dynamic = "force-dynamic";

const journeyBodySchema = z.object({
  origin: z.object({
    latitude: z.number().gte(-90).lte(90),
    longitude: z.number().gte(-180).lte(180),
  }),
  destination: z.object({
    latitude: z.number().gte(-90).lte(90),
    longitude: z.number().gte(-180).lte(180),
  }),
});

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const q = sp.get("q")?.trim();
  const providerId = sp.get("providerId") ?? undefined;
  const lat = sp.get("lat");
  const lon = sp.get("lon");
  const radius = Number(sp.get("radius") ?? 1500);

  const routes = q && q.length >= 1 ? searchGtfsRoutes(q, providerId) : [];
  const stops =
    lat && lon && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))
      ? findNearbyGtfsStops(Number(lat), Number(lon), Math.min(5000, Math.max(200, radius)), providerId)
      : [];

  return NextResponse.json({ routes, stops, retrievedAt: new Date().toISOString() });
}

export async function POST(request: NextRequest) {
  const parsed = journeyBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid origin and destination coordinates are required." },
      { status: 400 },
    );
  }

  const journeys = await findTransitJourneys(parsed.data.origin, parsed.data.destination);
  return NextResponse.json({ journeys, retrievedAt: new Date().toISOString() });
}
