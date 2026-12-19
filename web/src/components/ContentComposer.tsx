import { useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Eye,
  EyeOff,
  Hash,
  HelpCircle,
  ImagePlus,
  Link2,
  MessageSquare,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type { MediaAsset } from '../types';

interface ContentComposerProps {
  link: string;
  message: string;
  media: MediaAsset[];
  hashtagPresets: string[];
  saveStatus: 'saved' | 'saving';
  linkError: string;
  firstCommentEnabled?: boolean;
  firstCommentText?: string;
  spintaxEnabled?: boolean;
  onChangeLink: (value: string) => void;
  onChangeMessage: (value: string) => void;
  onChangeFirstCommentEnabled?: (enabled: boolean) => void;
  onChangeFirstCommentText?: (text: string) => void;
  onChangeSpintaxEnabled?: (enabled: boolean) => void;
  onUploadMedia: (files: FileList | File[]) => Promise<void>;
  onDeleteMedia: (id: string) => Promise<void>;
  onClearMedia: () => Promise<void>;
}

function resolveSpintaxLocal(text: string): string {
  if (!text) return '';
  let res = text;
  const re = /\{([^{}]+)\}/;
  while (re.test(res)) {
    res = res.replace(re, (_, choices) => {
      const p = choices.split('|');
      return p[Math.floor(Math.random() * p.length)];
    });
  }
  return res;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const CTA_PRESETS = [
  '💬 ما رأيكم في هذا السعر؟',
  '📍 من أي ولاية تتابعنا؟ شاركنا بالتعليقات 👇',
  '❓ أيهما تفضل؟ شاركنا رأيك بالتعليقات',
  '📩 اترك تعليقاً أو نقطة ليصلك الكتالوج في الخاص'
];

export function ContentComposer({
  link,
  message,
  media,
  hashtagPresets,
  saveStatus,
  linkError,
  firstCommentEnabled,
  firstCommentText,
  spintaxEnabled,
  onChangeLink,
  onChangeMessage,
  onChangeFirstCommentEnabled,
  onChangeFirstCommentText,
  onChangeSpintaxEnabled,
  onUploadMedia,
  onDeleteMedia,
  onClearMedia
}: ContentComposerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [spintaxPreview, setSpintaxPreview] = useState<string | null>(null);

  const insertSpintaxSnippet = () => {
    const snippet = '{خيار 1|خيار 2|خيار 3}';
    onChangeMessage(message ? `${message} ${snippet}` : snippet);
  };

  const testSpintax = () => {
    if (!message) return;
    const resolved = resolveSpintaxLocal(message);
    setSpintaxPreview(resolved);
  };

  const appendCTA = (cta: string) => {
    const trimmed = message.trimEnd();
    if (!trimmed) {
      onChangeMessage(cta);
    } else if (!trimmed.includes(cta)) {
      onChangeMessage(`${trimmed}\n\n${cta}`);
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      await onUploadMedia(files);
    } finally {
      setUploading(false);
    }
  };

  const handlePasteLink = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) onChangeLink(text.trim());
    } catch {
      // Clipboard read denied by browser permissions
    }
  };

  const appendHashtags = (tags: string) => {
    const trimmed = message.trimEnd();
    if (!trimmed) {
      onChangeMessage(tags);
    } else if (!trimmed.includes(tags)) {
      onChangeMessage(`${trimmed}\n${tags}`);
    }
  };

  const combinedPreviewText = [message.trim(), link.trim()].filter(Boolean).join('\n\n');

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-group">
          <span className="step-badge">1</span>
          <div>
            <h2 className="card-title">Post Content & Media</h2>
            <p className="card-desc">
              Configure your live link, message, hashtags, and media. Needs at least one item.
            </p>
          </div>
        </div>
        <div className="toolbar-group">
          <span className="badge">
            <Check size={12} />
            {saveStatus === 'saving' ? 'Saving…' : 'Auto-saved'}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowPreview((v) => !v)}
          >
            {showPreview ? <EyeOff size={14} /> : <Eye size={14} />}
            <span>{showPreview ? 'Hide Preview' : 'Preview'}</span>
          </button>
        </div>
      </div>

      <div className="card-body">
        <div className="field">
          <div className="field-label-row">
            <label className="field-label" htmlFor="live-link-input">
              Facebook Live or Post Link (optional)
            </label>
            <span className="field-meta">facebook.com / fb.watch</span>
          </div>
          <div className="input-wrap">
            <Link2 size={16} className="input-icon" />
            <input
              id="live-link-input"
              type="url"
              className="input has-icon has-action"
              placeholder="https://www.facebook.com/username/videos/..."
              value={link}
              onChange={(e) => onChangeLink(e.target.value)}
            />
            <div className="input-inline-action">
              {link ? (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => onChangeLink('')}
                  title="Clear link"
                >
                  <X size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handlePasteLink}
                  title="Paste from clipboard"
                >
                  <ClipboardPaste size={13} />
                  <span>Paste</span>
                </button>
              )}
            </div>
          </div>
          {linkError && <span className="field-error">{linkError}</span>}
        </div>

        <div className="field">
          <div className="field-label-row">
            <label className="field-label" htmlFor="post-message-input">
              Post Text & Hashtags
            </label>
            <span className="field-meta">{message.length} chars</span>
          </div>
          <textarea
            id="post-message-input"
            className="textarea"
            placeholder="Write your announcement, call to action, or #hashtags…"
            value={message}
            onChange={(e) => onChangeMessage(e.target.value)}
          />
          <div className="chip-row">
            <span className="field-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Hash size={12} /> Quick tags:
            </span>
            {hashtagPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                className="chip"
                onClick={() => appendHashtags(preset)}
              >
                {preset}
              </button>
            ))}
          </div>

          {/* Spintax Helper & CTA Buttons */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
              onClick={insertSpintaxSnippet}
              title="أدخل قالب تنويع الكلمات لمنع كشف المحتوى المكرر"
            >
              <Sparkles size={13} color="var(--primary)" />
              <span>إدراج Spintax</span>
            </button>
            {message.includes('{') && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                onClick={testSpintax}
                title="توليد نموذج عشوائي لتجربة التباين"
              >
                <Shuffle size={13} />
                <span>تجربة توليد عشوائي</span>
              </button>
            )}
          </div>

          {spintaxPreview && (
            <div style={{ background: 'var(--surface-sunken)', border: '1px dashed var(--primary)', borderRadius: 6, padding: '8px 12px', fontSize: 12.5, marginTop: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, color: 'var(--primary)', marginBottom: 4 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Shuffle size={13} />
                  <span>نموذج عشوائي لمجموعة معينة (Spintax Sample):</span>
                </span>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                  onClick={() => setSpintaxPreview(null)}
                >
                  <X size={12} />
                </button>
              </div>
              <div style={{ whiteSpace: 'pre-wrap', color: 'var(--text-main)' }}>{spintaxPreview}</div>
            </div>
          )}

          {/* CTA Presets to boost comments */}
          <div className="chip-row" style={{ marginTop: 10 }}>
            <span className="field-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              🔥 أسئلة تفاعلية لزيادة الرواج (CTA):
            </span>
            {CTA_PRESETS.map((cta) => (
              <button
                key={cta}
                type="button"
                className="chip"
                style={{ fontSize: 11.5 }}
                onClick={() => appendCTA(cta)}
              >
                {cta}
              </button>
            ))}
          </div>
        </div>

        {/* Auto First Comment Card */}
        <div className="field" style={{ background: 'var(--surface-sunken)', padding: 14, borderRadius: 8, border: '1px solid var(--border-subtle)', marginTop: 8 }}>
          <div className="field-label-row" style={{ marginBottom: 6 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 700, fontSize: 13.5, color: 'var(--text-strong)' }}>
              <input
                type="checkbox"
                checked={firstCommentEnabled ?? false}
                onChange={(e) => onChangeFirstCommentEnabled?.(e.target.checked)}
                style={{ width: 16, height: 16, cursor: 'pointer' }}
              />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <MessageSquare size={16} color="var(--primary)" />
                <span>أول تعليق تلقائي (Auto First Comment)</span>
              </span>
            </label>
            <span className="badge" style={{ fontSize: 11, background: firstCommentEnabled ? 'var(--primary-subtle)' : 'transparent', color: firstCommentEnabled ? 'var(--primary)' : 'var(--text-muted)' }}>
              {firstCommentEnabled ? 'مفعل' : 'معطل'}
            </span>
          </div>

          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 8px 0' }}>
            نشر تعليق تلقائي فور إتمام نشر البوست في كل مجموعة. ضع هنا روابط الواتساب، وأرقام الهواتف، والتفاصيل لإبقاء المنشور الرئيسي نظيفاً وتجاوز عقوبات خفض الظهور (Shadowban).
          </p>

          {firstCommentEnabled && (
            <div>
              <textarea
                className="textarea"
                style={{ minHeight: 65, fontSize: 13 }}
                placeholder="مثال: للحجز أو الاستفسار تواصلوا معنا عبر الواتساب: 0550... أو زر موقعنا: https://... (يدعم أيضاً Spintax: {تواصلوا معنا|للحجز}: 0550...)"
                value={firstCommentText || ''}
                onChange={(e) => onChangeFirstCommentText?.(e.target.value)}
              />
              <div style={{ fontSize: 11.5, color: 'var(--primary)', marginTop: 4 }}>
                💡 <b>سر الرواج:</b> تعليقك الأول يرفع سرعة التفاعل الأولية (Engagement Velocity) فوراً مما يدفع فيسبوك لعرض المنشور لعدد أكبر من الأعضاء.
              </div>
            </div>
          )}
        </div>

        <div className="field">
          <div className="field-label-row">
            <span className="field-label">Photos & Videos (optional)</span>
            {media.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => void onClearMedia()}
              >
                <Trash2 size={13} />
                <span>Clear all ({media.length})</span>
              </button>
            )}
          </div>

          <div
            className={`dropzone ${dragging ? 'is-dragging' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              hidden
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = '';
              }}
            />
            {uploading ? <Upload size={22} /> : <ImagePlus size={22} />}
            <span className="dropzone-title">
              {uploading
                ? 'Uploading media files…'
                : 'Drop photos or videos here, or click to browse'}
            </span>
            <span className="dropzone-sub">
              Attached files stay saved locally and are added to every selected group post
            </span>
          </div>

          {media.length > 0 && (
            <div className="media-grid">
              {media.map((item) => (
                <div className="media-tile" key={item.id}>
                  {item.mimeType.startsWith('video/') ? (
                    <video src={item.url} muted playsInline />
                  ) : (
                    <img src={item.url} alt={item.originalName} />
                  )}
                  <button
                    type="button"
                    className="media-tile-remove"
                    onClick={() => void onDeleteMedia(item.id)}
                    aria-label={`Remove ${item.originalName}`}
                    title="Remove file"
                  >
                    <X size={13} />
                  </button>
                  <div className="media-tile-meta" title={item.originalName}>
                    {formatBytes(item.size)} · {item.originalName}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {showPreview && (
          <div className="fb-preview">
            <div className="fb-preview-head">
              <div className="fb-avatar">FB</div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>Your Facebook Account</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Group Post Preview · Just now
                </div>
              </div>
            </div>
            <div className="fb-preview-body">
              {combinedPreviewText || (
                <span style={{ color: 'var(--text-muted)' }}>
                  No text or link entered yet.
                </span>
              )}
            </div>
            {link.trim() && <div className="fb-preview-link">{link.trim()}</div>}
            {media.length > 0 && (
              <div className="media-grid">
                {media.slice(0, 4).map((item) => (
                  <div className="media-tile" key={`prev-${item.id}`}>
                    {item.mimeType.startsWith('video/') ? (
                      <video src={item.url} muted />
                    ) : (
                      <img src={item.url} alt={item.originalName} />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

