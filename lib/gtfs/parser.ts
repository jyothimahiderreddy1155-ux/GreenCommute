import { Readable } from "node:stream";
import AdmZip from "adm-zip";
import { parse } from "csv-parse";
import { parse as parseSync } from "csv-parse/sync";

export function parseGtfsTimeToSeconds(hhmmss: string | undefined): number {
  if (!hhmmss) return 0;
  const parts = hhmmss.trim().split(":");
  if (parts.length < 2) return 0;
  const h = Number(parts[0]) || 0;
  const m = Number(parts[1]) || 0;
  const s = Number(parts[2] ?? 0) || 0;
  return h * 3600 + m * 60 + s;
}

export function todayYyyymmddInKolkata(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}${map.month}${map.day}`;
}

export function validateFeedDateRange(params: {
  startDate: string | null;
  endDate: string | null;
  today?: string;
}): { valid: boolean; reason: string | null } {
  const today = params.today ?? todayYyyymmddInKolkata();
  if (params.endDate && params.endDate < today) {
    return {
      valid: false,
      reason: `GTFS schedule expired on ${params.endDate} (today is ${today}).`,
    };
  }
  if (params.startDate && params.startDate > today) {
    return {
      valid: false,
      reason: `GTFS schedule starts in the future (${params.startDate}; today is ${today}).`,
    };
  }
  return { valid: true, reason: null };
}

export type ParsedGtfsStatic = {
  agencies: Array<Record<string, string>>;
  routes: Array<Record<string, string>>;
  stops: Array<Record<string, string>>;
  calendar: Array<Record<string, string>>;
  calendarDates: Array<Record<string, string>>;
  trips: Array<Record<string, string>>;
  fareAttributes: Array<Record<string, string>>;
  fareRules: Array<Record<string, string>>;
  feedStartDate: string | null;
  feedEndDate: string | null;
  feedVersion: string | null;
  streamStopTimes: (onBatch: (rows: Array<Record<string, string>>) => void) => Promise<number>;
};

export function openAndParseGtfsZip(zipPath: string): ParsedGtfsStatic {
  const zip = new AdmZip(zipPath);

  const requiredFiles = ["agency.txt", "routes.txt", "stops.txt", "trips.txt", "stop_times.txt"];
  for (const req of requiredFiles) {
    if (!zip.getEntry(req)) {
      throw new Error(`Invalid GTFS archive: missing required file ${req}.`);
    }
  }

  const readCsv = (name: string): Array<Record<string, string>> => {
    const entry = zip.getEntry(name);
    if (!entry) return [];
    return parseSync(entry.getData().toString("utf8"), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
      relax_quotes: true,
    }) as Array<Record<string, string>>;
  };

  const agencies = readCsv("agency.txt");
  const feedInfo = readCsv("feed_info.txt");
  const calendar = readCsv("calendar.txt");
  const calendarDates = readCsv("calendar_dates.txt");
  const routes = readCsv("routes.txt");
  const stops = readCsv("stops.txt");
  const trips = readCsv("trips.txt");
  const fareAttributes = readCsv("fare_attributes.txt");

  // Only load fare_rules.txt if <= 5 MB (e.g., BMRCL is 120 KB; BMTC zone-pair matrix is 167 MB)
  const fareRulesEntry = zip.getEntry("fare_rules.txt");
  const fareRules =
    fareRulesEntry && fareRulesEntry.header.size <= 5 * 1024 * 1024
      ? readCsv("fare_rules.txt")
      : [];

  let feedStartDate: string | null = feedInfo[0]?.feed_start_date || null;
  let feedEndDate: string | null = feedInfo[0]?.feed_end_date || null;
  const feedVersion: string | null = feedInfo[0]?.feed_version || null;

  if ((!feedStartDate || !feedEndDate) && calendar.length > 0) {
    const starts = calendar.map((c) => c.start_date).filter(Boolean).sort();
    const ends = calendar.map((c) => c.end_date).filter(Boolean).sort();
    feedStartDate = feedStartDate ?? starts[0] ?? null;
    feedEndDate = feedEndDate ?? ends[ends.length - 1] ?? null;
  }

  if ((!feedStartDate || !feedEndDate) && calendarDates.length > 0) {
    const dates = calendarDates.map((c) => c.date).filter(Boolean).sort();
    feedStartDate = feedStartDate ?? dates[0] ?? null;
    feedEndDate = feedEndDate ?? dates[dates.length - 1] ?? null;
  }

  async function streamStopTimes(
    onBatch: (rows: Array<Record<string, string>>) => void,
  ): Promise<number> {
    const entry = zip.getEntry("stop_times.txt");
    if (!entry) return 0;
    const rawBuffer = entry.getData();
    const stream = Readable.from(rawBuffer).pipe(
      parse({
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
        relax_quotes: true,
      }),
    );

    let batch: Array<Record<string, string>> = [];
    let total = 0;

    for await (const record of stream) {
      batch.push(record as Record<string, string>);
      if (batch.length >= 5000) {
        onBatch(batch);
        total += batch.length;
        batch = [];
      }
    }
    if (batch.length > 0) {
      onBatch(batch);
      total += batch.length;
    }
    return total;
  }

  return {
    agencies,
    routes,
    stops,
    calendar,
    calendarDates,
    trips,
    fareAttributes,
    fareRules,
    feedStartDate,
    feedEndDate,
    feedVersion,
    streamStopTimes,
  };
}
