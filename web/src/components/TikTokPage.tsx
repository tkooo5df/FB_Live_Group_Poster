import { useRef } from 'react';
import { CalendarClock, Clapperboard, FileVideo, Film, Hash, MessageSquare, Trash2, UploadCloud, X } from 'lucide-react';
import type {
  RuntimeState,
  SocialAutomationSettings,
  SocialStoreState,
  TikTokPrivacyLevel
} from '../types';
import { BrowserPreviewCard } from './BrowserPreviewCard';
import { SocialBrowserControlCard } from './SocialBrowserControlCard';
import { SocialPublishPipelineCard } from './SocialPublishPipelineCard';

interface TikTokPageProps {
  social: SocialStoreState;
  runtime: RuntimeState;
  busyBrowser: boolean;
  onUpdateSettings: (patch: Partial<SocialAutomationSettings>, immediate?: boolean) => void;
  onUploadMedia: (files: FileList | File[]) => void;
  onDeleteMedia: (id: string) => void;
  onClearMedia: () => void;
  onOpenLogin: () => void;
  onCheckLogin: () => void;
  onInspectControls: () => void;
  onSubmitBrowserLogin: (creds: { username: string; password: string }) => Promise<void>;
  onFocusBrowser: () => Promise<void>;
  onStartPublish: (dryRun: boolean) => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onClearHistory: () => void;
  onLaunchBrowser: () => void;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TikTokPage({
  social,
  runtime,
  busyBrowser,
  onUpdateSettings,
  onUploadMedia,
  onDeleteMedia,
  onClearMedia,
  onOpenLogin,
  onCheckLogin,
  onInspectControls,
  onSubmitBrowserLogin,
  onFocusBrowser,
  onStartPublish,
  onPause,
  onResume,
  onStop,
  onClearHistory,
  onLaunchBrowser
}: TikTokPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { settings } = social;
  const mediaList = (social.media || []).filter(
    (m) => !m.platform || m.platform === 'shared' || m.platform === 'tiktok'
  );
  const ttHistory = (social.history || []).filter((h) => h.platform === 'tiktok');
  const isLoggedIn = runtime.socialAuth?.tiktokLoggedIn ?? null;
  const captionValue = settings.tiktokCaption ?? settings.caption ?? '';
  const tagsValue = settings.tiktokHashtags ?? settings.hashtags ?? '';

  return (
    <div className="tab-page">
      <section className="card">
        <div className="card-body">
          <div className="stats-row comments-stats-row">
            <div className="stat-box">
              <div className="stat-label">TikTok Account</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {isLoggedIn === true ? 'Connected' : isLoggedIn === false ? 'Login Needed' : 'Not Checked'}
              </div>
              <div className="field-hint">Shared Chrome session</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Queued Videos</div>
              <div className="stat-value">{mediaList.length}</div>
              <div className="field-hint">Up to 500 MB MP4/MOV</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Privacy</div>
              <div className="stat-value" style={{ fontSize: 16 }}>
                {settings.tiktokPrivacy === 'PUBLIC_TO_EVERYONE'
                  ? 'Everyone'
                  : settings.tiktokPrivacy === 'MUTUAL_FOLLOW_FRIENDS'
                    ? 'Friends'
                    : 'Only Me'}
              </div>
              <div className="field-hint">
                {settings.tiktokScheduleEnabled ? `Daily ${settings.tiktokScheduleTime}` : 'Manual schedule'}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Published Runs</div>
              <div className="stat-value">{ttHistory.length}</div>
              <div className="field-hint">TikTok channel only</div>
            </div>
          </div>
        </div>
      </section>

      <div className="workspace">
        <div className="col-main">
          <SocialBrowserControlCard
            platform="tiktok"
            runtime={runtime}
            inspection={social.lastInspection}
            busyBrowser={busyBrowser}
            onOpenLogin={onOpenLogin}
            onCheckLogin={onCheckLogin}
            onInspectControls={onInspectControls}
            onSubmitBrowserLogin={onSubmitBrowserLogin}
            onFocusBrowser={onFocusBrowser}
          />

          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <span className="step-badge">2</span>
                <div>
                  <h2 className="card-title">TikTok Video Upload &amp; Caption</h2>
                  <p className="card-desc">Upload vertical videos for TikTok Studio and write your caption &amp; tags.</p>
                </div>
              </div>
              <span className="status-badge is-neutral">
                {(captionValue + '\n\n' + tagsValue).trim().length} / 2200
              </span>
            </div>

            <div className="card-body">
              <div className="field-group">
                <div className="field-label">
                  <span>TikTok Videos ({mediaList.length})</span>
                  {mediaList.length > 0 && (
                    <button type="button" className="btn btn-sm btn-danger" onClick={onClearMedia}>
                      <Trash2 size={13} />
                      <span>Clear All</span>
                    </button>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,image/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files?.length) onUploadMedia(e.target.files);
                    e.target.value = '';
                  }}
                />

                <div
                  className="dropzone"
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files?.length) onUploadMedia(e.dataTransfer.files);
                  }}
                >
                  <UploadCloud size={22} />
                  <div className="dropzone-title">Drop TikTok video here or browse</div>
                  <div className="dropzone-hint">MP4, MOV, WebM up to 500 MB</div>
                </div>

                {mediaList.length > 0 && (
                  <div className="media-grid">
                    {mediaList.map((m) => (
                      <div key={m.id} className="media-thumb">
                        <div className="media-thumb-badge">
                          <FileVideo size={14} />
                          <span>{formatBytes(m.size)}</span>
                        </div>
                        {m.mimeType.startsWith('video/') ? (
                          <video src={m.url} muted playsInline />
                        ) : (
                          <img src={m.url} alt={m.originalName} />
                        )}
                        <button
                          type="button"
                          className="media-remove"
                          aria-label={`Remove ${m.originalName}`}
                          onClick={() => onDeleteMedia(m.id)}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="tt-caption">
                  <span>TikTok Video Caption</span>
                </label>
                <textarea
                  id="tt-caption"
                  className="textarea"
                  rows={4}
                  placeholder="Write your TikTok description..."
                  value={captionValue}
                  onChange={(e) => onUpdateSettings({ tiktokCaption: e.target.value })}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="tt-hashtags">
                  <span>TikTok Hashtags</span>
                </label>
                <div className="input-with-icon">
                  <Hash size={15} />
                  <input
                    id="tt-hashtags"
                    type="text"
                    className="input"
                    placeholder="#fyp #viral #tiktok"
                    value={tagsValue}
                    onChange={(e) => onUpdateSettings({ tiktokHashtags: e.target.value })}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-title-group">
                <span className="step-badge">3</span>
                <div>
                  <h2 className="card-title">TikTok Post Settings &amp; Daily Schedule</h2>
                  <p className="card-desc">Configure privacy, engagement toggles, and automatic TikTok scheduling.</p>
                </div>
              </div>
            </div>

            <div className="card-body">
              <div className="friends-settings-grid">
                <div className="field-group">
                  <label className="field-label" htmlFor="tt-privacy">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Clapperboard size={13} />
                      Who can watch
                    </span>
                  </label>
                  <select
                    id="tt-privacy"
                    className="input"
                    value={settings.tiktokPrivacy}
                    onChange={(e) =>
                      onUpdateSettings({ tiktokPrivacy: e.target.value as TikTokPrivacyLevel }, true)
                    }
                  >
                    <option value="PUBLIC_TO_EVERYONE">Everyone (Public)</option>
                    <option value="MUTUAL_FOLLOW_FRIENDS">Friends</option>
                    <option value="SELF_ONLY">Only Me (Private)</option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="tt-schedule-time">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <CalendarClock size={13} />
                      Daily Publish Time
                    </span>
                  </label>
                  <input
                    id="tt-schedule-time"
                    type="time"
                    className="input"
                    value={settings.tiktokScheduleTime}
                    onChange={(e) => onUpdateSettings({ tiktokScheduleTime: e.target.value }, true)}
                  />
                </div>
              </div>

              <div className="friends-toggles-row">
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.tiktokHighQualityUpload !== false}
                    onChange={(e) => onUpdateSettings({ tiktokHighQualityUpload: e.target.checked }, true)}
                  />
                  <span>HD / High-Quality Upload</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.tiktokAllowComments}
                    onChange={(e) => onUpdateSettings({ tiktokAllowComments: e.target.checked }, true)}
                  />
                  <span>Allow Comments</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.tiktokAllowDuet}
                    onChange={(e) => onUpdateSettings({ tiktokAllowDuet: e.target.checked }, true)}
                  />
                  <span>Allow Duet</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.tiktokAllowStitch}
                    onChange={(e) => onUpdateSettings({ tiktokAllowStitch: e.target.checked }, true)}
                  />
                  <span>Allow Stitch</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.tiktokScheduleEnabled}
                    onChange={(e) => onUpdateSettings({ tiktokScheduleEnabled: e.target.checked }, true)}
                  />
                  <Film size={14} />
                  <span>Enable Daily Auto-Post</span>
                </label>
              </div>

              <div className="card-header" style={{ borderTop: '1px solid var(--border-subtle)', marginTop: 16, paddingTop: 16, paddingLeft: 0, paddingRight: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <MessageSquare size={16} />
                  <div>
                    <h3 className="card-title" style={{ fontSize: 14 }}>First Comment (التعليق الأول)</h3>
                    <p className="card-desc">Automatically post the first comment immediately after publishing on TikTok.</p>
                  </div>
                </div>
                <label className="checkbox-row" style={{ margin: 0, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.firstCommentEnabled)}
                    onChange={(e) => onUpdateSettings({ firstCommentEnabled: e.target.checked }, true)}
                  />
                  <span style={{ fontSize: 12.5, fontWeight: 700 }}>Enable</span>
                </label>
              </div>

              {settings.firstCommentEnabled && (
                <div className="field-group" style={{ marginTop: 10 }}>
                  <textarea
                    className="textarea"
                    rows={3}
                    placeholder="Write first comment for TikTok (link, CTA, extra tags)…"
                    value={settings.tiktokFirstComment || settings.firstCommentText || ''}
                    onChange={(e) => {
                      onUpdateSettings({
                        tiktokFirstComment: e.target.value,
                        firstCommentText: settings.firstCommentText || e.target.value
                      });
                    }}
                  />
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="col-side">
          <SocialPublishPipelineCard
            platform="tiktok"
            runtime={runtime}
            mediaCount={mediaList.length}
            isLoggedIn={isLoggedIn}
            history={social.history || []}
            onStartPublish={onStartPublish}
            onPause={onPause}
            onResume={onResume}
            onStop={onStop}
            onClearHistory={onClearHistory}
          />

          <BrowserPreviewCard
            runtime={runtime}
            busyBrowser={busyBrowser}
            onLaunchBrowser={onLaunchBrowser}
            defaultControlMode
          />
        </div>
      </div>
    </div>
  );
}

