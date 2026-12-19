import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Square,
  Terminal,
  Zap
} from 'lucide-react';
import type { CampaignMode, CampaignSession, EnginePhase, RuntimeState } from '../types';
import { BrowserPreviewCard } from './BrowserPreviewCard';

interface ExecutionDeckProps {
  mode: CampaignMode;
  delaySeconds: number;
  selectedCount: number;
  remainingInSession: number;
  completedInSession: number;
  activeSession: CampaignSession | null;
  hasContent: boolean;
  runtime: RuntimeState;
  busyBrowser: boolean;
  humanWarmupEnabled?: boolean;
  randomDelayEnabled?: boolean;
  spintaxEnabled?: boolean;
  onLaunchBrowser: () => void;
  onChangeMode: (mode: CampaignMode) => void;
  onChangeDelay: (seconds: number) => void;
  onChangeHumanWarmup?: (enabled: boolean) => void;
  onChangeRandomDelay?: (enabled: boolean) => void;
  onChangeSpintax?: (enabled: boolean) => void;
  onStartCampaign: () => void;
  onResetSession: () => void;
  onPauseCampaign: () => void;
  onResumeCampaign: () => void;
  onConfirmManualNext: () => void;
  onSkipCurrent: () => void;
  onStopCampaign: () => void;
}

const PIPELINE_STEPS: { key: EnginePhase; label: string }[] = [
  { key: 'resolve', label: 'Open' },
  { key: 'composer', label: 'Composer' },
  { key: 'fill', label: 'Fill' },
  { key: 'media', label: 'Media' },
  { key: 'post', label: 'Post' }
];

function stepIndexForPhase(phase: EnginePhase): number {
  if (phase === 'resolve') return 0;
  if (phase === 'composer') return 1;
  if (phase === 'fill') return 2;
  if (phase === 'media') return 3;
  if (phase === 'manual_wait' || phase === 'post' || phase === 'wait_next') return 4;
  return -1;
}

function delayTierLabel(seconds: number): string {
  if (seconds <= 15) return 'Fast (10–15s)';
  if (seconds <= 40) return 'Balanced (16–40s)';
  return 'Conservative (41s+)';
}

