import { useState } from 'react';
import {
  BarChart3,
  Briefcase,
  Calendar,
  Clapperboard,
  Facebook,
  Ghost,
  Globe,
  Instagram,
  LayoutGrid,
  MessageCircle,
  MessageSquare,
  Moon,
  Power,
  RefreshCw,
  Send,
  Settings,
  Share2,
  Sparkles,
  Store,
  Sun,
  Timer,
  TrendingUp,
  Unlock,
  UserPlus,
  Webhook
} from 'lucide-react';
import type { AppTab, RuntimeState, WorkspaceItem } from '../types';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

export interface TopBarProps {
  runtime: RuntimeState;
  darkTheme: boolean;
  busyBrowser: boolean;
  activeTab: AppTab;
  workspaces?: WorkspaceItem[];
  activeWorkspaceId?: string;
  switchingWorkspace?: boolean;
  onSwitchWorkspace?: (id: string) => Promise<void> | void;
  onOpenWorkspaceManager?: () => void;
  groupsCount: number;
  friendsBadge: string | number;
  commentsBadge: string | number;
  tiktokBadge?: number;
  instagramBadge?: number;
  omniBadge?: number;
  analyticsCount: number;
  onChangeTab: (tab: AppTab) => void;
  onToggleTheme: () => void;
  onLaunchBrowser: () => void;
  onCheckBrowser: () => void;
  onCloseBrowser: () => void;
  onUnlockBrowser?: () => void;
  powerOn?: boolean;
  onTogglePower?: () => void;
}

