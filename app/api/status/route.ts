import { NextResponse } from "next/server";
import { integrationStatus } from "@/lib/config";
import { getGtfsTelemetry } from "@/lib/gtfs/sync";

export const dynamic = "force-dynamic";

export function GET() {
  const gtfsFeeds = getGtfsTelemetry();
  const base = integrationStatus();

  const activeFeeds = gtfsFeeds.filter((f) => f.status === "active");
  const updatingFeeds = gtfsFeeds.filter((f) => f.status === "updating");
  const errorFeeds = gtfsFeeds.filter((f) => f.status === "error" || f.status === "expired");

  const transitStatus =
    activeFeeds.length > 0
      ? {
          configured: true,
          status: "Active" as const,
          provider: activeFeeds.map((f) => f.agency_name || f.provider_name).join(" + "),
          note: activeFeeds
            .map(
              (f) =>
                `${f.provider_id.toUpperCase()}: ${f.routes_count} routes, ${f.stops_count} stops (synced ${f.last_sync_at ? new Date(f.last_sync_at).toLocaleString() : "—"})`,
            )
            .join(" | "),
        }
      : updatingFeeds.length > 0
        ? {
            configured: false,
            status: "Updating" as const,
            provider: updatingFeeds.map((f) => f.provider_name).join(" + "),
            note: "GTFS feed synchronization is currently running.",
          }
        : errorFeeds.length > 0
          ? {
              configured: false,
              status: "Error" as const,
              provider: errorFeeds.map((f) => f.provider_name).join(" + "),
              note: errorFeeds.map((f) => `${f.provider_id}: ${f.error_message}`).join("; "),
            }
          : {
              ...base.transit,
              status: "Unconfigured" as const,
            };

  return NextResponse.json({
    integrations: {
      ...base,
      transit: transitStatus,
    },
    gtfsFeeds,
    retrievedAt: new Date().toISOString(),
  });
}
