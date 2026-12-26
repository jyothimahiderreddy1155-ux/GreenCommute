"use client";

import Link from "next/link";
import { useState } from "react";
import { Leaf } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [resetPath, setResetPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    setResetPath(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Request failed.");
        return;
      }
      setMessage(data.message);
      if (data.resetPath) setResetPath(data.resetPath);
    } catch {
      setError("Network error while requesting password reset.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f7f5] px-4 py-12 dark:bg-[#09110f]">
      <div className="w-full max-w-md rounded-2xl border border-emerald-950/10 bg-white p-8 shadow-sm dark:border-emerald-500/20 dark:bg-[#111c19]">
        <Link href="/" className="inline-flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-800 text-white">
            <Leaf className="h-5 w-5" />
          </span>
          <span className="text-lg font-bold">GreenCommute</span>
        </Link>

        <h1 className="mt-6 text-2xl font-bold">Forgot password</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-emerald-100/70">
          Generate a single-use password reset token for your account.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}
        {message && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100">
            <p>{message}</p>
            {resetPath && (
              <Link
                href={resetPath}
                className="mt-2 inline-block font-bold text-emerald-800 underline dark:text-emerald-300"
              >
                Continue to Reset Password →
              </Link>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
              Account Email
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
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-800 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {loading ? "Generating token..." : "Request Reset Link"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm">
          <Link href="/login" className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
            Back to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