export function ExecutionDeck({
  mode,
  delaySeconds,
  selectedCount,
  remainingInSession,
  completedInSession,
  activeSession,
  hasContent,
  runtime,
  busyBrowser,
  humanWarmupEnabled,
  randomDelayEnabled,
  spintaxEnabled,
  onLaunchBrowser,
  onChangeMode,
  onChangeDelay,
  onChangeHumanWarmup,
  onChangeRandomDelay,
  onChangeSpintax,
  onStartCampaign,
  onResetSession,
  onPauseCampaign,
  onResumeCampaign,
  onConfirmManualNext,
  onSkipCurrent,
  onStopCampaign
}: ExecutionDeckProps) {
  const isCampaignRunning =
    runtime.campaignStatus === 'running' ||
    (runtime.status === 'running' && runtime.campaignStatus !== 'stopped');
  const isCampaignPaused =
    runtime.campaignStatus === 'paused' ||
    (runtime.status === 'paused' && runtime.campaignStatus !== 'running');
  const isCampaignWaitingManual =
    runtime.campaignStatus === 'waiting_manual' ||
    runtime.status === 'waiting_manual';
  const isCampaignActive = isCampaignRunning || isCampaignPaused || isCampaignWaitingManual;

  const isExclusiveJob =
    runtime.status === 'importing' ||
    runtime.status === 'syncing_members' ||
    runtime.status === 'refreshing_analytics' ||
    runtime.status === 'syncing_friends_count';

  const isActive = isCampaignActive || isExclusiveJob;

  const canStart = selectedCount > 0 && hasContent && !isActive;
  const activeStepIdx = stepIndexForPhase(runtime.phase);
  const completedCount =
    runtime.summary.posted + (runtime.summary.pendingApproval || 0) + runtime.summary.skipped;
  const progressPct =
    runtime.totalSelected > 0
      ? Math.min(100, Math.round((completedCount / runtime.totalSelected) * 100))
      : 0;

  return (
    <div className="col-side">
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <span className="step-badge">3</span>
            <div>
              <h2 className="card-title">Campaign Execution</h2>
              <p className="card-desc">
                Configure posting safety mode, delay pacing, and monitor progress live.
              </p>
            </div>
          </div>
        </div>

        <div className="card-body">
          <div className="field">
            <div className="field-label-row">
              <span className="field-label">Posting Mode</span>
            </div>
            <div className="mode-grid">
              <button
                type="button"
                disabled={isActive}
                className={`mode-option ${mode === 'auto_post' ? 'is-active' : ''}`}
                onClick={() => onChangeMode('auto_post')}
              >
                <Zap size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div className="mode-option-title">Auto-Post (Full Automation)</div>
                  <div className="mode-option-desc">
                    Opens each group, writes text &amp; media, and clicks Post automatically.
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={isActive}
                className={`mode-option ${mode === 'manual_review' ? 'is-active' : ''}`}
                onClick={() => onChangeMode('manual_review')}
              >
                <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div className="mode-option-title">Safe Manual Review</div>
                  <div className="mode-option-desc">
                    Opens each group, fills text and media, then waits for your Post click.
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={isActive}
                className={`mode-option ${mode === 'dry_run' ? 'is-active' : ''}`}
                onClick={() => onChangeMode('dry_run')}
              >
                <Terminal size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div className="mode-option-title">Dry-Run Simulation</div>
                  <div className="mode-option-desc">
                    Tests the full pipeline, countdowns, and CSV report without opening Facebook.
                  </div>
                </div>
              </button>
            </div>
          </div>

          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="delay-range">
                Safety Delay Between Groups
              </label>
              <span className="badge">
                <Clock size={12} />
                {delayTierLabel(delaySeconds)}
              </span>
            </div>
            <div className="range-row">
              <input
                id="delay-range"
                type="range"
                className="range-slider"
                min={10}
                max={120}
                step={1}
                disabled={isActive}
                value={delaySeconds}
                onChange={(e) => onChangeDelay(Number(e.target.value))}
              />
              <input
                type="number"
                className="input delay-box"
                min={10}
                max={300}
                disabled={isActive}
                value={delaySeconds}
                aria-label="Delay seconds"
                onChange={(e) => onChangeDelay(Number(e.target.value))}
              />
            </div>
            <span className="field-meta">
              Minimum 10 seconds enforced to reduce spam flags and rate-limit blocks.
            </span>
          </div>

          {/* Smart Growth & Anti-Ban Features */}
          <div style={{ background: 'var(--surface-sunken)', padding: 12, borderRadius: 8, border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-strong)' }}>
              <ShieldCheck size={16} color="var(--primary)" />
              <span>ميزات زيادة الرواج ومحاكاة السلوك البشري</span>
            </div>
            
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: isActive ? 'default' : 'pointer' }}>
              <input
                type="checkbox"
                checked={humanWarmupEnabled ?? true}
                onChange={(e) => onChangeHumanWarmup?.(e.target.checked)}
                disabled={isActive}
                style={{ cursor: isActive ? 'default' : 'pointer' }}
              />
              <span>🛡️ محاكاة التصفح البشري (Human Warm-up قبل فتح مربع النشر)</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: isActive ? 'default' : 'pointer' }}>
              <input
                type="checkbox"
                checked={randomDelayEnabled ?? true}
                onChange={(e) => onChangeRandomDelay?.(e.target.checked)}
                disabled={isActive}
                style={{ cursor: isActive ? 'default' : 'pointer' }}
              />
              <span>🎲 فواصل عشوائية ذكية (Random Jitter لكسر نمط البوت وتجنب الفلاتر)</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: isActive ? 'default' : 'pointer' }}>
              <input
                type="checkbox"
                checked={spintaxEnabled ?? true}
                onChange={(e) => onChangeSpintax?.(e.target.checked)}
                disabled={isActive}
                style={{ cursor: isActive ? 'default' : 'pointer' }}
              />
              <span>🔀 تفعيل نظام Spintax (توليد صياغة مختلفة لكل مجموعة تلقائياً)</span>
            </label>
          </div>

          {!isActive ? (
            <>
              <div className="banner banner-info">
                <div style={{ fontSize: 12.5, fontWeight: 700 }}>Preflight Checklist</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {hasContent ? (
                      <CheckCircle2 size={14} color="var(--success-text)" />
                    ) : (
                      <AlertTriangle size={14} color="var(--warn-text)" />
                    )}
                    <span>
                      {hasContent
                        ? 'Post content ready (link, text, or media)'
                        : 'Add a live link, post text, or media'}
                    </span>
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {selectedCount > 0 ? (
                      <CheckCircle2 size={14} color="var(--success-text)" />
                    ) : (
                      <AlertTriangle size={14} color="var(--warn-text)" />
                    )}
                    <span>
                      {selectedCount > 0
                        ? `${selectedCount} target group(s) selected`
                        : 'Select at least 1 group from the list'}
                    </span>
                  </span>
                </div>
              </div>

              {activeSession && (
                <div className="banner banner-warn">
                  <div className="toolbar">
                    <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                      Saved Session Checkpoint
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={onResetSession}
                      title="Clear saved session checkpoint and start from group 1"
                    >
                      <RotateCcw size={13} />
                      <span>Reset Session</span>
                    </button>
                  </div>
                  <div style={{ fontSize: 12 }}>
                    {completedInSession} already posted/pending — continuing skips completed groups automatically ({remainingInSession} left).
                  </div>
                </div>
              )}

              {runtime.safetyAlert && (
                <div className="banner banner-danger">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700 }}>
                    <AlertTriangle size={15} />
                    <span>Auto-Stopped: Facebook Safety Warning</span>
                  </span>
                  <span style={{ fontSize: 12 }}>{runtime.safetyAlert}</span>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={!canStart}
                onClick={onStartCampaign}
              >
                <Play size={16} />
                <span>
                  {mode === 'dry_run'
                    ? `Run Simulation (${activeSession ? remainingInSession : selectedCount} groups)`
                    : activeSession
                      ? `Resume Session (${remainingInSession} left)`
                      : `Start Campaign (${selectedCount} groups)`}
                </span>
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <div className="field-label-row">
                  <span className="field-label">
                    {runtime.status === 'importing'
                      ? 'Importing Groups…'
                      : runtime.status === 'syncing_members'
                        ? `Syncing Members (${Math.min(runtime.currentIndex + 1, runtime.totalSelected)}/${runtime.totalSelected})…`
                        : runtime.status === 'refreshing_analytics'
                          ? `Refreshing Analytics (${Math.min(runtime.currentIndex + 1, runtime.totalSelected)}/${runtime.totalSelected})…`
                          : `Group ${Math.min(runtime.currentIndex + 1, runtime.totalSelected)} of ${runtime.totalSelected}`}
                  </span>
                  <span className="field-meta">
                    {runtime.countdownSeconds > 0
                      ? `Next in ${runtime.countdownSeconds}s`
                      : `${progressPct}%`}
                  </span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
                {runtime.currentTargetLabel && runtime.status !== 'importing' && (
                  <span className="field-meta" style={{ fontWeight: 600 }}>
                    Active: {runtime.currentTargetLabel}
                  </span>
                )}
              </div>

              {runtime.status !== 'importing' &&
                runtime.status !== 'syncing_members' &&
                runtime.status !== 'refreshing_analytics' && (
                <div className="pipeline">
                  {PIPELINE_STEPS.map((step, idx) => {
                    const cls =
                      idx < activeStepIdx
                        ? 'pipe-step is-done'
                        : idx === activeStepIdx
                          ? 'pipe-step is-active'
                          : 'pipe-step';
                    return (
                      <div key={step.key} className={cls}>
                        {step.label}
                      </div>
                    );
                  })}
                </div>
              )}

              {runtime.status === 'waiting_manual' && (
                <div className="banner banner-warn">
                  <div style={{ fontWeight: 700, fontSize: 13 }}>
                    Review & Click Post in Facebook Window
                  </div>
                  <div style={{ fontSize: 12.5 }}>
                    The composer is filled for <strong>{runtime.currentTargetLabel}</strong>. Click
                    Post in Facebook, then continue below.
                  </div>
                  <div className="toolbar-group">
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={onConfirmManualNext}
                    >
                      <CheckCircle2 size={14} />
                      <span>Mark Posted & Next</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={onSkipCurrent}
                    >
                      <SkipForward size={14} />
                      <span>Skip Group</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="toolbar-group">
                {isCampaignRunning && (
                  <button
                    type="button"
                    className="btn"
                    style={{ flex: 1 }}
                    onClick={onPauseCampaign}
                  >
                    <Pause size={14} />
                    <span>Pause</span>
                  </button>
                )}
                {isCampaignPaused && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={onResumeCampaign}
                  >
                    <Play size={14} />
                    <span>Resume</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ flex: 1 }}
                  onClick={onStopCampaign}
                >
                  <Square size={14} />
                  <span>Stop</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <BrowserPreviewCard
        runtime={runtime}
        busyBrowser={busyBrowser}
        onLaunchBrowser={onLaunchBrowser}
      />

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Live Telemetry & Report</h2>
            <p className="card-desc">
              Real-time execution events and DOM failure diagnostics.
            </p>
          </div>
          <a href="/api/report/csv" className="btn btn-sm" download>
            <Download size={14} />
            <span>Export CSV</span>
          </a>
        </div>

        <div className="card-body">
          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--success-text)' }}>
                {runtime.summary.posted}
              </div>
              <div className="metric-label">Published</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--brand-primary)' }}>
                {runtime.summary.pendingApproval || 0}
              </div>
              <div className="metric-label">Pending Approval</div>
            </div>
            <div className="metric-box">
              <div className="metric-value" style={{ color: 'var(--danger-text)' }}>
                {runtime.summary.skipped}
              </div>
              <div className="metric-label">Skipped</div>
            </div>
            <div className="metric-box">
              <div className="metric-value">{runtime.summary.remaining}</div>
              <div className="metric-label">Remaining</div>
            </div>
          </div>

          <div className="log-feed" aria-live="polite">
            {runtime.logs.length === 0 ? (
              <div className="empty-state" style={{ padding: '18px 12px' }}>
                <span style={{ fontSize: 12.5 }}>
                  No activity yet. Import groups or run a simulation to see live logs.
                </span>
              </div>
            ) : (
              runtime.logs.map((entry) => (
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
                  {entry.detail && <div className="log-detail">DOM: {entry.detail}</div>}
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

