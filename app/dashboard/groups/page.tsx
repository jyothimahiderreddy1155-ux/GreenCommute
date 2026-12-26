"use client";

import { useEffect, useState } from "react";
import { Copy, LogOut, Plus, Trash2, UserMinus, UserPlus, Users } from "lucide-react";
import { useAssistant } from "@/components/AssistantContext";
import { PlaceSearchInput } from "@/components/PlaceSearchInput";
import type { GroupEmissionScenario } from "@/lib/domain/groupEmissions";
import type { Place } from "@/lib/providers/nominatim";

type GroupSummary = {
  id: string;
  title: string;
  origin_label: string;
  destination_label: string;
  invite_code: string;
  distance_meters: number;
  duration_seconds: number;
  traffic_level: string;
  my_role: "creator" | "member";
  participant_count: number;
};

type GroupDetailResponse = {
  group: GroupSummary & { provider: string; departure_at: string | null; status: string };
  myRole: "creator" | "member";
  participants: Array<{
    user_id: string;
    full_name: string;
    email: string;
    preferred_mode: string;
    role: "creator" | "member";
  }>;
  emissionComparison: GroupEmissionScenario[];
};

export default function GroupTripsPage() {
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<GroupDetailResponse | null>(null);
  const [carCapacity, setCarCapacity] = useState(5);
  const { setActiveGroupId } = useAssistant();

  useEffect(() => {
    setActiveGroupId(selectedId);
  }, [selectedId, setActiveGroupId]);

  const [title, setTitle] = useState("");
  const [origin, setOrigin] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [departureAt, setDepartureAt] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function loadGroups(selectFirst = false) {
    const res = await fetch("/api/groups");
    if (!res.ok) return;
    const json = await res.json();
    const list = (json.groups ?? []) as GroupSummary[];
    setGroups(list);
    if (selectFirst && list.length > 0 && !selectedId) {
      setSelectedId(list[0].id);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/groups")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json) return;
        const list = (json.groups ?? []) as GroupSummary[];
        setGroups(list);
        if (list.length > 0) setSelectedId(list[0].id);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      return;
    }
    let active = true;
    fetch(`/api/groups/${selectedId}?capacity=${carCapacity}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json) setDetail(json);
      });
    return () => {
      active = false;
    };
  }, [selectedId, carCapacity]);

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!origin || !destination) {
      setError("Select origin and destination from real search results.");
      return;
    }
    setCreating(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, origin, destination, departureAt }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to create group trip.");
      setTitle("");
      setInfo(`Group trip created! Share invite code: ${json.inviteCode}`);
      setSelectedId(json.id);
      await loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create group.");
    } finally {
      setCreating(false);
    }
  }

  async function joinGroup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const res = await fetch("/api/groups/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inviteCode }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Could not join group.");
      return;
    }
    setInviteCode("");
    setInfo(`Joined "${json.title}".`);
    setSelectedId(json.groupId);
    await loadGroups();
  }

  async function removeParticipant(userId: string) {
    if (!selectedId) return;
    await fetch(`/api/groups/${selectedId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ removeUserId: userId }),
    });
    const refreshed = await fetch(`/api/groups/${selectedId}?capacity=${carCapacity}`).then((r) =>
      r.json(),
    );
    setDetail(refreshed);
    await loadGroups();
  }

  async function leaveOrDeleteGroup() {
    if (!selectedId) return;
    await fetch(`/api/groups/${selectedId}`, { method: "DELETE" });
    setSelectedId(null);
    setDetail(null);
    await loadGroups(true);
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Create Group Trip */}
        <form
          onSubmit={createGroup}
          className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]"
        >
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-emerald-700" />
            <h2 className="text-base font-bold">Create a Group Trip</h2>
          </div>

          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Group trip title (e.g. Office Carpool — Whitefield)"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
          />

          <PlaceSearchInput label="Source" value={origin} onSelect={setOrigin} allowGps />
          <PlaceSearchInput label="Destination" value={destination} onSelect={setDestination} />

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
              Planned Departure (optional)
            </label>
            <input
              type="datetime-local"
              value={departureAt}
              onChange={(e) => setDepartureAt(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            />
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full rounded-xl bg-emerald-800 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {creating ? "Calculating Route & Creating..." : "Create Group & Generate Invite Code"}
          </button>
        </form>

        {/* Join Group + My Groups List */}
        <div className="space-y-4">
          <form
            onSubmit={joinGroup}
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-emerald-700" />
              <h2 className="text-base font-bold">Join Group with Invite Code</h2>
            </div>
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="Enter 8-character code (e.g. A1B2C3D4)"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm uppercase dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
              <button
                type="submit"
                className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-900"
              >
                Join
              </button>
            </div>
          </form>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              {info}
            </div>
          )}

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-700" />
              <h3 className="text-sm font-bold">Your Group Trips ({groups.length})</h3>
            </div>
            {groups.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No group trips yet. Create one or join using an invite code.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-xs">
                {groups.map((g) => (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(g.id)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        selectedId === g.id
                          ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/60"
                          : "border-slate-100 hover:bg-slate-50 dark:border-emerald-950"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold">{g.title}</span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold dark:bg-emerald-950">
                          {g.participant_count} member(s) · {g.my_role}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {g.origin_label.split(",")[0]} → {g.destination_label.split(",")[0]} ·{" "}
                        {(g.distance_meters / 1000).toFixed(1)} km · Code: {g.invite_code}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Selected Group Details & Vehicle-Capacity Multi-Pollutant Comparison */}
      {detail && (
        <div className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-emerald-950">
            <div>
              <h2 className="text-lg font-bold">{detail.group.title}</h2>
              <p className="text-xs text-slate-500">
                {detail.group.origin_label} → {detail.group.destination_label}
              </p>
              <p className="mt-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {(detail.group.distance_meters / 1000).toFixed(1)} km ·{" "}
                {Math.round(detail.group.duration_seconds / 60)} min · Traffic:{" "}
                {detail.group.traffic_level.replace("_", " ")} · {detail.group.provider}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(detail.group.invite_code)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300"
              >
                <Copy className="h-3.5 w-3.5" />
                Code: {detail.group.invite_code}
              </button>
              <button
                type="button"
                onClick={leaveOrDeleteGroup}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700"
              >
                {detail.myRole === "creator" ? (
                  <>
                    <Trash2 className="h-3.5 w-3.5" /> Delete Group
                  </>
                ) : (
                  <>
                    <LogOut className="h-3.5 w-3.5" /> Leave Group
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Participants */}
          <div>
            <h3 className="text-xs font-bold uppercase text-slate-500">
              Participants ({detail.participants.length})
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {detail.participants.map((p) => (
                <div
                  key={p.user_id}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-emerald-900 dark:bg-[#0b1412]"
                >
                  <span className="font-semibold">{p.full_name}</span>
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                    {p.role}
                  </span>
                  {detail.myRole === "creator" && p.role !== "creator" && (
                    <button
                      type="button"
                      onClick={() => removeParticipant(p.user_id)}
                      title="Remove participant"
                      className="text-red-600 hover:text-red-800"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Vehicle Capacity Selector & Group Emission Table */}
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">
                  Group Transport &amp; Multi-Pollutant Comparison ({detail.participants.length} participant
                  {detail.participants.length > 1 ? "s" : ""})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Emissions scale by actual vehicles required, separating per-person share and total group emissions.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold">
                Shared Car Capacity:
                <select
                  value={carCapacity}
                  onChange={(e) => setCarCapacity(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-emerald-800 dark:bg-[#0d1815]"
                >
                  {[2, 4, 5, 7, 8].map((cap) => (
                    <option key={cap} value={cap}>
                      {cap} seats
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-[#0b1412]">
                  <tr>
                    <th className="px-3 py-2.5">Scenario</th>
                    <th className="px-3 py-2.5">Vehicles</th>
                    <th className="px-3 py-2.5">Total Group CO₂e</th>
                    <th className="px-3 py-2.5">Per-Person CO₂e</th>
                    <th className="px-3 py-2.5">CO (g)</th>
                    <th className="px-3 py-2.5">NOx (g)</th>
                    <th className="px-3 py-2.5">PM2.5 (g)</th>
                    <th className="px-3 py-2.5">PM10 (g)</th>
                    <th className="px-3 py-2.5">VOCs (g)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-emerald-950">
                  {detail.emissionComparison.map((s) => (
                    <tr key={s.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-bold">{s.label}</p>
                        <p className="text-[11px] text-slate-500">{s.explanation}</p>
                      </td>
                      <td className="px-3 py-2.5 font-semibold">{s.vehiclesRequired}</td>
                      <td className="px-3 py-2.5 font-bold">{s.totalGroupPollutants.co2Kg.toFixed(2)} kg</td>
                      <td className="px-3 py-2.5">{s.individualPollutants.co2Kg.toFixed(2)} kg</td>
                      <td className="px-3 py-2.5">{s.totalGroupPollutants.coGrams.toFixed(1)}</td>
                      <td className="px-3 py-2.5">{s.totalGroupPollutants.noxGrams.toFixed(2)}</td>
                      <td className="px-3 py-2.5">{s.totalGroupPollutants.pm25Grams.toFixed(3)}</td>
                      <td className="px-3 py-2.5">{s.totalGroupPollutants.pm10Grams.toFixed(3)}</td>
                      <td className="px-3 py-2.5">{s.totalGroupPollutants.vocGrams.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
