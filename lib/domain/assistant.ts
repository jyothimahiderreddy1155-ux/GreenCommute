import { config } from "@/lib/config";
import { getDb } from "@/lib/db";
import { isSustainableMode, MODE_META, normalizeMode } from "@/lib/domain/modes";
import { calculateTravelCost } from "@/lib/domain/costs";
import { calculateEmissions } from "@/lib/domain/emissions";
import { compareGroupEmissions } from "@/lib/domain/groupEmissions";

export type PlanTripPageContext = {
  originLabel?: string;
  destinationLabel?: string;
  distanceMeters?: number;
  durationSeconds?: number;
  selectedMode?: string;
  passengers?: number;
  filteredOutModes?: string[];
  options?: Array<{
    mode: string;
    label: string;
    distanceMeters: number;
    durationSeconds: number;
    trafficLabel: string;
    co2Kg: number;
    coGrams: number;
    noxGrams: number;
    pm25Grams: number;
    pm10Grams: number;
    vocGrams: number;
    cost: number;
    currency: string;
    energyOrFuelUsed: number;
    energyUnit: string;
  }>;
};

export type AssistantPageContext = {
  pathname: string;
  pageLabel: string;
  planTrip?: PlanTripPageContext;
  groupId?: string;
};

export type AssistantResponse = {
  answer: string;
  engine: string;
  usingExternalAi: boolean;
  rejectedOffTopic: boolean;
  pageLabel: string;
  dataPointsUsed: {
    totalTrips: number;
    totalDistanceKm: number;
    totalCo2Kg: number;
    totalCo2SavedKg: number;
    sustainableSharePercent: number;
  };
  highlights: Array<{ label: string; value: string }>;
};

export const OFF_TOPIC_RESPONSE =
  "I'm the EVS Assistant, designed specifically to help with eco-friendly transportation, trip planning and emission-related information. I can help you with anything related to the EVS application.";

const EVS_KEYWORDS = [
  "evs",
  "greencommute",
  "trip",
  "trips",
  "route",
  "routes",
  "routing",
  "map",
  "maps",
  "google maps",
  "tomtom",
  "distance",
  "duration",
  "travel",
  "commute",
  "journey",
  "transport",
  "transportation",
  "mode",
  "modes",
  "car",
  "cars",
  "petrol",
  "diesel",
  "cng",
  "hybrid",
  "ev",
  "electric",
  "vehicle",
  "vehicles",
  "motorcycle",
  "scooter",
  "e-scooter",
  "bicycle",
  "bike",
  "cycle",
  "cycling",
  "walk",
  "walking",
  "bus",
  "bmtc",
  "metro",
  "bmrcl",
  "namma",
  "train",
  "rail",
  "transit",
  "gtfs",
  "traffic",
  "congestion",
  "emission",
  "emissions",
  "pollutant",
  "pollutants",
  "co2",
  "co2e",
  "carbon",
  "footprint",
  "nox",
  "pm2.5",
  "pm25",
  "pm10",
  "particulate",
  "voc",
  "vocs",
  "carbon monoxide",
  "tailpipe",
  "grid",
  "fuel",
  "mileage",
  "efficiency",
  "kwh",
  "energy",
  "cost",
  "fare",
  "money",
  "save",
  "savings",
  "eco",
  "sustainable",
  "sustainability",
  "environment",
  "environmental",
  "green",
  "greenest",
  "cheapest",
  "fastest",
  "group",
  "carpool",
  "participant",
  "participants",
  "invite",
  "schedule",
  "scheduled",
  "station",
  "stations",
  "charger",
  "charging",
  "gps",
  "location",
  "origin",
  "destination",
  "source",
  "profile",
  "setting",
  "settings",
  "account",
  "dashboard",
  "report",
  "reports",
  "notification",
  "notifications",
  "previous",
  "last",
  "history",
  "compare",
  "comparison",
  "recommend",
  "recommendation",
  "best",
  "least",
  "reduce",
  "reduction",
  "troubleshoot",
  "help",
  "error",
];

const OFF_TOPIC_PATTERNS = [
  /\b(joke|poem|poetry|story|recipe|cook|movie|song|lyrics|cricket|football|soccer|world cup|president|prime minister|capital of|homework|algebra|calculus|python|javascript|react code|horoscope|weather forecast)\b/i,
];

