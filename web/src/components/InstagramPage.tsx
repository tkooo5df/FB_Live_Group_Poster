import { useRef, useState } from 'react';
import { CalendarClock, FileVideo, Film, Hash, Instagram, MapPin, MessageSquare, Send, Trash2, UploadCloud, X } from 'lucide-react';
import type {
  IgCommentAutomationSettings,
  IgCommentsStoreState,
  IgOutreachSettings,
  IgOutreachStoreState,
  RuntimeState,
  SocialAutomationSettings,
  SocialStoreState
} from '../types';
import { BrowserPreviewCard } from './BrowserPreviewCard';
import { InstagramAutomationPanel } from './InstagramAutomationPanel';
import { SocialBrowserControlCard } from './SocialBrowserControlCard';
import { SocialPublishPipelineCard } from './SocialPublishPipelineCard';

interface InstagramPageProps {
  section?: 'publish' | 'comments' | 'outreach';
  onChangeSection?: (sec: 'publish' | 'comments' | 'outreach') => void;
  social: SocialStoreState;
  igComments: IgCommentsStoreState;
  igOutreach: IgOutreachStoreState;
  runtime: RuntimeState;
  busyBrowser: boolean;
  onUpdateSettings: (patch: Partial<SocialAutomationSettings>, immediate?: boolean) => void;
  onUpdateIgComments: (patch: Partial<IgCommentAutomationSettings>, immediate?: boolean) => void;
  onStartIgComments: () => void;
  onStopIgComments: () => void;
  onClearIgCommentsHistory: (resetStats: boolean) => void;
  onUpdateIgOutreach: (patch: Partial<IgOutreachSettings>, immediate?: boolean) => void;
  onStartIgOutreach: () => void;
  onStopIgOutreach: () => void;
  onClearIgOutreachHistory: (resetStats: boolean) => void;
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

export function InstagramPage({
  section,
  onChangeSection,
  social,
  igComments,
  igOutreach,
  runtime,
  busyBrowser,
  onUpdateSettings,
  onUpdateIgComments,
  onStartIgComments,
  onStopIgComments,
  onClearIgCommentsHistory,
  onUpdateIgOutreach,
  onStartIgOutreach,
  onStopIgOutreach,
  onClearIgOutreachHistory,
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
}: InstagramPageProps) {
  const [localSection, setLocalSection] = useState<'publish' | 'comments' | 'outreach'>('publish');
  const igSection = section ?? localSection;
  const setIgSection = (next: 'publish' | 'comments' | 'outreach') => {
    if (onChangeSection) onChangeSection(next);
    else setLocalSection(next);
  };
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { settings } = social;
  const mediaList = (social.media || []).filter(
    (m) => !m.platform || m.platform === 'shared' || m.platform === 'instagram'
  );
  const igHistory = (social.history || []).filter((h) => h.platform === 'instagram');
  const isLoggedIn = runtime.socialAuth?.instagramLoggedIn ?? null;
  const captionValue = settings.instagramCaption ?? settings.caption ?? '';
  const tagsValue = settings.instagramHashtags ?? settings.hashtags ?? '';

  return (
    <div className="tab-page">
      {igSection !== 'publish' ? (
        <InstagramAutomationPanel
          mode={igSection}
          igComments={igComments}
          igOutreach={igOutreach}
          runtime={runtime}
          busyBrowser={busyBrowser}
          onUpdateIgComments={onUpdateIgComments}
          onStartIgComments={onStartIgComments}
          onStopIgComments={onStopIgComments}
          onClearIgCommentsHistory={onClearIgCommentsHistory}
          onUpdateIgOutreach={onUpdateIgOutreach}
          onStartIgOutreach={onStartIgOutreach}
          onStopIgOutreach={onStopIgOutreach}
          onClearIgOutreachHistory={onClearIgOutreachHistory}
          onLaunchBrowser={onLaunchBrowser}
        />
      ) : (
        <>
      <section className="card">
        <div className="card-body">
          <div className="stats-row comments-stats-row">
            <div className="stat-box">
              <div className="stat-label">Instagram Account</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {isLoggedIn === true ? 'Connected' : isLoggedIn === false ? 'Login Needed' : 'Not Checked'}
              </div>
              <div className="field-hint">Shared Chrome session</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Queued Media</div>
              <div className="stat-value">{mediaList.length}</div>
              <div className="field-hint">Reels video or feed photos</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Publish Format</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {settings.instagramPostType === 'post' ? 'Feed Post' : settings.instagramPostType === 'story' ? 'Story (+ FB)' : 'Reel'}
              </div>
              <div className="field-hint">
                {settings.instagramScheduleEnabled ? `Daily ${settings.instagramScheduleTime}` : 'Manual schedule'}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Published Runs</div>
              <div className="stat-value">{igHistory.length}</div>
              <div className="field-hint">Instagram channel only</div>
            </div>
          </div>
        </div>
      </section>

      <div className="workspace">
        <div className="col-main">
          <SocialBrowserControlCard
            platform="instagram"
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
                  <h2 className="card-title">Instagram Reel / Photo Upload &amp; Caption</h2>
                  <p className="card-desc">Upload videos or photos for Instagram and compose your caption &amp; tags.</p>
                </div>
              </div>
              <span className="status-badge is-neutral">
                {(captionValue + '\n\n' + tagsValue).trim().length} / 2200
              </span>
            </div>

            <div className="card-body">
              <div className="field-group" style={{ marginBottom: 16 }}>
                <div className="field-label">
                  <span>Publication Mode</span>
                  <span className="field-hint">Select how this media will be published to your Instagram profile</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                  <button
                    type="button"
                    className={`btn ${settings.instagramPostType !== 'post' && settings.instagramPostType !== 'story' ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => onUpdateSettings({ instagramPostType: 'reel' }, true)}
                    style={{ padding: '10px 14px', justifyContent: 'flex-start', textAlign: 'left', height: 'auto' }}
                  >
                    <Film size={16} style={{ flexShrink: 0 }} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontWeight: 600 }}>Reel (Recommended)</span>
                      <span style={{ fontSize: 11, opacity: 0.85 }}>Full-screen vertical video, Reels tab &amp; audio tools</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`btn ${settings.instagramPostType === 'post' ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => onUpdateSettings({ instagramPostType: 'post' }, true)}
                    style={{ padding: '10px 14px', justifyContent: 'flex-start', textAlign: 'left', height: 'auto' }}
                  >
                    <Instagram size={16} style={{ flexShrink: 0 }} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontWeight: 600 }}>Feed Post</span>
                      <span style={{ fontSize: 11, opacity: 0.85 }}>Standard feed post for square or landscape media</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`btn ${settings.instagramPostType === 'story' ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => onUpdateSettings({ instagramPostType: 'story', instagramShareToFacebook: true }, true)}
                    style={{ padding: '10px 14px', justifyContent: 'flex-start', textAlign: 'left', height: 'auto' }}
                  >
                    <Instagram size={16} style={{ flexShrink: 0 }} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontWeight: 600 }}>Story (إنستا + فيسبوك)</span>
                      <span style={{ fontSize: 11, opacity: 0.85 }}>نشر ستوري إنستغرام مع تفعيل زر المشاركة على فيسبوك معاً</span>
                    </div>
                  </button>
                </div>
              </div>

              <div className="field-group">
                <div className="field-label">
                  <span>Instagram Media ({mediaList.length})</span>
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
                  accept="image/*,video/*"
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
                  <div className="dropzone-title">Drop Reels video or photo here or browse</div>
                  <div className="dropzone-hint">MP4, MOV, JPG, PNG up to 500 MB</div>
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
                <label className="field-label" htmlFor="ig-caption">
                  <span>Instagram Caption</span>
                </label>
                <textarea
                  id="ig-caption"
                  className="textarea"
                  rows={4}
                  placeholder="Write your Instagram Reel or Post caption..."
                  value={captionValue}
                  onChange={(e) => onUpdateSettings({ instagramCaption: e.target.value })}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ig-hashtags">
                  <span>Instagram Hashtags</span>
                </label>
                <div className="input-with-icon">
                  <Hash size={15} />
                  <input
                    id="ig-hashtags"
                    type="text"
                    className="input"
                    placeholder="#reels #instagram #trending"
                    value={tagsValue}
                    onChange={(e) => onUpdateSettings({ instagramHashtags: e.target.value })}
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
                  <h2 className="card-title">Instagram Post Settings &amp; Daily Schedule</h2>
                  <p className="card-desc">Choose Reel vs Feed Post, location tag, interaction toggles, and schedule.</p>
                </div>
              </div>
            </div>

            <div className="card-body">
              <div className="friends-settings-grid">
                <div className="field-group">
                  <label className="field-label" htmlFor="ig-format">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Instagram size={13} />
                      Post Format
                    </span>
                  </label>
                  <select
                    id="ig-format"
                    className="input"
                    value={settings.instagramPostType}
                    onChange={(e) =>
                      onUpdateSettings(
                        {
                          instagramPostType:
                            e.target.value === 'post' ? 'post' : e.target.value === 'story' ? 'story' : 'reel'
                        },
                        true
                      )
                    }
                  >
                    <option value="reel">Instagram Reel</option>
                    <option value="post">Feed Photo / Video Post</option>
                    <option value="story">Instagram Story (+ Share to Facebook)</option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="ig-location">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <MapPin size={13} />
                      Location Tag (optional)
                    </span>
                  </label>
                  <input
                    id="ig-location"
                    type="text"
                    className="input"
                    placeholder="City or Place"
                    value={settings.instagramLocation}
                    onChange={(e) => onUpdateSettings({ instagramLocation: e.target.value })}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="ig-schedule-time">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <CalendarClock size={13} />
                      Daily Publish Time
                    </span>
                  </label>
                  <input
                    id="ig-schedule-time"
                    type="time"
                    className="input"
                    value={settings.instagramScheduleTime}
                    onChange={(e) => onUpdateSettings({ instagramScheduleTime: e.target.value }, true)}
                  />
                </div>
              </div>

              <div className="friends-toggles-row">
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.instagramHighQualityUpload !== false}
                    onChange={(e) =>
                      onUpdateSettings({ instagramHighQualityUpload: e.target.checked }, true)
                    }
                  />
                  <span>Original HD Quality (No Crop)</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.instagramShareToFeed !== false}
                    onChange={(e) =>
                      onUpdateSettings({ instagramShareToFeed: e.target.checked }, true)
                    }
                  />
                  <span>Share Reel to Feed grid</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.instagramDisableComments}
                    onChange={(e) =>
                      onUpdateSettings({ instagramDisableComments: e.target.checked }, true)
                    }
                  />
                  <span>Turn off commenting</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.instagramHideLikeCounts}
                    onChange={(e) =>
                      onUpdateSettings({ instagramHideLikeCounts: e.target.checked }, true)
                    }
                  />
                  <span>Hide like &amp; view counts</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={settings.instagramScheduleEnabled}
                    onChange={(e) =>
                      onUpdateSettings({ instagramScheduleEnabled: e.target.checked }, true)
                    }
                  />
                  <span>Enable Daily Auto-Post</span>
                </label>
              </div>

              <div className="card-header" style={{ borderTop: '1px solid var(--border-subtle)', marginTop: 16, paddingTop: 16, paddingLeft: 0, paddingRight: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <MessageSquare size={16} />
                  <div>
                    <h3 className="card-title" style={{ fontSize: 14 }}>First Comment (التعليق الأول)</h3>
                    <p className="card-desc">Automatically post the first comment immediately after sharing the Reel / Post.</p>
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
                    placeholder="Write first comment for Instagram (links, CTA, extra tags)…"
                    value={settings.instagramFirstComment || settings.firstCommentText || ''}
                    onChange={(e) => {
                      onUpdateSettings({
                        instagramFirstComment: e.target.value,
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
            platform="instagram"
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
        </>
      )}
    </div>
  );
}

