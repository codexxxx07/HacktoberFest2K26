// Cognitive / game activity helpers. Framed strictly as "Cognitive Activity"
// and "Game Activity" — never a "dementia score" or any clinical measurement.

export function getActivitySummary(progressData = {}) {
  return {
    gamesCompleted: progressData.gamesCompleted ?? 0,
    accuracy: progressData.accuracy ?? 0,
    avgResponseTime: progressData.avgResponseTime ?? "—",
    streak: progressData.streak ?? 0,
    weeklyData: progressData.weeklyData ?? [],
  };
}

export function getRecentActivity(activityLog = [], limit = 6) {
  return activityLog.slice(0, limit);
}