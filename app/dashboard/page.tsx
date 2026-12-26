"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Car,
  Clock,
  Compass,
  Leaf,
  Navigation,
  TrendingDown,
  Users,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type DashboardData = {
  overview: {
    totalTrips: number;
    totalDistanceKm: number;
    totalTravelMinutes: number;
    totalCost: number;
    currency: string;
    upcomingScheduledCount: number;
    unreadNotifications: number;
    sustainableShare: number;
  };
  carbon: {
    totalCo2Kg: number;
    totalCo2SavedKg: number;
    avgCo2PerTripKg: number;
    monthlyCo2Kg: number;
  };
  pollutants: {
    co2Kg: number;
    directCo2Kg: number;
    indirectCo2Kg: number;
    coGrams: number;
    noxGrams: number;
    pm25Grams: number;
    pm10Grams: number;
    vocGrams: number;
  };
  latestTrip: {
    id: string;
    originLabel: string;
    destinationLabel: string;
    modeLabel: string;
    distanceKm: number;
    durationMinutes: number;
    trafficCondition: string;
    co2Kg: number;
    provider: string;
  } | null;
  recommendedTransport: string;
  groupSummary: {
    count: number;
    groups: Array<{
      id: string;
      title: string;
      origin_label: string;
      destination_label: string;
      distance_meters: number;
      traffic_level: string;
      invite_code: string;
      participant_count: number;
    }>;
  };
  transportStats: {
    mostFrequentMode: string | null;
    publicTransportPercent: number;
    evUsagePercent: number;
    activeMobilityKm: number;
    modeBreakdown: Array<{
      mode: string;
      label: string;
      trips: number;
      percentage: number;
      distanceKm: number;
      co2Kg: number;
      cost: number;
      sustainable: boolean;
    }>;
  };
  charts: {
    monthlyTrends: Array<{ month: string; co2Kg: number; savedKg: number; cost: number; trips: number }>;
    dailyTrends: Array<{ day: string; co2Kg: number; distanceKm: number }>;
  };
};

const PIE_COLORS = ["#059669", "#0284c7", "#0d9488", "#d97706", "#16a34a", "#64748b", "#ef4444"];

