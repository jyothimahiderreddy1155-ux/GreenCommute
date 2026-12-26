import { MODE_META, normalizeMode, type AnyRouteMode, type TransportMode } from "@/lib/domain/modes";

export const PETROL_CAR_BASELINE = {
  gramsPerPassengerKilometer: 162,
  unit: "gCO₂e/passenger-km",
  source: "GreenCommute Review 1 baseline (petrol car)",
  scope: "Documented average operational estimate; not a direct measurement of this trip.",
} as const;

export type TrafficCondition = "free_flow" | "moderate" | "heavy" | "stop_and_go";

export const TRAFFIC_LABELS: Record<TrafficCondition, string> = {
  free_flow: "Free-flow traffic",
  moderate: "Moderate traffic",
  heavy: "Heavy traffic",
  stop_and_go: "Stop-and-go traffic",
};

/**
 * Derives driving traffic condition from traffic-aware duration vs free-flow duration.
 */
export function classifyTrafficCondition(
  durationSeconds: number,
  noTrafficDurationSeconds?: number,
): TrafficCondition {
  if (
    !noTrafficDurationSeconds ||
    noTrafficDurationSeconds <= 0 ||
    durationSeconds <= noTrafficDurationSeconds
  ) {
    return "free_flow";
  }
  const delayRatio = (durationSeconds - noTrafficDurationSeconds) / noTrafficDurationSeconds;
  if (delayRatio < 0.12) return "free_flow";
  if (delayRatio < 0.3) return "moderate";
  if (delayRatio < 0.55) return "heavy";
  return "stop_and_go";
}

/**
 * Congestion fuel-consumption adjustment factors (literature-documented urban drive-cycle impact):
 * - ICE vehicles suffer idling & acceleration losses in stop-and-go traffic.
 * - Hybrid & EVs recover braking energy, experiencing smaller auxiliary/HVAC load penalties.
 */
export function getTrafficConsumptionMultiplier(
  traffic: TrafficCondition,
  category: "private_ice" | "private_electric" | "micro_mobility" | "active" | "public_transit",
  mode: TransportMode,
): number {
  if (category === "active" || category === "public_transit") return 1.0;
  if (category === "private_electric" || category === "micro_mobility") {
    switch (traffic) {
      case "free_flow":
        return 1.0;
      case "moderate":
        return 1.03;
      case "heavy":
        return 1.08;
      case "stop_and_go":
        return 1.12;
    }
  }
  if (mode === "car_hybrid") {
    switch (traffic) {
      case "free_flow":
        return 1.0;
      case "moderate":
        return 1.06;
      case "heavy":
        return 1.14;
      case "stop_and_go":
        return 1.2;
    }
  }
  switch (traffic) {
    case "free_flow":
      return 1.0;
    case "moderate":
      return 1.12;
    case "heavy":
      return 1.28;
    case "stop_and_go":
      return 1.45;
  }
}

export type PollutantFactors = {
  co2KgPerUnit: number; // kg CO2e per unit (L, kg CNG, kWh, or pkm)
  coGPerUnit: number; // g CO per unit
  noxGPerUnit: number; // g NOx per unit
  pm25GPerUnit: number; // g PM2.5 per unit
  pm10GPerUnit: number; // g PM10 per unit
  vocGPerUnit: number; // g VOCs per unit
  unitLabel: string;
  methodology: "fuel_based" | "electricity_grid" | "passenger_km" | "zero_operational";
  source: string;
  assumptions: string;
  lastUpdated: string;
};

