"use client";

import { useEffect, useState } from "react";
import { Car, Plus, Save, Trash2 } from "lucide-react";
import { MODE_META, TRANSPORT_MODES, type TransportMode } from "@/lib/domain/modes";

type Vehicle = {
  id: string;
  name: string;
  mode: TransportMode;
  fuel_type: string;
  efficiency_km_per_unit: number;
  efficiency_unit: string;
  is_default: number;
};

export default function ProfilePage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [preferredMode, setPreferredMode] = useState<TransportMode>("car_ev");
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);

  const [vName, setVName] = useState("");
  const [vMode, setVMode] = useState<TransportMode>("car_ev");
  const [vEff, setVEff] = useState(6.2);
  const [msg, setMsg] = useState<string | null>(null);

  async function loadProfile() {
    const res = await fetch("/api/profile");
    if (!res.ok) return;
    const json = await res.json();
    if (json.user) {
      setFullName(json.user.fullName);
      setEmail(json.user.email);
      setPreferredMode(json.user.preferredMode);
    }
    setVehicles(json.vehicles ?? []);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json) return;
        if (json.user) {
          setFullName(json.user.fullName);
          setEmail(json.user.email);
          setPreferredMode(json.user.preferredMode);
        }
        setVehicles(json.vehicles ?? []);
      });
    return () => {
      active = false;
    };
  }, []);

  async function updateUser(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, preferredMode }),
    });
    if (res.ok) setMsg("Profile updated.");
  }

  async function addVehicle(e: React.FormEvent) {
    e.preventDefault();
    if (!vName.trim()) return;
    const isElectric = vMode === "car_ev" || vMode === "e_scooter";
    const fuelType =
      vMode === "car_diesel"
        ? "diesel"
        : isElectric
          ? "electric"
          : vMode === "car_hybrid"
            ? "hybrid"
            : "petrol";
    const res = await fetch("/api/vehicles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: vName.trim(),
        mode: vMode,
        fuelType,
        efficiencyKmPerUnit: vEff,
        efficiencyUnit: isElectric ? "km/kWh" : "km/L",
        isDefault: vehicles.length === 0,
      }),
    });
    if (res.ok) {
      setVName("");
      await loadProfile();
    }
  }

  async function deleteVehicle(id: string) {
    await fetch(`/api/vehicles?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadProfile();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={updateUser}
        className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]"
      >
        <h2 className="text-base font-bold">Account Information</h2>
        <div>
          <label className="mb-1 block text-xs font-semibold">Full Name</label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Email</label>
          <input
            type="email"
            disabled
            value={email}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500 dark:border-emerald-950 dark:bg-[#0b1412]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Preferred Transportation Mode</label>
          <select
            value={preferredMode}
            onChange={(e) => setPreferredMode(e.target.value as TransportMode)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
          >
            {TRANSPORT_MODES.map((m) => (
              <option key={m} value={m}>
                {MODE_META[m].label}
              </option>
            ))}
          </select>
        </div>
        {msg && <p className="text-xs font-semibold text-emerald-700">{msg}</p>}
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
        >
          <Save className="h-3.5 w-3.5" />
          Save Profile
        </button>
      </form>

      <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="flex items-center gap-2">
          <Car className="h-5 w-5 text-emerald-700" />
          <h2 className="text-base font-bold">My Vehicles</h2>
        </div>

        <form onSubmit={addVehicle} className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            value={vName}
            onChange={(e) => setVName(e.target.value)}
            placeholder="Vehicle name"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#0d1815]"
          />
          <select
            value={vMode}
            onChange={(e) => {
              const next = e.target.value as TransportMode;
              setVMode(next);
              setVEff(MODE_META[next].defaultEfficiencyKmPerUnit || 15);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#0d1815]"
          >
            {(["car_petrol", "car_diesel", "car_ev", "car_hybrid", "motorcycle", "e_scooter"] as const).map(
              (m) => (
                <option key={m} value={m}>
                  {MODE_META[m].label}
                </option>
              ),
            )}
          </select>
          <div className="flex gap-2">
            <input
              type="number"
              step="0.1"
              min="0.5"
              value={vEff}
              onChange={(e) => setVEff(Math.max(0.5, Number(e.target.value) || 1))}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#0d1815]"
            />
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-800 px-3 py-2 text-xs font-bold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </form>

        {vehicles.length === 0 ? (
          <p className="text-xs text-slate-500">No personal vehicles saved yet.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {vehicles.map((v) => (
              <li
                key={v.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 p-3 dark:border-emerald-950"
              >
                <div>
                  <p className="font-bold">{v.name}</p>
                  <p className="text-slate-500">
                    {MODE_META[v.mode]?.label ?? v.mode} · {v.efficiency_km_per_unit} {v.efficiency_unit}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteVehicle(v.id)}
                  className="text-red-600 hover:text-red-800"
                  aria-label="Delete vehicle"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
