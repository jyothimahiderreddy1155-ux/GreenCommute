"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Car, Leaf } from "lucide-react";
import { MODE_META, TRANSPORT_MODES, type TransportMode } from "@/lib/domain/modes";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [preferredMode, setPreferredMode] = useState<TransportMode>("car_ev");
  const [vehicleName, setVehicleName] = useState("");
  const [vehicleEfficiency, setVehicleEfficiency] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedMeta = MODE_META[preferredMode];
  const supportsVehicle =
    selectedMeta.efficiencyUnit !== "n/a";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email,
          password,
          confirmPassword,
          preferredMode,
          vehicleName: vehicleName.trim() || undefined,
          vehicleEfficiency: vehicleEfficiency ? Number(vehicleEfficiency) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Registration failed.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while creating account.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f7f5] px-4 py-10 dark:bg-[#09110f]">
      <div className="w-full max-w-lg rounded-2xl border border-emerald-950/10 bg-white p-8 shadow-sm dark:border-emerald-500/20 dark:bg-[#111c19]">
        <Link href="/" className="inline-flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-800 text-white">
            <Leaf className="h-5 w-5" />
          </span>
          <span className="text-lg font-bold tracking-tight">GreenCommute</span>
        </Link>

        <h1 className="mt-5 text-2xl font-bold">Create your account</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-emerald-100/70">
          Start tracking multi-modal routes, real emissions, and travel costs privately.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
                Full Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ananya Sharma"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
                Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
                Confirm Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
                Preferred Transportation Mode
              </label>
              <select
                value={preferredMode}
                onChange={(e) => setPreferredMode(e.target.value as TransportMode)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              >
                {TRANSPORT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {MODE_META[m].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-emerald-900/50 dark:bg-[#0b1412]">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-300">
              <Car className="h-4 w-4 text-emerald-700" />
              Optional Vehicle Information
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={vehicleName}
                onChange={(e) => setVehicleName(e.target.value)}
                placeholder="e.g. Tata Nexon EV / Honda City"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
              <input
                type="number"
                step="0.1"
                min="0"
                disabled={!supportsVehicle}
                value={vehicleEfficiency}
                onChange={(e) => setVehicleEfficiency(e.target.value)}
                placeholder={
                  supportsVehicle
                    ? `Efficiency (${selectedMeta.efficiencyUnit})`
                    : "Not required for this mode"
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-emerald-800/60 dark:bg-[#0d1815]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-800 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-900 disabled:opacity-60"
          >
            {loading ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-600 dark:text-emerald-100/70">
          Already registered?{" "}
          <Link href="/login" className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
