import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { recommendRoutes } from "@/lib/domain/recommendations";
import { compareMultiModalRoutes } from "@/lib/providers/multimodal";

export const dynamic = "force-dynamic";

const pointSchema = z.object({
  latitude: z.number().gte(-90).lte(90),
  longitude: z.number().gte(-180).lte(180),
});

const bodySchema = z.object({
  origin: pointSchema,
  destination: pointSchema,
  passengers: z.coerce.number().int().min(1).max(8).default(1),
  selectedCarAltIndex: z.coerce.number().int().min(0).max(5).default(0),
});

export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid origin, destination, and passenger count are required." },
      { status: 400 },
    );
  }

  const user = await getCurrentUser();
  let gridFactor: number | undefined;
  let costConfig: Record<string, unknown> = {};

  if (user) {
    const db = getDb();
    const profile = db
      .prepare("SELECT * FROM user_profiles WHERE user_id = ?")
      .get(user.id) as
      | {
          currency: string;
          petrol_price_per_l: number;
          diesel_price_per_l: number;
          electricity_price_per_kwh: number;
          bus_fare_flat: number;
          metro_fare_flat: number;
          train_fare_flat: number;
          grid_emission_factor_kg_per_kwh: number;
        }
      | undefined;
    if (profile) {
      gridFactor = profile.grid_emission_factor_kg_per_kwh;
      costConfig = {
        currency: profile.currency,
        petrolPricePerLitre: profile.petrol_price_per_l,
        dieselPricePerLitre: profile.diesel_price_per_l,
        electricityPricePerKwh: profile.electricity_price_per_kwh,
        busFareFlat: profile.bus_fare_flat,
        metroFareFlat: profile.metro_fare_flat,
        trainFareFlat: profile.train_fare_flat,
      };
    }
  }

  try {
    const comparison = await compareMultiModalRoutes({
      origin: parsed.data.origin,
      destination: parsed.data.destination,
      passengers: parsed.data.passengers,
      selectedCarAltIndex: parsed.data.selectedCarAltIndex,
      gridEmissionFactorKgPerKwh: gridFactor,
      costConfig,
    });
    const recommendations = recommendRoutes(comparison.options);
    return NextResponse.json({
      ...comparison,
      recommendations,
      retrievedAt: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to compare routes." },
      { status: 502 },
    );
  }
}
