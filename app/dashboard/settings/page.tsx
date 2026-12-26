"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";

type IntegrationMap = Record<
  string,
  { configured: boolean; status?: string; provider: string | null; note: string }
>;

type GtfsFeedRow = {
  provider_id: string;
  provider_name: string;
  agency_name: string | null;
  source_type: string;
  attribution: string;
  status: string;
  last_sync_at: string | null;
  feed_start_date: string | null;
  feed_end_date: string | null;
  routes_count: number;
  stops_count: number;
  rt_vehicles_url: string | null;
  error_message: string | null;
};

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [currency, setCurrency] = useState("INR");
  const [petrolPrice, setPetrolPrice] = useState(102);
  const [dieselPrice, setDieselPrice] = useState(89);
  const [electricityPrice, setElectricityPrice] = useState(8);
  const [busFare, setBusFare] = useState(35);
  const [metroFare, setMetroFare] = useState(45);
  const [trainFare, setTrainFare] = useState(30);
  const [gridFactor, setGridFactor] = useState(0.716);
  const [notifyTrips, setNotifyTrips] = useState(true);
  const [notifyTraffic, setNotifyTraffic] = useState(true);
  const [notifyMonthly, setNotifyMonthly] = useState(true);
  const [notifyAchievements, setNotifyAchievements] = useState(true);
  const [integrations, setIntegrations] = useState<IntegrationMap>({});
  const [gtfsFeeds, setGtfsFeeds] = useState<GtfsFeedRow[]>([]);
  const [syncingGtfs, setSyncingGtfs] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.profile) {
          const p = d.profile;
          setCurrency(p.currency ?? "INR");
          setPetrolPrice(p.petrol_price_per_l ?? 102);
          setDieselPrice(p.diesel_price_per_l ?? 89);
          setElectricityPrice(p.electricity_price_per_kwh ?? 8);
          setBusFare(p.bus_fare_flat ?? 35);
          setMetroFare(p.metro_fare_flat ?? 45);
          setTrainFare(p.train_fare_flat ?? 30);
          setGridFactor(p.grid_emission_factor_kg_per_kwh ?? 0.716);
          setNotifyTrips(Boolean(p.notify_upcoming_trips));
          setNotifyTraffic(Boolean(p.notify_traffic_incidents));
          setNotifyMonthly(Boolean(p.notify_monthly_summary));
          setNotifyAchievements(Boolean(p.notify_achievements));
        }
      });

    fetch("/api/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.integrations) setIntegrations(d.integrations);
        if (d?.gtfsFeeds) setGtfsFeeds(d.gtfsFeeds);
      });
  }, []);

  async function triggerGtfsSync() {
    setSyncingGtfs(true);
    try {
      await fetch("/api/transit/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: "all", force: true }),
      });
      const res = await fetch("/api/status");
      const d = await res.json();
      if (d?.integrations) setIntegrations(d.integrations);
      if (d?.gtfsFeeds) setGtfsFeeds(d.gtfsFeeds);
    } finally {
      setSyncingGtfs(false);
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg(null);
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        theme,
        currency,
        petrolPricePerL: petrolPrice,
        dieselPricePerL: dieselPrice,
        electricityPricePerKwh: electricityPrice,
        busFareFlat: busFare,
        metroFareFlat: metroFare,
        trainFareFlat: trainFare,
        gridEmissionFactorKgPerKwh: gridFactor,
        notifyUpcomingTrips: notifyTrips,
        notifyTrafficIncidents: notifyTraffic,
        notifyMonthlySummary: notifyMonthly,
        notifyAchievements,
      }),
    });
    if (res.ok) setSavedMsg("Settings saved to your user profile.");
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={saveSettings}
        className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">Cost, Grid & Notification Preferences</h2>
            <p className="text-xs text-slate-500">
              Used across Route Planning, Cost Comparisons, and CO₂e Calculations.
            </p>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
          >
            <Save className="h-3.5 w-3.5" />
            Save Settings
          </button>
        </div>

        {savedMsg && <p className="text-xs font-semibold text-emerald-700">{savedMsg}</p>}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">Theme</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as "light" | "dark")}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            >
              <option value="light">Light Theme</option>
              <option value="dark">Dark Theme</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            >
              <option value="INR">INR</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
            </select>
          </div>
          <Field label="Petrol (/L)" value={petrolPrice} onChange={setPetrolPrice} />
          <Field label="Diesel (/L)" value={dieselPrice} onChange={setDieselPrice} />
          <Field label="Electricity (/kWh)" value={electricityPrice} onChange={setElectricityPrice} />
          <Field label="Bus Flat Fare" value={busFare} onChange={setBusFare} />
          <Field label="Metro Flat Fare" value={metroFare} onChange={setMetroFare} />
          <Field label="Train Flat Fare" value={trainFare} onChange={setTrainFare} />
          <Field label="Grid Factor (kgCO₂e/kWh)" value={gridFactor} onChange={setGridFactor} />
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-emerald-950">
          <h3 className="mb-2 text-xs font-bold uppercase text-slate-500">Notification Preferences</h3>
          <div className="grid gap-2 sm:grid-cols-2 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyTrips} onChange={(e) => setNotifyTrips(e.target.checked)} />
              Upcoming scheduled trip reminders
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyTraffic} onChange={(e) => setNotifyTraffic(e.target.checked)} />
              Significant live traffic & road closure alerts
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyMonthly} onChange={(e) => setNotifyMonthly(e.target.checked)} />
              Monthly sustainability summary alerts
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyAchievements} onChange={(e) => setNotifyAchievements(e.target.checked)} />
              Achievement unlock notifications
            </label>
          </div>
        </div>
      </form>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Configured API &amp; Infrastructure Integrations</h3>
          <button
            type="button"
            disabled={syncingGtfs}
            onClick={triggerGtfsSync}
            className="rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {syncingGtfs ? "Syncing GTFS..." : "Sync GTFS Feeds"}
          </button>
        </div>

        {gtfsFeeds.length > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {gtfsFeeds.map((f) => (
              <div
                key={f.provider_id}
                className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs dark:border-emerald-900 dark:bg-[#0b1412]"
              >
                <div className="flex items-center justify-between">
                  <strong>{f.provider_name}</strong>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      f.status === "active"
                        ? "bg-emerald-100 text-emerald-900"
                        : f.status === "updating"
                          ? "bg-sky-100 text-sky-900"
                          : f.status === "error" || f.status === "expired"
                            ? "bg-red-100 text-red-900"
                            : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {f.status}
                  </span>
                </div>
                <p className="mt-1 text-slate-600 dark:text-emerald-200/70">
                  Agency: {f.agency_name ?? "—"} · {f.routes_count} routes · {f.stops_count} stops
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Last sync: {f.last_sync_at ? new Date(f.last_sync_at).toLocaleString() : "Never"} ·{" "}
                  {f.source_type}-maintained · {f.rt_vehicles_url ? "GTFS-RT enabled" : "Static only"}
                </p>
                {f.error_message && <p className="mt-1 text-red-600">{f.error_message}</p>}
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {Object.entries(integrations).map(([key, val]) => (
            <div
              key={key}
              className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs dark:border-emerald-950 dark:bg-[#0b1412]"
            >
              <div className="flex items-center justify-between">
                <strong className="capitalize">{key.replace(/([A-Z])/g, " $1")}</strong>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    val.configured ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {val.status ?? (val.configured ? val.provider : "Unconfigured")}
                </span>
              </div>
              <p className="mt-1 text-slate-500">{val.note}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold">{label}</label>
      <input
        type="number"
        step="any"
        min={0}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
      />
    </div>
  );
}
