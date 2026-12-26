import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarClock,
  Compass,
  Leaf,
  MapPin,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { integrationStatus } from "@/lib/config";
import { getGtfsTelemetry } from "@/lib/gtfs/sync";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const user = await getCurrentUser();
  const status = integrationStatus();
  const gtfsFeeds = getGtfsTelemetry();
  const activeFeeds = gtfsFeeds.filter((f) => f.status === "active");
  const transitTelemetry =
    activeFeeds.length > 0
      ? {
          configured: true,
          provider: activeFeeds.map((f) => `${f.provider_id.toUpperCase()} (${f.routes_count} routes)`).join(" + "),
        }
      : {
          configured: false,
          provider: gtfsFeeds.some((f) => f.status === "error") ? "Sync Error" : null,
        };

  const pillars = [
    {
      icon: Compass,
      title: "TomTom Live Maps & Multi-Modal Routing",
      desc: "Traffic-aware car routes with alternatives, motorcycle, bicycle, pedestrian, and bus routing — backed by real TomTom & OSRM responses.",
    },
    {
      icon: Leaf,
      title: "Scientific Carbon Accounting",
      desc: "Fuel-based (kgCO2e/L), grid-intensity EV (kgCO2e/kWh), and passenger-km transit models with transparent sources and assumptions.",
    },
    {
      icon: Wallet,
      title: "True Travel Cost Comparison",
      desc: "Compare 11 modes across distance, travel time, CO2e, and out-of-pocket fuel, electricity, or transit fare cost side by side.",
    },
    {
      icon: Activity,
      title: "Real-Time Traffic & Collected Trends",
      desc: "Live TomTom traffic flow, congestion ratios, incident markers, and daily analytics built strictly from collected observations.",
    },
    {
      icon: CalendarClock,
      title: "Recurring Trip Scheduling",
      desc: "Schedule one-time, daily, weekly, or custom commutes with calendar views, return legs, and projected weekly/monthly CO2e.",
    },
    {
      icon: Sparkles,
      title: "AI & Rule-Based Travel Insights",
      desc: "Ask questions about your actual trip history, highest-emission corridors, and realistic savings — zero fabricated statistics.",
    },
  ];

  return (
    <div className="min-h-screen bg-[#f4f7f5] text-[#0f1f1a] dark:bg-[#09110f] dark:text-emerald-50">
      <header className="border-b border-emerald-950/10 bg-white/80 backdrop-blur dark:border-emerald-500/15 dark:bg-[#0d1815]/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-800 text-white shadow-sm">
              <Leaf className="h-5 w-5" />
            </span>
            <div>
              <span className="text-lg font-bold tracking-tight">GreenCommute</span>
              <span className="ml-2 hidden rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 sm:inline-block dark:bg-emerald-900/60 dark:text-emerald-200">
                Mobility & Carbon Platform
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-3">
            {user ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800"
              >
                Open Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-emerald-50 dark:text-emerald-100 dark:hover:bg-emerald-950"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800"
                >
                  Create Account
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-700/20 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/70 dark:text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                100% Real Provider Data — Zero Simulated Routes or Fares
              </div>
              <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl dark:text-white">
                Plan every journey for time, cost, and real carbon impact.
              </h1>
              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-slate-600 dark:text-emerald-100/80">
                GreenCommute unifies live TomTom routing and traffic intelligence with scientifically
                documented CO₂e models, multi-modal cost comparisons across 11 transport options,
                and private trip analytics.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href={user ? "/dashboard/plan" : "/register"}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-3.5 text-sm font-bold text-white shadow-md hover:bg-emerald-900"
                >
                  {user ? "Launch Route Planner" : "Start Free Account"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href={user ? "/dashboard" : "/login"}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-emerald-700/50 dark:bg-[#111c19] dark:text-emerald-100"
                >
                  {user ? "View Sustainability Overview" : "Sign In to Workspace"}
                </Link>
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/20 dark:bg-[#111c19]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-emerald-900/50">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Live Integration Telemetry
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold">Configured Data Providers</h2>
                </div>
                <BarChart3 className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              </div>

              <ul className="mt-4 space-y-3 text-sm">
                {[
                  { label: "Maps & Routing", item: status.routing },
                  { label: "Geocoding & Places", item: status.places },
                  { label: "Live Traffic Flow", item: status.liveTraffic },
                  { label: "Database Persistence", item: status.persistence },
                  { label: "GTFS Transit (BMTC + BMRCL)", item: transitTelemetry },
                ].map(({ label, item }) => (
                  <li
                    key={label}
                    className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-[#0b1412]"
                  >
                    <div>
                      <p className="font-semibold">{label}</p>
                      <p className="text-xs text-slate-500 dark:text-emerald-200/60">
                        {item.provider ?? "Requires configuration"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        item.configured
                          ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200"
                          : "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200"
                      }`}
                    >
                      {item.configured ? "Active" : "Unconfigured"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="border-t border-emerald-950/10 bg-white py-14 dark:border-emerald-500/15 dark:bg-[#0d1815]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                Platform Capabilities
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight">
                Built for transparent, accountable mobility decisions.
              </h2>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {pillars.map((p) => {
                const Icon = p.icon;
                return (
                  <div
                    key={p.title}
                    className="rounded-2xl border border-slate-200/80 bg-[#f9fbfa] p-6 dark:border-emerald-900/60 dark:bg-[#111c19]"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-800 text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-bold">{p.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-emerald-100/70">
                      {p.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-emerald-950/10 py-8 text-xs text-slate-500 dark:border-emerald-500/15 dark:text-emerald-200/60">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-3 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 text-emerald-700" />
            <span>
              GreenCommute · TomTom & OpenStreetMap attribution applies. Missing feeds are always disclosed honestly.
            </span>
          </div>
          <div className="flex gap-4">
            <Link href="/login" className="hover:underline">
              Sign In
            </Link>
            <Link href="/register" className="hover:underline">
              Register
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
