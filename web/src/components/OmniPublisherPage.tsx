import { useRef, useState } from 'react';
import {
  Bot,
  Briefcase,
  Clapperboard,
  ExternalLink,
  FileVideo,
  Globe,
  Hash,
  Instagram,
  LayoutGrid,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Send,
  Square,
  TestTube2,
  Trash2,
  UploadCloud,
  Users,
  Video
} from 'lucide-react';
import type {
  EnginePhase,
  GroupTarget,
  RuntimeState,
  SocialAutomationSettings,
  SocialStoreState,
  TikTokPrivacyLevel
} from '../types';
import { BrowserPreviewCard } from './BrowserPreviewCard';

interface OmniPublisherPageProps {
  social: SocialStoreState;
  runtime: RuntimeState;
  groups: GroupTarget[];
  busyBrowser: boolean;
  onUpdateSettings: (patch: Partial<SocialAutomationSettings>, immediate?: boolean) => void;
  onUploadMedia: (files: FileList | File[]) => void;
  onDeleteMedia: (id: string) => void;
  onClearMedia: () => void;
  onOpenLogin: (platform: 'tiktok' | 'instagram' | 'both') => void;
  onCheckLogin: (platform: 'tiktok' | 'instagram' | 'both') => void;
  onFocusBrowser: () => Promise<void>;
  onStartPublish: (dryRun: boolean, destinations?: string[]) => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onClearHistory: () => void;
  onLaunchBrowser: () => void;
  onNavigateToGroups: () => void;
}

const PIPELINE_STEPS: { id: EnginePhase; label: string }[] = [
  { id: 'social_auth', label: 'Auth Session' },
  { id: 'social_upload', label: 'Media Transfer' },
  { id: 'social_caption', label: 'Caption & Options' },
  { id: 'social_publish', label: 'Post / Share' }
];

