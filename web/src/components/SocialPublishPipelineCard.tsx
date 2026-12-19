import { Pause, Play, Send, Square, TestTube2, Trash2 } from 'lucide-react';
import type { EnginePhase, RuntimeState, SocialPublishHistoryEntry } from '../types';

interface SocialPublishPipelineCardProps {
  platform: 'tiktok' | 'instagram';
  runtime: RuntimeState;
  mediaCount: number;
  isLoggedIn: boolean | null;
  history: SocialPublishHistoryEntry[];
  onStartPublish: (dryRun: boolean) => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onClearHistory: () => void;
}

const STEPS: { id: EnginePhase; label: string }[] = [
  { id: 'social_auth', label: 'Session' },
  { id: 'social_upload', label: 'Upload' },
  { id: 'social_caption', label: 'Caption' },
  { id: 'social_publish', label: 'Publish' }
];

function formatDateTime(iso: string | null | undefined) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function SocialPublishPipelineCard({
  platform,
  runtime,
  mediaCount,
  isLoggedIn,
  history,
  onStartPublish,
  onPause,
  onResume,
  onStop,
  onClearHistory
}: SocialPublishPipelineCardProps) {
  const title = platform === 'tiktok' ? 'TikTok Publisher' : 'Instagram Publisher';
  const isPublishing = runtime.status === 'social_publishing';
  const isPaused = runtime.status === 'paused';
  const busyOther =
    runtime.status === 'running' ||
    runtime.status === 'importing' ||
    runtime.status === 'syncing_members' ||
    runtime.status === 'refreshing_analytics' ||
    runtime.status === 'adding_friends' ||
    runtime.status === 'friends_break' ||
    runtime.status === 'commenting' ||
    runtime.status === 'comments_break' ||
    runtime.status === 'social_checking';

  const activeIdx = STEPS.findIndex((s) => s.id === runtime.phase);
  const filteredHistory = history.filter((h) => h.platform === platform);

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{title}</h2>
            <p className="card-desc">
              {isPaused
                ? 'Paused — resume when ready'
                : isPublishing
                  ? runtime.socialRun?.step || 'Publishing…'
                  : isLoggedIn
                    ? 'Connected and ready to publish'
                    : 'Sign in using Browser Control to publish'}
            </p>
          </div>
          <span className={`status-badge ${isPublishing ? 'is-posted' : 'is-neutral'}`}>
            {runtime.status}
          </span>
        </div>

        <div className="card-body">
          <div className="pipeline" aria-label={`${title} pipeline`}>
            {STEPS.map((st, idx) => {
              const isActive = isPublishing && runtime.phase === st.id;
              const isDone = isPublishing && activeIdx > idx;
              return (
                <div
                  key={st.id}
                  className={`pipeline-step ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
                >
                  <span className="pipeline-dot" />
                  <span>{st.label}</span>
                </div>
              );
            })}
          </div>

          <div className="action-row" style={{ marginTop: 12 }}>
            {!isPublishing && !isPaused ? (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={busyOther || mediaCount === 0}
                  onClick={() => onStartPublish(true)}
                >
                  <TestTube2 size={15} />
                  <span>Dry Run ({platform === 'tiktok' ? 'TikTok' : 'Instagram'})</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busyOther || mediaCount === 0}
                  onClick={() => onStartPublish(false)}
                >
                  <Send size={15} />
                  <span>Publish Now</span>
                </button>
              </>
            ) : (
              <>
                {isPaused ? (
                  <button type="button" className="btn btn-primary" onClick={onResume}>
                    <Play size={15} />
                    <span>Resume</span>
                  </button>
                ) : (
                  <button type="button" className="btn" onClick={onPause}>
                    <Pause size={15} />
                    <span>Pause</span>
                  </button>
                )}
                <button type="button" className="btn btn-danger" onClick={onStop}>
                  <Square size={14} />
                  <span>Stop</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{platform === 'tiktok' ? 'TikTok' : 'Instagram'} Publish Log</h2>
            <p className="card-desc">History of runs for this channel.</p>
          </div>
          {filteredHistory.length > 0 && (
            <button type="button" className="btn btn-sm btn-danger" onClick={onClearHistory}>
              <Trash2 size={14} />
              <span>Clear Log</span>
            </button>
          )}
        </div>
        <div className="card-body">
          {filteredHistory.length === 0 ? (
            <div className="empty-state">No {platform} publishes recorded yet.</div>
          ) : (
            <div className="friends-history-list">
              {filteredHistory.slice(0, 20).map((item) => (
                <div key={item.id} className="friends-history-row" style={{ justifyContent: 'space-between' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                      {item.mediaNames.join(', ') || 'Media'}
                    </div>
                    <div className="field-hint">{item.note}</div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <span
                      className={`status-badge ${
                        item.status === 'published'
                          ? 'is-posted'
                          : item.status === 'failed'
                            ? 'is-warn'
                            : 'is-neutral'
                      }`}
                    >
                      {item.status}
                    </span>
                    <div className="field-hint" style={{ marginTop: 4 }}>
                      {formatDateTime(item.publishedAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