export const MULTI_POLLUTANT_FACTORS: Record<TransportMode, PollutantFactors> = {
  car_petrol: {
    co2KgPerUnit: 2.31,
    coGPerUnit: 12.5,
    noxGPerUnit: 0.95,
    pm25GPerUnit: 0.045,
    pm10GPerUnit: 0.075,
    vocGPerUnit: 1.4,
    unitLabel: "per L petrol",
    methodology: "fuel_based",
    source: "UK DESNZ / DEFRA 2024 (CO2e) + EEA/EMEP Tier-2 Euro-5/BS-IV Petrol Exhaust Factors",
    assumptions:
      "Fuel Consumed = Distance * Adjusted Consumption (L/km). Direct tailpipe emissions = Fuel Consumed * Factor.",
    lastUpdated: "2024-07-08",
  },
  car_diesel: {
    co2KgPerUnit: 2.68,
    coGPerUnit: 4.2,
    noxGPerUnit: 4.8,
    pm25GPerUnit: 0.35,
    pm10GPerUnit: 0.48,
    vocGPerUnit: 0.55,
    unitLabel: "per L diesel",
    methodology: "fuel_based",
    source: "UK DESNZ / DEFRA 2024 (CO2e) + EEA/EMEP Tier-2 Diesel Passenger Car Factors",
    assumptions:
      "Diesel has higher NOx and particulate matter (PM2.5/PM10) per litre than petrol. Direct tailpipe estimate.",
    lastUpdated: "2024-07-08",
  },
  car_cng: {
    co2KgPerUnit: 2.54,
    coGPerUnit: 4.8,
    noxGPerUnit: 0.7,
    pm25GPerUnit: 0.015,
    pm10GPerUnit: 0.025,
    vocGPerUnit: 0.85,
    unitLabel: "per kg CNG",
    methodology: "fuel_based",
    source: "UK DESNZ / DEFRA 2024 (CNG) + ARAI / EMEP CNG Passenger Car Factors",
    assumptions:
      "CNG fuel consumed in kg (Distance / km-per-kg * traffic factor). Significantly lower PM and NOx than diesel.",
    lastUpdated: "2024-07-08",
  },
  car_ev: {
    co2KgPerUnit: 0.716,
    coGPerUnit: 0,
    noxGPerUnit: 0,
    pm25GPerUnit: 0,
    pm10GPerUnit: 0,
    vocGPerUnit: 0,
    unitLabel: "per kWh (grid indirect)",
    methodology: "electricity_grid",
    source: "CEA India CO2 Baseline Database v19.0 (Indirect Grid Factor)",
    assumptions:
      "Zero direct tailpipe emissions (CO, NOx, exhaust PM, VOC = 0). Indirect CO2e = Electricity Consumed (kWh) * Grid Factor.",
    lastUpdated: "2024-09-01",
  },
  car_hybrid: {
    co2KgPerUnit: 2.31,
    coGPerUnit: 8.2,
    noxGPerUnit: 0.65,
    pm25GPerUnit: 0.03,
    pm10GPerUnit: 0.055,
    vocGPerUnit: 0.9,
    unitLabel: "per L petrol",
    methodology: "fuel_based",
    source: "UK DESNZ / DEFRA 2024 + EEA Petrol-Hybrid Urban Drive-Cycle Factors",
    assumptions:
      "Self-charging hybrid benefits from regenerative braking and electric assist in stop-and-go traffic.",
    lastUpdated: "2024-07-08",
  },
  motorcycle: {
    co2KgPerUnit: 2.31,
    coGPerUnit: 28.0,
    noxGPerUnit: 1.8,
    pm25GPerUnit: 0.09,
    pm10GPerUnit: 0.14,
    vocGPerUnit: 5.2,
    unitLabel: "per L petrol",
    methodology: "fuel_based",
    source: "UK DESNZ / DEFRA 2024 + EEA Two-Wheeler Exhaust Inventory",
    assumptions:
      "Two-wheelers consume less fuel per km but emit higher CO and VOCs per litre burned due to smaller catalytic converters.",
    lastUpdated: "2024-07-08",
  },
  e_scooter: {
    co2KgPerUnit: 0.716,
    coGPerUnit: 0,
    noxGPerUnit: 0,
    pm25GPerUnit: 0,
    pm10GPerUnit: 0,
    vocGPerUnit: 0,
    unitLabel: "per kWh (grid indirect)",
    methodology: "electricity_grid",
    source: "CEA India Grid Baseline v19.0 (Indirect Grid Factor)",
    assumptions: "Zero direct tailpipe emissions; indirect charging CO2e only.",
    lastUpdated: "2024-09-01",
  },
  bicycle: {
    co2KgPerUnit: 0,
    coGPerUnit: 0,
    noxGPerUnit: 0,
    pm25GPerUnit: 0,
    pm10GPerUnit: 0,
    vocGPerUnit: 0,
    unitLabel: "per passenger-km",
    methodology: "zero_operational",
    source: "Zero operational tailpipe & grid emissions (Lifecycle excluded)",
    assumptions: "Operational travel emissions are 0 across all pollutants.",
    lastUpdated: "2024-07-08",
  },
  walking: {
    co2KgPerUnit: 0,
    coGPerUnit: 0,
    noxGPerUnit: 0,
    pm25GPerUnit: 0,
    pm10GPerUnit: 0,
    vocGPerUnit: 0,
    unitLabel: "per passenger-km",
    methodology: "zero_operational",
    source: "Zero operational tailpipe & grid emissions (Lifecycle excluded)",
    assumptions: "Operational travel emissions are 0 across all pollutants.",
    lastUpdated: "2024-07-08",
  },
  bus: {
    co2KgPerUnit: 0.089,
    coGPerUnit: 0.14,
    noxGPerUnit: 0.38,
    pm25GPerUnit: 0.014,
    pm10GPerUnit: 0.02,
    vocGPerUnit: 0.035,
    unitLabel: "per passenger-km",
    methodology: "passenger_km",
    source: "UK DESNZ / DEFRA 2024 Local Bus Average + EMEP Heavy-Duty Bus Per-Passenger Factors",
    assumptions: "Passenger-km = Distance (km) * Passengers * Factor.",
    lastUpdated: "2024-07-08",
  },
  metro: {
    co2KgPerUnit: 0.028,
    coGPerUnit: 0,
    noxGPerUnit: 0,
    pm25GPerUnit: 0,
    pm10GPerUnit: 0,
    vocGPerUnit: 0,
    unitLabel: "per passenger-km (indirect electric)",
    methodology: "passenger_km",
    source: "UK DESNZ / DEFRA 2024 Urban Metro / Light Rail Benchmark",
    assumptions: "Electric traction: zero direct street-level tailpipe pollutants; indirect grid CO2e.",
    lastUpdated: "2024-07-08",
  },
  train: {
    co2KgPerUnit: 0.035,
    coGPerUnit: 0.015,
    noxGPerUnit: 0.05,
    pm25GPerUnit: 0.002,
    pm10GPerUnit: 0.004,
    vocGPerUnit: 0.005,
    unitLabel: "per passenger-km",
    methodology: "passenger_km",
    source: "UK DESNZ / DEFRA 2024 National Rail Average Factor",
    assumptions: "Blended rail traction per passenger-km.",
    lastUpdated: "2024-07-08",
  },
};

