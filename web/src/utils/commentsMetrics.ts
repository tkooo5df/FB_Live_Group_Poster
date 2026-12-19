import type { CommentsStoreState } from '../types';
import { getLocalDateKey } from './friendsMetrics';

export interface CommentsSummaryMetrics {
  totalSent: number;
  totalLikes: number;
  totalSkipped: number;
  totalFailed: number;
  sentToday: number;
  likesToday: number;
  dailyLimit: number;
  todayPctOfLimit: number;
  todayKey: string;
}

export function summarizeCommentsAnalytics(comments?: CommentsStoreState): CommentsSummaryMetrics {
  const todayKey = getLocalDateKey();
  const dailyStats = Array.isArray(comments?.dailyStats) ? comments.dailyStats : [];
  const todayRow = dailyStats.find((r) => r.date === todayKey);

  const totalSent = dailyStats.reduce((acc, r) => acc + (r.commentsSent || 0), 0);
  const totalLikes = dailyStats.reduce((acc, r) => acc + (r.likesGiven || 0), 0);
  const totalSkipped = dailyStats.reduce((acc, r) => acc + (r.skipped || 0), 0);
  const totalFailed = dailyStats.reduce((acc, r) => acc + (r.failed || 0), 0);

  const sentToday = todayRow?.commentsSent || 0;
  const likesToday = todayRow?.likesGiven || 0;
  const dailyLimit = comments?.settings?.dailyLimit || 25;
  const todayPctOfLimit = dailyLimit > 0 ? Math.min(100, Math.round((sentToday / dailyLimit) * 100)) : 0;

  return {
    totalSent,
    totalLikes,
    totalSkipped,
    totalFailed,
    sentToday,
    likesToday,
    dailyLimit,
    todayPctOfLimit,
    todayKey
  };
}

