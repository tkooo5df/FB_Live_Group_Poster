import { useState } from 'react';
import type { AppTab, RuntimeState, ScheduledPostItem, SocialHistoryItem } from '../types';
import { PlatformBadge, StudioIcon } from './icons/StudioIcons';

export interface DashboardHomeProps {
  runtime: RuntimeState;
  groupsCount: number;
  selectedGroupsCount: number;
  scheduledPosts: ScheduledPostItem[];
  socialHistory: SocialHistoryItem[];
  errorBanner?: string;
  loading?: boolean;
  onNavigate: (tab: AppTab) => void;
  onLaunchBrowser: () => void;
}

export function DashboardHome({
  runtime,
  groupsCount,
  selectedGroupsCount,
  scheduledPosts,
  socialHistory,
  errorBanner = '',
  loading = false,
  onNavigate,
  onLaunchBrowser
}: DashboardHomeProps) {
  const [filterHealth, setFilterHealth] = useState<'all' | 'issues'>('all');

  const todayKey = new Date().toISOString().slice(0, 10);
  const todaysQueue = scheduledPosts.filter(
    (p) => p.status === 'pending' && (!p.scheduledAt || p.scheduledAt.startsWith(todayKey))
  );
  const recentResults = socialHistory.slice(0, 6);

  const healthItems = [
    {
      id: 'browser',
      label: 'Chrome Session',
      ok: Boolean(runtime.browserOpen && runtime.loggedIn),
      detail: runtime.loggedIn ? 'Connected' : runtime.browserOpen ? 'Login needed' : 'Closed'
    },
    {
      id: 'tiktok',
      label: 'TikTok',
      platform: 'tiktok' as const,
      ok: runtime.socialAuth?.tiktokLoggedIn === true,
      detail: runtime.socialAuth?.tiktokLoggedIn === true ? 'Authenticated' : 'Check session'
    },
    {
      id: 'instagram',
      label: 'Instagram',
      platform: 'instagram' as const,
      ok: runtime.socialAuth?.instagramLoggedIn === true,
      detail: runtime.socialAuth?.instagramLoggedIn === true ? 'Authenticated' : 'Check session'
    },
    {
      id: 'scheduler',
      label: 'Auto Scheduler',
      ok: runtime.scheduleEnabled !== false,
      detail: runtime.scheduleEnabled !== false ? 'Active' : 'Paused'
    }
  ];

  const visibleHealth = filterHealth === 'issues' ? healthItems.filter((h) => !h.ok) : healthItems;

  return (
    <section className="studio-home">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 'var(--text-xl)' }}>لوحة التحكم الرئيسية</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
            نظرة فورية على قائمة النشر اليومية، آخر النتائج، وصحة الحسابات المتصلة.
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="ds-btn ds-btn-primary" onClick={() => onNavigate('studio')}>
            <StudioIcon name="publish" size={16} />
            <span>فتح محرر النشر (3-Pane)</span>
          </button>
          <button type="button" className="ds-btn" onClick={() => onNavigate('schedule')}>
            <StudioIcon name="schedule" size={16} />
            <span>الأجندة ({scheduledPosts.length})</span>
          </button>
        </div>
      </div>

      {errorBanner && (
        <div className="ds-card" style={{ borderColor: 'var(--danger-border)', background: 'var(--danger-bg)' }}>
          <div className="row" style={{ gap: 8, color: 'var(--danger-text)' }}>
            <StudioIcon name="error" size={18} />
            <strong>تنبيه النظام:</strong>
            <span>{errorBanner}</span>
          </div>
        </div>
      )}

      {loading ? (
        <div className="studio-home-grid">
          <div className="ds-card">
            <div className="ds-skeleton" style={{ height: 22, width: '55%', marginBottom: 12 }} />
            <div className="ds-skeleton" style={{ height: 68, width: '100%' }} />
          </div>
          <div className="ds-card">
            <div className="ds-skeleton" style={{ height: 22, width: '55%', marginBottom: 12 }} />
            <div className="ds-skeleton" style={{ height: 68, width: '100%' }} />
          </div>
          <div className="ds-card">
            <div className="ds-skeleton" style={{ height: 22, width: '55%', marginBottom: 12 }} />
            <div className="ds-skeleton" style={{ height: 68, width: '100%' }} />
          </div>
        </div>
      ) : (
        <div className="studio-home-grid">
          {/* 1. Today's Queue */}
          <article className="ds-card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <div className="row" style={{ gap: 8 }}>
                <StudioIcon name="queue" size={18} />
                <h2 style={{ margin: 0, fontSize: 'var(--text-md)' }}>قائمة اليوم (Today's Queue)</h2>
              </div>
              <span className="ds-badge ds-badge-brand">{todaysQueue.length}</span>
            </div>

            {todaysQueue.length === 0 ? (
              <div className="ds-empty-state" style={{ padding: '24px 16px' }}>
                <StudioIcon name="schedule" size={24} />
                <span>لا توجد منشورات مجدولة لليوم.</span>
                <button type="button" className="ds-btn" onClick={() => onNavigate('schedule')}>
                  جدولة منشور جديد
                </button>
              </div>
            ) : (
              <div className="col" style={{ gap: 8 }}>
                {todaysQueue.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-subtle)'
                    }}
                  >
                    <span style={{ fontSize: 'var(--text-sm)', fontWeight: 500 }}>
                      {item.message?.slice(0, 38) || item.destination || 'Scheduled Post'}
                    </span>
                    <span className="ds-badge ds-badge-warn">قيد الانتظار</span>
                  </div>
                ))}
              </div>
            )}
          </article>

          {/* 2. Last Results */}
          <article className="ds-card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <div className="row" style={{ gap: 8 }}>
                <StudioIcon name="analytics" size={18} />
                <h2 style={{ margin: 0, fontSize: 'var(--text-md)' }}>آخر النتائج (Last Results)</h2>
              </div>
              <span className="ds-badge">{recentResults.length}</span>
            </div>

            {recentResults.length === 0 ? (
              <div className="ds-empty-state" style={{ padding: '24px 16px' }}>
                <StudioIcon name="publish" size={24} />
                <span>لم يتم تسجيل أي عمليات نشر حديثة بعد.</span>
                <span style={{ fontSize: 'var(--text-xs)' }}>
                  المجموعات الجاهزة: {selectedGroupsCount} / {groupsCount}
                </span>
              </div>
            ) : (
              <div className="col" style={{ gap: 8 }}>
                {recentResults.map((res, idx) => (
                  <div
                    key={res.id || idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-subtle)'
                    }}
                  >
                    <div className="row" style={{ gap: 8 }}>
                      {(res.platform === 'facebook' ||
                        res.platform === 'instagram' ||
                        res.platform === 'tiktok') && <PlatformBadge platform={res.platform} size={16} />}
                      <span style={{ fontSize: 'var(--text-sm)' }}>
                        {res.captionSnippet?.slice(0, 32) || res.platform}
                      </span>
                    </div>
                    <span
                      className={`ds-badge ${
                        res.status === 'posted' || res.status === 'success'
                          ? 'ds-badge-success'
                          : 'ds-badge-danger'
                      }`}
                    >
                      {res.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </article>

          {/* 3. Account Health */}
          <article className="ds-card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <div className="row" style={{ gap: 8 }}>
                <StudioIcon name="success" size={18} />
                <h2 style={{ margin: 0, fontSize: 'var(--text-md)' }}>صحة الحسابات (Account Health)</h2>
              </div>
              <div className="ds-tabs">
                <button
                  type="button"
                  className={`ds-tab ${filterHealth === 'all' ? 'is-active' : ''}`}
                  onClick={() => setFilterHealth('all')}
                >
                  الكل
                </button>
                <button
                  type="button"
                  className={`ds-tab ${filterHealth === 'issues' ? 'is-active' : ''}`}
                  onClick={() => setFilterHealth('issues')}
                >
                  تنبيهات
                </button>
              </div>
            </div>

            {visibleHealth.length === 0 ? (
              <div className="ds-empty-state" style={{ padding: '24px 16px' }}>
                <StudioIcon name="success" size={24} />
                <span>جميع الحسابات والجلسات تعمل بشكل سليم.</span>
              </div>
            ) : (
              <div className="col" style={{ gap: 8 }}>
                {visibleHealth.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-surface-subtle)'
                    }}
                  >
                    <div className="row" style={{ gap: 8 }}>
                      {h.platform && <PlatformBadge platform={h.platform} size={16} />}
                      <span style={{ fontSize: 'var(--text-sm)', fontWeight: 500 }}>{h.label}</span>
                    </div>
                    <span className={`ds-badge ${h.ok ? 'ds-badge-success' : 'ds-badge-warn'}`}>
                      {h.detail}
                    </span>
                  </div>
                ))}
                {!runtime.browserOpen && (
                  <button type="button" className="ds-btn" onClick={onLaunchBrowser}>
                    تشغيل المتصفح الآن
                  </button>
                )}
              </div>
            )}
          </article>
        </div>
      )}
    </section>
  );
}
