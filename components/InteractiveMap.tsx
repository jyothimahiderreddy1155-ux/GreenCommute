"use client";

import { useEffect, useState } from "react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import type { Coordinate } from "@/lib/domain/journey";
import { GoogleMapView } from "@/components/GoogleMapView";
import { useTheme } from "@/components/ThemeProvider";

export type MapRouteLayer = {
  id: string;
  label: string;
  geometry: ReadonlyArray<readonly [number, number]>;
  color?: string;
  selected?: boolean;
};

export type MapIncidentMarker = {
  id: string;
  categoryLabel: string;
  description: string;
  latitude: number;
  longitude: number;
};

export type MapPoiMarker = {
  id: string;
  name: string;
  category: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceMeters?: number;
};

export type MapTransitVehicleMarker = {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  routeId: string | null;
  timestamp: string | null;
};

function MapController({
  center,
  routes,
  pois,
  onMapClick,
}: {
  center: [number, number];
  routes: MapRouteLayer[];
  pois: MapPoiMarker[];
  onMapClick?: (coord: Coordinate) => void;
}) {
  const map = useMap();

  useMapEvents({
    click(e) {
      if (onMapClick) {
        onMapClick({ latitude: e.latlng.lat, longitude: e.latlng.lng });
      }
    },
  });

  useEffect(() => {
    const allPoints: Array<[number, number]> = [];
    for (const r of routes) {
      for (const [lon, lat] of r.geometry) {
        allPoints.push([lat, lon]);
      }
    }
    for (const p of pois) {
      allPoints.push([p.latitude, p.longitude]);
    }
    if (allPoints.length >= 2) {
      map.fitBounds(allPoints, { padding: [32, 32], maxZoom: 15 });
    } else if (allPoints.length === 1) {
      map.setView(allPoints[0], 14);
    } else {
      map.setView(center, map.getZoom());
    }
  }, [map, center, routes, pois]);

  return null;
}

