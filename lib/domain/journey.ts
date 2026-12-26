import type { AnyRouteMode } from "@/lib/domain/modes";

export type Coordinate = Readonly<{ latitude: number; longitude: number }>;
export type LockedRoute = Readonly<{
  id: string;
  geometry: ReadonlyArray<readonly [number, number]>;
  distanceMeters: number;
  durationSeconds: number;
  mode: AnyRouteMode;
  confirmedAt: string;
  provider: string;
}>;

export type TrackingState = {
  position: Coordinate | null;
  accuracyMeters: number | null;
  lastUpdatedAt: string | null;
  isOffRoute: boolean;
  deviationMeters?: number;
};

export function lockRoute(route: Omit<LockedRoute, "id" | "confirmedAt">): LockedRoute {
  return Object.freeze({
    ...route,
    id: crypto.randomUUID(),
    geometry: Object.freeze(route.geometry.map((point) => Object.freeze([...point] as [number, number]))),
    confirmedAt: new Date().toISOString(),
  });
}

function radians(value: number) {
  return (value * Math.PI) / 180;
}

export function distanceMeters(a: Coordinate, b: Coordinate): number {
  const earthRadius = 6_371_000;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const haversine =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadius * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function minimumDistanceToRoute(position: Coordinate, route: LockedRoute): number {
  if (route.geometry.length === 1) {
    const [longitude, latitude] = route.geometry[0];
    return distanceMeters(position, { latitude, longitude });
  }
  const latitudeScale = 111_320;
  const longitudeScale = latitudeScale * Math.cos(radians(position.latitude));
  const point = { x: 0, y: 0 };
  const vertices = route.geometry.map(([longitude, latitude]) => ({
    x: (longitude - position.longitude) * longitudeScale,
    y: (latitude - position.latitude) * latitudeScale,
  }));
  let closest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < vertices.length - 1; index += 1) {
    const start = vertices[index];
    const end = vertices[index + 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const ratio =
      lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, -(start.x * dx + start.y * dy) / lengthSquared));
    const x = start.x + ratio * dx;
    const y = start.y + ratio * dy;
    closest = Math.min(closest, Math.hypot(point.x - x, point.y - y));
  }
  return closest;
}

export function applyPosition(
  route: LockedRoute,
  position: Coordinate,
  accuracyMeters: number,
): TrackingState {
  // The route is input-only: this function can report deviation but cannot mutate or replace it.
  const deviation = minimumDistanceToRoute(position, route);
  return {
    position,
    accuracyMeters,
    lastUpdatedAt: new Date().toISOString(),
    isOffRoute: deviation > Math.max(60, accuracyMeters * 2),
    deviationMeters: Math.round(deviation),
  };
}
