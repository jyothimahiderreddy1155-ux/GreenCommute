"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  CalendarClock,
  Compass,
  FileSpreadsheet,
  GitCompare,
  History,
  LayoutDashboard,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Navigation,
  Settings,
  Sun,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { AssistantProvider } from "@/components/AssistantContext";
import { GlobalEvsAssistant } from "@/components/GlobalEvsAssistant";
import { useTheme } from "@/components/ThemeProvider";
import type { AuthUser } from "@/lib/auth/session";

const PRIMARY_NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/plan", label: "Plan a Trip", icon: Navigation },
  { href: "/dashboard/groups", label: "Group Trips", icon: Users },
  { href: "/dashboard/history", label: "My Trips", icon: History },
  { href: "/dashboard/profile", label: "Profile", icon: User },
] as const;

const SECONDARY_NAV_ITEMS = [
  { href: "/dashboard/map", label: "Live Map", icon: Compass },
  { href: "/dashboard/schedule", label: "Schedule Trips", icon: CalendarClock },
  { href: "/dashboard/compare", label: "Transport Comparison", icon: GitCompare },
  { href: "/dashboard/carbon", label: "Carbon Calculator", icon: Leaf },
  { href: "/dashboard/traffic", label: "Traffic Analytics", icon: Activity },
  { href: "/dashboard/costs", label: "Travel Costs", icon: Wallet },
  { href: "/dashboard/stations", label: "Nearby Stations", icon: MapPin },
  { href: "/dashboard/transit", label: "Public Transit (GTFS)", icon: Navigation },
  { href: "/dashboard/reports", label: "Sustainability Reports", icon: FileSpreadsheet },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
] as const;

const NAV_ITEMS = [...PRIMARY_NAV_ITEMS, ...SECONDARY_NAV_ITEMS];

export function DashboardShell({
  user,
  initialTheme,
  initialUnreadCount,
  children,
}: {
  user: AuthUser;
  initialTheme: "light" | "dark";
  initialUnreadCount: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);

  useEffect(() => {
    const saved = window.localStorage.getItem("gc_theme");
    if (!saved && (initialTheme === "dark" || initialTheme === "light")) {
      setTheme(initialTheme);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.notifications) {
          setUnreadCount(
            d.notifications.filter((n: { is_read: number }) => n.is_read === 0).length,
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const currentItem = NAV_ITEMS.find((n) => n.href === pathname) ?? NAV_ITEMS[0];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#062920] text-emerald-50">
      <div className="flex items-center justify-between border-b border-emerald-800/60 px-4 py-4">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-emerald-950">
            <Leaf className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-bold tracking-tight text-white">GreenCommute</p>
            <p className="text-[11px] text-emerald-300/75">Mobility Intelligence</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-emerald-200 hover:bg-emerald-900 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
        <div>
          <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-widest text-emerald-300/60">
            Main
          </p>
          <div className="space-y-0.5">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-[13px] font-medium transition-colors ${
                    active
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-emerald-100/85 hover:bg-emerald-900/70 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-widest text-emerald-300/60">
            Tools &amp; Analytics
          </p>
          <div className="space-y-0.5">
            {SECONDARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-[13px] font-medium transition-colors ${
                    active
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-emerald-100/80 hover:bg-emerald-900/70 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.href === "/dashboard/notifications" && unreadCount > 0 && (
                    <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                      {unreadCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>

      <div className="border-t border-emerald-800/60 p-3">
        <div className="mb-2 rounded-xl bg-emerald-950/60 px-3 py-2">
          <p className="truncate text-xs font-semibold text-white">{user.fullName}</p>
          <p className="truncate text-[11px] text-emerald-300/70">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-emerald-100/85 hover:bg-red-900/40 hover:text-red-200"
        >
          <LogOut className="h-4 w-4" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <AssistantProvider userId={user.id}>
      <div className="flex min-h-screen bg-[#f4f7f5] text-[#0f1f1a] dark:bg-[#09110f] dark:text-emerald-50">
        <aside className="hidden w-64 shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen">
          {sidebarContent}
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="w-68 max-w-[85vw]">{sidebarContent}</div>
            <div
              className="flex-1 bg-black/50"
              onClick={() => setMobileOpen(false)}
            />
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header
            data-dashboard-topbar
            className="sticky top-0 z-30 flex items-center justify-between border-b border-emerald-950/10 bg-white/85 px-4 py-3 backdrop-blur sm:px-6 dark:border-emerald-500/15 dark:bg-[#0d1815]/90"
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden dark:border-emerald-800 dark:text-emerald-100"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="text-base font-bold sm:text-lg">{currentItem.label}</h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/dashboard/plan"
                className="hidden rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 sm:inline-flex"
              >
                + Plan Trip
              </Link>
              <Link
                href="/dashboard/notifications"
                aria-label="Notifications"
                className="relative rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 dark:border-emerald-800/60 dark:text-emerald-100 dark:hover:bg-emerald-950"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-slate-950">
                    {unreadCount}
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 dark:border-emerald-800/60 dark:text-emerald-100 dark:hover:bg-emerald-950"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
        </div>

        <GlobalEvsAssistant />
      </div>
    </AssistantProvider>
  );
}
