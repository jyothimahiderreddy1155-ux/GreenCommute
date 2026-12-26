import { MODE_META, type TransportMode } from "@/lib/domain/modes";
import type { TrafficCondition } from "@/lib/domain/emissions";

export type ModeComparisonOption = {
  mode: TransportMode;
  label: string;
  available: boolean;
  isApproximate: boolean;
  availabilityNote: string;
  provider: string;
  distanceMeters: number;
  durationSeconds: number;
  noTrafficDurationSeconds: number;
  trafficDelaySeconds: number;
  trafficCondition: TrafficCondition;
  trafficLabel: string;
  co2Kg: number;
  directCo2Kg: number;
  indirectCo2Kg: number;
  co2PerKmKg: number;
  coGrams: number;
  noxGrams: number;
  pm25Grams: number;
  pm10Grams: number;
  vocGrams: number;
  cost: number;
  costPerKm: number;
  currency: string;
  energyOrFuelUsed: number;
  energyUnit: "L" | "kg" | "kWh" | "n/a";
  calculationExplanation: string;
  geometry: Array<[number, number]>;
};

export type RouteRecommendation = {
  category: "fastest" | "cheapest" | "greenest" | "balanced";
  title: string;
  option: ModeComparisonOption;
  reason: string;
};

export function recommendRoutes(options: ModeComparisonOption[]): RouteRecommendation[] {
  const usable = options.filter((o) => o.available && o.distanceMeters > 0 && o.durationSeconds > 0);
  if (usable.length === 0) return [];

  const fastest = [...usable].sort((a, b) => a.durationSeconds - b.durationSeconds)[0];
  const cheapest = [...usable].sort((a, b) => a.cost - b.cost || a.durationSeconds - b.durationSeconds)[0];
  const greenest = [...usable].sort((a, b) => a.co2Kg - b.co2Kg || a.durationSeconds - b.durationSeconds)[0];

  const minDur = Math.min(...usable.map((o) => o.durationSeconds));
  const maxDur = Math.max(...usable.map((o) => o.durationSeconds));
  const minCost = Math.min(...usable.map((o) => o.cost));
  const maxCost = Math.max(...usable.map((o) => o.cost));
  const minCo2 = Math.min(...usable.map((o) => o.co2Kg));
  const maxCo2 = Math.max(...usable.map((o) => o.co2Kg));

  const norm = (val: number, min: number, max: number) =>
    max === min ? 0 : (val - min) / (max - min);

  const scored = usable.map((o) => ({
    option: o,
    score:
      0.35 * norm(o.durationSeconds, minDur, maxDur) +
      0.3 * norm(o.cost, minCost, maxCost) +
      0.35 * norm(o.co2Kg, minCo2, maxCo2),
  }));
  const balanced = scored.sort((a, b) => a.score - b.score)[0].option;

  const petrolRef = usable.find((o) => o.mode === "car_petrol");
  const greenComparison =
    petrolRef && petrolRef.co2Kg > 0 && greenest.mode !== "car_petrol"
      ? ` Saves ${(petrolRef.co2Kg - greenest.co2Kg).toFixed(2)} kg CO2e and cuts tailpipe NOx/PM compared to the petrol car (${petrolRef.co2Kg.toFixed(2)} kg CO2e).`
      : "";

  return [
    {
      category: "fastest",
      title: "Fastest Route",
      option: fastest,
      reason: `${MODE_META[fastest.mode].label} has the lowest traffic-aware travel time at ${Math.round(fastest.durationSeconds / 60)} min over ${(fastest.distanceMeters / 1000).toFixed(1)} km (${fastest.trafficLabel}).`,
    },
    {
      category: "cheapest",
      title: "Cheapest Route",
      option: cheapest,
      reason: `${MODE_META[cheapest.mode].label} has the lowest estimated trip cost at ${cheapest.currency} ${cheapest.cost.toFixed(2)} (${cheapest.co2Kg.toFixed(2)} kg CO2e).`,
    },
    {
      category: "greenest",
      title: "Greenest Route",
      option: greenest,
      reason: `${MODE_META[greenest.mode].label} produces the lowest estimated operational emissions at ${greenest.co2Kg.toFixed(2)} kg CO2e.${greenComparison}`,
    },
    {
      category: "balanced",
      title: "Balanced Choice",
      option: balanced,
      reason: `${MODE_META[balanced.mode].label} scores best across time (${Math.round(balanced.durationSeconds / 60)} min), cost (${balanced.currency} ${balanced.cost.toFixed(2)}), and multi-pollutant emissions (${balanced.co2Kg.toFixed(2)} kg CO2e).`,
    },
  ];
}
