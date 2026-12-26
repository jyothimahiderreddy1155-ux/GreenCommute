import {
  calculateEmissions,
  type PollutantBreakdown,
  type TrafficCondition,
} from "@/lib/domain/emissions";
import type { TransportMode } from "@/lib/domain/modes";

export type GroupEmissionScenario = {
  id: string;
  label: string;
  mode: TransportMode;
  vehiclesRequired: number;
  vehicleCapacity: number;
  participantCount: number;
  individualPollutants: PollutantBreakdown;
  totalGroupPollutants: PollutantBreakdown;
  fuelOrEnergyTotal: number;
  energyUnit: "L" | "kg" | "kWh" | "n/a";
  explanation: string;
};

function multiplyPollutants(p: PollutantBreakdown, factor: number): PollutantBreakdown {
  return {
    co2Kg: Number((p.co2Kg * factor).toFixed(3)),
    coGrams: Number((p.coGrams * factor).toFixed(2)),
    noxGrams: Number((p.noxGrams * factor).toFixed(2)),
    pm25Grams: Number((p.pm25Grams * factor).toFixed(3)),
    pm10Grams: Number((p.pm10Grams * factor).toFixed(3)),
    vocGrams: Number((p.vocGrams * factor).toFixed(2)),
  };
}

function dividePollutants(p: PollutantBreakdown, divisor: number): PollutantBreakdown {
  const d = Math.max(1, divisor);
  return {
    co2Kg: Number((p.co2Kg / d).toFixed(3)),
    coGrams: Number((p.coGrams / d).toFixed(2)),
    noxGrams: Number((p.noxGrams / d).toFixed(2)),
    pm25Grams: Number((p.pm25Grams / d).toFixed(3)),
    pm10Grams: Number((p.pm10Grams / d).toFixed(3)),
    vocGrams: Number((p.vocGrams / d).toFixed(2)),
  };
}

/**
 * Calculates group emissions based on the actual number of vehicles required
 * rather than naively multiplying single-occupancy emissions by participant count.
 */
export function compareGroupEmissions(params: {
  distanceMeters: number;
  participantCount: number;
  carCapacity?: number;
  trafficCondition?: TrafficCondition;
  durationSeconds?: number;
  noTrafficDurationSeconds?: number;
}): GroupEmissionScenario[] {
  const n = Math.max(1, Math.round(params.participantCount));
  const capacity = Math.max(1, Math.round(params.carCapacity ?? 5));
  const sharedCarsNeeded = Math.ceil(n / capacity);

  const singlePetrol = calculateEmissions({
    distanceMeters: params.distanceMeters,
    mode: "car_petrol",
    passengers: 1,
    trafficCondition: params.trafficCondition,
    durationSeconds: params.durationSeconds,
    noTrafficDurationSeconds: params.noTrafficDurationSeconds,
  });

  const singleEv = calculateEmissions({
    distanceMeters: params.distanceMeters,
    mode: "car_ev",
    passengers: 1,
    trafficCondition: params.trafficCondition,
    durationSeconds: params.durationSeconds,
    noTrafficDurationSeconds: params.noTrafficDurationSeconds,
  });

  const busGroup = calculateEmissions({
    distanceMeters: params.distanceMeters,
    mode: "bus",
    passengers: n,
    trafficCondition: params.trafficCondition,
  });

  const metroGroup = calculateEmissions({
    distanceMeters: params.distanceMeters,
    mode: "metro",
    passengers: n,
    trafficCondition: params.trafficCondition,
  });

  const individualCarsTotal = multiplyPollutants(singlePetrol.totalPollutants, n);
  const sharedPetrolTotal = multiplyPollutants(singlePetrol.totalPollutants, sharedCarsNeeded);
  const sharedEvTotal = multiplyPollutants(singleEv.totalPollutants, sharedCarsNeeded);

  return [
    {
      id: "individual_cars",
      label: `Option A: ${n} Individual Petrol Car${n > 1 ? "s" : ""}`,
      mode: "car_petrol",
      vehiclesRequired: n,
      vehicleCapacity: 1,
      participantCount: n,
      individualPollutants: dividePollutants(individualCarsTotal, n),
      totalGroupPollutants: individualCarsTotal,
      fuelOrEnergyTotal: Number((singlePetrol.energyOrFuelConsumed * n).toFixed(2)),
      energyUnit: "L",
      explanation: `${n} separate vehicles (1 occupant each) = ${n}× vehicle tailpipe emissions.`,
    },
    {
      id: "shared_petrol",
      label: `Option B: ${sharedCarsNeeded} Shared Petrol Car${sharedCarsNeeded > 1 ? "s" : ""} (${capacity}-seater)`,
      mode: "car_petrol",
      vehiclesRequired: sharedCarsNeeded,
      vehicleCapacity: capacity,
      participantCount: n,
      individualPollutants: dividePollutants(sharedPetrolTotal, n),
      totalGroupPollutants: sharedPetrolTotal,
      fuelOrEnergyTotal: Number((singlePetrol.energyOrFuelConsumed * sharedCarsNeeded).toFixed(2)),
      energyUnit: "L",
      explanation: `${n} people fit into ${sharedCarsNeeded} shared car(s) of capacity ${capacity}, cutting per-person emissions by ${Math.round(((n - sharedCarsNeeded) / n) * 100)}% vs solo driving.`,
    },
    {
      id: "shared_ev",
      label: `Option C: ${sharedCarsNeeded} Shared EV${sharedCarsNeeded > 1 ? "s" : ""} (${capacity}-seater)`,
      mode: "car_ev",
      vehiclesRequired: sharedCarsNeeded,
      vehicleCapacity: capacity,
      participantCount: n,
      individualPollutants: dividePollutants(sharedEvTotal, n),
      totalGroupPollutants: sharedEvTotal,
      fuelOrEnergyTotal: Number((singleEv.energyOrFuelConsumed * sharedCarsNeeded).toFixed(2)),
      energyUnit: "kWh",
      explanation: `${sharedCarsNeeded} shared EV(s): 0 tailpipe CO/NOx/PM/VOC; indirect grid CO2e split across ${n} people.`,
    },
    {
      id: "public_bus",
      label: `Option D: Public Bus (${n} passengers)`,
      mode: "bus",
      vehiclesRequired: 1,
      vehicleCapacity: 40,
      participantCount: n,
      individualPollutants: dividePollutants(busGroup.totalPollutants, n),
      totalGroupPollutants: busGroup.totalPollutants,
      fuelOrEnergyTotal: 0,
      energyUnit: "n/a",
      explanation: `Shared existing public bus service calculated at ${n} passenger-km.`,
    },
    {
      id: "public_metro",
      label: `Option E: Metro Rail (${n} passengers)`,
      mode: "metro",
      vehiclesRequired: 1,
      vehicleCapacity: 200,
      participantCount: n,
      individualPollutants: dividePollutants(metroGroup.totalPollutants, n),
      totalGroupPollutants: metroGroup.totalPollutants,
      fuelOrEnergyTotal: 0,
      energyUnit: "n/a",
      explanation: `Electric metro rail for ${n} passengers: lowest per-person CO2e and zero street-level tailpipe pollutants.`,
    },
  ];
}
