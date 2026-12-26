"use client";

import { useEffect, useRef, useState } from "react";
import type { Coordinate } from "@/lib/domain/journey";
import type {
  MapIncidentMarker,
  MapPoiMarker,
  MapRouteLayer,
  MapTransitVehicleMarker,
} from "@/components/InteractiveMap";

declare global {
  interface Window {
    google?: {
      maps: {
        Map: new (el: HTMLElement, opts: Record<string, unknown>) => GoogleMapInstance;
        Polyline: new (opts: Record<string, unknown>) => GoogleOverlay;
        Marker: new (opts: Record<string, unknown>) => GoogleMarker;
        InfoWindow: new (opts?: Record<string, unknown>) => {
          setContent: (c: string) => void;
          open: (m: GoogleMapInstance, a: GoogleMarker) => void;
        };
        TrafficLayer: new () => GoogleOverlay;
        LatLngBounds: new () => {
          extend: (pt: { lat: number; lng: number }) => void;
        };
        SymbolPath: { CIRCLE: unknown };
      };
    };
  }
}

type GoogleMapInstance = {
  fitBounds: (b: unknown, p?: number) => void;
  setCenter: (c: { lat: number; lng: number }) => void;
  addListener: (ev: string, cb: (e: { latLng?: { lat: () => number; lng: () => number } }) => void) => void;
};
type GoogleOverlay = { setMap: (m: GoogleMapInstance | null) => void };
type GoogleMarker = GoogleOverlay & {
  addListener: (ev: string, cb: () => void) => void;
};

let googleMapsLoaderPromise: Promise<void> | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Browser only"));
  if (window.google?.maps) return Promise.resolve();
  if (googleMapsLoaderPromise) return googleMapsLoaderPromise;

  googleMapsLoaderPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.maps) resolve();
      else reject(new Error("Google Maps JS initialized without maps namespace."));
    };
    script.onerror = () => reject(new Error("Failed to load Google Maps JavaScript API."));
    document.head.appendChild(script);
  });

  return googleMapsLoaderPromise;
}

export function GoogleMapView({
  apiKey,
  center = [12.9716, 77.5946],
  zoom = 13,
  routes = [],
  origin,
  destination,
  position,
  incidents = [],
  pois = [],
  transitVehicles = [],
  heightClass = "h-96",
  onMapClick,
  onSelectRoute,
  onError,
}: {
  apiKey: string;
  center?: [number, number];
  zoom?: number;
  routes?: MapRouteLayer[];
  origin?: Coordinate & { label?: string };
  destination?: Coordinate & { label?: string };
  position?: Coordinate | null;
  incidents?: MapIncidentMarker[];
  pois?: MapPoiMarker[];
  transitVehicles?: MapTransitVehicleMarker[];
  heightClass?: string;
  onMapClick?: (coord: Coordinate) => void;
  onSelectRoute?: (id: string) => void;
  onError?: (msg: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const overlaysRef = useRef<GoogleOverlay[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    loadGoogleMapsScript(apiKey)
      .then(() => {
        if (!active || !containerRef.current || !window.google?.maps) return;
        if (!mapRef.current) {
          mapRef.current = new window.google.maps.Map(containerRef.current, {
            center: { lat: center[0], lng: center[1] },
            zoom,
            mapTypeControl: true,
            streetViewControl: false,
            fullscreenControl: true,
          });
        }
        setReady(true);
      })
      .catch((err) => {
        if (active && onError) {
          onError(err instanceof Error ? err.message : "Google Maps failed to load.");
        }
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  useEffect(() => {
    const map = mapRef.current;
    const g = window.google?.maps;
    if (!ready || !map || !g) return;

    // Clear previous overlays
    for (const o of overlaysRef.current) o.setMap(null);
    overlaysRef.current = [];

    const bounds = new g.LatLngBounds();
    let hasBounds = false;

    for (const route of routes) {
      const path = route.geometry.map(([lng, lat]) => {
        bounds.extend({ lat, lng });
        hasBounds = true;
        return { lat, lng };
      });
      if (path.length === 0) continue;
      const poly = new g.Polyline({
        path,
        strokeColor: route.color ?? (route.selected ? "#059669" : "#64748b"),
        strokeOpacity: route.selected ? 0.95 : 0.6,
        strokeWeight: route.selected ? 6 : 4,
      });
      poly.setMap(map);
      if (onSelectRoute) {
        (poly as unknown as GoogleMarker).addListener("click", () => onSelectRoute(route.id));
      }
      overlaysRef.current.push(poly);
    }

    const infoWindow = new g.InfoWindow();
    const addMarker = (
      lat: number,
      lng: number,
      title: string,
      color: string,
      scale = 8,
    ) => {
      bounds.extend({ lat, lng });
      hasBounds = true;
      const m = new g.Marker({
        position: { lat, lng },
        map,
        title,
        icon: {
          path: g.SymbolPath.CIRCLE,
          scale,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 2,
        },
      });
      m.addListener("click", () => {
        infoWindow.setContent(`<div style="font-size:12px;color:#0f1f1a;"><strong>${title}</strong></div>`);
        infoWindow.open(map, m);
      });
      overlaysRef.current.push(m);
    };

    if (origin) addMarker(origin.latitude, origin.longitude, `Origin: ${origin.label ?? ""}`, "#10b981", 9);
    if (destination) addMarker(destination.latitude, destination.longitude, `Destination: ${destination.label ?? ""}`, "#f59e0b", 9);
    if (position) addMarker(position.latitude, position.longitude, "Live Position", "#0284c7", 9);

    for (const inc of incidents) {
      addMarker(inc.latitude, inc.longitude, `${inc.categoryLabel}: ${inc.description}`, "#ef4444", 7);
    }
    for (const poi of pois) {
      addMarker(poi.latitude, poi.longitude, `${poi.name} (${poi.address})`, "#059669", 7);
    }
    for (const v of transitVehicles) {
      addMarker(v.latitude, v.longitude, `Live Bus: ${v.label}`, "#0ea5e9", 6);
    }

    if (hasBounds) {
      map.fitBounds(bounds, 40);
    } else {
      map.setCenter({ lat: center[0], lng: center[1] });
    }

    if (onMapClick) {
      map.addListener("click", (e) => {
        if (e.latLng) {
          onMapClick({ latitude: e.latLng.lat(), longitude: e.latLng.lng() });
        }
      });
    }
  }, [ready, routes, origin, destination, position, incidents, pois, transitVehicles, center, onMapClick, onSelectRoute]);

  return (
    <div
      ref={containerRef}
      className={`${heightClass} w-full overflow-hidden rounded-xl border border-emerald-900/15 dark:border-emerald-500/20`}
    />
  );
}
