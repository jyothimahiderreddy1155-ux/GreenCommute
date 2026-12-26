import { config } from "@/lib/config";
import type { Coordinate } from "@/lib/domain/journey";

export class TrafficProviderNotConfiguredError extends Error {}

type AnalysisInput = {
  origin: Coordinate;
  destination: Coordinate;
  via: Coordinate[];
  departureAt: Date;
  timeZone: string;
};

type DatePart = { type: string; value: string };
function parts(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(date).reduce<Record<string, string>>((result, part: DatePart) => ({ ...result, [part.type]: part.value }), {});
}
function isoDate(date: Date) { return date.toISOString().slice(0, 10); }
function pastDate(daysAgo: number) { const value = new Date(); value.setUTCDate(value.getUTCDate() - daysAgo); return isoDate(value); }

/** Builds an actual TomTom Traffic Stats request; no calculated traffic values are created locally. */
export function buildRouteAnalysisRequest(input: AnalysisInput) {
  const local = parts(input.departureAt, input.timeZone);
  const startMinutes = Number(local.hour) * 60 + Number(local.minute);
  const endMinutes = (startMinutes + 60) % (24 * 60);
  const time = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  const weekday = local.weekday.toUpperCase();
  const allDays = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  return {
    jobName: `GreenCommute planned departure ${input.departureAt.toISOString()}`,
    distanceUnit: "KILOMETERS",
    acceptMode: "AUTO",
    routes: [{ name: "Selected road route", start: input.origin, end: input.destination, via: input.via, fullTraversal: false, zoneId: input.timeZone, probeSource: "PASSENGER" }],
    dateRanges: [{ name: "Previous eight weeks, matching weekday", from: pastDate(57), to: pastDate(1), excludedDaysOfWeek: allDays.filter((day) => day !== weekday) }],
    timeSets: [{ name: `Typical ${weekday} departure window`, timeGroups: [{ days: [weekday], times: [`${time(startMinutes)}-${time(endMinutes)}`] }] }],
  };
}

function requireKey() {
  if (!config.tomtomMovePortalKey) throw new TrafficProviderNotConfiguredError("Historical traffic is not configured. Add TOMTOM_MOVE_PORTAL_KEY to .env after obtaining licensed Traffic Stats access.");
  return config.tomtomMovePortalKey;
}

export async function createHistoricalRouteAnalysis(input: AnalysisInput) {
  const key = requireKey();
  const response = await fetch(`https://api.tomtom.com/traffic/trafficstats/routeanalysis/1?key=${encodeURIComponent(key)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildRouteAnalysisRequest(input)), signal: AbortSignal.timeout(15_000), cache: "no-store",
  });
  if (!response.ok) throw new Error(`TomTom Traffic Stats returned ${response.status}.`);
  const result = await response.json() as { jobId?: string; jobState?: string; messages?: string[] };
  if (!result.jobId) throw new Error("TomTom Traffic Stats did not return a job ID.");
  return { jobId: result.jobId, state: result.jobState ?? "NEW", messages: result.messages ?? [], provider: "TomTom Traffic Stats", retrievedAt: new Date().toISOString() };
}

export async function historicalRouteAnalysisStatus(jobId: string) {
  const key = requireKey();
  const response = await fetch(`https://api.tomtom.com/traffic/trafficstats/status/1/${encodeURIComponent(jobId)}?key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!response.ok) throw new Error(`TomTom Traffic Stats returned ${response.status}.`);
  const result = await response.json() as { jobId?: string; jobState?: string; responseStatus?: string; urls?: string[]; messages?: string[] };
  return { jobId: result.jobId ?? jobId, state: result.jobState ?? "UNKNOWN", responseStatus: result.responseStatus, resultUrls: result.urls ?? [], messages: result.messages ?? [], provider: "TomTom Traffic Stats", retrievedAt: new Date().toISOString() };
}