export default function DashboardOverviewPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/dashboard")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "Failed to load dashboard.");
        return d as DashboardData;
      })
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load dashboard."))
      .finally(() => setLoading(false));
  }, []);

  const overview = data?.overview;
  const carbon = data?.carbon;
  const pollutants = data?.pollutants;
  const latestTrip = data?.latestTrip ?? null;
  const recommendedTransport = data?.recommendedTransport ?? "";
  const groupSummary = data?.groupSummary;
  const transportStats = data?.transportStats;
  const charts = data?.charts;
  const hasTrips = (overview?.totalTrips ?? 0) > 0;

  return (
    <div className="space-y-6">
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/80 dark:bg-[#111c19]" />
          ))}
        </div>
      ) : error || !data || !overview || !carbon || !pollutants || !groupSummary || !transportStats || !charts ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {error ?? "Unable to load dashboard telemetry."}
        </div>
      ) : (
        <>
          {!hasTrips && (
            <div className="rounded-2xl border border-emerald-700/20 bg-emerald-900 p-6 text-white shadow-sm">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                    Real-Data Workspace Ready
                  </p>
                  <h2 className="mt-1 text-xl font-bold">No trips recorded yet</h2>
                  <p className="mt-1 text-sm text-emerald-100/85">
                    Plan a traffic-aware route or record a live GPS journey to populate multi-pollutant
                    emissions, costs, and AI insights.
                  </p>
                </div>
                <div className="flex shrink-0 gap-2.5">
                  <Link
                    href="/dashboard/plan"
                    className="rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-emerald-950 hover:bg-emerald-50"
                  >
                    Plan a Trip
                  </Link>
                  <Link
                    href="/dashboard/groups"
                    className="rounded-xl border border-emerald-400/40 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    Group Trips
                  </Link>
                </div>
              </div>
            </div>
          )}

      {/* A. Travel & Carbon Overview */}
      <section>
        <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-emerald-300/70">
          Travel &amp; Carbon Overview
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={Compass}
            label="Total Trips"
            value={String(overview.totalTrips)}
            sub={`${overview.upcomingScheduledCount} scheduled · ${overview.sustainableShare}% sustainable`}
          />
          <StatCard
            icon={Navigation}
            label="Total Distance"
            value={`${overview.totalDistanceKm.toFixed(1)} km`}
            sub={`Active walk/bike: ${transportStats.activeMobilityKm} km`}
          />
          <StatCard
            icon={Leaf}
            label="Total CO₂e Emitted"
            value={`${carbon.totalCo2Kg.toFixed(2)} kg`}
            sub={`Direct: ${pollutants.directCo2Kg} kg · Indirect: ${pollutants.indirectCo2Kg} kg`}
          />
          <StatCard
            icon={TrendingDown}
            label="CO₂e Saved vs Petrol"
            value={`${carbon.totalCo2SavedKg.toFixed(2)} kg`}
            sub={`Expenses: ${overview.currency} ${overview.totalCost.toFixed(2)}`}
            accent="emerald"
          />
        </div>
      </section>

      {/* Multi-Pollutant Breakdown */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <h2 className="text-sm font-bold">Multi-Pollutant Emission Breakdown</h2>
        <p className="text-xs text-slate-500 dark:text-emerald-200/60">
          Aggregated across your recorded trips using vehicle- and traffic-specific emission factors.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <PollutantBox label="CO₂e" value={`${pollutants.co2Kg.toFixed(2)} kg`} />
          <PollutantBox label="CO (Carbon Monoxide)" value={`${pollutants.coGrams.toFixed(1)} g`} />
          <PollutantBox label="NOx (Nitrogen Oxides)" value={`${pollutants.noxGrams.toFixed(2)} g`} />
          <PollutantBox label="PM2.5" value={`${pollutants.pm25Grams.toFixed(3)} g`} />
          <PollutantBox label="PM10" value={`${pollutants.pm10Grams.toFixed(3)} g`} />
          <PollutantBox label="VOCs" value={`${pollutants.vocGrams.toFixed(2)} g`} />
        </div>
      </section>

      {/* Current Trip, Recommendation & Group Summary */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
            <Clock className="h-4 w-4" />
            Current / Latest Trip
          </div>
          {latestTrip ? (
            <div className="mt-2.5 text-xs space-y-1">
              <p className="font-bold text-sm">
                {latestTrip.originLabel.split(",")[0]} → {latestTrip.destinationLabel.split(",")[0]}
              </p>
              <p className="text-slate-600 dark:text-emerald-100/75">
                {latestTrip.modeLabel} · {latestTrip.distanceKm} km · {latestTrip.durationMinutes} min
              </p>
              <p className="text-slate-500">
                Traffic: {latestTrip.trafficCondition} · CO₂e: {latestTrip.co2Kg} kg
              </p>
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-slate-500">No active or completed trips yet.</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
            <Car className="h-4 w-4" />
            Recommended Transportation
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-slate-700 dark:text-emerald-100/80">
            {recommendedTransport}
          </p>
          <Link
            href="/dashboard/plan"
            className="mt-3 inline-block text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            Compare routes in Plan a Trip →
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
              <Users className="h-4 w-4" />
              Group Trips ({groupSummary.count})
            </div>
            <Link href="/dashboard/groups" className="text-xs font-semibold text-emerald-700 hover:underline">
              Manage
            </Link>
          </div>
          {groupSummary.groups.length === 0 ? (
            <p className="mt-2.5 text-xs text-slate-500">
              Create or join a carpool/transit group to compare shared vs solo emissions.
            </p>
          ) : (
            <ul className="mt-2.5 space-y-1.5 text-xs">
              {groupSummary.groups.map((g) => (
                <li key={g.id} className="flex items-center justify-between">
                  <span className="truncate font-semibold">{g.title}</span>
                  <span className="shrink-0 text-slate-500">{g.participant_count} member(s)</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Interactive Charts */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <h3 className="text-sm font-bold">Daily Emissions &amp; Distance Trend</h3>
          <div className="mt-4 h-64">
            {charts.dailyTrends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={charts.dailyTrends}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="co2Kg" name="CO2e (kg)" stroke="#059669" strokeWidth={2.5} />
                  <Line type="monotone" dataKey="distanceKm" name="Distance (km)" stroke="#0284c7" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChartState />
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <h3 className="text-sm font-bold">Trips by Transportation Mode</h3>
          <div className="mt-4 h-64">
            {transportStats.modeBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={transportStats.modeBreakdown}
                    dataKey="trips"
                    nameKey="label"
                    innerRadius={55}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {transportStats.modeBreakdown.map((entry, idx) => (
                      <Cell key={entry.mode} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChartState />
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-2 dark:border-emerald-900/60 dark:bg-[#111c19]">
          <h3 className="text-sm font-bold">Monthly Emissions vs CO₂e Saved</h3>
          <div className="mt-4 h-64">
            {charts.monthlyTrends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.monthlyTrends}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="co2Kg" name="CO2e Emitted (kg)" fill="#0f766e" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="savedKg" name="CO2e Saved (kg)" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChartState />
            )}
          </div>
        </div>
      </section>
        </>
      )}
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
  accent?: "emerald";
}) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500 dark:text-emerald-200/70">
          {label}
        </span>
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            accent === "emerald"
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300"
              : "bg-slate-100 text-slate-700 dark:bg-emerald-950 dark:text-emerald-200"
          }`}
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-emerald-200/60">{sub}</p>
    </div>
  );
}

function PollutantBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0b1412]">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-bold">{value}</p>
    </div>
  );
}

function EmptyChartState() {
  return (
    <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500 dark:border-emerald-900/60 dark:text-emerald-200/60">
      Complete at least one trip to render real user chart series.
    </div>
  );
}