// Backwards-compatible alias for existing callers/tests
export const EMISSION_FACTORS = Object.fromEntries(
  Object.entries(MULTI_POLLUTANT_FACTORS).map(([k, v]) => [
    k,
    {
      mode: k as TransportMode,
      value: v.co2KgPerUnit,
      unit:
        v.methodology === "fuel_based"
          ? k === "car_cng"
            ? "kgCO2e/kg"
            : "kgCO2e/L"
          : v.methodology === "electricity_grid"
            ? "kgCO2e/kWh"
            : "kgCO2e/passenger-km",
      methodology: v.methodology,
      source: v.source,
      assumptions: v.assumptions,
      lastUpdated: v.lastUpdated,
    },
  ]),
) as Record<
  TransportMode,
  {
    mode: TransportMode;
    value: number;
    unit: string;
    methodology: "fuel_based" | "electricity_grid" | "passenger_km" | "zero_operational";
    source: string;
    assumptions: string;
    lastUpdated: string;
  }
>;

export function estimatePetrolCarEmissions(distanceMeters: number) {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
    throw new Error("Distance must be a non-negative finite value.");
  }
  const grams = (distanceMeters / 1_000) * PETROL_CAR_BASELINE.gramsPerPassengerKilometer;
  return { grams, kilograms: grams / 1_000, factor: PETROL_CAR_BASELINE };
}

export type EmissionCalculationInput = {
  distanceMeters: number;
  mode: AnyRouteMode;
  passengers?: number;
  efficiencyKmPerUnit?: number;
  gridEmissionFactorKgPerKwh?: number | null;
  tripsPerWeek?: number;
  trafficCondition?: TrafficCondition;
  durationSeconds?: number;
  noTrafficDurationSeconds?: number;
};

export type PollutantBreakdown = {
  co2Kg: number;
  coGrams: number;
  noxGrams: number;
  pm25Grams: number;
  pm10Grams: number;
  vocGrams: number;
};

