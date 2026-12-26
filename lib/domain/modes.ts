export const TRANSPORT_MODES = [
  "car_petrol",
  "car_diesel",
  "car_cng",
  "car_ev",
  "car_hybrid",
  "motorcycle",
  "e_scooter",
  "bicycle",
  "walking",
  "bus",
  "metro",
  "train",
] as const;

export type TransportMode = (typeof TRANSPORT_MODES)[number];
export type AnyRouteMode = TransportMode | "car";

export type ModeMeta = {
  id: TransportMode;
  label: string;
  shortLabel: string;
  category: "private_ice" | "private_electric" | "micro_mobility" | "active" | "public_transit";
  sustainable: boolean;
  zeroOperationalEmission: boolean;
  defaultEfficiencyKmPerUnit: number; // km/L for liquid fuel, km/kg for CNG, km/kWh for electric
  efficiencyUnit: "km/L" | "km/kg" | "km/kWh" | "n/a";
  routingApproach: string;
};

export const MODE_META: Record<TransportMode, ModeMeta> = {
  car_petrol: {
    id: "car_petrol",
    label: "Petrol Car",
    shortLabel: "Petrol",
    category: "private_ice",
    sustainable: false,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 15,
    efficiencyUnit: "km/L",
    routingApproach: "Traffic-aware road routing",
  },
  car_diesel: {
    id: "car_diesel",
    label: "Diesel Car",
    shortLabel: "Diesel",
    category: "private_ice",
    sustainable: false,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 18,
    efficiencyUnit: "km/L",
    routingApproach: "Traffic-aware road routing",
  },
  car_cng: {
    id: "car_cng",
    label: "CNG Car",
    shortLabel: "CNG",
    category: "private_ice",
    sustainable: false,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 24,
    efficiencyUnit: "km/kg",
    routingApproach: "Traffic-aware road routing",
  },
  car_ev: {
    id: "car_ev",
    label: "Electric Vehicle",
    shortLabel: "EV",
    category: "private_electric",
    sustainable: true,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 6.2,
    efficiencyUnit: "km/kWh",
    routingApproach: "Traffic-aware road routing",
  },
  car_hybrid: {
    id: "car_hybrid",
    label: "Hybrid Vehicle",
    shortLabel: "Hybrid",
    category: "private_ice",
    sustainable: false,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 22,
    efficiencyUnit: "km/L",
    routingApproach: "Traffic-aware road routing",
  },
  motorcycle: {
    id: "motorcycle",
    label: "Motorcycle",
    shortLabel: "Motorcycle",
    category: "private_ice",
    sustainable: false,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 42,
    efficiencyUnit: "km/L",
    routingApproach: "Motorcycle road routing",
  },
  e_scooter: {
    id: "e_scooter",
    label: "Electric Scooter",
    shortLabel: "E-Scooter",
    category: "micro_mobility",
    sustainable: true,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 45,
    efficiencyUnit: "km/kWh",
    routingApproach: "Bicycle/light-mobility road network",
  },
  bicycle: {
    id: "bicycle",
    label: "Bicycle",
    shortLabel: "Bicycle",
    category: "active",
    sustainable: true,
    zeroOperationalEmission: true,
    defaultEfficiencyKmPerUnit: 0,
    efficiencyUnit: "n/a",
    routingApproach: "Dedicated bicycle network routing",
  },
  walking: {
    id: "walking",
    label: "Walking",
    shortLabel: "Walk",
    category: "active",
    sustainable: true,
    zeroOperationalEmission: true,
    defaultEfficiencyKmPerUnit: 0,
    efficiencyUnit: "n/a",
    routingApproach: "Pedestrian footpath & street routing",
  },
  bus: {
    id: "bus",
    label: "Bus",
    shortLabel: "Bus",
    category: "public_transit",
    sustainable: true,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 0,
    efficiencyUnit: "n/a",
    routingApproach: "GTFS transit schedule & bus road routing",
  },
  metro: {
    id: "metro",
    label: "Metro",
    shortLabel: "Metro",
    category: "public_transit",
    sustainable: true,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 0,
    efficiencyUnit: "n/a",
    routingApproach: "Official/community GTFS Metro schedule",
  },
  train: {
    id: "train",
    label: "Train",
    shortLabel: "Train",
    category: "public_transit",
    sustainable: true,
    zeroOperationalEmission: false,
    defaultEfficiencyKmPerUnit: 0,
    efficiencyUnit: "n/a",
    routingApproach: "Official GTFS rail schedule",
  },
};

export function normalizeMode(mode: string): TransportMode {
  if (mode === "car") return "car_petrol";
  if ((TRANSPORT_MODES as readonly string[]).includes(mode)) {
    return mode as TransportMode;
  }
  return "car_petrol";
}

export function isSustainableMode(mode: string): boolean {
  return MODE_META[normalizeMode(mode)].sustainable;
}

/**
 * Automatic distance-based transportation filtering:
 * - distance <= 5 km (5000 m): walking and bicycle available
 * - 5 km < distance <= 10 km: remove walking, keep bicycle
 * - distance > 10 km: remove both walking and bicycle
 */
export function isModeAllowedForDistance(mode: TransportMode, distanceMeters: number): boolean {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return true;
  if (mode === "walking") {
    return distanceMeters <= 5_000;
  }
  if (mode === "bicycle") {
    return distanceMeters <= 10_000;
  }
  return true;
}

export function filterModesByDistance(
  distanceMeters: number,
  modes: readonly TransportMode[] = TRANSPORT_MODES,
): TransportMode[] {
  return modes.filter((m) => isModeAllowedForDistance(m, distanceMeters));
}
