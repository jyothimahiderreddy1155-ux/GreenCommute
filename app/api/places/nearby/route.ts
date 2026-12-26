import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  fetchNearbyInfrastructure,
  type InfrastructureCategory,
} from "@/lib/providers/trafficAndPlaces";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  lat: z.coerce.number().gte(-90).lte(90),
  lon: z.coerce.number().gte(-180).lte(180),
  category: z.enum([
    "ev_charging",
    "petrol",
    "parking",
    "bicycle_parking",
    "transit_stop",
    "metro_station",
    "bicycle_rental",
  ]),
  radius: z.coerce.number().min(500).max(20_000).default(5_000),
});

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse({
    lat: request.nextUrl.searchParams.get("lat"),
    lon: request.nextUrl.searchParams.get("lon"),
    category: request.nextUrl.searchParams.get("category") ?? "ev_charging",
    radius: request.nextUrl.searchParams.get("radius") ?? 5_000,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid lat, lon, and category parameters are required." },
      { status: 400 },
    );
  }

  try {
    const result = await fetchNearbyInfrastructure({
      latitude: parsed.data.lat,
      longitude: parsed.data.lon,
      category: parsed.data.category as InfrastructureCategory,
      radiusMeters: parsed.data.radius,
    });
    return NextResponse.json({
      ...result,
      category: parsed.data.category,
      retrievedAt: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Nearby infrastructure lookup failed." },
      { status: 502 },
    );
  }
}
