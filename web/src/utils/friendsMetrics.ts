import type { FriendsStoreState } from '../types';

export interface FriendsSummaryMetrics {
  currentFriendsCount: number | null;
  baselineFriendsCount: number | null;
  totalGained: number;
  totalGrowthPct: number | null;
  totalSent: number;
  totalSkipped: number;
  overallAcceptancePct: number | null;
  sentToday: number;
  dailyLimit: number;
  todayPctOfLimit: number;
  gainedToday: number;
  todayAcceptancePct: number | null;
  todayKey: string;
}

export function getLocalDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function summarizeFriendsAnalytics(friends?: FriendsStoreState): FriendsSummaryMetrics {
  const todayKey = getLocalDateKey();
  const dailyStats = Array.isArray(friends?.dailyStats) ? friends.dailyStats : [];
  const todayRow = dailyStats.find((r) => r.date === todayKey);

  const currentFriendsCount =
    typeof friends?.currentFriendsCount === 'number' ? friends.currentFriendsCount : null;
  const baselineFriendsCount =
    typeof friends?.baselineFriendsCount === 'number' ? friends.baselineFriendsCount : null;

  const totalSent = dailyStats.reduce((acc, r) => acc + (r.requestsSent || 0), 0);
  const totalSkipped = dailyStats.reduce((acc, r) => acc + (r.skipped || 0), 0);
  const totalGained =
    currentFriendsCount !== null && baselineFriendsCount !== null
      ? currentFriendsCount - baselineFriendsCount
      : dailyStats.reduce((acc, r) => acc + (r.friendsGained || 0), 0);

  const totalGrowthPct =
    baselineFriendsCount !== null && baselineFriendsCount > 0 && currentFriendsCount !== null
      ? Math.round(((currentFriendsCount - baselineFriendsCount) / baselineFriendsCount) * 1000) / 10
      : null;

  const overallAcceptancePct =
    totalSent > 0 && currentFriendsCount !== null && baselineFriendsCount !== null
      ? Math.max(0, Math.round((totalGained / totalSent) * 1000) / 10)
      : null;

  const sentToday = todayRow?.requestsSent || 0;
  const dailyLimit = friends?.settings?.dailyLimit || 40;
  const todayPctOfLimit = dailyLimit > 0 ? Math.min(100, Math.round((sentToday / dailyLimit) * 100)) : 0;
  const gainedToday = todayRow?.friendsGained ?? 0;
  const todayAcceptancePct = todayRow?.acceptanceRatePct ?? null;

  return {
    currentFriendsCount,
    baselineFriendsCount,
    totalGained,
    totalGrowthPct,
    totalSent,
    totalSkipped,
    overallAcceptancePct,
    sentToday,
    dailyLimit,
    todayPctOfLimit,
    gainedToday,
    todayAcceptancePct,
    todayKey
  };
}

