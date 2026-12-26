"use client";

import type { Coordinate, LockedRoute } from "@/lib/domain/journey";
import { InteractiveMap } from "@/components/InteractiveMap";

export function RouteMap({
  route,
  position,
}: {
  route: LockedRoute;
  position: Coordinate | null;
}) {
  return (
    <InteractiveMap
      routes={[
        {
          id: route.id,
          label: route.mode,
          geometry: route.geometry,
          selected: true,
        },
      ]}
      position={position}
      heightClass="h-96"
    />
  );
}