const HASHTAG_PRESETS = [
  '#viral',
  '#trending',
  '#fyp',
  '#reels',
  '#explore',
  '#video',
  '#content',
  '#newpost'
];

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateTime(iso: string | null | undefined) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function OmniPublisherPage({
  social,
  runtime,
  groups,
  busyBrowser,
  onUpdateSettings,
  onUploadMedia,
  onDeleteMedia,
  onClearMedia,
  onOpenLogin,
  onCheckLogin,
  onFocusBrowser,
  onStartPublish,
  onPause,
  onResume,
  onStop,
  onClearHistory,
  onLaunchBrowser,
  onNavigateToGroups
}: OmniPublisherPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeCustomTab, setActiveCustomTab] = useState<'tiktok' | 'instagram' | 'facebook'>('tiktok');
  const [activeFirstCommentTab, setActiveFirstCommentTab] = useState<'tiktok' | 'instagram' | 'facebook'>('tiktok');
  const [telegramTesting, setTelegramTesting] = useState(false);
  const [telegramStatusMsg, setTelegramStatusMsg] = useState<string | null>(null);

  const handleTestTelegram = async () => {
    setTelegramTesting(true);
    setTelegramStatusMsg(null);
    try {
      const res = await fetch('/api/telegram/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: settings.telegramChatId || '-1004376102638' })
      });
      const data = await res.json();
      if (data && data.ok) {
        setTelegramStatusMsg('Test notification sent to Telegram.');
      } else {
        setTelegramStatusMsg(data?.error ? `Notice: ${data.error}` : 'Notification dispatched.');
      }
    } catch (err: any) {
      setTelegramStatusMsg(`Error: ${err.message}`);
    } finally {
      setTelegramTesting(false);
    }
  };

  const { settings } = social;
  const destinations = settings.omniDestinations || {
    tiktok: true,
    instagram: true,
    facebook: false,
    insta_fb: false,
    linkedin: false
  };

  const mediaList = (social.media || []).filter(
    (m) => !m.platform || m.platform === 'shared' || m.platform === 'tiktok' || m.platform === 'instagram'
  );
  const currentVideo = mediaList[0] || null;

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

  const selectedChannelsCount =
    (destinations.tiktok ? 1 : 0) +
    (destinations.instagram ? 1 : 0) +
    (destinations.facebook ? 1 : 0) +
    (destinations.insta_fb ? 1 : 0) +
    (destinations.linkedin ? 1 : 0);

  const selectedGroups = groups.filter((g) => g.selected);

  const isTikTokLoggedIn = runtime.socialAuth?.tiktokLoggedIn ?? null;
  const isInstagramLoggedIn = runtime.socialAuth?.instagramLoggedIn ?? null;
  const isFacebookLoggedIn = runtime.loggedIn;

  const activeStepIdx = PIPELINE_STEPS.findIndex((s) => s.id === runtime.phase);

  const handleToggleDestination = (platform: 'tiktok' | 'instagram' | 'facebook' | 'insta_fb' | 'linkedin') => {
    const updated = {
      ...destinations,
      [platform]: !destinations[platform]
    };
    onUpdateSettings({ omniDestinations: updated }, true);
  };

  const handleAddHashtag = (tag: string) => {
    const currentTags = (settings.omniHashtags || '').trim();
    if (!currentTags.includes(tag)) {
      const updated = currentTags ? `${currentTags} ${tag}` : tag;
      onUpdateSettings({ omniHashtags: updated });
    }
  };

  const getTargetDestinationsArray = () => {
    const list: string[] = [];
    if (destinations.tiktok) list.push('tiktok');
    if (destinations.instagram) list.push('instagram');
    if (destinations.facebook) list.push('facebook');
    if (destinations.insta_fb) list.push('insta_fb');
    if (destinations.linkedin) list.push('linkedin');
    return list;
  };

  return (
    <div className="tab-page">
      {/* Overview Stat Boxes */}
      <section className="card">
        <div className="card-body">
          <div className="stats-row comments-stats-row">
            <div className="stat-box">
              <div className="stat-label">Active Video</div>
              <div className="stat-value" style={{ fontSize: 16 }}>
                {currentVideo ? currentVideo.originalName.slice(0, 18) : 'No Video'}
              </div>
              <div className="field-hint">
                {currentVideo ? `${formatBytes(currentVideo.size)} · Ready to distribute` : 'Upload video below'}
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">Selected Destinations</div>
              <div className="stat-value">{selectedChannelsCount} / 3</div>
              <div className="field-hint">
                {[
                  destinations.tiktok ? 'TikTok' : null,
                  destinations.instagram ? 'Instagram' : null,
                  destinations.facebook ? 'Facebook' : null
                ]
                  .filter(Boolean)
                  .join(' · ') || 'None selected'}
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">Shared Chrome Session</div>
              <div className="stat-value" style={{ fontSize: 16 }}>
                {runtime.browserOpen ? 'Connected' : 'Offline'}
              </div>
              <div className="field-hint">
                {runtime.browserOpen
                  ? `${runtime.browserName || 'Chrome'} · Single unified session`
                  : 'Click Open Browser to start'}
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">Publish History</div>
              <div className="stat-value">{(social.history || []).length}</div>
              <div className="field-hint">Across all connected channels</div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Workspace Layout */}
      <div className="workspace">
        <div className="col-main">
          {/* Card 1: Video Media Upload & Preview */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">1. Video Source</h2>
                <p className="card-desc">
                  Select or drag a video file. This video will be shared across all selected destination platforms.
                </p>
              </div>
              {currentVideo && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                    title="Replace with another video"
                  >
                    <UploadCloud size={14} />
                    <span>Replace</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => onDeleteMedia(currentVideo.id)}
                    title="Delete uploaded video"
                  >
                    <Trash2 size={14} />
                    <span>Remove</span>
                  </button>
                  {mediaList.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={onClearMedia}
                      title="Clear all uploaded media files"
                    >
                      <span>Clear All ({mediaList.length})</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="card-body">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/x-m4v,video/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onUploadMedia(e.target.files);
                    e.target.value = '';
                  }
                }}
              />

              {currentVideo ? (
                <div className="omni-video-container">
                  <div className="omni-video-player-wrap">
                    <video
                      controls
                      playsInline
                      src={currentVideo.url}
                      className="omni-video-element"
                    />
                  </div>
                  <div className="omni-video-meta">
                    <div className="omni-meta-row">
                      <FileVideo size={16} />
                      <span className="omni-video-filename" title={currentVideo.originalName}>
                        {currentVideo.originalName}
                      </span>
                      <span className="status-badge is-posted">
                        {formatBytes(currentVideo.size)}
                      </span>
                      <span className="status-badge is-neutral">
                        {currentVideo.mimeType || 'video/mp4'}
                      </span>
                    </div>
                    <span className="field-hint">
                      This video is prepared and ready for TikTok Studio, Instagram Reels, and Facebook Profile (Public / عام).
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  className="upload-dropzone"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      onUploadMedia(e.dataTransfer.files);
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <Video size={36} style={{ color: 'var(--brand-primary)', marginBottom: 8 }} />
                  <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
                    Drop your video here or click to browse
                  </div>
                  <div className="field-hint" style={{ textAlign: 'center' }}>
                    Supports MP4, MOV, WEBM (9:16 vertical or 16:9 standard). Up to 500 MB.
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Card 2: Destination Platforms Selector */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">2. Destination Channels</h2>
                <p className="card-desc">
                  Choose where this video should be published and tune channel-specific options.
                </p>
              </div>
              <span className="status-badge is-neutral">
                {selectedChannelsCount} channel{selectedChannelsCount === 1 ? '' : 's'} active
              </span>
            </div>

            <div className="card-body">
              <div className="omni-channels-grid">
                {/* TikTok Destination Card */}
                <div className={`omni-channel-card ${destinations.tiktok ? 'is-selected' : ''}`}>
                  <div className="omni-channel-head">
                    <label className="checkbox-row" style={{ margin: 0, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(destinations.tiktok)}
                        onChange={() => handleToggleDestination('tiktok')}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                        <Clapperboard size={16} />
                        <span>TikTok</span>
                      </div>
                    </label>

                    <span
                      className={`status-badge ${
                        isTikTokLoggedIn === true
                          ? 'is-posted'
                          : isTikTokLoggedIn === false
                            ? 'is-danger'
                            : 'is-neutral'
                      }`}
                    >
                      {isTikTokLoggedIn === true
                        ? 'Connected'
                        : isTikTokLoggedIn === false
                          ? 'Login Needed'
                          : 'Not Checked'}
                    </span>
                  </div>

                  <div className="omni-channel-body">
                    <div className="field-group">
                      <label className="field-label">Audience & Privacy</label>
                      <select
                        className="input"
                        value={settings.tiktokPrivacy || 'PUBLIC_TO_EVERYONE'}
                        disabled={!destinations.tiktok}
                        onChange={(e) =>
                          onUpdateSettings({ tiktokPrivacy: e.target.value as TikTokPrivacyLevel }, true)
                        }
                      >
                        <option value="PUBLIC_TO_EVERYONE">Public (Everyone)</option>
                        <option value="MUTUAL_FOLLOW_FRIENDS">Friends Only</option>
                        <option value="SELF_ONLY">Private (Only Me)</option>
                      </select>
                    </div>

                    <div className="omni-channel-toggles">
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={settings.tiktokHighQualityUpload !== false}
                          disabled={!destinations.tiktok}
                          onChange={(e) =>
                            onUpdateSettings({ tiktokHighQualityUpload: e.target.checked }, true)
                          }
                        />
                        <span className="field-hint">HD Quality upload</span>
                      </label>

                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={settings.tiktokAllowComments !== false}
                          disabled={!destinations.tiktok}
                          onChange={(e) =>
                            onUpdateSettings({ tiktokAllowComments: e.target.checked }, true)
                          }
                        />
                        <span className="field-hint">Allow comments</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Instagram Destination Card */}
                <div className={`omni-channel-card ${destinations.instagram ? 'is-selected' : ''}`}>
                  <div className="omni-channel-head">
                    <label className="checkbox-row" style={{ margin: 0, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(destinations.instagram)}
                        onChange={() => handleToggleDestination('instagram')}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                        <Instagram size={16} />
                        <span>Instagram</span>
                      </div>
                    </label>

                    <span
                      className={`status-badge ${
                        isInstagramLoggedIn === true
                          ? 'is-posted'
                          : isInstagramLoggedIn === false
                            ? 'is-danger'
                            : 'is-neutral'
                      }`}
                    >
                      {isInstagramLoggedIn === true
                        ? 'Connected'
                        : isInstagramLoggedIn === false
                          ? 'Login Needed'
                          : 'Not Checked'}
                    </span>
                  </div>

                  <div className="omni-channel-body">
                    <div className="field-group">
                      <label className="field-label">Publish Format</label>
                      <select
                        className="input"
                        value={settings.instagramPostType || 'reel'}
                        disabled={!destinations.instagram}
                        onChange={(e) =>
                          onUpdateSettings(
                            { instagramPostType: e.target.value as 'reel' | 'post' | 'story' },
                            true
                          )
                        }
                      >
                        <option value="reel">Reel (9:16 Full Screen)</option>
                        <option value="post">Standard Feed Post</option>
                        <option value="story">Instagram Story (+ FB Story)</option>
                      </select>
                    </div>

                    <div className="omni-channel-toggles">
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={settings.instagramHighQualityUpload !== false}
                          disabled={!destinations.instagram}
                          onChange={(e) =>
                            onUpdateSettings({ instagramHighQualityUpload: e.target.checked }, true)
                          }
                        />
                        <span className="field-hint">Original 9:16 HD aspect</span>
                      </label>

                      {settings.instagramPostType !== 'post' && (
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={settings.instagramShareToFeed !== false}
                            disabled={!destinations.instagram}
                            onChange={(e) =>
                              onUpdateSettings({ instagramShareToFeed: e.target.checked }, true)
                            }
                          />
                          <span className="field-hint">Also share Reel to Feed</span>
                        </label>
                      )}

                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={settings.instagramShareToFacebook !== false}
                          disabled={!destinations.instagram && !destinations.insta_fb}
                          onChange={(e) =>
                            onUpdateSettings({ instagramShareToFacebook: e.target.checked }, true)
                          }
                        />
                        <span className="field-hint" style={{ fontWeight: 600, color: 'var(--brand-primary)' }}>
                          Share to Facebook (مشاركة أيضاً على فيسبوك)
                        </span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Facebook Destination Card */}
                <div className={`omni-channel-card ${destinations.facebook ? 'is-selected' : ''}`}>
                  <div className="omni-channel-head">
                    <label className="checkbox-row" style={{ margin: 0, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(destinations.facebook)}
                        onChange={() => handleToggleDestination('facebook')}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                        <LayoutGrid size={16} />
                        <span>Facebook Profile</span>
                      </div>
                    </label>

                    <span
                      className={`status-badge ${
                        isFacebookLoggedIn ? 'is-posted' : 'is-danger'
                      }`}
                    >
                      {isFacebookLoggedIn ? 'Connected' : 'Login Needed'}
                    </span>
                  </div>

                  <div className="omni-channel-body">
                    <div className="field-group">
                      <label className="field-label">Target Destination</label>
                      <div className="omni-fb-status-pill">
                        <span>Facebook Profile / Timeline (Public · عام)</span>
                      </div>
                    </div>

                    <div className="omni-channel-toggles">
                      <span className="field-hint">
                        Publishes video directly to your personal Facebook Profile with Public (عام) audience. Group campaigns are managed in the Target Groups tab.
                      </span>
                    </div>
                  </div>
                </div>

                {/* INSTA + FB Cross-Post Card */}
                <div
                  className={`omni-channel-card ${destinations.insta_fb ? 'is-selected' : ''}`}
                  style={{ borderColor: destinations.insta_fb ? 'var(--brand-primary)' : undefined }}
                >
                  <div className="omni-channel-head">
                    <label className="checkbox-row" style={{ margin: 0, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(destinations.insta_fb)}
                        onChange={() => handleToggleDestination('insta_fb')}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                        <Instagram size={16} style={{ color: '#e1306c' }} />
                        <span>+</span>
                        <LayoutGrid size={16} style={{ color: '#1877f2' }} />
                        <span>INSTA + FB</span>
                      </div>
                    </label>

                    <span className="status-badge is-posted">
                      Cross-Post
                    </span>
                  </div>

                  <div className="omni-channel-body">
                    <div className="field-hint" style={{ fontSize: 13, lineHeight: 1.5 }}>
                      <b>نشر متزامن ذكي:</b> ينشر الفيديو عبر إنستغرام مع النقر التلقائي على خيار <b>المشاركة أيضاً على فيسبوك (Share to Facebook)</b> لنشر المقطع في المنصتين بنقرة واحدة.
                    </div>
                  </div>
                </div>

                {/* LinkedIn Destination Card */}
                <div
                  className={`omni-channel-card ${destinations.linkedin ? 'is-selected' : ''}`}
                  style={{ borderColor: destinations.linkedin ? '#0a66c2' : undefined }}
                >
                  <div className="omni-channel-head">
                    <label className="checkbox-row" style={{ margin: 0, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(destinations.linkedin)}
                        onChange={() => handleToggleDestination('linkedin')}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                        <Briefcase size={16} style={{ color: '#0a66c2' }} />
                        <span>LinkedIn</span>
                      </div>
                    </label>

                    <span className="status-badge is-posted">
                      Feed + 1st Comment
                    </span>
                  </div>

                  <div className="omni-channel-body">
                    <div className="field-hint" style={{ fontSize: 13, lineHeight: 1.5 }}>
                      ينشر الفيديو أو الصورة مع الوصف الموحد وأول تعليق تلقائي على حسابك في <b>LinkedIn</b> ضمن نفس عملية النشر بنقرة واحدة.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Card 3: Unified Caption & Hashtags Studio */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">3. Caption & Hashtags Studio</h2>
                <p className="card-desc">
                  Write your master caption once, or optionally tailor customized text for each platform.
                </p>
              </div>

              <label className="checkbox-row" style={{ margin: 0, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(settings.omniCustomCaptionsEnabled)}
                  onChange={(e) =>
                    onUpdateSettings({ omniCustomCaptionsEnabled: e.target.checked }, true)
                  }
                />
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>Custom captions per platform</span>
              </label>
            </div>

            <div className="card-body">
              {!settings.omniCustomCaptionsEnabled ? (
                <>
                  <div className="field-group">
                    <label className="field-label">Unified Master Caption</label>
                    <textarea
                      className="textarea"
                      rows={4}
                      placeholder="Write your video description, hook, and call to action here…"
                      value={settings.omniCaption || ''}
                      onChange={(e) => onUpdateSettings({ omniCaption: e.target.value })}
                    />
                  </div>

                  <div className="field-group">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label className="field-label">Master Hashtags</label>
                      <span className="field-hint">Auto-appended to caption</span>
                    </div>
                    <input
                      type="text"
                      className="input"
                      placeholder="#viral #trending #reels"
                      value={settings.omniHashtags || ''}
                      onChange={(e) => onUpdateSettings({ omniHashtags: e.target.value })}
                    />

                    <div className="hashtag-chips-row" style={{ marginTop: 8 }}>
                      {HASHTAG_PRESETS.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          className="chip-btn"
                          onClick={() => handleAddHashtag(tag)}
                        >
                          <Hash size={11} />
                          <span>{tag.replace(/^#/, '')}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="omni-custom-captions-box">
                  <div className="omni-tabs-row">
                    <button
                      type="button"
                      className={`top-tab ${activeCustomTab === 'tiktok' ? 'is-active' : ''}`}
                      onClick={() => setActiveCustomTab('tiktok')}
                    >
                      <Clapperboard size={14} />
                      <span>TikTok Caption</span>
                    </button>
                    <button
                      type="button"
                      className={`top-tab ${activeCustomTab === 'instagram' ? 'is-active' : ''}`}
                      onClick={() => setActiveCustomTab('instagram')}
                    >
                      <Instagram size={14} />
                      <span>Instagram Caption</span>
                    </button>
                    <button
                      type="button"
                      className={`top-tab ${activeCustomTab === 'facebook' ? 'is-active' : ''}`}
                      onClick={() => setActiveCustomTab('facebook')}
                    >
                      <LayoutGrid size={14} />
                      <span>Facebook Caption</span>
                    </button>
                  </div>

                  {activeCustomTab === 'tiktok' && (
                    <div className="field-group" style={{ marginTop: 12 }}>
                      <label className="field-label">TikTok Custom Caption & Tags</label>
                      <textarea
                        className="textarea"
                        rows={4}
                        placeholder={settings.omniCaption || 'TikTok specific description and hashtags…'}
                        value={settings.omniTiktokCaption || ''}
                        onChange={(e) => onUpdateSettings({ omniTiktokCaption: e.target.value })}
                      />
                    </div>
                  )}

                  {activeCustomTab === 'instagram' && (
                    <div className="field-group" style={{ marginTop: 12 }}>
                      <label className="field-label">Instagram Custom Caption & Tags</label>
                      <textarea
                        className="textarea"
                        rows={4}
                        placeholder={settings.omniCaption || 'Instagram Reels description and tags…'}
                        value={settings.omniInstagramCaption || ''}
                        onChange={(e) => onUpdateSettings({ omniInstagramCaption: e.target.value })}
                      />
                    </div>
                  )}

                  {activeCustomTab === 'facebook' && (
                    <div className="field-group" style={{ marginTop: 12 }}>
                      <label className="field-label">Facebook Custom Caption & Link</label>
                      <textarea
                        className="textarea"
                        rows={4}
                        placeholder={settings.omniCaption || 'Facebook profile post description, links, and hashtags…'}
                        value={settings.omniFacebookCaption || ''}
                        onChange={(e) => onUpdateSettings({ omniFacebookCaption: e.target.value })}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Card 4: First Comment Studio */}
          <section className="card">
            <div className="card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MessageSquare size={17} />
                <div>
                  <h2 className="card-title">4. First Comment (التعليق الأول)</h2>
                  <p className="card-desc">
                    Automatically submit the first comment right after publishing on Instagram, Facebook, and TikTok.
                  </p>
                </div>
              </div>

              <label className="checkbox-row" style={{ margin: 0, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(settings.firstCommentEnabled)}
                  onChange={(e) =>
                    onUpdateSettings({ firstCommentEnabled: e.target.checked }, true)
                  }
                />
                <span style={{ fontSize: 13, fontWeight: 700 }}>Enable First Comment</span>
              </label>
            </div>

            {settings.firstCommentEnabled && (
              <div className="card-body">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label className="field-label" style={{ margin: 0 }}>Delay After Post:</label>
                    <select
                      className="input"
                      style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                      value={settings.firstCommentDelaySeconds || 4}
                      onChange={(e) =>
                        onUpdateSettings({ firstCommentDelaySeconds: Number(e.target.value) }, true)
                      }
                    >
                      <option value={2}>2 seconds</option>
                      <option value={4}>4 seconds (Recommended)</option>
                      <option value={6}>6 seconds</option>
                      <option value={10}>10 seconds</option>
                      <option value={15}>15 seconds</option>
                    </select>
                  </div>

                  <label className="checkbox-row" style={{ margin: 0, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.firstCommentCustomEnabled)}
                      onChange={(e) =>
                        onUpdateSettings({ firstCommentCustomEnabled: e.target.checked }, true)
                      }
                    />
                    <span style={{ fontSize: 12, fontWeight: 600 }}>Custom comment per platform</span>
                  </label>
                </div>

                {!settings.firstCommentCustomEnabled ? (
                  <div className="field-group">
                    <label className="field-label">Master First Comment Text</label>
                    <textarea
                      className="textarea"
                      rows={3}
                      placeholder="Write your first comment here (links, call to action, discount codes, or extra hashtags)…"
                      value={settings.firstCommentText || ''}
                      onChange={(e) => onUpdateSettings({ firstCommentText: e.target.value })}
                    />
                    <span className="field-hint">
                      Will be posted automatically as the first comment on all selected platforms after the video uploads.
                    </span>
                  </div>
                ) : (
                  <div className="omni-custom-captions-box">
                    <div className="omni-tabs-row">
                      <button
                        type="button"
                        className={`top-tab ${activeFirstCommentTab === 'tiktok' ? 'is-active' : ''}`}
                        onClick={() => setActiveFirstCommentTab('tiktok')}
                      >
                        <Clapperboard size={14} />
                        <span>TikTok First Comment</span>
                      </button>
                      <button
                        type="button"
                        className={`top-tab ${activeFirstCommentTab === 'instagram' ? 'is-active' : ''}`}
                        onClick={() => setActiveFirstCommentTab('instagram')}
                      >
                        <Instagram size={14} />
                        <span>Instagram First Comment</span>
                      </button>
                      <button
                        type="button"
                        className={`top-tab ${activeFirstCommentTab === 'facebook' ? 'is-active' : ''}`}
                        onClick={() => setActiveFirstCommentTab('facebook')}
                      >
                        <LayoutGrid size={14} />
                        <span>Facebook First Comment</span>
                      </button>
                    </div>

                    {activeFirstCommentTab === 'tiktok' && (
                      <div className="field-group" style={{ marginTop: 12 }}>
                        <label className="field-label">TikTok First Comment</label>
                        <textarea
                          className="textarea"
                          rows={3}
                          placeholder={settings.firstCommentText || 'TikTok specific first comment or link…'}
                          value={settings.tiktokFirstComment || ''}
                          onChange={(e) => onUpdateSettings({ tiktokFirstComment: e.target.value })}
                        />
                      </div>
                    )}

                    {activeFirstCommentTab === 'instagram' && (
                      <div className="field-group" style={{ marginTop: 12 }}>
                        <label className="field-label">Instagram First Comment</label>
                        <textarea
                          className="textarea"
                          rows={3}
                          placeholder={settings.firstCommentText || 'Instagram specific first comment or extra hashtags…'}
                          value={settings.instagramFirstComment || ''}
                          onChange={(e) => onUpdateSettings({ instagramFirstComment: e.target.value })}
                        />
                      </div>
                    )}

                    {activeFirstCommentTab === 'facebook' && (
                      <div className="field-group" style={{ marginTop: 12 }}>
                        <label className="field-label">Facebook First Comment</label>
                        <textarea
                          className="textarea"
                          rows={3}
                          placeholder={settings.firstCommentText || 'Facebook specific first comment or promo link…'}
                          value={settings.facebookFirstComment || ''}
                          onChange={(e) => onUpdateSettings({ facebookFirstComment: e.target.value })}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Card 5: Publishing Pipeline & Action Bar */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">5. Publish Pipeline</h2>
                <p className="card-desc">
                  {isPaused
                    ? 'Automation paused — resume when ready'
                    : isPublishing
                      ? runtime.socialRun?.step || 'Publishing across selected channels…'
                      : !currentVideo
                        ? 'Upload a video above to begin publishing'
                        : selectedChannelsCount === 0
                          ? 'Select at least one destination platform above'
                          : 'Ready to distribute video to selected channels'}
                </p>
              </div>

              <span
                className={`status-badge ${
                  isPublishing ? 'is-posted' : isPaused ? 'is-warn' : 'is-neutral'
                }`}
              >
                {runtime.status}
              </span>
            </div>

            <div className="card-body">
              {/* Visual Pipeline Bar */}
              <div className="pipeline" aria-label="Omni publish pipeline">
                {PIPELINE_STEPS.map((st, idx) => {
                  const isActive = isPublishing && runtime.phase === st.id;
                  const isDone = isPublishing && activeStepIdx > idx;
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

              {/* Status & Target Info */}
              {isPublishing && (
                <div className="omni-running-banner" style={{ marginTop: 14 }}>
                  <span className="status-dot pulse" />
                  <span style={{ fontWeight: 600 }}>
                    {runtime.currentTargetLabel || runtime.socialRun?.step || 'Processing publish…'}
                  </span>
                  {runtime.countdownSeconds > 0 && (
                    <span className="field-hint" style={{ marginLeft: 'auto' }}>
                      Safety delay: {runtime.countdownSeconds}s
                    </span>
                  )}
                </div>
              )}

              {/* Action Buttons */}
              <div className="action-row" style={{ marginTop: 14 }}>
                {isPublishing ? (
                  <>
                    <button
                      type="button"
                      className="btn"
                      onClick={onPause}
                      title="Pause publishing"
                    >
                      <Pause size={15} />
                      <span>Pause</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={onStop}
                      title="Stop automation"
                    >
                      <Square size={15} />
                      <span>Stop</span>
                    </button>
                  </>
                ) : isPaused ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={onResume}
                      title="Resume paused operation"
                    >
                      <Play size={15} />
                      <span>Resume</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={onStop}
                      title="Cancel remaining"
                    >
                      <Square size={15} />
                      <span>Stop</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!currentVideo || selectedChannelsCount === 0 || busyOther}
                      onClick={() => onStartPublish(false, getTargetDestinationsArray())}
                      style={{ minWidth: 200 }}
                    >
                      <Send size={15} />
                      <span>
                        Publish Video ({selectedChannelsCount} Channel{selectedChannelsCount === 1 ? '' : 's'})
                      </span>
                    </button>

                    <button
                      type="button"
                      className="btn"
                      disabled={!currentVideo || selectedChannelsCount === 0 || busyOther}
                      onClick={() => onStartPublish(true, getTargetDestinationsArray())}
                      title="Prepare composer and verify media in Chrome without submitting"
                    >
                      <TestTube2 size={15} />
                      <span>Dry Run Test</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Right Side Column (col-side) */}
        <div className="col-side">
          {/* Card 5: Live Chrome Browser Viewport */}
          <BrowserPreviewCard
            runtime={runtime}
            busyBrowser={busyBrowser}
            onLaunchBrowser={onLaunchBrowser}
          />

          {/* Card 6: Authentication & Session Helper */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Channel Accounts</h3>
                <p className="card-desc">Single Chrome window session check</p>
              </div>

              {!runtime.browserOpen ? (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={onLaunchBrowser}
                  disabled={busyBrowser}
                >
                  <Globe size={13} />
                  <span>Open Browser</span>
                </button>
              ) : (
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void onFocusBrowser()}
                    title="Bring Chrome window to the front"
                  >
                    <span>Focus</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onCheckLogin('both')}
                    disabled={busyBrowser}
                    title="Check logins"
                  >
                    <RefreshCw size={13} />
                    <span>Check</span>
                  </button>
                </div>
              )}
            </div>

            <div className="card-body">
              <div className="omni-auth-list">
                <div className="omni-auth-item">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Clapperboard size={15} />
                    <span style={{ fontWeight: 600 }}>TikTok</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      className={`status-badge ${
                        isTikTokLoggedIn === true
                          ? 'is-posted'
                          : isTikTokLoggedIn === false
                            ? 'is-danger'
                            : 'is-neutral'
                      }`}
                    >
                      {isTikTokLoggedIn === true
                        ? 'Logged In'
                        : isTikTokLoggedIn === false
                          ? 'Needs Login'
                          : 'Unchecked'}
                    </span>
                    {isTikTokLoggedIn !== true && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={() => onOpenLogin('tiktok')}
                      >
                        Sign In
                      </button>
                    )}
                  </div>
                </div>

                <div className="omni-auth-item">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Instagram size={15} />
                    <span style={{ fontWeight: 600 }}>Instagram</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      className={`status-badge ${
                        isInstagramLoggedIn === true
                          ? 'is-posted'
                          : isInstagramLoggedIn === false
                            ? 'is-danger'
                            : 'is-neutral'
                      }`}
                    >
                      {isInstagramLoggedIn === true
                        ? 'Logged In'
                        : isInstagramLoggedIn === false
                          ? 'Needs Login'
                          : 'Unchecked'}
                    </span>
                    {isInstagramLoggedIn !== true && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={() => onOpenLogin('instagram')}
                      >
                        Sign In
                      </button>
                    )}
                  </div>
                </div>

                <div className="omni-auth-item">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <LayoutGrid size={15} />
                    <span style={{ fontWeight: 600 }}>Facebook</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      className={`status-badge ${
                        isFacebookLoggedIn ? 'is-posted' : 'is-danger'
                      }`}
                    >
                      {isFacebookLoggedIn ? 'Logged In' : 'Needs Login'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Card: Telegram Publisher Bot Integration */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Bot size={16} />
                  <span>Telegram Publisher Bot</span>
                </h3>
                <p className="card-desc">Interactive mobile publishing pipeline</p>
              </div>
              <span className="status-badge is-posted">
                Active Polling
              </span>
            </div>

            <div className="card-body">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="field-label" style={{ margin: 0 }}>Bot Account:</span>
                  <a
                    href="https://t.me/AUTOPioOST_bot"
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>@AUTOPioOST_bot</span>
                    <ExternalLink size={12} />
                  </a>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="field-label" style={{ margin: 0 }}>Target Chat ID:</span>
                  <code style={{ fontSize: 12 }}>{settings.telegramChatId || '-1004376102638'}</code>
                </div>

                <div style={{ padding: '8px 10px', background: 'var(--surface-sunken)', borderRadius: 6, fontSize: 12, lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Workflow Steps:</div>
                  <div>1. Send MP4 video to @AUTOPioOST_bot</div>
                  <div>2. Select channels (TikTok, Instagram, Facebook)</div>
                  <div>3. Enter Caption &amp; First Comment</div>
                  <div>4. Receive execution status &amp; reach report</div>
                </div>

                {telegramStatusMsg && (
                  <div
                    style={{
                      padding: '6px 10px',
                      borderRadius: 4,
                      fontSize: 12,
                      background: 'var(--surface-sunken)',
                      borderLeft: '3px solid var(--primary)'
                    }}
                  >
                    {telegramStatusMsg}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flex: 1 }}
                    onClick={handleTestTelegram}
                    disabled={telegramTesting}
                  >
                    <Send size={13} />
                    <span>{telegramTesting ? 'Testing…' : 'Send Test Ping'}</span>
                  </button>
                  <a
                    href="https://t.me/AUTOPioOST_bot"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <ExternalLink size={13} />
                    <span>Open Bot</span>
                  </a>
                </div>
              </div>
            </div>
          </section>

          {/* Card 7: Real-Time Execution Logs */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Live Execution Logs</h3>
                <p className="card-desc">Console events and step status</p>
              </div>
              <span className="status-badge is-neutral">
                {runtime.logs.length} event{runtime.logs.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="card-body">
              <div className="log-console" style={{ maxHeight: 240, overflowY: 'auto' }}>
                {runtime.logs.length === 0 ? (
                  <div className="field-hint" style={{ padding: '16px 8px', textAlign: 'center' }}>
                    No execution events recorded yet.
                  </div>
                ) : (
                  runtime.logs.slice(0, 40).map((log) => (
                    <div key={log.id} className={`log-entry is-${log.level}`}>
                      <div className="log-head">
                        <span className="log-level">{log.level.toUpperCase()}</span>
                        <span className="log-time">{log.timestamp.slice(11, 19)}</span>
                      </div>
                      <div className="log-msg">{log.message}</div>
                      {log.detail && <div className="log-detail">{log.detail}</div>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* Card 8: Unified Publishing History */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Publish History</h3>
                <p className="card-desc">Recent multi-channel posts</p>
              </div>
              {(social.history || []).length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={onClearHistory}
                  title="Clear history"
                >
                  <Trash2 size={13} />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <div className="card-body">
              {(social.history || []).length === 0 ? (
                <div className="field-hint" style={{ padding: '16px 8px', textAlign: 'center' }}>
                  No published posts yet.
                </div>
              ) : (
                <div className="history-list" style={{ maxHeight: 260, overflowY: 'auto' }}>
                  {(social.history || []).slice(0, 20).map((h) => (
                    <div key={h.id} className="history-item">
                      <div className="history-item-head">
                        <span
                          className={`status-badge ${
                            h.platform === 'tiktok'
                              ? 'is-posted'
                              : h.platform === 'instagram'
                                ? 'is-warn'
                                : 'is-neutral'
                          }`}
                        >
                          {h.platform.toUpperCase()}
                        </span>
                        <span
                          className={`status-badge ${
                            h.status === 'published'
                              ? 'is-posted'
                              : h.status === 'dry_run'
                                ? 'is-neutral'
                                : 'is-danger'
                          }`}
                        >
                          {h.status}
                        </span>
                        <span className="history-item-date">{formatDateTime(h.publishedAt)}</span>
                      </div>
                      <div className="history-item-caption">
                        {h.captionSnippet || 'No caption text'}
                      </div>
                      {h.note && <div className="field-hint">{h.note}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
