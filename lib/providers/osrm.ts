import { z } from "zod";

const routeSchema = z.object({
  code: z.literal("Ok"),
  routes: z.array(z.object({ distance: z.number(), duration: z.number(), geometry: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()])) }) })).min(1),
});

export type RoadRoute = { distanceMeters: number; durationSeconds: number; geometry: Array<[number, number]>; provider: "OSRM / OpenStreetMap"; retrievedAt: string };

export async function routeCar(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }): Promise<RoadRoute> {
  const url = `https://router.project-osrm.org/route/v1/driving/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=full&geometries=geojson&alternatives=false`;
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), next: { revalidate: 0 } });
  if (!response.ok) throw new Error(`Routing provider returned ${response.status}.`);
  const data = routeSchema.parse(await response.json());
  const selected = data.routes[0];
  return { distanceMeters: selected.distance, durationSeconds: selected.duration, geometry: selected.geometry.coordinates, provider: "OSRM / OpenStreetMap", retrievedAt: new Date().toISOString() };
}
