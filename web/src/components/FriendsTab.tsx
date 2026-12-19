import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coffee,
  Download,
  ExternalLink,
  Filter,
  Globe,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Square,
  Trash2,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Zap
} from 'lucide-react';
import type {
  EnginePhase,
  FriendAutomationSettings,
  FriendSourceMode,
  FriendsStoreState,
  GroupTarget,
  RuntimeState
} from '../types';
import { summarizeFriendsAnalytics } from '../utils/friendsMetrics';
import { BrowserPreviewCard } from './BrowserPreviewCard';

interface FriendsTabProps {
  friends: FriendsStoreState;
  groups: GroupTarget[];
  runtime: RuntimeState;
  busyBrowser: boolean;
  onUpdateSettings: (patch: Partial<FriendAutomationSettings>, immediate?: boolean) => void;
  onSetManualCount: (count: number, resetBaseline?: boolean) => Promise<void>;
  onSyncCount: () => void;
  onStartAdding: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onClearHistory: (resetStats: boolean) => void;
  onLaunchBrowser: () => void;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTE_STEP_OPTIONS = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];

const FRIEND_PIPELINE: { key: string; label: string }[] = [
  { key: 'friends_count', label: 'Count' },
  { key: 'friends_navigate', label: 'Source' },
  { key: 'friends_send', label: 'Add' },
  { key: 'friends_wait', label: 'Pacing' },
  { key: 'friends_break', label: 'Break' }
];

function pipelineIndex(phase: EnginePhase): number {
  if (phase === 'friends_count') return 0;
  if (phase === 'friends_navigate') return 1;
  if (phase === 'friends_send') return 2;
  if (phase === 'friends_wait') return 3;
  if (phase === 'friends_break') return 4;
  return -1;
}

