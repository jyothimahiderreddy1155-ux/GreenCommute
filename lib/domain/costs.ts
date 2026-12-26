import { MODE_META, normalizeMode, type AnyRouteMode, type TransportMode } from "@/lib/domain/modes";

export type CostConfig = {
  currency?: string;
  petrolPricePerLitre?: number;
  dieselPricePerLitre?: number;
  cngPricePerKg?: number;
  electricityPricePerKwh?: number;
  chargingFeeFlat?: number;
  busFareFlat?: number;
  metroFareFlat?: number;
  trainFareFlat?: number;
  efficiencyKmPerUnit?: number;
  tripsPerWeek?: number;
};

export type CostCalculationResult = {
  mode: TransportMode;
  currency: string;
  distanceKm: number;
  passengers: number;
  totalCost: number;
  costPerKm: number;
  costPerPassenger: number;
  dailyCost: number;
  weeklyCost: number;
  monthlyCost: number;
  annualCost: number;
  energyOrFuelUsed: number;
  energyUnit: "L" | "kg" | "kWh" | "n/a";
  isEstimate: boolean;
  assumptions: string;
};

export function calculateTravelCost(
  distanceMeters: number,
  rawMode: AnyRouteMode,
  passengersInput = 1,
  cfg: CostConfig = {},
): CostCalculationResult {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
    throw new Error("Distance must be a non-negative finite number.");
  }

  const mode = normalizeMode(rawMode);
  const meta = MODE_META[mode];
  const distanceKm = distanceMeters / 1_000;
  const passengers = Math.max(1, Math.round(passengersInput));
  const currency = cfg.currency ?? "INR";
  const tripsPerWeek = Math.max(1, cfg.tripsPerWeek ?? 10);

  const petrolPrice = cfg.petrolPricePerLitre ?? 102;
  const dieselPrice = cfg.dieselPricePerLitre ?? 89;
  const cngPrice = cfg.cngPricePerKg ?? 85;
  const electricityPrice = cfg.electricityPricePerKwh ?? 8;
  const chargingFeeFlat = cfg.chargingFeeFlat ?? 0;

  let totalCost = 0;
  let energyOrFuelUsed = 0;
  let energyUnit: "L" | "kg" | "kWh" | "n/a" = "n/a";
  let isEstimate = false;
  let assumptions = "";

  switch (mode) {
    case "car_petrol":
    case "car_hybrid":
    case "motorcycle": {
      const efficiency =
        cfg.efficiencyKmPerUnit && cfg.efficiencyKmPerUnit > 0
          ? cfg.efficiencyKmPerUnit
          : meta.defaultEfficiencyKmPerUnit;
      energyOrFuelUsed = distanceKm / efficiency;
      energyUnit = "L";
      totalCost = energyOrFuelUsed * petrolPrice;
      assumptions = `${distanceKm.toFixed(2)} km / ${efficiency} km/L * ${currency} ${petrolPrice.toFixed(2)}/L`;
      break;
    }
    case "car_cng": {
      const efficiency =
        cfg.efficiencyKmPerUnit && cfg.efficiencyKmPerUnit > 0
          ? cfg.efficiencyKmPerUnit
          : meta.defaultEfficiencyKmPerUnit;
      energyOrFuelUsed = distanceKm / efficiency;
      energyUnit = "kg";
      totalCost = energyOrFuelUsed * cngPrice;
      assumptions = `${distanceKm.toFixed(2)} km / ${efficiency} km/kg * ${currency} ${cngPrice.toFixed(2)}/kg`;
      break;
    }
    case "car_diesel": {
      const efficiency =
        cfg.efficiencyKmPerUnit && cfg.efficiencyKmPerUnit > 0
          ? cfg.efficiencyKmPerUnit
          : meta.defaultEfficiencyKmPerUnit;
      energyOrFuelUsed = distanceKm / efficiency;
      energyUnit = "L";
      totalCost = energyOrFuelUsed * dieselPrice;
      assumptions = `${distanceKm.toFixed(2)} km / ${efficiency} km/L * ${currency} ${dieselPrice.toFixed(2)}/L`;
      break;
    }
    case "car_ev":
    case "e_scooter": {
      const efficiency =
        cfg.efficiencyKmPerUnit && cfg.efficiencyKmPerUnit > 0
          ? cfg.efficiencyKmPerUnit
          : meta.defaultEfficiencyKmPerUnit;
      energyOrFuelUsed = distanceKm / efficiency;
      energyUnit = "kWh";
      totalCost = energyOrFuelUsed * electricityPrice + (distanceKm > 0 ? chargingFeeFlat : 0);
      assumptions = `${distanceKm.toFixed(2)} km / ${efficiency} km/kWh * ${currency} ${electricityPrice.toFixed(2)}/kWh${chargingFeeFlat > 0 ? ` + ${currency} ${chargingFeeFlat.toFixed(2)} charging fee` : ""}`;
      break;
    }
    case "bus": {
      const fare = cfg.busFareFlat ?? 35;
      totalCost = fare * passengers;
      isEstimate = true;
      assumptions = `Configured local bus fare estimate: ${currency} ${fare.toFixed(2)}/passenger (GTFS fare feed not configured).`;
      break;
    }
    case "metro": {
      const fare = cfg.metroFareFlat ?? 45;
      totalCost = fare * passengers;
      isEstimate = true;
      assumptions = `Configured local metro fare estimate: ${currency} ${fare.toFixed(2)}/passenger (GTFS fare feed not configured).`;
      break;
    }
    case "train": {
      const fare = cfg.trainFareFlat ?? 30;
      totalCost = fare * passengers;
      isEstimate = true;
      assumptions = `Configured commuter rail fare estimate: ${currency} ${fare.toFixed(2)}/passenger (GTFS fare feed not configured).`;
      break;
    }
    case "bicycle":
    case "walking": {
      totalCost = 0;
      assumptions = "Zero direct fuel or ticket fare (routine maintenance excluded).";
      break;
    }
  }

  const costPerKm = distanceKm > 0 ? totalCost / distanceKm : 0;
  const costPerPassenger = totalCost / passengers;
  const dailyCost = totalCost * 2;
  const weeklyCost = totalCost * tripsPerWeek;
  const monthlyCost = weeklyCost * 4.33;
  const annualCost = weeklyCost * 52;

  return {
    mode,
    currency,
    distanceKm,
    passengers,
    totalCost,
    costPerKm,
    costPerPassenger,
    dailyCost,
    weeklyCost,
    monthlyCost,
    annualCost,
    energyOrFuelUsed,
    energyUnit,
    isEstimate,
    assumptions,
  };
}