export type EmissionCalculationResult = {
  mode: TransportMode;
  distanceKm: number;
  passengers: number;
  trafficCondition: TrafficCondition;
  trafficMultiplier: number;
  baseFuelPerKm: number;
  adjustedFuelPerKm: number;
  energyOrFuelConsumed: number;
  energyUnit: "L" | "kg" | "kWh" | "n/a";
  directTailpipe: PollutantBreakdown;
  indirectElectricity: PollutantBreakdown;
  totalPollutants: PollutantBreakdown;
  totalCo2Kg: number;
  co2PerKmKg: number;
  co2PerPassengerKg: number;
  baselineCo2Kg: number;
  co2SavedKg: number;
  weeklyCo2Kg: number;
  monthlyCo2Kg: number;
  annualCo2Kg: number;
  factor: (typeof EMISSION_FACTORS)[TransportMode];
  lifecycleDistinctionNote: string;
  calculationExplanation: string;
};

const ZERO_POLLUTANTS: PollutantBreakdown = {
  co2Kg: 0,
  coGrams: 0,
  noxGrams: 0,
  pm25Grams: 0,
  pm10Grams: 0,
  vocGrams: 0,
};

export function calculateEmissions(input: EmissionCalculationInput): EmissionCalculationResult {
  if (!Number.isFinite(input.distanceMeters) || input.distanceMeters < 0) {
    throw new Error("Distance must be a non-negative finite number.");
  }

  const mode = normalizeMode(input.mode);
  const meta = MODE_META[mode];
  const pf = MULTI_POLLUTANT_FACTORS[mode];
  const spec = { ...EMISSION_FACTORS[mode] };
  const distanceKm = input.distanceMeters / 1_000;
  const passengers = Math.max(1, Math.round(input.passengers ?? 1));
  const tripsPerWeek = Math.max(1, input.tripsPerWeek ?? 10);

  const trafficCondition: TrafficCondition =
    input.trafficCondition ??
    (input.durationSeconds !== undefined
      ? classifyTrafficCondition(input.durationSeconds, input.noTrafficDurationSeconds)
      : "free_flow");

  const trafficMultiplier = getTrafficConsumptionMultiplier(
    trafficCondition,
    meta.category,
    mode,
  );

  let baseFuelPerKm = 0;
  let adjustedFuelPerKm = 0;
  let energyOrFuelConsumed = 0;
  let energyUnit: "L" | "kg" | "kWh" | "n/a" = "n/a";

  let directTailpipe: PollutantBreakdown = { ...ZERO_POLLUTANTS };
  let indirectElectricity: PollutantBreakdown = { ...ZERO_POLLUTANTS };

  if (pf.methodology === "fuel_based") {
    const efficiency =
      input.efficiencyKmPerUnit && input.efficiencyKmPerUnit > 0
        ? input.efficiencyKmPerUnit
        : meta.defaultEfficiencyKmPerUnit;
    baseFuelPerKm = 1 / efficiency;
    adjustedFuelPerKm = baseFuelPerKm * trafficMultiplier;
    energyOrFuelConsumed = distanceKm * adjustedFuelPerKm;
    energyUnit = mode === "car_cng" ? "kg" : "L";

    directTailpipe = {
      co2Kg: energyOrFuelConsumed * pf.co2KgPerUnit,
      coGrams: energyOrFuelConsumed * pf.coGPerUnit,
      noxGrams: energyOrFuelConsumed * pf.noxGPerUnit,
      pm25Grams: energyOrFuelConsumed * pf.pm25GPerUnit,
      pm10Grams: energyOrFuelConsumed * pf.pm10GPerUnit,
      vocGrams: energyOrFuelConsumed * pf.vocGPerUnit,
    };
  } else if (pf.methodology === "electricity_grid") {
    const efficiency =
      input.efficiencyKmPerUnit && input.efficiencyKmPerUnit > 0
        ? input.efficiencyKmPerUnit
        : meta.defaultEfficiencyKmPerUnit;
    baseFuelPerKm = 1 / efficiency;
    adjustedFuelPerKm = baseFuelPerKm * trafficMultiplier;
    energyOrFuelConsumed = distanceKm * adjustedFuelPerKm;
    energyUnit = "kWh";

    const gridFactor =
      input.gridEmissionFactorKgPerKwh === null
        ? 0
        : input.gridEmissionFactorKgPerKwh !== undefined && input.gridEmissionFactorKgPerKwh >= 0
          ? input.gridEmissionFactorKgPerKwh
          : pf.co2KgPerUnit;
    spec.value = gridFactor;

    indirectElectricity = {
      co2Kg: energyOrFuelConsumed * gridFactor,
      coGrams: 0,
      noxGrams: 0,
      pm25Grams: 0,
      pm10Grams: 0,
      vocGrams: 0,
    };
  } else if (pf.methodology === "passenger_km") {
    const pkm = distanceKm * passengers;
    if (mode === "metro") {
      indirectElectricity = {
        co2Kg: pkm * pf.co2KgPerUnit,
        coGrams: 0,
        noxGrams: 0,
        pm25Grams: 0,
        pm10Grams: 0,
        vocGrams: 0,
      };
    } else {
      directTailpipe = {
        co2Kg: pkm * pf.co2KgPerUnit,
        coGrams: pkm * pf.coGPerUnit,
        noxGrams: pkm * pf.noxGPerUnit,
        pm25Grams: pkm * pf.pm25GPerUnit,
        pm10Grams: pkm * pf.pm10GPerUnit,
        vocGrams: pkm * pf.vocGPerUnit,
      };
    }
  }

  const totalPollutants: PollutantBreakdown = {
    co2Kg: directTailpipe.co2Kg + indirectElectricity.co2Kg,
    coGrams: directTailpipe.coGrams + indirectElectricity.coGrams,
    noxGrams: directTailpipe.noxGrams + indirectElectricity.noxGrams,
    pm25Grams: directTailpipe.pm25Grams + indirectElectricity.pm25Grams,
    pm10Grams: directTailpipe.pm10Grams + indirectElectricity.pm10Grams,
    vocGrams: directTailpipe.vocGrams + indirectElectricity.vocGrams,
  };

  const totalCo2Kg = totalPollutants.co2Kg;
  const baselineCo2Kg =
    distanceKm * (PETROL_CAR_BASELINE.gramsPerPassengerKilometer / 1_000) * passengers;
  const co2SavedKg = baselineCo2Kg - totalCo2Kg;
  const co2PerKmKg = distanceKm > 0 ? totalCo2Kg / distanceKm : 0;
  const co2PerPassengerKg = totalCo2Kg / passengers;

  const weeklyCo2Kg = totalCo2Kg * tripsPerWeek;
  const monthlyCo2Kg = weeklyCo2Kg * 4.33;
  const annualCo2Kg = weeklyCo2Kg * 52;

  const lifecycleDistinctionNote = meta.zeroOperationalEmission
    ? "Operational travel emissions are 0.00 kg CO2e (all pollutants = 0). Lifecycle emissions are excluded."
    : pf.methodology === "electricity_grid" || mode === "metro"
      ? "Zero direct tailpipe pollutants (CO, NOx, exhaust PM, VOC = 0). Indirect electricity-generation CO2e is reported separately."
      : "Direct tailpipe operational emissions calculated from traffic-adjusted fuel consumption. Vehicle manufacturing lifecycle excluded.";

  const calculationExplanation =
    pf.methodology === "fuel_based"
      ? `${distanceKm.toFixed(2)} km × ${adjustedFuelPerKm.toFixed(4)} ${energyUnit}/km (${TRAFFIC_LABELS[trafficCondition]}, ×${trafficMultiplier.toFixed(2)}) = ${energyOrFuelConsumed.toFixed(3)} ${energyUnit} → ${totalCo2Kg.toFixed(3)} kg CO2e`
      : pf.methodology === "electricity_grid"
        ? `${distanceKm.toFixed(2)} km × ${adjustedFuelPerKm.toFixed(4)} kWh/km (${TRAFFIC_LABELS[trafficCondition]}) = ${energyOrFuelConsumed.toFixed(3)} kWh × ${spec.value} kgCO2e/kWh = ${totalCo2Kg.toFixed(3)} kg indirect CO2e (0 tailpipe)`
        : pf.methodology === "passenger_km"
          ? `${distanceKm.toFixed(2)} km × ${passengers} passenger(s) × ${pf.co2KgPerUnit} kgCO2e/pkm = ${totalCo2Kg.toFixed(3)} kg CO2e`
          : `Zero operational emissions (${meta.label}).`;

  return {
    mode,
    distanceKm,
    passengers,
    trafficCondition,
    trafficMultiplier,
    baseFuelPerKm,
    adjustedFuelPerKm,
    energyOrFuelConsumed,
    energyUnit,
    directTailpipe,
    indirectElectricity,
    totalPollutants,
    totalCo2Kg,
    co2PerKmKg,
    co2PerPassengerKg,
    baselineCo2Kg,
    co2SavedKg,
    weeklyCo2Kg,
    monthlyCo2Kg,
    annualCo2Kg,
    factor: spec,
    lifecycleDistinctionNote,
    calculationExplanation,
  };
}
