import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Flame,
  Heart,
  MessageSquare,
  RefreshCw,
  Share2,
  Square,
  Trash2,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users
} from 'lucide-react';
import type { CommentsStoreState, FriendsStoreState, PublishedPostRecord, RuntimeState } from '../types';
import { summarizeFriendsAnalytics } from '../utils/friendsMetrics';

interface AnalyticsTabProps {
  posts: PublishedPostRecord[];
  friends?: FriendsStoreState;
  comments?: CommentsStoreState;
  runtime: RuntimeState;
  onRefreshAnalytics: () => void;
  onStopJob: () => void;
  onDeletePost: (id: string) => void;
  onOpenFriendsTab: () => void;
  onOpenCommentsTab?: () => void;
}

const POSTS_PER_PAGE = 5;

function formatTime(iso: string | null | undefined): string {
  if (!iso) return 'Not yet';
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

function calculatePostEngagement(p: PublishedPostRecord): number {
  return (p.likes || 0) + (p.comments || 0) * 2 + (p.shares || 0) * 3;
}

interface DailyAggregateRow {
  date: string;
  groupsPosted: number;
  commentsSent: number;
  likesGiven: number;
  friendsAdded: number;
  friendRequestsSent: number;
  totalEngagement: number;
  totalReach: number;
  score: number;
}

export function AnalyticsTab({
  posts,
  friends,
  comments,
  runtime,
  onRefreshAnalytics,
  onStopJob,
  onDeletePost,
  onOpenFriendsTab,
  onOpenCommentsTab
}: AnalyticsTabProps) {
  const [copiedId, setCopiedId] = useState('');
  const [postPage, setPostPage] = useState(1);

  const friendSummary = useMemo(() => summarizeFriendsAnalytics(friends), [friends]);

  const isRefreshing = runtime.status === 'refreshing_analytics';
  const isBusyOther =
    runtime.status === 'running' ||
    runtime.status === 'paused' ||
    runtime.status === 'waiting_manual' ||
    runtime.status === 'importing' ||
    runtime.status === 'syncing_members' ||
    runtime.status === 'syncing_friends_count' ||
    runtime.status === 'adding_friends' ||
    runtime.status === 'friends_break' ||
    runtime.status === 'commenting' ||
    runtime.status === 'comments_break' ||
    runtime.status === 'social_checking' ||
    runtime.status === 'social_publishing';

  // Overall totals across all posts
  const totalLikes = posts.reduce((acc, p) => acc + (p.likes || 0), 0);
  const totalComments = posts.reduce((acc, p) => acc + (p.comments || 0), 0);
  const totalShares = posts.reduce((acc, p) => acc + (p.shares || 0), 0);
  const knownReachPosts = posts.filter((p) => typeof p.reach === 'number');
  const totalReach = knownReachPosts.reduce((acc, p) => acc + (p.reach || 0), 0);

  // Mandatory engagement sorting for published posts (Highest interaction first)
  const sortedPostsByEngagement = useMemo(() => {
    return [...posts].sort((a, b) => {
      const engB = calculatePostEngagement(b);
      const engA = calculatePostEngagement(a);
      if (engB !== engA) return engB - engA;
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });
  }, [posts]);

  // Pagination for posts (Top 5 per page)
  const totalPostPages = Math.max(1, Math.ceil(sortedPostsByEngagement.length / POSTS_PER_PAGE));
  const safePostPage = Math.min(postPage, totalPostPages);
  const startPostIndex = (safePostPage - 1) * POSTS_PER_PAGE;
  const currentPostsSlice = sortedPostsByEngagement.slice(
    startPostIndex,
    startPostIndex + POSTS_PER_PAGE
  );

  // Daily multi-activity analytics aggregation (Posts, Comments, Friends)
  const dailyAnalyticsRows = useMemo<DailyAggregateRow[]>(() => {
    const map: Record<string, DailyAggregateRow> = {};

    const getOrCreateRow = (dateStr: string) => {
      if (!map[dateStr]) {
        map[dateStr] = {
          date: dateStr,
          groupsPosted: 0,
          commentsSent: 0,
          likesGiven: 0,
          friendsAdded: 0,
          friendRequestsSent: 0,
          totalEngagement: 0,
          totalReach: 0,
          score: 0
        };
      }
      return map[dateStr];
    };

    // 1. Group posts published on each date
    for (const p of posts) {
      if (!p.publishedAt) continue;
      const dateKey = p.publishedAt.slice(0, 10);
      const row = getOrCreateRow(dateKey);
      row.groupsPosted += 1;
      row.totalEngagement += (p.likes || 0) + (p.comments || 0) + (p.shares || 0);
      if (typeof p.reach === 'number') {
        row.totalReach += p.reach;
      }
    }

    // 2. Comments sent on each date
    if (comments && Array.isArray(comments.dailyStats)) {
      for (const c of comments.dailyStats) {
        if (!c.date) continue;
        const row = getOrCreateRow(c.date);
        row.commentsSent += c.commentsSent || 0;
        row.likesGiven += c.likesGiven || 0;
      }
    }

    // 3. Friends added and requests sent on each date
    if (friends && Array.isArray(friends.dailyStats)) {
      for (const f of friends.dailyStats) {
        if (!f.date) continue;
        const row = getOrCreateRow(f.date);
        row.friendsAdded += f.friendsGained || 0;
        row.friendRequestsSent += f.requestsSent || 0;
      }
    }

    const rows = Object.values(map);
    for (const r of rows) {
      r.score =
        r.groupsPosted * 10 +
        r.commentsSent * 2 +
        Math.max(0, r.friendsAdded) * 4 +
        r.totalEngagement * 3;
    }

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [posts, comments?.dailyStats, friends?.dailyStats]);

  // Aggregate stats across all tracked days
  const totalDays = dailyAnalyticsRows.length;
  const totalGroupsPublished = dailyAnalyticsRows.reduce((acc, r) => acc + r.groupsPosted, 0);
  const totalCommentsSent = dailyAnalyticsRows.reduce((acc, r) => acc + r.commentsSent, 0);
  const totalFriendsGained = dailyAnalyticsRows.reduce((acc, r) => acc + r.friendsAdded, 0);
  const totalDailyEngagement = dailyAnalyticsRows.reduce((acc, r) => acc + r.totalEngagement, 0);

  const avgGroupsPerDay = totalDays > 0 ? (totalGroupsPublished / totalDays).toFixed(1) : '0';
  const avgCommentsPerDay = totalDays > 0 ? (totalCommentsSent / totalDays).toFixed(1) : '0';
  const avgFriendsPerDay = totalDays > 0 ? (totalFriendsGained / totalDays).toFixed(1) : '0';

  const handleCopy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(''), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="tab-page">
      {/* 1. DAILY MULTI-ACTIVITY ANALYTICS BREAKDOWN (تحليلات الأيام) */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <span className="step-badge">
              <Calendar size={15} />
            </span>
            <div>
              <h2 className="card-title">Daily Activity &amp; Performance Breakdown (تحليلات الأيام)</h2>
              <p className="card-desc">
                Comprehensive day-by-day metrics tracking groups posted, comments dispatched, and friends gained.
              </p>
            </div>
          </div>

          <div className="toolbar-group">
            <button type="button" className="btn btn-sm" onClick={onOpenFriendsTab}>
              <UserPlus size={14} />
              <span>Friends Automation</span>
            </button>
            {onOpenCommentsTab && (
              <button type="button" className="btn btn-sm" onClick={onOpenCommentsTab}>
                <MessageSquare size={14} />
                <span>Comments Automation</span>
              </button>
            )}
          </div>
        </div>

        <div className="card-body">
          {/* Daily Summary Cards */}
          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-value">{totalDays}</div>
              <div className="metric-label">Tracked Days</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--brand-primary)' }}>
                {totalGroupsPublished.toLocaleString()}
              </div>
              <div className="metric-label">Groups Posted ({avgGroupsPerDay}/day)</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--success-text)' }}>
                {totalCommentsSent.toLocaleString()}
              </div>
              <div className="metric-label">Comments Sent ({avgCommentsPerDay}/day)</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--brand-primary)' }}>
                {totalFriendsGained >= 0 ? `+${totalFriendsGained.toLocaleString()}` : totalFriendsGained.toLocaleString()}
              </div>
              <div className="metric-label">Friends Added ({avgFriendsPerDay}/day)</div>
            </div>
            <div className="metric-box">
              <div className="metric-value">{totalDailyEngagement.toLocaleString()}</div>
              <div className="metric-label">Total Daily Engagement</div>
            </div>
          </div>

          {/* Daily Table Breakdown */}
          {dailyAnalyticsRows.length === 0 ? (
            <div className="empty-state">
              <Activity size={26} />
              <div style={{ fontSize: 14, fontWeight: 600 }}>No daily activity recorded yet</div>
              <span style={{ fontSize: 12.5 }}>
                Run group posting campaigns, send comments, or auto-add friends to view daily performance logs.
              </span>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>Date (التاريخ)</th>
                    <th>Groups Posted (مجموعات تم النشر)</th>
                    <th>Comments Sent (تعليقات مرسلة)</th>
                    <th>Friends Added (أصدقاء مضافون)</th>
                    <th>Engagement (إجمالي التفاعل)</th>
                    <th>Visible Reach (الوصول التقديري)</th>
                    <th>Activity Level (مستوى النشاط)</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyAnalyticsRows.map((row) => (
                    <tr key={row.date}>
                      <td className="mono-cell" style={{ fontWeight: 600 }}>
                        {row.date}
                      </td>
                      <td>
                        <span className="badge" style={{ fontWeight: 700 }}>
                          <Users size={12} />
                          <span>{row.groupsPosted} groups</span>
                        </span>
                      </td>
                      <td>
                        <span
                          className={`badge ${row.commentsSent > 0 ? 'badge-posted' : ''}`}
                          style={{ fontWeight: 600 }}
                        >
                          <MessageSquare size={12} />
                          <span>
                            {row.commentsSent} comments {row.likesGiven > 0 ? `(${row.likesGiven} likes)` : ''}
                          </span>
                        </span>
                      </td>
                      <td>
                        <span
                          className={`badge ${row.friendsAdded > 0 ? 'badge-posted' : ''}`}
                          style={{ fontWeight: 600 }}
                        >
                          <UserCheck size={12} />
                          <span>
                            {row.friendsAdded >= 0 ? `+${row.friendsAdded}` : row.friendsAdded} gained
                            {row.friendRequestsSent > 0 ? ` / ${row.friendRequestsSent} sent` : ''}
                          </span>
                        </span>
                      </td>
                      <td>
                        <strong>{row.totalEngagement.toLocaleString()}</strong>
                      </td>
                      <td className="mono-cell">
                        {row.totalReach > 0 ? row.totalReach.toLocaleString() : '—'}
                      </td>
                      <td>
                        {row.score >= 50 ? (
                          <span className="badge badge-posted" style={{ fontWeight: 700 }}>
                            <Flame size={12} />
                            <span>High Impact</span>
                          </span>
                        ) : row.score >= 15 ? (
                          <span className="badge badge-pending" style={{ fontWeight: 600 }}>
                            <Activity size={12} />
                            <span>Moderate</span>
                          </span>
                        ) : (
                          <span className="badge" style={{ color: 'var(--text-muted)' }}>
                            <span>Standard</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 2. PUBLISHED POST ANALYTICS (TOP 5 WITH PAGINATION & MANDATORY ENGAGEMENT SORTING) */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <span className="step-badge">
              <BarChart3 size={15} />
            </span>
            <div>
              <h2 className="card-title">
                Published Post Analytics (Hourly Auto-Tracking · Top 5 Engagement)
              </h2>
              <p className="card-desc">
                Posts are strictly sorted by interaction and engagement. Showing 5 posts per page with pagination below.
              </p>
            </div>
          </div>

          <div className="toolbar-group">
            {isRefreshing ? (
              <button type="button" className="btn btn-sm btn-danger" onClick={onStopJob}>
                <Square size={14} />
                <span>
                  Stop ({Math.min(runtime.currentIndex + 1, runtime.totalSelected)}/
                  {runtime.totalSelected})
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={isBusyOther || posts.length === 0}
                onClick={onRefreshAnalytics}
              >
                <RefreshCw size={14} />
                <span>Refresh Analytics Now</span>
              </button>
            )}
          </div>
        </div>

        <div className="card-body">
          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-value">{posts.length}</div>
              <div className="metric-label">Tracked Posts</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--brand-primary)' }}>
                {totalLikes.toLocaleString()}
              </div>
              <div className="metric-label">Likes / Reactions</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--success-text)' }}>
                {totalComments.toLocaleString()}
              </div>
              <div className="metric-label">Comments</div>
            </div>
            <div className="metric-box">
              <div className="metric-value">{totalShares.toLocaleString()}</div>
              <div className="metric-label">Shares</div>
            </div>
            <div className="metric-box">
              <div className="metric-value">
                {knownReachPosts.length > 0 ? totalReach.toLocaleString() : 'N/A'}
              </div>
              <div className="metric-label">Visible Reach</div>
            </div>
          </div>

          <div className="banner banner-info">
            <div className="toolbar">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                <Clock size={14} />
                <span>
                  Last hourly check: <strong>{formatTime(runtime.lastAnalyticsAt)}</strong> · Next scheduled check:{' '}
                  <strong>{formatTime(runtime.nextAnalyticsAt)}</strong>
                </span>
              </span>
            </div>
          </div>

          {sortedPostsByEngagement.length === 0 ? (
            <div className="empty-state">
              <BarChart3 size={28} />
              <div style={{ fontSize: 14, fontWeight: 600 }}>No published posts tracked yet</div>
              <span style={{ fontSize: 12.5 }}>
                Run a campaign and every published post URL will be saved here automatically for hourly engagement tracking.
              </span>
            </div>
          ) : (
            <>
              {/* Top 5 Posts Slice */}
              <div className="analytics-list">
                {currentPostsSlice.map((post, sliceIdx) => {
                  const globalRank = startPostIndex + sliceIdx + 1;
                  const isDirectPost = /\/groups\/[^/]+\/(?:posts|permalink)\//i.test(post.postUrl || '');
                  const score = calculatePostEngagement(post);

                  return (
                    <article key={post.id} className="analytics-card">
                      <div className="analytics-card-head">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span
                              className="rank-pill"
                              style={{
                                background: globalRank <= 3 ? 'var(--brand-soft)' : 'var(--bg-surface)',
                                color: globalRank <= 3 ? 'var(--brand-primary)' : 'var(--text-secondary)',
                                border: '1px solid var(--border-subtle)',
                                padding: '2px 8px',
                                borderRadius: 'var(--radius-pill)',
                                fontSize: 11.5,
                                fontWeight: 700
                              }}
                            >
                              Rank #{globalRank}
                            </span>
                            <div className="group-row-title">{post.groupName}</div>
                          </div>
                          <div className="group-row-sub">
                            Published {formatTime(post.publishedAt)} · Last checked {formatTime(post.lastCheckedAt)}
                          </div>
                        </div>

                        <div className="toolbar-group">
                          <span
                            className="badge badge-posted"
                            style={{ fontWeight: 700 }}
                            title="Engagement Score = Likes + (2 x Comments) + (3 x Shares)"
                          >
                            <Flame size={12} />
                            <span>Score: {score}</span>
                          </span>

                          <span className={`badge ${post.status === 'posted' ? 'badge-posted' : 'badge-approval'}`}>
                            {post.status === 'posted' ? 'Published' : 'Pending Approval'}
                          </span>

                          <button
                            type="button"
                            className="btn btn-icon"
                            style={{ width: 28, height: 28 }}
                            title="Copy post link"
                            onClick={() => void handleCopy(post.id, post.postUrl)}
                          >
                            <Copy size={13} />
                          </button>

                          <a
                            href={post.postUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-sm"
                          >
                            <ExternalLink size={13} />
                            <span>
                              {copiedId === post.id ? 'Copied' : isDirectPost ? 'Open Post' : 'Open Group'}
                            </span>
                          </a>

                          <button
                            type="button"
                            className="btn btn-icon"
                            style={{ width: 28, height: 28 }}
                            title="Remove from analytics"
                            onClick={() => onDeletePost(post.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="analytics-url-row">{post.postUrl}</div>

                      {post.messageSnippet && (
                        <div className="analytics-snippet">{post.messageSnippet}</div>
                      )}

                      <div className="analytics-stats-row">
                        <div className="analytics-stat">
                          <Heart size={14} />
                          <span>{post.likes.toLocaleString()} Likes</span>
                        </div>
                        <div className="analytics-stat">
                          <MessageSquare size={14} />
                          <span>{post.comments.toLocaleString()} Comments</span>
                        </div>
                        <div className="analytics-stat">
                          <Share2 size={14} />
                          <span>{post.shares.toLocaleString()} Shares</span>
                        </div>
                        <div className="analytics-stat">
                          <Eye size={14} />
                          <span>
                            {typeof post.reach === 'number'
                              ? `${post.reach.toLocaleString()} Reach`
                              : 'Reach unavailable'}
                          </span>
                        </div>
                      </div>

                      {Array.isArray(post.history) && post.history.length > 0 && (
                        <div className="history-strip">
                          {post.history.slice(-5).map((snap, i) => (
                            <span key={`${post.id}-${i}`} className="badge">
                              {new Date(snap.checkedAt).toLocaleTimeString([], {
                                hour12: false,
                                hour: '2-digit',
                                minute: '2-digit'
                              })}{' '}
                              · {snap.likes}L / {snap.comments}C / {snap.shares}S
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              {/* PAGINATION CONTROLS (NUMBERED BUTTONS AT THE BOTTOM) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                  padding: '14px 4px 4px',
                  borderTop: '1px solid var(--border-subtle)'
                }}
              >
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Showing{' '}
                  <strong>
                    {startPostIndex + 1}–{Math.min(startPostIndex + POSTS_PER_PAGE, sortedPostsByEngagement.length)}
                  </strong>{' '}
                  of <strong>{sortedPostsByEngagement.length}</strong> posts (5 per page · Ranked by engagement)
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={safePostPage <= 1}
                    onClick={() => setPostPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>

                  {Array.from({ length: totalPostPages }, (_, i) => i + 1).map((pg) => {
                    const isCurrent = pg === safePostPage;
                    return (
                      <button
                        key={pg}
                        type="button"
                        className={`btn btn-sm ${isCurrent ? 'btn-primary' : ''}`}
                        style={{ minWidth: 32, padding: '4px 8px', fontWeight: isCurrent ? 700 : 500 }}
                        onClick={() => setPostPage(pg)}
                      >
                        {pg}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={safePostPage >= totalPostPages}
                    onClick={() => setPostPage((p) => Math.min(totalPostPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* 3. FRIENDS GROWTH & CONVERSION ANALYTICS CARD */}
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <span className="step-badge">
              <TrendingUp size={15} />
            </span>
            <div>
              <h2 className="card-title">Friends Growth &amp; Request Analytics</h2>
              <p className="card-desc">
                Daily summary of current friends count, requests sent, net growth, and conversion percentages.
              </p>
            </div>
          </div>

          <div className="toolbar-group">
            <a href="/api/friends/csv" className="btn btn-sm" download>
              <Download size={14} />
              <span>Export Friends CSV</span>
            </a>
            <button type="button" className="btn btn-sm btn-primary" onClick={onOpenFriendsTab}>
              <UserPlus size={14} />
              <span>Open Add Friends</span>
            </button>
          </div>
        </div>

        <div className="card-body">
          <div className="metrics-grid metrics-grid-5">
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--brand-primary)' }}>
                {friendSummary.currentFriendsCount !== null
                  ? friendSummary.currentFriendsCount.toLocaleString()
                  : 'Not synced'}
              </div>
              <div className="metric-label">Current Friends</div>
            </div>
            <div className="metric-box">
              <div className="metric-value">{friendSummary.sentToday}</div>
              <div className="metric-label">Sent Today</div>
            </div>
            <div className="metric-box">
              <div className="metric-value">{friendSummary.totalSent.toLocaleString()}</div>
              <div className="metric-label">Total Requests Sent</div>
            </div>
            <div className="metric-box">
              <div
                className="metric-value"
                style={{
                  color: friendSummary.totalGained >= 0 ? 'var(--success-text)' : 'var(--danger-text)'
                }}
              >
                {friendSummary.totalGained >= 0
                  ? `+${friendSummary.totalGained.toLocaleString()}`
                  : friendSummary.totalGained.toLocaleString()}
                {friendSummary.totalGrowthPct !== null && (
                  <span className="metric-sub-pct">
                    {' '}
                    ({friendSummary.totalGrowthPct >= 0 ? '+' : ''}
                    {friendSummary.totalGrowthPct}%)
                  </span>
                )}
              </div>
              <div className="metric-label">Total Increase</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--success-text)' }}>
                {friendSummary.overallAcceptancePct !== null
                  ? `${friendSummary.overallAcceptancePct}%`
                  : 'N/A'}
              </div>
              <div className="metric-label">Acceptance Rate</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
