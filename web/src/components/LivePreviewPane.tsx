import { useState } from 'react';
import type { MediaItem } from '../types';
import { PlatformBadge, StudioIcon, type PlatformBadgeName } from './icons/StudioIcons';

export interface LivePreviewPaneProps {
  workspaceName: string;
  message: string;
  link: string;
  linkError?: string;
  media: MediaItem[];
  firstCommentEnabled?: boolean;
  firstCommentText?: string;
  saveStatus?: 'idle' | 'saving' | 'saved' | 'error';
}

const PREVIEW_PLATFORMS: { id: PlatformBadgeName; label: string }[] = [
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'tiktok', label: 'TikTok' }
];

export function LivePreviewPane({
  workspaceName,
  message,
  link,
  linkError = '',
  media,
  firstCommentEnabled = false,
  firstCommentText = '',
  saveStatus = 'idle'
}: LivePreviewPaneProps) {
  const [platform, setPlatform] = useState<PlatformBadgeName>('facebook');
  const firstMedia = media[0];
  const hasContent = Boolean(message.trim() || link.trim() || media.length > 0);

  return (
    <section className="ds-card">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div className="row" style={{ gap: 8 }}>
          <StudioIcon name="publish" size={18} />
          <h3 style={{ margin: 0, fontSize: 'var(--text-md)' }}>معاينة حية (Live Preview)</h3>
        </div>
        {saveStatus === 'saving' && <span className="ds-badge ds-badge-brand">جاري الحفظ...</span>}
        {saveStatus === 'error' && <span className="ds-badge ds-badge-danger">خطأ في الحفظ</span>}
      </div>

      <div className="ds-tabs" style={{ marginBottom: 12, width: '100%', justifyContent: 'space-between' }}>
        {PREVIEW_PLATFORMS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`ds-tab ${platform === p.id ? 'is-active' : ''}`}
            onClick={() => setPlatform(p.id)}
          >
            <PlatformBadge platform={p.id} size={14} />
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      {linkError && (
        <div
          style={{
            padding: '8px 10px',
            marginBottom: 10,
            borderRadius: 'var(--radius-sm)',
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger-border)',
            color: 'var(--danger-text)',
            fontSize: 'var(--text-xs)'
          }}
        >
          {linkError}
        </div>
      )}

      {!hasContent ? (
        <div className="ds-empty-state">
          <StudioIcon name="publish" size={26} />
          <span>ابدأ بكتابة النص أو إرفاق صورة/فيديو لمشاهدة المعاينة الحية.</span>
        </div>
      ) : (
        <div className="preview-card-frame">
          <div className="row" style={{ gap: 10 }}>
            <PlatformBadge platform={platform} size={22} />
            <div>
              <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{workspaceName || 'Studio Workspace'}</div>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                معاينة {platform} • الآن
              </div>
            </div>
          </div>

          {message.trim() && (
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 'var(--text-sm)', lineHeight: 1.55 }}>
              {message}
            </div>
          )}

          {firstMedia && (
            <div className="preview-media-box">
              {firstMedia.mimeType?.startsWith('video/') ? (
                <video src={firstMedia.url} controls />
              ) : (
                <img src={firstMedia.url} alt={firstMedia.originalName} />
              )}
            </div>
          )}

          {link.trim() && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-surface-subtle)',
                fontSize: 'var(--text-xs)',
                color: 'var(--brand-primary)',
                wordBreak: 'break-all'
              }}
            >
              {link}
            </div>
          )}

          {firstCommentEnabled && firstCommentText.trim() && (
            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 8,
                fontSize: 'var(--text-xs)',
                color: 'var(--text-secondary)'
              }}
            >
              <strong>أول تعليق:</strong> {firstCommentText}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
