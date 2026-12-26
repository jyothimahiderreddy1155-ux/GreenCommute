import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { isSustainableMode } from "@/lib/domain/modes";

export type AchievementStatus = {
  code: string;
  title: string;
  description: string;
  category: string;
  metric: string;
  threshold: number;
  badgeColor: string;
  currentValue: number;
  progressPercent: number;
  unlocked: boolean;
  unlockedAt: string | null;
};

export type UserGamificationSummary = {
  sustainableScore: number;
  achievements: AchievementStatus[];
  unlockedCount: number;
  totalCount: number;
  metrics: {
    totalTrips: number;
    sustainableTrips: number;
    cyclingKm: number;
    transitTrips: number;
    co2SavedKg: number;
    zeroEmissionTrips: number;
  };
};

export function evaluateAndSyncAchievements(userId: string): UserGamificationSummary {
  const db = getDb();

  const trips = db
    .prepare(
      `SELECT t.id, t.mode, t.distance_meters, COALESCE(e.co2_saved_kg, 0) AS co2_saved_kg
       FROM trips t
       LEFT JOIN emission_records e ON e.trip_id = t.id
       WHERE t.user_id = ? AND t.status = 'completed'`,
    )
    .all(userId) as Array<{
    id: string;
    mode: string;
    distance_meters: number;
    co2_saved_kg: number;
  }>;

  let sustainableTrips = 0;
  let cyclingKm = 0;
  let transitTrips = 0;
  let co2SavedKg = 0;
  let zeroEmissionTrips = 0;

  for (const trip of trips) {
    if (isSustainableMode(trip.mode)) sustainableTrips += 1;
    if (trip.mode === "bicycle") cyclingKm += trip.distance_meters / 1_000;
    if (trip.mode === "bus" || trip.mode === "metro" || trip.mode === "train") transitTrips += 1;
    if (trip.mode === "bicycle" || trip.mode === "walking") zeroEmissionTrips += 1;
    if (trip.co2_saved_kg > 0) co2SavedKg += trip.co2_saved_kg;
  }

  const metricMap: Record<string, number> = {
    sustainable_trips: sustainableTrips,
    cycling_km: Number(cyclingKm.toFixed(2)),
    transit_trips: transitTrips,
    co2_saved_kg: Number(co2SavedKg.toFixed(2)),
    zero_emission_trips: zeroEmissionTrips,
  };

  const defs = db
    .prepare("SELECT code, title, description, category, metric, threshold, badge_color FROM achievements")
    .all() as Array<{
    code: string;
    title: string;
    description: string;
    category: string;
    metric: string;
    threshold: number;
    badge_color: string;
  }>;

  const existingRows = db
    .prepare("SELECT achievement_code, unlocked_at FROM user_achievements WHERE user_id = ?")
    .all(userId) as Array<{ achievement_code: string; unlocked_at: string }>;
  const existingMap = new Map(existingRows.map((r) => [r.achievement_code, r.unlocked_at]));

  const profile = db
    .prepare("SELECT notify_achievements FROM user_profiles WHERE user_id = ?")
    .get(userId) as { notify_achievements: number } | undefined;

  const achievements: AchievementStatus[] = defs.map((def) => {
    const currentValue = metricMap[def.metric] ?? 0;
    let unlockedAt = existingMap.get(def.code) ?? null;
    const meetsThreshold = currentValue >= def.threshold;

    if (meetsThreshold && !unlockedAt) {
      unlockedAt = new Date().toISOString();
      db.prepare(
        "INSERT OR IGNORE INTO user_achievements (id, user_id, achievement_code, unlocked_at) VALUES (?, ?, ?, ?)",
      ).run(crypto.randomUUID(), userId, def.code, unlockedAt);

      if ((profile?.notify_achievements ?? 1) === 1) {
        db.prepare(
          "INSERT INTO notifications (id, user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?, ?)",
        ).run(
          crypto.randomUUID(),
          userId,
          "achievement",
          `Achievement unlocked: ${def.title}`,
          def.description,
          "/dashboard/achievements",
        );
      }
    }

    const progressPercent = Math.min(100, Math.round((currentValue / def.threshold) * 100));

    return {
      code: def.code,
      title: def.title,
      description: def.description,
      category: def.category,
      metric: def.metric,
      threshold: def.threshold,
      badgeColor: def.badge_color,
      currentValue,
      progressPercent,
      unlocked: Boolean(unlockedAt),
      unlockedAt,
    };
  });

  const totalTrips = trips.length;
  const sustainableShare = totalTrips > 0 ? sustainableTrips / totalTrips : 0;
  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const score =
    totalTrips === 0
      ? 0
      : Math.min(
          100,
          Math.round(sustainableShare * 70 + Math.min(30, co2SavedKg * 0.8 + unlockedCount * 3)),
        );

  return {
    sustainableScore: score,
    achievements,
    unlockedCount,
    totalCount: achievements.length,
    metrics: {
      totalTrips,
      sustainableTrips,
      cyclingKm: Number(cyclingKm.toFixed(1)),
      transitTrips,
      co2SavedKg: Number(co2SavedKg.toFixed(2)),
      zeroEmissionTrips,
    },
  };
}
