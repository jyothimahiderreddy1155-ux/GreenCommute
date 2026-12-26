"use client";

import { useEffect, useState } from "react";
import { Calendar as CalendarIcon, Check, Clock, Edit3, Trash2, XCircle } from "lucide-react";
import { PlaceSearchInput } from "@/components/PlaceSearchInput";
import { MODE_META, TRANSPORT_MODES, type TransportMode } from "@/lib/domain/modes";
import type { Place } from "@/lib/providers/nominatim";

type ScheduledTrip = {
  id: string;
  origin_label: string;
  destination_label: string;
  travel_date: string;
  departure_time: string;
  mode: TransportMode;
  passengers: number;
  return_journey: number;
  return_time: string | null;
  recurrence: "once" | "daily" | "weekly" | "custom";
  custom_days_json: string | null;
  distance_meters: number;
  duration_seconds: number;
  estimated_co2_kg: number;
  estimated_cost: number;
  status: "scheduled" | "completed" | "cancelled";
  notes: string | null;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function addSecondsToTime(hhmm: string, seconds: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return "—";
  const totalMin = (h * 60 + m + Math.round(seconds / 60)) % (24 * 60);
  return `${String(Math.floor(totalMin / 60)).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}`;
}

export default function ScheduleTripsPage() {
  const [trips, setTrips] = useState<ScheduledTrip[]>([]);
  const [origin, setOrigin] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [travelDate, setTravelDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [departureTime, setDepartureTime] = useState("08:30");
  const [mode, setMode] = useState<TransportMode>("car_ev");
  const [passengers, setPassengers] = useState(1);
  const [returnJourney, setReturnJourney] = useState(false);
  const [returnTime, setReturnTime] = useState("18:00");
  const [recurrence, setRecurrence] = useState<"once" | "daily" | "weekly" | "custom">("once");
  const [customDays, setCustomDays] = useState<string[]>(["Mon", "Wed", "Fri"]);
  const [notes, setNotes] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "scheduled" | "completed" | "cancelled">("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function loadTrips() {
    const res = await fetch("/api/schedule");
    const json = await res.json();
    if (res.ok) setTrips(json.scheduledTrips ?? []);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/schedule")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json) setTrips(json.scheduledTrips ?? []);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (editingId) {
      setSubmitting(true);
      try {
        const res = await fetch(`/api/schedule/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            travelDate,
            departureTime,
            mode,
            passengers,
            returnJourney,
            returnTime: returnJourney ? returnTime : null,
            recurrence,
            customDays,
            notes,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Update failed.");
        setEditingId(null);
        setInfo("Scheduled trip updated.");
        await loadTrips();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Update failed.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!origin || !destination) {
      setError("Select origin and destination places from real search results.");
      return;
    }

    setSubmitting(true);
    try {
      const travelMode =
        mode === "bicycle" || mode === "e_scooter"
          ? "bicycle"
          : mode === "walking"
            ? "pedestrian"
            : mode === "motorcycle"
              ? "motorcycle"
              : mode === "bus"
                ? "bus"
                : "car";
      const routeRes = await fetch("/api/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin, destination, travelMode }),
      });
      const routeJson = await routeRes.json();
      if (!routeRes.ok) throw new Error(routeJson.error ?? "Could not calculate route for schedule.");

      const res = await fetch("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originLabel: origin.label,
          originLat: origin.latitude,
          originLon: origin.longitude,
          destinationLabel: destination.label,
          destinationLat: destination.latitude,
          destinationLon: destination.longitude,
          travelDate,
          departureTime,
          mode,
          passengers,
          returnJourney,
          returnTime: returnJourney ? returnTime : "",
          recurrence,
          customDays,
          distanceMeters: routeJson.route.distanceMeters,
          durationSeconds: routeJson.route.durationSeconds,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to schedule trip.");
      setInfo("Trip scheduled with real route distance, CO₂e estimate, and in-app reminder.");
      setNotes("");
      await loadTrips();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scheduling failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function updateStatus(id: string, status: "completed" | "cancelled") {
    await fetch(`/api/schedule/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await loadTrips();
  }

  async function deleteSchedule(id: string) {
    await fetch(`/api/schedule/${id}`, { method: "DELETE" });
    await loadTrips();
  }

  function startEdit(t: ScheduledTrip) {
    setEditingId(t.id);
    setTravelDate(t.travel_date);
    setDepartureTime(t.departure_time);
    setMode(t.mode);
    setPassengers(t.passengers);
    setReturnJourney(Boolean(t.return_journey));
    setReturnTime(t.return_time ?? "18:00");
    setRecurrence(t.recurrence);
    try {
      setCustomDays(t.custom_days_json ? JSON.parse(t.custom_days_json) : []);
    } catch {
      setCustomDays([]);
    }
    setNotes(t.notes ?? "");
  }

  // Monthly Calendar Grid for selected month
  const [yr, mo] = travelDate.split("-").map(Number);
  const daysInMonth = yr && mo ? new Date(yr, mo, 0).getDate() : 30;
  const firstDayWeekday = yr && mo ? new Date(yr, mo - 1, 1).getDay() : 0;
  const monthPrefix = travelDate.slice(0, 7);

  // Weekly & monthly recurring CO2 projection
  const recurringWeeklyCo2 = trips
    .filter((t) => t.status === "scheduled")
    .reduce((sum, t) => {
      if (t.recurrence === "daily") return sum + t.estimated_co2_kg * 7;
      if (t.recurrence === "weekly") return sum + t.estimated_co2_kg;
      if (t.recurrence === "custom") {
        let days = 1;
        try {
          days = Math.max(1, (JSON.parse(t.custom_days_json ?? "[]") as string[]).length);
        } catch {
          days = 1;
        }
        return sum + t.estimated_co2_kg * days;
      }
      return sum;
    }, 0);

  const visibleTrips = trips.filter((t) =>
    filterStatus === "all" ? true : t.status === filterStatus,
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">
              {editingId ? "Edit Scheduled Trip" : "Schedule a Future Trip"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="text-xs font-semibold text-slate-500 hover:underline"
              >
                Cancel edit
              </button>
            )}
          </div>

          {!editingId && (
            <>
              <PlaceSearchInput label="Starting Location" value={origin} onSelect={setOrigin} allowGps />
              <PlaceSearchInput label="Destination" value={destination} onSelect={setDestination} />
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Travel Date
              </label>
              <input
                type="date"
                required
                value={travelDate}
                onChange={(e) => setTravelDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Departure Time
              </label>
              <input
                type="time"
                required
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Mode
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as TransportMode)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              >
                {TRANSPORT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {MODE_META[m].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Passengers
              </label>
              <input
                type="number"
                min={1}
                max={8}
                value={passengers}
                onChange={(e) => setPassengers(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Recurrence
              </label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as "once" | "daily" | "weekly" | "custom")}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              >
                <option value="once">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="custom">Custom Days</option>
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={returnJourney}
                  onChange={(e) => setReturnJourney(e.target.checked)}
                />
                Include return trip
              </label>
            </div>
          </div>

          {returnJourney && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-emerald-200/80">
                Return Time
              </label>
              <input
                type="time"
                value={returnTime}
                onChange={(e) => setReturnTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
          )}

          {recurrence === "custom" && (
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => {
                const active = customDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() =>
                      setCustomDays((prev) =>
                        prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      active
                        ? "bg-emerald-700 text-white"
                        : "bg-slate-100 text-slate-700 dark:bg-[#0b1412] dark:text-emerald-200"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          )}

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional trip notes..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
          />

          {error && <p className="text-xs text-red-600">{error}</p>}
          {info && <p className="text-xs text-emerald-700 dark:text-emerald-400">{info}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-emerald-800 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {submitting
              ? "Saving..."
              : editingId
                ? "Update Scheduled Trip"
                : "Save Scheduled Trip"}
          </button>
          <p className="text-[11px] text-slate-500">
            Future scheduled trips use route base travel time — future traffic predictions are never presented as live traffic.
          </p>
        </form>

        <div className="space-y-6">
          {/* Calendar + Recurring CO2 Forecast */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-emerald-700" />
                <h3 className="text-sm font-bold">Schedule Calendar ({monthPrefix})</h3>
              </div>
              <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Recurring Est.: {recurringWeeklyCo2.toFixed(2)} kg CO₂e/wk ·{" "}
                {(recurringWeeklyCo2 * 4.33).toFixed(2)} kg CO₂e/mo
              </div>
            </div>

            <div className="mt-3 grid grid-cols-7 gap-1.5 text-center text-[11px]">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d} className="font-semibold text-slate-400">
                  {d}
                </div>
              ))}
              {Array.from({ length: firstDayWeekday }).map((_, i) => (
                <div key={`pad-${i}`} />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const iso = `${monthPrefix}-${String(dayNum).padStart(2, "0")}`;
                const dayTrips = trips.filter(
                  (t) => t.travel_date === iso && t.status === "scheduled",
                );
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setTravelDate(iso)}
                    className={`rounded-lg border p-1.5 text-xs ${
                      travelDate === iso
                        ? "border-emerald-600 bg-emerald-50 font-bold dark:bg-emerald-950"
                        : "border-slate-100 dark:border-emerald-950"
                    }`}
                  >
                    <span>{dayNum}</span>
                    {dayTrips.length > 0 && (
                      <span className="mt-0.5 block h-1.5 w-full rounded-full bg-emerald-600" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* List of Scheduled Trips */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Your Scheduled Journeys ({visibleTrips.length})</h3>
              <div className="flex gap-1.5 text-xs">
                {(["all", "scheduled", "completed", "cancelled"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilterStatus(st)}
                    className={`rounded-lg px-2.5 py-1 font-semibold capitalize ${
                      filterStatus === st
                        ? "bg-emerald-800 text-white"
                        : "bg-slate-100 text-slate-600 dark:bg-[#0b1412] dark:text-emerald-200"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {visibleTrips.length === 0 ? (
              <p className="text-xs text-slate-500">No scheduled trips in this view yet.</p>
            ) : (
              <div className="space-y-3">
                {visibleTrips.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-slate-200 p-4 text-xs dark:border-emerald-900/50"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">
                          {t.origin_label.split(",")[0]} → {t.destination_label.split(",")[0]}
                        </p>
                        <p className="mt-0.5 flex items-center gap-2 text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          {t.travel_date} at {t.departure_time} (Est. arrival{" "}
                          {addSecondsToTime(t.departure_time, t.duration_seconds)}) ·{" "}
                          {MODE_META[t.mode]?.label ?? t.mode} · {t.recurrence}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                          t.status === "completed"
                            ? "bg-emerald-100 text-emerald-900"
                            : t.status === "cancelled"
                              ? "bg-slate-200 text-slate-700"
                              : "bg-sky-100 text-sky-900"
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-emerald-950">
                      <span className="font-semibold">
                        {(t.distance_meters / 1000).toFixed(1)} km · {t.estimated_co2_kg.toFixed(2)} kg CO₂e · Est. cost {t.estimated_cost.toFixed(2)}
                      </span>
                      <div className="flex gap-1.5">
                        {t.status === "scheduled" && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateStatus(t.id, "completed")}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800"
                            >
                              <Check className="h-3 w-3" /> Complete
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(t)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 font-semibold"
                            >
                              <Edit3 className="h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => updateStatus(t.id, "cancelled")}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-2 py-1 font-semibold text-amber-800"
                            >
                              <XCircle className="h-3 w-3" /> Cancel
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteSchedule(t.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2 py-1 font-semibold text-red-700"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
