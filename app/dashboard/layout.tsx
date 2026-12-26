import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { DashboardShell } from "@/components/DashboardShell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const db = getDb();
  const profile = db
    .prepare("SELECT theme FROM user_profiles WHERE user_id = ?")
    .get(user.id) as { theme?: string } | undefined;
  const unreadRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0")
    .get(user.id) as { cnt: number };

  return (
    <DashboardShell
      user={user}
      initialTheme={profile?.theme === "dark" ? "dark" : "light"}
      initialUnreadCount={unreadRow?.cnt ?? 0}
    >
      {children}
    </DashboardShell>
  );
}