export function isEvsRelevantQuestion(question: string): boolean {
  const q = question.trim().toLowerCase();
  if (!q) return false;
  if (OFF_TOPIC_PATTERNS.some((rx) => rx.test(q))) {
    // Allow only if explicitly tied to EVS/transport/emissions
    const hasCoreEvs = /\b(evs|emission|co2|trip|route|vehicle|bus|metro|car|bike|fuel|carpool)\b/i.test(q);
    if (!hasCoreEvs) return false;
  }
  // Simple greetings directed at EVS Assistant
  if (/^(hi|hello|hey|good morning|good evening|who are you|what can you do)\b/i.test(q)) {
    return true;
  }
  return EVS_KEYWORDS.some((kw) => q.includes(kw));
}

export async function generateTravelInsights(
  userId: string,
  question: string,
  pageContext?: AssistantPageContext,
): Promise<AssistantResponse> {
  const db = getDb();
  const pageLabel = pageContext?.pageLabel ?? "EVS Application";

  const trips = db
    .prepare(
      `SELECT t.id, t.origin_label, t.destination_label, t.mode, t.distance_meters, t.duration_seconds, t.traffic_condition, t.started_at,
              COALESCE(e.total_co2_kg, 0) AS co2_kg,
              COALESCE(e.co2_saved_kg, 0) AS co2_saved_kg,
              COALESCE(e.co_g, 0) AS co_g,
              COALESCE(e.nox_g, 0) AS nox_g,
              COALESCE(e.pm25_g, 0) AS pm25_g,
              COALESCE(e.pm10_g, 0) AS pm10_g,
              COALESCE(e.voc_g, 0) AS voc_g,
              COALESCE(e.direct_co2_kg, 0) AS direct_co2_kg,
              COALESCE(e.indirect_co2_kg, 0) AS indirect_co2_kg,
              COALESCE(c.total_cost, 0) AS cost,
              COALESCE(c.currency, 'INR') AS currency
       FROM trips t
       LEFT JOIN emission_records e ON e.trip_id = t.id
       LEFT JOIN cost_records c ON c.trip_id = t.id
       WHERE t.user_id = ? AND t.status IN ('completed', 'active')
       ORDER BY t.started_at DESC`,
    )
    .all(userId) as Array<{
    id: string;
    origin_label: string;
    destination_label: string;
    mode: string;
    distance_meters: number;
    duration_seconds: number;
    traffic_condition: string | null;
    started_at: string;
    co2_kg: number;
    co2_saved_kg: number;
    co_g: number;
    nox_g: number;
    pm25_g: number;
    pm10_g: number;
    voc_g: number;
    direct_co2_kg: number;
    indirect_co2_kg: number;
    cost: number;
    currency: string;
  }>;

  const userRow = db
    .prepare("SELECT full_name, email, preferred_mode FROM users WHERE id = ?")
    .get(userId) as { full_name: string; email: string; preferred_mode: string } | undefined;

  const profile = db
    .prepare("SELECT * FROM user_profiles WHERE user_id = ?")
    .get(userId) as
    | {
        currency: string;
        petrol_price_per_l: number;
        diesel_price_per_l: number;
        bus_fare_flat: number;
        metro_fare_flat: number;
        electricity_price_per_kwh: number;
        grid_emission_factor_kg_per_kwh: number;
      }
    | undefined;

  const vehicles = db
    .prepare("SELECT name, mode, efficiency_km_per_unit, efficiency_unit FROM vehicles WHERE user_id = ?")
    .all(userId) as Array<{
    name: string;
    mode: string;
    efficiency_km_per_unit: number;
    efficiency_unit: string;
  }>;

  const currency = profile?.currency ?? trips[0]?.currency ?? "INR";
  const totalTrips = trips.length;
  const totalDistanceKm = trips.reduce((sum, t) => sum + t.distance_meters / 1_000, 0);
  const totalCo2Kg = trips.reduce((sum, t) => sum + t.co2_kg, 0);
  const totalCo2SavedKg = trips.reduce((sum, t) => sum + t.co2_saved_kg, 0);
  const totalCost = trips.reduce((sum, t) => sum + t.cost, 0);
  const sustainableTrips = trips.filter((t) => isSustainableMode(t.mode)).length;
  const sustainableSharePercent =
    totalTrips > 0 ? Math.round((sustainableTrips / totalTrips) * 100) : 0;

  const dataPointsUsed = {
    totalTrips,
    totalDistanceKm: Number(totalDistanceKm.toFixed(1)),
    totalCo2Kg: Number(totalCo2Kg.toFixed(2)),
    totalCo2SavedKg: Number(totalCo2SavedKg.toFixed(2)),
    sustainableSharePercent,
  };

  const highlights = [
    { label: "Page", value: pageLabel },
    { label: "Recorded Trips", value: String(totalTrips) },
    { label: "Total CO2e", value: `${totalCo2Kg.toFixed(2)} kg` },
    { label: "Sustainable", value: `${sustainableSharePercent}%` },
  ];

  // 1. Strict EVS-Only Domain Boundary Check
  if (!isEvsRelevantQuestion(question)) {
    return {
      answer: OFF_TOPIC_RESPONSE,
      engine: "EVS Assistant Scope Guard",
      usingExternalAi: false,
      rejectedOffTopic: true,
      pageLabel,
      dataPointsUsed,
      highlights,
    };
  }

  // 2. Fetch authorized user group trips (strictly scoped to participant userId)
  type AuthorizedGroupRow = {
    id: string;
    title: string;
    origin_label: string;
    destination_label: string;
    distance_meters: number;
    duration_seconds: number;
    traffic_level: string;
    participant_count: number;
  };
  let authorizedGroupDetail: AuthorizedGroupRow | null = null;
  let groupAccessDenied = false;

  if (pageContext?.groupId) {
    const memberCheck = db
      .prepare(
        `SELECT g.id, g.title, g.origin_label, g.destination_label, g.distance_meters,
                g.duration_seconds, g.traffic_level,
                (SELECT COUNT(*) FROM group_trip_participants gp2 WHERE gp2.group_trip_id = g.id) AS participant_count
         FROM group_trips g
         JOIN group_trip_participants p ON p.group_trip_id = g.id
         WHERE g.id = ? AND p.user_id = ?`,
      )
      .get(pageContext.groupId, userId) as AuthorizedGroupRow | undefined;

    if (memberCheck) {
      authorizedGroupDetail = memberCheck;
    } else {
      groupAccessDenied = true;
    }
  } else {
    const latestGroup = db
      .prepare(
        `SELECT g.id, g.title, g.origin_label, g.destination_label, g.distance_meters,
                g.duration_seconds, g.traffic_level,
                (SELECT COUNT(*) FROM group_trip_participants gp2 WHERE gp2.group_trip_id = g.id) AS participant_count
         FROM group_trips g
         JOIN group_trip_participants p ON p.group_trip_id = g.id
         WHERE p.user_id = ?
         ORDER BY g.created_at DESC
         LIMIT 1`,
      )
      .get(userId) as AuthorizedGroupRow | undefined;
    if (latestGroup) authorizedGroupDetail = latestGroup;
  }

  // 3. Optional External Gemini AI (with strict EVS-only system instruction + real DB context)
  if (config.geminiApiKey) {
    try {
      const systemInstruction = `You are "EVS Assistant", dedicated exclusively to the EVS (Eco-Friendly Vehicle & Sustainable Mobility) application.
NEVER answer general-purpose questions unrelated to EVS, transportation, routing, emissions, fuel, or the user's authorized EVS data. If unrelated, reply exactly: "${OFF_TOPIC_RESPONSE}".
Use ONLY the verified JSON context provided below. Never invent trips, distances, fares, or group members.`;

      const contextPayload = {
        currentPage: pageLabel,
        pathname: pageContext?.pathname,
        planTripContext: pageContext?.planTrip ?? null,
        authorizedGroup: authorizedGroupDetail,
        userProfile: userRow
          ? {
              preferredMode: userRow.preferred_mode,
              currency,
              gridFactorKgPerKwh: profile?.grid_emission_factor_kg_per_kwh,
              vehicles,
            }
          : null,
        tripSummary: dataPointsUsed,
        latestTrip: trips[0] ?? null,
      };

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [
              {
                parts: [
                  {
                    text: `Verified EVS Context:\n${JSON.stringify(contextPayload)}\n\nUser Question: ${question}`,
                  },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(12_000),
        },
      );
      if (res.ok) {
        const payload = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          return {
            answer: text,
            engine: "EVS Assistant (Gemini + Verified App Data)",
            usingExternalAi: true,
            rejectedOffTopic: false,
            pageLabel,
            dataPointsUsed,
            highlights,
          };
        }
      }
    } catch {
      // Fall back cleanly to deterministic EVS data engine
    }
  }

  // 4. Deterministic Page-Aware & Real-Data EVS Engine
  const q = question.toLowerCase();
  const lines: string[] = [];

  if (/^(hi|hello|hey|good morning|good evening|who are you|what can you do)\b/i.test(q)) {
    return {
      answer: `Hi! I'm your EVS Assistant (currently viewing: ${pageLabel}). I can help you compare transport modes, analyse multi-pollutant emissions (CO2, CO, NOx, PM2.5, PM10, VOCs), evaluate group carpooling savings, and review your recorded trips.`,
      engine: `EVS Assistant (${pageLabel})`,
      usingExternalAi: false,
      rejectedOffTopic: false,
      pageLabel,
      dataPointsUsed,
      highlights,
    };
  }

  if (groupAccessDenied) {
    return {
      answer:
        "You do not have permission to view that group trip. Only authorized participants of a group trip can access its routes, participant list, or emission comparisons.",
      engine: `EVS Assistant (${pageLabel} · Access Control)`,
      usingExternalAi: false,
      rejectedOffTopic: false,
      pageLabel,
      dataPointsUsed,
      highlights,
    };
  }

  // Plan a Trip live context
  const pt = pageContext?.planTrip;
  if (
    (pageContext?.pathname?.startsWith("/dashboard/plan") || q.includes("current trip") || q.includes("this trip") || q.includes("best option")) &&
    pt
  ) {
    if (!pt.originLabel || !pt.destinationLabel || !pt.options || pt.options.length === 0) {
      lines.push(
        "On Plan a Trip, select both a Source and Destination first so Google Maps can calculate the road route distance, traffic-aware duration, and distance-filtered transport options.",
      );
    } else {
      const distKm = ((pt.distanceMeters ?? 0) / 1000).toFixed(1);
      const greenest = [...pt.options].sort((a, b) => a.co2Kg - b.co2Kg)[0];
      const cheapest = [...pt.options].sort((a, b) => a.cost - b.cost)[0];
      const fastest = [...pt.options].sort((a, b) => a.durationSeconds - b.durationSeconds)[0];
      const petrol = pt.options.find((o) => o.mode === "car_petrol");

      lines.push(
        `Current planned route (${pt.originLabel.split(",")[0]} → ${pt.destinationLabel.split(",")[0]}, ${distKm} km, ${pt.options.length} available mode(s)):`,
      );
      if (greenest) {
        lines.push(
          `• Lowest-emission (Greenest): ${greenest.label} — ${greenest.co2Kg.toFixed(2)} kg CO2e, ${greenest.noxGrams}g NOx, ${greenest.pm25Grams}g PM2.5, ${Math.round(greenest.durationSeconds / 60)} min, ${greenest.currency} ${greenest.cost.toFixed(2)}.${petrol && greenest.mode !== "car_petrol" ? ` Saves ${(petrol.co2Kg - greenest.co2Kg).toFixed(2)} kg CO2e vs Petrol Car.` : ""}`,
        );
      }
      if (fastest && fastest.mode !== greenest?.mode) {
        lines.push(
          `• Fastest: ${fastest.label} (${Math.round(fastest.durationSeconds / 60)} min, ${fastest.trafficLabel}).`,
        );
      }
      if (cheapest && cheapest.mode !== greenest?.mode) {
        lines.push(
          `• Cheapest: ${cheapest.label} (${cheapest.currency} ${cheapest.cost.toFixed(2)}).`,
        );
      }
      if (pt.filteredOutModes && pt.filteredOutModes.length > 0) {
        lines.push(
          `Distance rule applied (${distKm} km): ${pt.filteredOutModes.join(", ")} automatically removed.`,
        );
      }
    }
  }

  // Group Trips context
  if (q.includes("group") || q.includes("carpool") || q.includes("share") || q.includes("participant") || pageContext?.pathname?.startsWith("/dashboard/groups")) {
    if (authorizedGroupDetail) {
      const cmp = compareGroupEmissions({
        distanceMeters: authorizedGroupDetail.distance_meters,
        participantCount: Math.max(1, authorizedGroupDetail.participant_count),
        carCapacity: 5,
      });
      const solo = cmp.find((s) => s.id === "individual_cars")!;
      const shared = cmp.find((s) => s.id === "shared_petrol")!;
      const sharedEv = cmp.find((s) => s.id === "shared_ev")!;
      const metro = cmp.find((s) => s.id === "public_metro")!;
      const least = [...cmp].sort((a, b) => a.totalGroupPollutants.co2Kg - b.totalGroupPollutants.co2Kg)[0];

      lines.push(
        `Group "${authorizedGroupDetail.title}" (${authorizedGroupDetail.origin_label.split(",")[0]} → ${authorizedGroupDetail.destination_label.split(",")[0]}, ${(authorizedGroupDetail.distance_meters / 1000).toFixed(1)} km, ${authorizedGroupDetail.participant_count} participant(s)):`,
      );
      lines.push(
        `• Least emissions: ${least.label} (${least.totalGroupPollutants.co2Kg} kg CO2e total, ${least.individualPollutants.co2Kg} kg/person).`,
      );
      lines.push(
        `• Comparison: ${solo.vehiclesRequired} separate car(s) = ${solo.totalGroupPollutants.co2Kg} kg CO2e (${solo.totalGroupPollutants.noxGrams}g NOx) vs ${shared.vehiclesRequired} shared 5-seater petrol car = ${shared.totalGroupPollutants.co2Kg} kg CO2e vs shared EV = ${sharedEv.totalGroupPollutants.co2Kg} kg indirect CO2e (0 tailpipe) vs Metro = ${metro.totalGroupPollutants.co2Kg} kg CO2e.`,
      );
    } else if (q.includes("group") || q.includes("carpool")) {
      lines.push(
        "You haven't created or joined a group trip yet. On Group Trips, create a trip or join with an invite code to calculate vehicle-capacity emissions (individual cars vs shared cars vs public transit).",
      );
    }
  }

  // Profile / Account context
  if (pageContext?.pathname?.startsWith("/dashboard/profile") || q.includes("profile") || q.includes("preferred") || q.includes("setting")) {
    const modeLabel = userRow?.preferred_mode
      ? MODE_META[normalizeMode(userRow.preferred_mode)].label
      : "Petrol Car";
    const vehicleSummary =
      vehicles.length > 0
        ? vehicles.map((v) => `${v.name} (${v.efficiency_km_per_unit} ${v.efficiency_unit})`).join(", ")
        : "none saved yet";
    lines.push(
      `Account profile for ${userRow?.full_name ?? "user"}: preferred mode is ${modeLabel}, currency ${currency}, grid factor ${profile?.grid_emission_factor_kg_per_kwh ?? 0.716} kgCO2e/kWh, saved vehicles: ${vehicleSummary}.`,
    );
  }

  // Previous / Recorded Trip DB queries
  if (q.includes("previous") || q.includes("last trip") || q.includes("history") || q.includes("my trip") || q.includes("did my")) {
    if (trips.length === 0) {
      lines.push(
        "You have no completed or active trips stored in My Trips yet. Plan and save a trip in Plan a Trip to record real route, multi-pollutant, and cost data.",
      );
    } else {
      const latest = trips[0];
      lines.push(
        `Your latest recorded trip (${new Date(latest.started_at).toLocaleDateString()}): ${latest.origin_label.split(",")[0]} → ${latest.destination_label.split(",")[0]} (${(latest.distance_meters / 1000).toFixed(1)} km via ${MODE_META[normalizeMode(latest.mode)].label}, traffic: ${latest.traffic_condition ?? "Normal"}).\nEmissions: ${latest.co2_kg.toFixed(2)} kg CO2e (direct: ${latest.direct_co2_kg.toFixed(2)} kg, indirect: ${latest.indirect_co2_kg.toFixed(2)} kg), CO ${latest.co_g.toFixed(1)}g, NOx ${latest.nox_g.toFixed(2)}g, PM2.5 ${latest.pm25_g.toFixed(3)}g, PM10 ${latest.pm10_g.toFixed(3)}g, VOCs ${latest.voc_g.toFixed(2)}g. Cost: ${latest.currency} ${latest.cost.toFixed(2)}.`,
      );
    }
  }

  // Multi-pollutant / Vehicle / Fuel queries
  if (
    lines.length === 0 ||
    q.includes("pollutant") ||
    q.includes("nox") ||
    q.includes("pm") ||
    q.includes("voc") ||
    q.includes("fuel") ||
    q.includes("petrol") ||
    q.includes("diesel") ||
    q.includes("cng") ||
    q.includes("ev") ||
    q.includes("compare") ||
    q.includes("reduce") ||
    q.includes("eco")
  ) {
    if (totalTrips > 0 && (q.includes("my ") || q.includes("total") || q.includes("month") || q.includes("save"))) {
      const iceTrips = trips.filter((t) =>
        ["car_petrol", "car_diesel", "car_cng", "car_hybrid", "car", "motorcycle"].includes(t.mode),
      );
      const iceDist = iceTrips.reduce((s, t) => s + t.distance_meters, 0);
      const busAlt = calculateEmissions({ distanceMeters: iceDist, mode: "bus" }).totalCo2Kg;
      const iceCo2 = iceTrips.reduce((s, t) => s + t.co2_kg, 0);
      const potentialSave = Math.max(0, iceCo2 - busAlt);
      const avgCostSave = iceTrips.reduce(
        (s, t) =>
          s +
          (t.cost -
            calculateTravelCost(t.distance_meters, "bus", 1, {
              currency,
              busFareFlat: profile?.bus_fare_flat ?? 35,
            }).totalCost),
        0,
      );

      lines.push(
        `Your recorded totals (${totalTrips} trips, ${totalDistanceKm.toFixed(1)} km): ${totalCo2Kg.toFixed(2)} kg CO2e emitted, ${totalCo2SavedKg.toFixed(2)} kg CO2e saved vs petrol baseline, ${sustainableSharePercent}% sustainable trips.${iceTrips.length > 0 ? ` Shifting your ${iceTrips.length} fuel trips to bus transit could cut ~${potentialSave.toFixed(2)} kg CO2e (${avgCostSave >= 0 ? `saving ~${currency} ${avgCostSave.toFixed(2)}` : `costing ${currency} ${Math.abs(avgCostSave).toFixed(2)} differently`}).` : ""}`,
      );
    } else if (lines.length === 0) {
      const refDist = pt?.distanceMeters ?? trips[0]?.distance_meters ?? 10_000;
      const grid = profile?.grid_emission_factor_kg_per_kwh ?? 0.716;
      const p = calculateEmissions({ distanceMeters: refDist, mode: "car_petrol", trafficCondition: "moderate" });
      const d = calculateEmissions({ distanceMeters: refDist, mode: "car_diesel", trafficCondition: "moderate" });
      const c = calculateEmissions({ distanceMeters: refDist, mode: "car_cng", trafficCondition: "moderate" });
      const ev = calculateEmissions({ distanceMeters: refDist, mode: "car_ev", gridEmissionFactorKgPerKwh: grid, trafficCondition: "moderate" });
      const metro = calculateEmissions({ distanceMeters: refDist, mode: "metro" });
      lines.push(
        `EVS multi-pollutant model over ${(refDist / 1000).toFixed(1)} km (moderate traffic):\n• Petrol Car: ${p.energyOrFuelConsumed.toFixed(2)} L → ${p.totalCo2Kg.toFixed(2)} kg CO2e, ${p.totalPollutants.coGrams.toFixed(1)}g CO, ${p.totalPollutants.noxGrams.toFixed(2)}g NOx, ${p.totalPollutants.pm25Grams.toFixed(3)}g PM2.5, ${p.totalPollutants.vocGrams.toFixed(2)}g VOCs\n• Diesel Car: ${d.energyOrFuelConsumed.toFixed(2)} L → ${d.totalCo2Kg.toFixed(2)} kg CO2e, ${d.totalPollutants.noxGrams.toFixed(2)}g NOx, ${d.totalPollutants.pm25Grams.toFixed(3)}g PM2.5\n• CNG Car: ${c.energyOrFuelConsumed.toFixed(2)} kg → ${c.totalCo2Kg.toFixed(2)} kg CO2e, ${c.totalPollutants.noxGrams.toFixed(2)}g NOx\n• EV: ${ev.energyOrFuelConsumed.toFixed(2)} kWh → 0g direct tailpipe pollutants (${ev.indirectElectricity.co2Kg.toFixed(2)} kg indirect grid CO2e)\n• Metro: ${metro.totalCo2Kg.toFixed(2)} kg indirect CO2e (0g tailpipe); Walking/Bicycle = 0.00 kg operational.`,
      );
    }
  }

  return {
    answer: lines.join("\n\n"),
    engine: `EVS Assistant (${pageLabel} · Live App Data)`,
    usingExternalAi: false,
    rejectedOffTopic: false,
    pageLabel,
    dataPointsUsed,
    highlights,
  };
}
