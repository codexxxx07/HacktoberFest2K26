// Game streak helpers — pure derivations over the shared progress store.

export function getStreakData(progressData = {}) {
  return {
    streak: progressData.streak ?? 0,
    gamesCompleted: progressData.gamesCompleted ?? 0,
    weeklyData: progressData.weeklyData ?? [],
  };
}