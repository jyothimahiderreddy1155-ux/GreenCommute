import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { config } from "@/lib/config";
import { fetchGoogleRoutes, type GoogleTravelMode } from "@/lib/providers/googleMaps";
import { routeCar } from "@/lib/providers/osrm";
import { fetchTomTomRoute } from "@/lib/providers/multimodal";

export const dynamic = "force-dynamic";

const point = z.object({
  latitude: z.number().gte(-90).lte(90),
  longitude: z.number().gte(-180).lte(180),
});

const bodySchema = z.object({
  origin: point,
  destination: point,
  travelMode: z.enum(["car", "motorcycle", "bicycle", "pedestrian", "bus"]).optional(),
});

export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid origin and destination coordinates are required." },
      { status: 400 },
    );
  }
  try {
    if (config.googleMapsApiKey) {
      try {
        const modeMap: Record<string, GoogleTravelMode> = {
          car: "DRIVE",
          motorcycle: "TWO_WHEELER",
          bicycle: "BICYCLE",
          pedestrian: "WALK",
          bus: "TRANSIT",
        };
        const gMode = modeMap[parsed.data.travelMode ?? "car"] ?? "DRIVE";
        const variants = await fetchGoogleRoutes(
          parsed.data.origin,
          parsed.data.destination,
          gMode,
          gMode === "DRIVE",
        );
        return NextResponse.json({ route: variants[0], alternatives: variants });
      } catch {
        // Fall through to TomTom/OSRM if Google key is invalid or API not enabled yet
      }
    }
    if (config.tomtomApiKey) {
      const variants = await fetchTomTomRoute(
        parsed.data.origin,
        parsed.data.destination,
        parsed.data.travelMode ?? "car",
        2,
      );
      return NextResponse.json({ route: variants[0], alternatives: variants });
    }
    const route = await routeCar(parsed.data.origin, parsed.data.destination);
    return NextResponse.json({ route, alternatives: [route] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Routing is unavailable." },
      { status: 502 },
    );
  }
}
