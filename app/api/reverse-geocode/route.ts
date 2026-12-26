import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { reverseGeocode } from "@/lib/providers/tomtom";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  lat: z.coerce.number().gte(-90).lte(90),
  lon: z.coerce.number().gte(-180).lte(180),
});

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse({
    lat: request.nextUrl.searchParams.get("lat"),
    lon: request.nextUrl.searchParams.get("lon"),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid lat and lon parameters are required." }, { status: 400 });
  }
  try {
    const place = await reverseGeocode(parsed.data.lat, parsed.data.lon);
    return NextResponse.json({ place, retrievedAt: new Date().toISOString() });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Reverse geocoding failed." },
      { status: 502 },
    );
  }
}