export function InteractiveMap({
  center = [12.9716, 77.5946],
  zoom = 13,
  routes = [],
  origin,
  destination,
  position,
  accuracyMeters,
  incidents = [],
  pois = [],
  transitVehicles = [],
  showTrafficLayer = false,
  heightClass = "h-96",
  onMapClick,
  onSelectRoute,
  onSelectPoi,
}: {
  center?: [number, number];
  zoom?: number;
  routes?: MapRouteLayer[];
  origin?: Coordinate & { label?: string };
  destination?: Coordinate & { label?: string };
  position?: Coordinate | null;
  accuracyMeters?: number | null;
  incidents?: MapIncidentMarker[];
  pois?: MapPoiMarker[];
  transitVehicles?: MapTransitVehicleMarker[];
  showTrafficLayer?: boolean;
  heightClass?: string;
  onMapClick?: (coord: Coordinate) => void;
  onSelectRoute?: (id: string) => void;
  onSelectPoi?: (poi: MapPoiMarker) => void;
}) {
  const { theme } = useTheme();
  const [googleError, setGoogleError] = useState<string | null>(null);
  const googleApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();

  if (googleApiKey && !googleError) {
    return (
      <GoogleMapView
        apiKey={googleApiKey}
        center={center}
        zoom={zoom}
        routes={routes}
        origin={origin}
        destination={destination}
        position={position}
        incidents={incidents}
        pois={pois}
        transitVehicles={transitVehicles}
        heightClass={heightClass}
        onMapClick={onMapClick}
        onSelectRoute={onSelectRoute}
        onError={(msg) => setGoogleError(msg)}
      />
    );
  }

  const initialCenter: [number, number] = position
    ? [position.latitude, position.longitude]
    : routes[0]?.geometry[0]
      ? [routes[0].geometry[0][1], routes[0].geometry[0][0]]
      : center;

  return (
    <div className={`${heightClass} w-full overflow-hidden rounded-xl border border-emerald-900/15 dark:border-emerald-500/20`}>
      <MapContainer center={initialCenter} zoom={zoom} scrollWheelZoom className="h-full w-full">
        <TileLayer
          attribution="&copy; TomTom / OpenStreetMap contributors"
          url={`/api/map/tile/{z}/{x}/{y}?theme=${theme}`}
        />
        {showTrafficLayer && (
          <TileLayer
            opacity={0.75}
            url="/api/map/tile/{z}/{x}/{y}?layer=traffic"
          />
        )}
        <MapController
          center={initialCenter}
          routes={routes}
          pois={pois}
          onMapClick={onMapClick}
        />

        {routes.map((route) => {
          const line = route.geometry.map(([lon, lat]) => [lat, lon] as [number, number]);
          if (line.length === 0) return null;
          return (
            <Polyline
              key={route.id}
              positions={line}
              eventHandlers={
                onSelectRoute
                  ? {
                      click: () => onSelectRoute(route.id),
                    }
                  : undefined
              }
              pathOptions={{
                color: route.color ?? (route.selected ? "#059669" : "#64748b"),
                weight: route.selected ? 6 : 4,
                opacity: route.selected ? 0.95 : 0.65,
                dashArray: route.selected ? undefined : "6 6",
              }}
            />
          );
        })}

        {origin && (
          <CircleMarker
            center={[origin.latitude, origin.longitude]}
            radius={8}
            pathOptions={{ color: "#064e3b", fillColor: "#10b981", fillOpacity: 1, weight: 2 }}
          >
            <Popup>Origin: {origin.label ?? `${origin.latitude.toFixed(4)}, ${origin.longitude.toFixed(4)}`}</Popup>
          </CircleMarker>
        )}

        {destination && (
          <CircleMarker
            center={[destination.latitude, destination.longitude]}
            radius={8}
            pathOptions={{ color: "#1e293b", fillColor: "#f59e0b", fillOpacity: 1, weight: 2 }}
          >
            <Popup>Destination: {destination.label ?? `${destination.latitude.toFixed(4)}, ${destination.longitude.toFixed(4)}`}</Popup>
          </CircleMarker>
        )}

        {position && (
          <>
            {accuracyMeters && accuracyMeters > 0 && (
              <Circle
                center={[position.latitude, position.longitude]}
                radius={Math.min(accuracyMeters, 500)}
                pathOptions={{ color: "#0284c7", fillColor: "#38bdf8", fillOpacity: 0.15, weight: 1 }}
              />
            )}
            <CircleMarker
              center={[position.latitude, position.longitude]}
              radius={9}
              pathOptions={{ color: "#ffffff", fillColor: "#0284c7", fillOpacity: 1, weight: 3 }}
            >
              <Popup>
                Live Position ({position.latitude.toFixed(5)}, {position.longitude.toFixed(5)})
              </Popup>
            </CircleMarker>
          </>
        )}

        {incidents.map((inc) => (
          <CircleMarker
            key={inc.id}
            center={[inc.latitude, inc.longitude]}
            radius={7}
            pathOptions={{ color: "#7f1d1d", fillColor: "#ef4444", fillOpacity: 0.9, weight: 2 }}
          >
            <Popup>
              <strong>{inc.categoryLabel}</strong>
              <br />
              {inc.description}
            </Popup>
          </CircleMarker>
        ))}

        {pois.map((poi) => (
          <CircleMarker
            key={poi.id}
            center={[poi.latitude, poi.longitude]}
            radius={7}
            pathOptions={{ color: "#065f46", fillColor: "#34d399", fillOpacity: 0.9, weight: 2 }}
          >
            <Popup>
              <div className="space-y-1 text-xs">
                <p className="font-bold">{poi.name}</p>
                <p>{poi.address}</p>
                {poi.distanceMeters !== undefined && (
                  <p>{(poi.distanceMeters / 1000).toFixed(2)} km away</p>
                )}
                {onSelectPoi && (
                  <button
                    type="button"
                    onClick={() => onSelectPoi(poi)}
                    className="mt-1 rounded bg-emerald-700 px-2 py-1 text-white"
                  >
                    Navigate here
                  </button>
                )}
              </div>
            </Popup>
          </CircleMarker>
        ))}

        {transitVehicles.map((v) => (
          <CircleMarker
            key={v.id}
            center={[v.latitude, v.longitude]}
            radius={6}
            pathOptions={{ color: "#0c4a6e", fillColor: "#0ea5e9", fillOpacity: 0.95, weight: 2 }}
          >
            <Popup>
              <div className="text-xs">
                <p className="font-bold">Live Bus: {v.label}</p>
                {v.routeId && <p>Route: {v.routeId}</p>}
                {v.timestamp && <p>Updated: {new Date(v.timestamp).toLocaleTimeString()}</p>}
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
