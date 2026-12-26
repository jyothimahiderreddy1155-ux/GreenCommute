import { NextRequest, NextResponse } from "next/server";
import { distanceMeters } from "@/lib/domain/journey";
import { fetchRealtimeVehiclePositions } from "@/lib/gtfs/realtime";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const providerId = sp.get("providerId") ?? "bmtc";
  const routeId = sp.get("routeId");
  const lat = sp.get("lat");
  const lon = sp.get("lon");
  const radius = Number(sp.get("radius") ?? 5000);

  const data = await fetchRealtimeVehiclePositions(providerId);
  let vehicles = data.vehicles;

  if (routeId) {
    vehicles = vehicles.filter((v) => v.routeId === routeId);
  }
  if (lat && lon && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
    const center = { latitude: Number(lat), longitude: Number(lon) };
    vehicles = vehicles
      .filter(
        (v) =>
          distanceMeters(center, { latitude: v.latitude, longitude: v.longitude }) <= radius,
      )
      .slice(0, 120);
  } else {
    vehicles = vehicles.slice(0, 120);
  }

  return NextResponse.json({
    ...data,
    totalCount: data.vehicles.length,
    vehicles,
    retrievedAt: new Date().toISOString(),
  });
}
