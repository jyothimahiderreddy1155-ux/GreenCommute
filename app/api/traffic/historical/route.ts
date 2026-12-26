import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createHistoricalRouteAnalysis, historicalRouteAnalysisStatus, TrafficProviderNotConfiguredError } from "@/lib/providers/tomtomTrafficStats";

export const dynamic = "force-dynamic";
const point = z.object({ latitude: z.number().gte(-90).lte(90), longitude: z.number().gte(-180).lte(180) });
const requestSchema = z.object({ origin: point, destination: point, via: z.array(point).max(18), departureAt: z.string().datetime({ offset: true }), timeZone: z.string().min(1).max(100) });

function failure(error: unknown) {
  if (error instanceof TrafficProviderNotConfiguredError) return NextResponse.json({ error: error.message, configurationRequired: true }, { status: 503 });
  return NextResponse.json({ error: error instanceof Error ? error.message : "Historical traffic is unavailable." }, { status: 502 });
}

export async function POST(request: NextRequest) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Origin, destination, route points, an ISO departure time, and an IANA time zone are required." }, { status: 400 });
  try { return NextResponse.json(await createHistoricalRouteAnalysis({ ...parsed.data, departureAt: new Date(parsed.data.departureAt) }), { status: 202 }); }
  catch (error) { return failure(error); }
}

export async function GET(request: NextRequest) {
  const jobId = request.nextUrl.searchParams.get("jobId");
  if (!jobId || !/^[A-Za-z0-9-]+$/.test(jobId)) return NextResponse.json({ error: "A valid Traffic Stats job ID is required." }, { status: 400 });
  try { return NextResponse.json(await historicalRouteAnalysisStatus(jobId)); }
  catch (error) { return failure(error); }
}