function formatDateTime(iso: string | null | undefined): string {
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

export function FriendsTab({
  friends,
  groups,
  runtime,
  busyBrowser,
  onUpdateSettings,
  onSetManualCount,
  onSyncCount,
  onStartAdding,
  onPause,
  onResume,
  onStop,
  onClearHistory,
  onLaunchBrowser
}: FriendsTabProps) {
  const settings = friends.settings;
  const metrics = useMemo(() => summarizeFriendsAnalytics(friends), [friends]);

  const [editingCount, setEditingCount] = useState(false);
  const [manualCountInput, setManualCountInput] = useState(
    friends.currentFriendsCount !== null ? String(friends.currentFriendsCount) : ''
  );
  const [resetBaselineOnSave, setResetBaselineOnSave] = useState(false);

  const isPausedFriends =
    runtime.friendsStatus === 'paused' ||
    (runtime.status === 'paused' &&
      !String(runtime.phase || '').startsWith('comments_') &&
      !String(runtime.phase || '').startsWith('social_'));

  const isAdding =
    runtime.friendsStatus === 'adding_friends' ||
    runtime.friendsStatus === 'friends_break' ||
    runtime.friendsStatus === 'friends_navigate' ||
    runtime.friendsStatus === 'friends_count' ||
    isPausedFriends ||
    runtime.status === 'adding_friends' ||
    runtime.status === 'friends_break' ||
    runtime.status === 'syncing_friends_count';

  const isFriendsRunning = isAdding;

  const effectiveFriendsStatus =
    runtime.friendsStatus && runtime.friendsStatus !== 'idle'
      ? runtime.friendsStatus
      : isFriendsRunning
        ? runtime.status
        : 'idle';

  const friendsCountdown = runtime.friendsCountdownSeconds ?? runtime.countdownSeconds;
  const isBusyOther = false;

  const [schedHour = '09', schedMinute = '00'] = (settings.scheduleTime || '09:00').split(':');
  const minuteOptions = useMemo(() => {
    if (MINUTE_STEP_OPTIONS.includes(schedMinute)) return MINUTE_STEP_OPTIONS;
    return [...MINUTE_STEP_OPTIONS, schedMinute].sort();
  }, [schedMinute]);

  const urlGroups = useMemo(
    () =>
      groups
        .filter((g) => g.type === 'url')
        .sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0)),
    [groups]
  );

  const sortedDailyStats = useMemo(
    () => [...(friends.dailyStats || [])].sort((a, b) => b.date.localeCompare(a.date)),
    [friends.dailyStats]
  );

  const chartDays = useMemo(() => {
    const asc = [...(friends.dailyStats || [])].sort((a, b) => a.date.localeCompare(b.date));
    return asc.slice(-14);
  }, [friends.dailyStats]);

  const maxChartBar = useMemo(() => {
    let maxVal = 1;
    for (const d of chartDays) {
      maxVal = Math.max(maxVal, d.requestsSent || 0, Math.max(0, d.friendsGained || 0));
    }
    return maxVal;
  }, [chartDays]);

  const runStats = runtime.friendsRun || {
    target: settings.targetCountPerRun,
    sent: 0,
    skipped: 0,
    failed: 0,
    sentSinceBreak: 0,
    currentCandidate: ''
  };

  const progressPct =
    runStats.target > 0
      ? Math.min(100, Math.round((runStats.sent / runStats.target) * 100))
      : 0;

  const activeStep = pipelineIndex(runtime.phase);

  const saveManualCount = async () => {
    const parsed = Number.parseInt(manualCountInput.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    await onSetManualCount(parsed, resetBaselineOnSave);
    setEditingCount(false);
    setResetBaselineOnSave(false);
  };

  const updateSourceMode = (sourceMode: FriendSourceMode) => {
    onUpdateSettings({ sourceMode }, true);
  };

  return (
    <main className="workspace">
      <div className="col-main">
        {/* Card 1: Friends Overview & Sync */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge">
                <Users size={15} />
              </span>
              <div>
                <h2 className="card-title">Friends Growth Overview</h2>
                <p className="card-desc">
                  Track your current friend count, daily sent requests, net increase, and acceptance conversion.
                </p>
              </div>
            </div>

            <div className="toolbar-group">
              <button
                type="button"
                className="btn btn-sm"
                disabled={isAdding || isBusyOther}
                onClick={() => {
                  setManualCountInput(
                    friends.currentFriendsCount !== null ? String(friends.currentFriendsCount) : ''
                  );
                  setEditingCount((v) => !v);
                }}
              >
                <Sliders size={14} />
                <span>{editingCount ? 'Cancel Edit' : 'Set Count'}</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={isAdding || isBusyOther}
                onClick={onSyncCount}
              >
                <RefreshCw size={14} />
                <span>
                  {runtime.status === 'syncing_friends_count' ? 'Syncing…' : 'Sync Current Friends'}
                </span>
              </button>
            </div>
          </div>

          <div className="card-body">
            {editingCount && (
              <div className="banner banner-info" style={{ gap: 10 }}>
                <div className="toolbar" style={{ width: '100%', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <label className="field-label" htmlFor="manual-friends-count">
                      Current Facebook Friends Count
                    </label>
                    <input
                      id="manual-friends-count"
                      type="number"
                      min={0}
                      max={10000000}
                      className="input"
                      placeholder="e.g. 1240"
                      value={manualCountInput}
                      onChange={(e) => setManualCountInput(e.target.value)}
                    />
                  </div>
                  <label className="toggle-chip" style={{ alignSelf: 'flex-end' }}>
                    <input
                      type="checkbox"
                      checked={resetBaselineOnSave}
                      onChange={(e) => setResetBaselineOnSave(e.target.checked)}
                    />
                    <span>Set as Growth Baseline</span>
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    style={{ alignSelf: 'flex-end' }}
                    onClick={() => void saveManualCount()}
                  >
                    <CheckCircle2 size={14} />
                    <span>Save Count</span>
                  </button>
                </div>
              </div>
            )}

            <div className="metrics-grid metrics-grid-5">
              <div className="metric-box">
                <div className="metric-value" style={{ color: 'var(--brand-primary)' }}>
                  {metrics.currentFriendsCount !== null
                    ? metrics.currentFriendsCount.toLocaleString()
                    : 'Not synced'}
                </div>
                <div className="metric-label">Current Friends</div>
              </div>
              <div className="metric-box">
                <div
                  className="metric-value"
                  style={{
                    color: metrics.totalGained >= 0 ? 'var(--success-text)' : 'var(--danger-text)'
                  }}
                >
                  {metrics.totalGained >= 0 ? `+${metrics.totalGained.toLocaleString()}` : metrics.totalGained.toLocaleString()}
                  {metrics.totalGrowthPct !== null && (
                    <span className="metric-sub-pct"> ({metrics.totalGrowthPct >= 0 ? '+' : ''}{metrics.totalGrowthPct}%)</span>
                  )}
                </div>
                <div className="metric-label">Total Net Growth</div>
              </div>
              <div className="metric-box">
                <div className="metric-value">
                  {metrics.sentToday} / {metrics.dailyLimit}
                </div>
                <div className="metric-label">Sent Today ({metrics.todayPctOfLimit}%)</div>
              </div>
              <div className="metric-box">
                <div className="metric-value" style={{ color: 'var(--success-text)' }}>
                  {metrics.overallAcceptancePct !== null ? `${metrics.overallAcceptancePct}%` : 'N/A'}
                </div>
                <div className="metric-label">Acceptance Rate</div>
              </div>
              <div className="metric-box">
                <div className="metric-value" style={{ fontSize: 15 }}>
                  {settings.scheduleEnabled ? `Daily ${settings.scheduleTime}` : 'Off'}
                </div>
                <div className="metric-label">Auto Schedule</div>
              </div>
            </div>

            <div className="friends-meta-strip">
              <span>
                Last synced: <strong>{formatDateTime(friends.currentFriendsUpdatedAt)}</strong>
              </span>
              {metrics.baselineFriendsCount !== null && (
                <span>
                  Starting baseline: <strong>{metrics.baselineFriendsCount.toLocaleString()}</strong>
                </span>
              )}
              <span>
                Total sent all-time: <strong>{metrics.totalSent.toLocaleString()}</strong>
              </span>
              {settings.scheduleEnabled && runtime.nextScheduledFriendsAt && (
                <span>
                  Next scheduled run: <strong>{formatDateTime(runtime.nextScheduledFriendsAt)}</strong>
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Card 2: Automation, Rest Breaks & Daily Schedule */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge">1</span>
              <div>
                <h2 className="card-title">Automation, Rest Breaks &amp; Daily Schedule</h2>
                <p className="card-desc">
                  Control how many friend requests to send, delay intervals, rest breaks, and daily auto-run hour.
                </p>
              </div>
            </div>
          </div>

          <div className="card-body">
            <div className="friends-settings-grid">
              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-target-count">
                    Friends to Add per Run
                  </label>
                  <span className="field-hint">1–200</span>
                </div>
                <input
                  id="fr-target-count"
                  type="number"
                  min={1}
                  max={200}
                  disabled={isAdding}
                  className="input"
                  value={settings.targetCountPerRun}
                  onChange={(e) =>
                    onUpdateSettings({
                      targetCountPerRun: Math.max(1, Math.min(200, Number(e.target.value) || 1))
                    })
                  }
                />
                <div className="preset-row">
                  {[10, 20, 30, 50].map((val) => (
                    <button
                      key={val}
                      type="button"
                      disabled={isAdding}
                      className={`preset-chip ${settings.targetCountPerRun === val ? 'is-selected' : ''}`}
                      onClick={() => onUpdateSettings({ targetCountPerRun: val }, true)}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-daily-limit">
                    Daily Safety Limit
                  </label>
                  <span className="field-hint">Max / day</span>
                </div>
                <input
                  id="fr-daily-limit"
                  type="number"
                  min={1}
                  max={500}
                  disabled={isAdding}
                  className="input"
                  value={settings.dailyLimit}
                  onChange={(e) =>
                    onUpdateSettings({
                      dailyLimit: Math.max(1, Math.min(500, Number(e.target.value) || 1))
                    })
                  }
                />
                <div className="preset-row">
                  {[25, 40, 60, 100].map((val) => (
                    <button
                      key={val}
                      type="button"
                      disabled={isAdding}
                      className={`preset-chip ${settings.dailyLimit === val ? 'is-selected' : ''}`}
                      onClick={() => onUpdateSettings({ dailyLimit: val }, true)}
                    >
                      {val}/day
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-delay-min">
                    Min Delay Between Requests (s)
                  </label>
                  <span className="field-hint">Min 5s</span>
                </div>
                <input
                  id="fr-delay-min"
                  type="number"
                  min={5}
                  max={120}
                  disabled={isAdding}
                  className="input"
                  value={settings.delayMinSeconds}
                  onChange={(e) => {
                    const minVal = Math.max(5, Math.min(120, Number(e.target.value) || 5));
                    onUpdateSettings({
                      delayMinSeconds: minVal,
                      delayMaxSeconds: Math.max(minVal, settings.delayMaxSeconds)
                    });
                  }}
                />
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-delay-max">
                    Max Delay Between Requests (s)
                  </label>
                  <span className="field-hint">Random jitter</span>
                </div>
                <input
                  id="fr-delay-max"
                  type="number"
                  min={settings.delayMinSeconds}
                  max={180}
                  disabled={isAdding}
                  className="input"
                  value={settings.delayMaxSeconds}
                  onChange={(e) =>
                    onUpdateSettings({
                      delayMaxSeconds: Math.max(
                        settings.delayMinSeconds,
                        Math.min(180, Number(e.target.value) || settings.delayMinSeconds)
                      )
                    })
                  }
                />
              </div>
            </div>

            <div className="section-divider" />

            {/* Rest break period (فترة الاستراحة) */}
            <div className="friends-subhead">
              <Coffee size={15} />
              <span>Rest Break Configuration</span>
            </div>

            <div className="friends-settings-grid">
              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-break-after">
                    Take a Rest Break After Every (Requests)
                  </label>
                  <span className="field-hint">0 = disabled</span>
                </div>
                <input
                  id="fr-break-after"
                  type="number"
                  min={0}
                  max={100}
                  disabled={isAdding}
                  className="input"
                  value={settings.breakAfterCount}
                  onChange={(e) =>
                    onUpdateSettings({
                      breakAfterCount: Math.max(0, Math.min(100, Number(e.target.value) || 0))
                    })
                  }
                />
                <div className="preset-row">
                  {[
                    { label: 'Off', v: 0 },
                    { label: 'Every 5', v: 5 },
                    { label: 'Every 10', v: 10 },
                    { label: 'Every 15', v: 15 },
                    { label: 'Every 20', v: 20 }
                  ].map((p) => (
                    <button
                      key={p.v}
                      type="button"
                      disabled={isAdding}
                      className={`preset-chip ${settings.breakAfterCount === p.v ? 'is-selected' : ''}`}
                      onClick={() => onUpdateSettings({ breakAfterCount: p.v }, true)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-break-dur">
                    Rest Break Duration (seconds)
                  </label>
                  <span className="field-hint">
                    {Math.round((settings.breakDurationSeconds / 60) * 10) / 10} min
                  </span>
                </div>
                <input
                  id="fr-break-dur"
                  type="number"
                  min={15}
                  max={1800}
                  disabled={isAdding || settings.breakAfterCount === 0}
                  className="input"
                  value={settings.breakDurationSeconds}
                  onChange={(e) =>
                    onUpdateSettings({
                      breakDurationSeconds: Math.max(15, Math.min(1800, Number(e.target.value) || 60))
                    })
                  }
                />
                <div className="preset-row">
                  {[
                    { label: '1 min', v: 60 },
                    { label: '2 min', v: 120 },
                    { label: '5 min', v: 300 },
                    { label: '10 min', v: 600 }
                  ].map((p) => (
                    <button
                      key={p.v}
                      type="button"
                      disabled={isAdding || settings.breakAfterCount === 0}
                      className={`preset-chip ${settings.breakDurationSeconds === p.v ? 'is-selected' : ''}`}
                      onClick={() => onUpdateSettings({ breakDurationSeconds: p.v }, true)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="section-divider" />

            {/* Daily Automation Schedule (أتمتة كل يوم مع الساعة) */}
            <div className="friends-subhead">
              <CalendarClock size={15} />
              <span>Daily Automatic Run Schedule</span>
            </div>

            <div className="schedule-row">
              <label className={`toggle-card ${settings.scheduleEnabled ? 'is-active' : ''}`}>
                <input
                  type="checkbox"
                  checked={settings.scheduleEnabled}
                  onChange={(e) => onUpdateSettings({ scheduleEnabled: e.target.checked }, true)}
                />
                <div>
                  <div className="mode-option-title">Run Automatically Every Day</div>
                  <div className="mode-option-desc">
                    Triggers the configured batch daily at your chosen local hour when the server is running.
                  </div>
                </div>
              </label>

              <div className="schedule-time-pickers">
                <div className="field" style={{ minWidth: 96 }}>
                  <label className="field-label" htmlFor="sched-hour">
                    Hour (24h)
                  </label>
                  <select
                    id="sched-hour"
                    className="input"
                    value={schedHour}
                    onChange={(e) =>
                      onUpdateSettings(
                        { scheduleTime: `${e.target.value}:${schedMinute}` },
                        true
                      )
                    }
                  >
                    {HOURS.map((h) => (
                      <option key={h} value={h}>
                        {h}:00
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field" style={{ minWidth: 96 }}>
                  <label className="field-label" htmlFor="sched-minute">
                    Minute
                  </label>
                  <select
                    id="sched-minute"
                    className="input"
                    value={schedMinute}
                    onChange={(e) =>
                      onUpdateSettings(
                        { scheduleTime: `${schedHour}:${e.target.value}` },
                        true
                      )
                    }
                  >
                    {minuteOptions.map((m) => (
                      <option key={m} value={m}>
                        :{m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {settings.scheduleEnabled && (
              <div className="banner banner-info">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                  <Clock size={14} />
                  <span>
                    Scheduled daily at <strong>{settings.scheduleTime}</strong> ·{' '}
                    Next run: <strong>{formatDateTime(runtime.nextScheduledFriendsAt)}</strong>
                    {settings.lastScheduledRunDate && (
                      <> · Last auto-run date: <strong>{settings.lastScheduledRunDate}</strong></>
                    )}
                  </span>
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Card 3: Source & Smart Helper Controls */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge">2</span>
              <div>
                <h2 className="card-title">Target Source &amp; Smart Helpers</h2>
                <p className="card-desc">
                  Choose where to find people and filter by mutual friends, profile photo, or keywords.
                </p>
              </div>
            </div>
          </div>

          <div className="card-body">
            <div className="mode-grid mode-grid-3">
              <button
                type="button"
                disabled={isAdding}
                className={`mode-option ${settings.sourceMode === 'suggestions' ? 'is-active' : ''}`}
                onClick={() => updateSourceMode('suggestions')}
              >
                <UserPlus size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div className="mode-option-title">Friend Suggestions</div>
                  <div className="mode-option-desc">People You May Know list on Facebook.</div>
                </div>
              </button>

              <button
                type="button"
                disabled={isAdding}
                className={`mode-option ${settings.sourceMode === 'group_members' ? 'is-active' : ''}`}
                onClick={() => updateSourceMode('group_members')}
              >
                <Users size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div className="mode-option-title">Group Members</div>
                  <div className="mode-option-desc">Target members inside a joined group.</div>
                </div>
              </button>

              <button
                type="button"
                disabled={isAdding}
                className={`mode-option ${settings.sourceMode === 'search' ? 'is-active' : ''}`}
                onClick={() => updateSourceMode('search')}
              >
                <Search size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div className="mode-option-title">People Search</div>
                  <div className="mode-option-desc">Search Facebook People by city or interest.</div>
                </div>
              </button>
            </div>

            {settings.sourceMode === 'group_members' && (
              <div className="friends-settings-grid">
                <div className="field">
                  <label className="field-label" htmlFor="fr-group-select">
                    Pick from Imported Groups
                  </label>
                  <select
                    id="fr-group-select"
                    className="input"
                    disabled={isAdding}
                    value={urlGroups.some((g) => g.value === settings.sourceGroupUrl) ? settings.sourceGroupUrl : ''}
                    onChange={(e) => {
                      if (e.target.value) onUpdateSettings({ sourceGroupUrl: e.target.value }, true);
                    }}
                  >
                    <option value="">-- Choose an imported group ({urlGroups.length}) --</option>
                    {urlGroups.map((g) => (
                      <option key={g.id} value={g.value}>
                        {g.name || g.value}
                        {typeof g.memberCount === 'number' ? ` (${g.memberCount.toLocaleString()} members)` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="fr-group-url">
                    Or Paste Group URL
                  </label>
                  <input
                    id="fr-group-url"
                    type="text"
                    disabled={isAdding}
                    className="input"
                    placeholder="https://www.facebook.com/groups/..."
                    value={settings.sourceGroupUrl}
                    onChange={(e) => onUpdateSettings({ sourceGroupUrl: e.target.value })}
                  />
                </div>
              </div>
            )}

            {settings.sourceMode === 'search' && (
              <div className="field">
                <label className="field-label" htmlFor="fr-search-query">
                  People Search Query
                </label>
                <input
                  id="fr-search-query"
                  type="text"
                  dir="auto"
                  disabled={isAdding}
                  className="input"
                  placeholder="e.g. Ghardaia, Real Estate, Developer..."
                  value={settings.searchQuery}
                  onChange={(e) => onUpdateSettings({ searchQuery: e.target.value })}
                />
              </div>
            )}

            <div className="section-divider" />

            <div className="friends-subhead">
              <Filter size={15} />
              <span>Smart Filtering &amp; Account Safety Helpers</span>
            </div>

            <div className="friends-settings-grid">
              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-min-mutual">
                    Minimum Mutual Friends
                  </label>
                  <span className="field-hint">Higher = higher acceptance</span>
                </div>
                <select
                  id="fr-min-mutual"
                  className="input"
                  disabled={isAdding}
                  value={settings.minMutualFriends}
                  onChange={(e) =>
                    onUpdateSettings({ minMutualFriends: Number(e.target.value) || 0 }, true)
                  }
                >
                  <option value={0}>0+ (Any person)</option>
                  <option value={1}>1+ mutual friend</option>
                  <option value={3}>3+ mutual friends</option>
                  <option value={5}>5+ mutual friends</option>
                  <option value={10}>10+ mutual friends</option>
                </select>
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-max-scrolls">
                    Max Page Scrolls per Run
                  </label>
                  <span className="field-hint">1–50 rounds</span>
                </div>
                <input
                  id="fr-max-scrolls"
                  type="number"
                  min={1}
                  max={50}
                  disabled={isAdding}
                  className="input"
                  value={settings.maxScrolls}
                  onChange={(e) =>
                    onUpdateSettings({
                      maxScrolls: Math.max(1, Math.min(50, Number(e.target.value) || 15))
                    })
                  }
                />
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-include-kw">
                    Include Keywords (optional)
                  </label>
                  <span className="field-hint">Comma-separated</span>
                </div>
                <input
                  id="fr-include-kw"
                  type="text"
                  dir="auto"
                  disabled={isAdding}
                  className="input"
                  placeholder="e.g. الجزائر, غرداية, Algiers"
                  value={settings.includeKeywords}
                  onChange={(e) => onUpdateSettings({ includeKeywords: e.target.value })}
                />
              </div>

              <div className="field">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="fr-exclude-kw">
                    Exclude Keywords (optional)
                  </label>
                  <span className="field-hint">Comma-separated</span>
                </div>
                <input
                  id="fr-exclude-kw"
                  type="text"
                  dir="auto"
                  disabled={isAdding}
                  className="input"
                  placeholder="e.g. bot, shop, store, ads"
                  value={settings.excludeKeywords}
                  onChange={(e) => onUpdateSettings({ excludeKeywords: e.target.value })}
                />
              </div>
            </div>

            <div className="friends-toggles-row">
              <label className="toggle-chip">
                <input
                  type="checkbox"
                  disabled={isAdding}
                  checked={settings.skipSentBefore}
                  onChange={(e) => onUpdateSettings({ skipSentBefore: e.target.checked }, true)}
                />
                <span>Skip Already Contacted ({friends.sentHistory.length} remembered)</span>
              </label>

              <label className="toggle-chip">
                <input
                  type="checkbox"
                  disabled={isAdding}
                  checked={settings.skipNoPhoto}
                  onChange={(e) => onUpdateSettings({ skipNoPhoto: e.target.checked }, true)}
                />
                <span>Skip Profiles Without Avatar Photo</span>
              </label>

              {friends.sentHistory.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={isAdding}
                  onClick={() => onClearHistory(false)}
                >
                  <Trash2 size={13} />
                  <span>Clear Sent Cache</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Card 4: Daily Friends Analytics */}
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge">
                <BarChart3 size={15} />
              </span>
              <div>
                <h2 className="card-title">Friends Daily Analytics &amp; Acceptance Rates</h2>
                <p className="card-desc">
                  Daily breakdown of requests sent, friend count increase, growth percentage, and estimated acceptance ratio.
                </p>
              </div>
            </div>

            <div className="toolbar-group">
              <a href="/api/friends/csv" className="btn btn-sm" download>
                <Download size={14} />
                <span>Export CSV</span>
              </a>
              {sortedDailyStats.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={isAdding}
                  onClick={() => onClearHistory(true)}
                >
                  <Trash2 size={13} />
                  <span>Reset Stats</span>
                </button>
              )}
            </div>
          </div>

          <div className="card-body">
            {chartDays.length === 0 ? (
              <div className="empty-state">
                <TrendingUp size={28} />
                <div style={{ fontSize: 14, fontWeight: 600 }}>No daily friend analytics recorded yet</div>
                <span style={{ fontSize: 12.5 }}>
                  Sync your current friends count and run Add Friends automation to track daily requests, growth, and rates here.
                </span>
              </div>
            ) : (
              <>
                <div className="friends-chart-wrap">
                  <div className="friends-chart-legend">
                    <span className="legend-item">
                      <span className="legend-swatch is-sent" /> Requests Sent
                    </span>
                    <span className="legend-item">
                      <span className="legend-swatch is-gained" /> Net Friends Gained
                    </span>
                  </div>

                  <div className="friends-chart-bars">
                    {chartDays.map((day) => {
                      const sentH = Math.max(4, Math.round(((day.requestsSent || 0) / maxChartBar) * 100));
                      const gainH =
                        day.friendsGained > 0
                          ? Math.max(4, Math.round((day.friendsGained / maxChartBar) * 100))
                          : 0;
                      return (
                        <div
                          key={day.date}
                          className="friends-chart-col"
                          title={`${day.date}: ${day.requestsSent} sent, ${day.friendsGained >= 0 ? '+' : ''}${day.friendsGained} friends`}
                        >
                          <div className="friends-chart-pair">
                            <div
                              className="friends-bar is-sent"
                              style={{ height: `${day.requestsSent > 0 ? sentH : 2}%` }}
                            />
                            <div
                              className="friends-bar is-gained"
                              style={{ height: `${gainH > 0 ? gainH : 2}%` }}
                            />
                          </div>
                          <div className="friends-chart-val">{day.requestsSent}</div>
                          <div className="friends-chart-date">{day.date.slice(5)}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="table-scroll">
                  <table className="stats-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Sent</th>
                        <th>Skipped</th>
                        <th>Friends Start → End</th>
                        <th>Net Increase</th>
                        <th>List Growth %</th>
                        <th>Acceptance Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedDailyStats.map((row) => (
                        <tr key={row.date}>
                          <td className="mono-cell">{row.date}</td>
                          <td>
                            <strong>{row.requestsSent}</strong>
                          </td>
                          <td>{row.skipped}</td>
                          <td className="mono-cell">
                            {row.friendsCountStart !== null ? row.friendsCountStart.toLocaleString() : '—'}
                            {' → '}
                            {row.friendsCountEnd !== null ? row.friendsCountEnd.toLocaleString() : '—'}
                          </td>
                          <td>
                            <span
                              className={`badge ${
                                row.friendsGained > 0
                                  ? 'badge-posted'
                                  : row.friendsGained < 0
                                    ? 'badge-skipped'
                                    : ''
                              }`}
                            >
                              {row.friendsGained >= 0 ? `+${row.friendsGained}` : row.friendsGained}
                            </span>
                          </td>
                          <td>
                            {row.listGrowthPct !== null
                              ? `${row.listGrowthPct >= 0 ? '+' : ''}${row.listGrowthPct}%`
                              : '—'}
                          </td>
                          <td>
                            {row.acceptanceRatePct !== null ? (
                              <span className="badge badge-approval">{row.acceptanceRatePct}%</span>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {friends.sentHistory.length > 0 && (
              <>
                <div className="section-divider" />
                <div className="friends-subhead">
                  <UserCheck size={15} />
                  <span>Recent Sent Requests ({friends.sentHistory.length})</span>
                </div>
                <div className="friends-history-list">
                  {friends.sentHistory.slice(0, 30).map((item) => (
                    <div key={item.id} className="friends-history-row">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="group-row-title" dir="auto">
                          {item.name}
                        </div>
                        <div className="group-row-sub">
                          {formatDateTime(item.sentAt)} · Source: {item.source}
                          {typeof item.mutualCount === 'number' && ` · ${item.mutualCount} mutual`}
                        </div>
                      </div>
                      <span className="badge badge-posted">Sent</span>
                      {item.profileUrl.startsWith('http') && (
                        <a
                          href={item.profileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-icon"
                          style={{ width: 28, height: 28 }}
                          title="Open profile"
                        >
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Right Column: Live Execution Deck & Preview */}
      <div className="col-side">
        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <span className="step-badge">3</span>
              <div>
                <h2 className="card-title">Friends Automation Control</h2>
                <p className="card-desc">
                  Run requests live, monitor rest breaks, and control execution.
                </p>
              </div>
            </div>
          </div>

          <div className="card-body">
            <div className="pipeline">
              {FRIEND_PIPELINE.map((step, idx) => (
                <div
                  key={step.key}
                  className={`pipe-step ${
                    activeStep === idx ? 'is-active' : activeStep > idx ? 'is-done' : ''
                  }`}
                >
                  {step.label}
                </div>
              ))}
            </div>

            {runtime.safetyAlert && (
              <div className="banner banner-danger">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700 }}>
                  <AlertTriangle size={15} />
                  <span>Auto-Stopped: Facebook Safety Warning</span>
                </span>
                <span style={{ fontSize: 12 }}>{runtime.safetyAlert}</span>
                <span style={{ fontSize: 11.5, opacity: 0.9 }}>
                  Give your account a cooldown rest before resuming friend requests.
                </span>
              </div>
            )}

            {effectiveFriendsStatus === 'friends_break' && friendsCountdown > 0 && (
              <div className="banner banner-warn">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                  <Coffee size={15} />
                  <span>Rest break active — resuming in {friendsCountdown}s</span>
                </span>
                <span style={{ fontSize: 12 }}>
                  Taking a scheduled pause after {settings.breakAfterCount} friend requests.
                </span>
              </div>
            )}

            {(effectiveFriendsStatus === 'adding_friends' || effectiveFriendsStatus === 'friends_wait') && friendsCountdown > 0 && (
              <div className="banner banner-info">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
                  <Clock size={14} />
                  <span>Pacing delay: next request in {friendsCountdown}s</span>
                </span>
              </div>
            )}

            <div>
              <div className="field-label-row" style={{ marginBottom: 6 }}>
                <span className="field-label" style={{ fontSize: 12 }}>
                  {isFriendsRunning
                    ? `Current: ${runtime.currentTargetLabel || runStats.currentCandidate || 'Running…'}`
                    : `Ready: ${settings.targetCountPerRun} requests (${metrics.sentToday}/${settings.dailyLimit} used today)`}
                </span>
                <span className="field-hint">
                  {runStats.sent}/{runStats.target || settings.targetCountPerRun} ({progressPct}%)
                </span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            <div className="metrics-grid">
              <div className="metric-box">
                <div className="metric-value" style={{ color: 'var(--success-text)' }}>
                  {runStats.sent}
                </div>
                <div className="metric-label">Run Sent</div>
              </div>
              <div className="metric-box">
                <div className="metric-value">{runStats.skipped}</div>
                <div className="metric-label">Run Skipped</div>
              </div>
            </div>

            <div className="banner banner-info" style={{ fontSize: 12 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <ShieldCheck size={14} />
                <span>Safety Guardrails Active</span>
              </span>
              <span>
                Random delay {settings.delayMinSeconds}–{settings.delayMaxSeconds}s
                {settings.breakAfterCount > 0
                  ? ` · ${settings.breakDurationSeconds}s break every ${settings.breakAfterCount} requests`
                  : ''}
                {' · '}Auto-stops if Facebook displays any limit notice.
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {!runtime.browserOpen && !isAdding && (
                <button
                  type="button"
                  className="btn"
                  disabled={busyBrowser}
                  onClick={onLaunchBrowser}
                >
                  <Globe size={15} />
                  <span>{busyBrowser ? 'Launching Browser…' : 'Open Facebook Browser First'}</span>
                </button>
              )}

              {!isFriendsRunning ? (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  disabled={isAdding || metrics.sentToday >= settings.dailyLimit}
                  onClick={onStartAdding}
                >
                  <UserPlus size={16} />
                  <span>
                    {metrics.sentToday >= settings.dailyLimit
                      ? 'Daily Limit Reached'
                      : `Start Adding Friends (${Math.min(settings.targetCountPerRun, Math.max(0, settings.dailyLimit - metrics.sentToday))})`}
                  </span>
                </button>
              ) : (
                <div className="toolbar" style={{ gap: 8 }}>
                  {isPausedFriends ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      onClick={onResume}
                    >
                      <Play size={14} />
                      <span>Resume</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      style={{ flex: 1 }}
                      onClick={onPause}
                    >
                      <Pause size={14} />
                      <span>Pause</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ flex: 1 }}
                    onClick={onStop}
                  >
                    <Square size={14} />
                    <span>Stop</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        <BrowserPreviewCard
          runtime={runtime}
          busyBrowser={busyBrowser}
          onLaunchBrowser={onLaunchBrowser}
        />

        <section className="card">
          <div className="card-header">
            <div className="card-title-group">
              <Activity size={16} />
              <div>
                <h2 className="card-title">Live Automation Log</h2>
                <p className="card-desc">Real-time friend sync, filters, breaks, and request events.</p>
              </div>
            </div>
          </div>
          <div className="card-body">
            <div className="log-feed" aria-live="polite">
              {runtime.logs.length === 0 ? (
                <div className="empty-state" style={{ padding: '18px 12px' }}>
                  <span style={{ fontSize: 12.5 }}>No events yet. Sync your friends count or start adding friends.</span>
                </div>
              ) : (
                runtime.logs.slice(0, 40).map((entry) => (
                  <div key={entry.id} className={`log-item is-${entry.level}`}>
                    <div className="log-head">
                      <span>{entry.message}</span>
                      <span className="log-time">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour12: false,
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit'
                        })}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

