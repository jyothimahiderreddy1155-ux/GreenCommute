import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import {
  getGtfsTelemetry,
  syncAllGtfsProviders,
  syncGtfsProvider,
} from "@/lib/gtfs/sync";

export const dynamic = "force-dynamic";

const postSchema = z.object({
  providerId: z.enum(["bmtc", "bmrcl", "custom", "all"]).default("all"),
  force: z.boolean().default(false),
});

export async function GET() {
  const feeds = getGtfsTelemetry();
  return NextResponse.json({ feeds, retrievedAt: new Date().toISOString() });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = postSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid sync request." }, { status: 400 });
  }

  try {
    if (parsed.data.providerId === "all") {
      const feeds = await syncAllGtfsProviders({ force: parsed.data.force });
      return NextResponse.json({ feeds });
    }
    const feed = await syncGtfsProvider(parsed.data.providerId, {
      force: parsed.data.force,
    });
    return NextResponse.json({ feeds: [feed] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "GTFS sync failed." },
      { status: 500 },
    );
  }
}