export function TopBar({
  runtime,
  darkTheme,
  busyBrowser,
  activeTab,
  workspaces = [],
  activeWorkspaceId = 'default',
  switchingWorkspace = false,
  onSwitchWorkspace,
  onOpenWorkspaceManager,
  groupsCount,
  friendsBadge,
  commentsBadge,
  tiktokBadge = 0,
  instagramBadge = 0,
  omniBadge = 0,
  analyticsCount,
  onChangeTab,
  onToggleTheme,
  onLaunchBrowser,
  onCheckBrowser,
  onCloseBrowser,
  onUnlockBrowser,
  powerOn = true,
  onTogglePower
}: TopBarProps) {
  const [groupOverride, setGroupOverride] = useState<
    'publishing' | 'engagement' | 'growth' | 'platforms' | 'settings' | null
  >(null);

  type NavGroupId = 'publishing' | 'engagement' | 'growth' | 'platforms' | 'settings';

  const groupTabs: Record<NavGroupId, AppTab[]> = {
    publishing: ['omni', 'studio', 'groups', 'marketplace', 'schedule', 'flow'],
    engagement: ['comments', 'messaging', 'instagram_comments', 'instagram_outreach'],
    growth: ['friends', 'growth', 'analytics', 'linkedin'],
    platforms: ['studio', 'instagram', 'tiktok', 'linkedin', 'snapchat', 'whatsapp'],
    settings: ['integrations']
  };

  const inferredGroup: NavGroupId = groupTabs.publishing.includes(activeTab)
    ? 'publishing'
    : groupTabs.engagement.includes(activeTab)
      ? 'engagement'
      : groupTabs.growth.includes(activeTab)
        ? 'growth'
        : groupTabs.settings.includes(activeTab)
          ? 'settings'
          : 'platforms';

  const activeGroup: NavGroupId =
    groupOverride && groupTabs[groupOverride].includes(activeTab) ? groupOverride : inferredGroup;

  const selectGroup = (groupId: NavGroupId) => {
    setGroupOverride(groupId);
    if (!groupTabs[groupId].includes(activeTab)) {
      onChangeTab(groupTabs[groupId][0]);
    }
  };

  const isBrowserConnected = runtime.browserOpen && runtime.loggedIn;

  const pillClass = runtime.browserOpen
    ? isBrowserConnected
      ? 'status-pill is-connected'
      : 'status-pill is-warn'
    : 'status-pill is-offline';

  const pillLabel = !runtime.browserOpen
    ? 'Browser Offline'
    : isBrowserConnected
      ? `${runtime.browserName || 'Chrome'} Online`
      : `${runtime.browserName || 'Chrome'} (Login needed)`;

  return (
    <header className="topbar">
      <div className="topbar-inner tk-c295a4">
        {/* Left: Brand Identity & Workspace Switcher */}
        <div className="tk-46e289">
          <div
            className="tk-b3bee3"
            onClick={() => onChangeTab('studio')}
            title="Go to Campaign Studio"
          >
            <div
              className="tk-0e3b47"
            >
              <LayoutGrid size={17} />
            </div>
            <div className="tk-787001">
              <span className="tk-f917bf">
                Social Studio
              </span>
            </div>
          </div>

          <div className="tk-a75ccb" />

          {/* Workspace Switcher */}
          {workspaces.length > 0 && onSwitchWorkspace && onOpenWorkspaceManager && (
            <WorkspaceSwitcher
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              onSwitchWorkspace={onSwitchWorkspace}
              onOpenManageModal={onOpenWorkspaceManager}
              switching={switchingWorkspace}
            />
          )}
        </div>

        {/* Center: Grouped Navigation (النشر، التفاعل، النمو، المنصات، الإعدادات) */}
        <nav className="tk-a9f2b9" aria-label="Main navigation">
          <button
            type="button"
            className={`tk-68c35a top-tab ${activeGroup === 'publishing' ? 'is-active' : ''}`}
            onClick={() => selectGroup('publishing')}
          >
            <Share2 size={13.5} />
            <span>النشر</span>
            {(omniBadge > 0 || (runtime.pendingScheduleCount || 0) > 0) && (
              <span className="top-nav-badge">{omniBadge + (runtime.pendingScheduleCount || 0)}</span>
            )}
          </button>

          <button
            type="button"
            className={`tk-f6656b top-tab ${activeGroup === 'engagement' ? 'is-active' : ''}`}
            onClick={() => selectGroup('engagement')}
          >
            <MessageSquare size={13.5} />
            <span>التفاعل</span>
            {Number(commentsBadge) > 0 && <span className="top-nav-badge">{commentsBadge}</span>}
          </button>

          <button
            type="button"
            className={`tk-f6656b top-tab ${activeGroup === 'growth' ? 'is-active' : ''}`}
            onClick={() => selectGroup('growth')}
          >
            <TrendingUp size={13.5} />
            <span>النمو</span>
            {(Number(friendsBadge) > 0 || analyticsCount > 0) && (
              <span className="top-nav-badge">{Number(friendsBadge) || analyticsCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`tk-f6656b top-tab ${activeGroup === 'platforms' ? 'is-active' : ''}`}
            onClick={() => selectGroup('platforms')}
          >
            <LayoutGrid size={13.5} />
            <span>المنصات</span>
          </button>

          <button
            type="button"
            className={`tk-f6656b top-tab ${activeGroup === 'settings' ? 'is-active' : ''}`}
            onClick={() => selectGroup('settings')}
          >
            <Settings size={13.5} />
            <span>الإعدادات</span>
          </button>
        </nav>

        {/* Right: Auto-Publisher Widget, Browser Controls, Theme Toggle, Workspace Manager */}
        <div className="tk-8da1b0">
          {/* Quick Auto-Publish on Due Time Control */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 12px',
              borderRadius: 20,
              background: runtime.scheduleEnabled !== false ? 'rgba(16, 185, 129, 0.12)' : 'var(--bg-surface-subtle)',
              border: `1px solid ${runtime.scheduleEnabled !== false ? 'rgba(16, 185, 129, 0.45)' : 'var(--border-subtle)'}`,
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
            onClick={() => onChangeTab('schedule')}
            title="نظام النشر الآلي: ينشر المنشور من البرنامج فور اقتراب وحلول موعده المجدول مباشرة. اضغط للذهاب للأجندة."
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: runtime.scheduleEnabled !== false ? '#10b981' : '#9ca3af',
                boxShadow: runtime.scheduleEnabled !== false ? '0 0 6px #10b981' : 'none'
              }}
            />
            <div className="tk-b9a4ef">
              <Timer size={13} color={runtime.scheduleEnabled !== false ? '#10b981' : 'var(--text-secondary)'} />
              <span style={{ color: runtime.scheduleEnabled !== false ? '#10b981' : 'var(--text-secondary)' }}>
                {runtime.nextScheduledPost ? (
                  `نشر آلي قادم (${new Date(runtime.nextScheduledPost.scheduledAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })})`
                ) : (
                  'النشر الآلي: مفعّل'
                )}
              </span>
            </div>
          </div>

          {/* Status Pill */}
          <div className={pillClass} title={runtime.currentUrl || 'Chrome session'}>
            <span
              className={`status-dot ${
                runtime.status === 'running' ||
                runtime.status === 'importing' ||
                runtime.status === 'social_publishing'
                  ? 'pulse'
                  : ''
              }`}
            />
            <span>{pillLabel}</span>
          </div>

          {runtime.browserOpen ? (
            <div className="tk-18a0ac">
              <button
                type="button"
                className="btn btn-sm tk-95ef1d"
                onClick={onCheckBrowser}
                disabled={busyBrowser}
                title="Refresh browser status"
              >
                <RefreshCw size={13} />
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger tk-95ef1d"
                onClick={onCloseBrowser}
                disabled={busyBrowser}
                title="Close browser"
              >
                <Power size={13} />
              </button>
            </div>
          ) : (
            <div className="tk-e5a783">
              <button
                type="button"
                className="btn btn-sm btn-primary tk-2832cc"
                onClick={onLaunchBrowser}
                disabled={busyBrowser}
              >
                <Globe size={13} />
                <span>{busyBrowser ? 'Opening…' : 'Open Browser'}</span>
              </button>
              {onUnlockBrowser && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost tk-399819"
                  onClick={onUnlockBrowser}
                  disabled={busyBrowser}
                  title="Unlock browser profile"
                >
                  <Unlock size={13} />
                </button>
              )}
            </div>
          )}

          {/* Power ON / OFF Toggle */}
          {onTogglePower && (
            <button
              type="button"
              className={`tk-009c32 ${`btn btn-sm ${powerOn ? 'btn-danger' : 'btn-primary'}`}`}
              onClick={onTogglePower}
              title={powerOn ? 'إيقاف تشغيل البرنامج (OFF)' : 'تشغيل البرنامج (ON)'}
            >
              <Power size={13.5} />
              <span>{powerOn ? 'OFF' : 'ON'}</span>
            </button>
          )}

          {/* Manage Workspaces quick button */}
          {onOpenWorkspaceManager && (
            <button
              type="button"
              className="btn btn-icon"
              onClick={onOpenWorkspaceManager}
              title="Workspaces & Brands Manager"
              aria-label="Manage Workspaces"
            >
              <Briefcase size={15} />
            </button>
          )}

          {/* Dark / Light Toggle */}
          <button
            type="button"
            className="btn btn-icon"
            onClick={onToggleTheme}
            aria-label={darkTheme ? 'Switch to light theme' : 'Switch to dark theme'}
            title={darkTheme ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {darkTheme ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </div>

      {/* Sub-navigation for the active category group */}
      {activeGroup === 'publishing' && (
        <div className="top-subnav-bar">
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'omni' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('omni')}
          >
            <Share2 size={13} />
            <span>النشر الموحد (Insta + FB + All) ({omniBadge})</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'studio' || activeTab === 'groups' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('studio')}
          >
            <LayoutGrid size={13} />
            <span>نشر المجموعات (Campaign Studio) ({groupsCount})</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'marketplace' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('marketplace')}
          >
            <Store size={13} />
            <span>ماركتبليس الجزائر (Marketplace 58)</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'schedule' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('schedule')}
          >
            <Calendar size={13} />
            <span>الأجندة والمؤقت ({runtime.pendingScheduleCount || 0})</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'flow' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('flow')}
          >
            <Sparkles size={13} />
            <span>Flow AI</span>
          </button>
        </div>
      )}

      {activeGroup === 'engagement' && (
        <div className="top-subnav-bar">
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'comments' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('comments')}
          >
            <MessageSquare size={13} />
            <span>تعليقات فيسبوك + n8n ({commentsBadge})</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'messaging' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('messaging')}
          >
            <Send size={13} />
            <span>مراسلة فيسبوك وإضافة الأصدقاء</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'instagram_comments' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('instagram_comments')}
          >
            <MessageSquare size={13} />
            <span>تعليقات إنستغرام + n8n</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'instagram_outreach' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('instagram_outreach')}
          >
            <Send size={13} />
            <span>مراسلة ومتابعة إنستغرام (DM &amp; Follow)</span>
          </button>
        </div>
      )}

      {activeGroup === 'growth' && (
        <div className="top-subnav-bar">
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'friends' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('friends')}
          >
            <UserPlus size={13} />
            <span>إضافة أصدقاء فيسبوك ({friendsBadge})</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'linkedin' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('linkedin')}
          >
            <Briefcase size={13} />
            <span>LinkedIn Connect &amp; Grow</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'analytics' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('analytics')}
          >
            <BarChart3 size={13} />
            <span>التحليلات (Analytics) ({analyticsCount})</span>
          </button>
        </div>
      )}

      {activeGroup === 'platforms' && (
        <div className="top-subnav-bar">
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'studio' || activeTab === 'groups' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('studio')}
          >
            <Facebook size={13} />
            <span>Facebook ({groupsCount})</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'instagram' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('instagram')}
          >
            <Instagram size={13} />
            <span>Instagram ({instagramBadge})</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'tiktok' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('tiktok')}
          >
            <Clapperboard size={13} />
            <span>TikTok ({tiktokBadge})</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'linkedin' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('linkedin')}
          >
            <Briefcase size={13} />
            <span>LinkedIn</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'snapchat' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('snapchat')}
          >
            <Ghost size={13} />
            <span>Snapchat</span>
          </button>
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'whatsapp' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('whatsapp')}
          >
            <MessageCircle size={13} />
            <span>WhatsApp</span>
          </button>
        </div>
      )}

      {activeGroup === 'settings' && (
        <div className="top-subnav-bar">
          <button
            type="button"
            className={`tk-d34670 btn btn-sm ${activeTab === 'integrations' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onChangeTab('integrations')}
          >
            <Webhook size={13} />
            <span>API / ربط خارجي</span>
          </button>
          {onOpenWorkspaceManager && (
            <button
              type="button"
              className="tk-d34670 btn btn-sm btn-ghost"
              onClick={onOpenWorkspaceManager}
            >
              <LayoutGrid size={13} />
              <span>إدارة مساحات العمل</span>
            </button>
          )}
          <button
            type="button"
            className="tk-d34670 btn btn-sm btn-ghost"
            onClick={onToggleTheme}
          >
            {darkTheme ? <Sun size={13} /> : <Moon size={13} />}
            <span>{darkTheme ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
          </button>
        </div>
      )}
    </header>
  );
}
