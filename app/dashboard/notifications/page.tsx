"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  is_read: number;
  created_at: string;
};

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationRow[]>([]);

  async function load() {
    const res = await fetch("/api/notifications");
    const json = await res.json();
    if (res.ok) setItems(json.notifications ?? []);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json) setItems(json.notifications ?? []);
      });
    return () => {
      active = false;
    };
  }, []);

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    await load();
  }

  async function markRead(id: string) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    await load();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-emerald-700" />
          <div>
            <h2 className="text-base font-bold">In-App Notifications</h2>
            <p className="text-xs text-slate-500">
              Trip reminders, live traffic alerts, monthly summaries, and achievement unlocks.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-emerald-800"
        >
          <CheckCheck className="h-3.5 w-3.5" />
          Mark All Read
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500 dark:border-emerald-900/60 dark:bg-[#111c19]">
          No notifications yet.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {items.map((n) => (
            <li
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-4 text-xs shadow-sm ${
                n.is_read === 0
                  ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/40"
                  : "border-slate-200 bg-white dark:border-emerald-900/60 dark:bg-[#111c19]"
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-emerald-900 dark:text-emerald-200">
                    {n.type}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">{n.title}</span>
                </div>
                <p className="mt-1 text-slate-600 dark:text-emerald-200/75">{n.message}</p>
                <p className="mt-1 text-[10px] text-slate-400">
                  {new Date(n.created_at).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {n.link && (
                  <Link
                    href={n.link}
                    className="rounded-lg bg-emerald-800 px-2.5 py-1 font-semibold text-white"
                  >
                    Open
                  </Link>
                )}
                {n.is_read === 0 && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
