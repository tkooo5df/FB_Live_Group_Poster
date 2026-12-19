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
  Share2,
  Sparkles,
  Store,
  Sun,
  Timer,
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
  const isFacebookActive =
    activeTab === 'studio' ||
    activeTab === 'groups' ||
    activeTab === 'friends' ||
    activeTab === 'comments' ||
    activeTab === 'messaging' ||
    activeTab === 'growth' ||
    activeTab === 'marketplace';
  const isOmniActive = activeTab === 'omni';
  const isInstagramActive =
    activeTab === 'instagram' ||
    activeTab === 'instagram_comments' ||
    activeTab === 'instagram_outreach';
  const isStudioActive = activeTab === 'studio' || activeTab === 'groups';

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

        {/* Center: Clean Modern Navigation Tabs */}
        <nav
          className="tk-a9f2b9"
          aria-label="Main navigation"
        >
          {/* Facebook */}
          <button
            type="button"
            className={`tk-68c35a ${`top-tab ${isFacebookActive ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('studio')}
          >
            <Facebook size={13.5} color={isFacebookActive ? '#fff' : '#1877f2'} />
            <span>Facebook</span>
            {groupsCount > 0 && (
              <span
                style={{
                  fontSize: 10,
                  padding: '1px 5px',
                  borderRadius: 10,
                  background: isFacebookActive ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-card)',
                  color: isFacebookActive ? '#fff' : 'var(--text-secondary)'
                }}
              >
                {groupsCount}
              </span>
            )}
          </button>

          {/* Instagram */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${isInstagramActive ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('instagram')}
          >
            <Instagram size={13.5} color={isInstagramActive ? '#fff' : '#e1306c'} />
            <span>Instagram</span>
            {instagramBadge > 0 && (
              <span
                style={{
                  fontSize: 10,
                  padding: '1px 5px',
                  borderRadius: 10,
                  background: isInstagramActive ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-card)',
                  color: isInstagramActive ? '#fff' : 'var(--text-secondary)'
                }}
              >
                {instagramBadge}
              </span>
            )}
          </button>

          {/* TikTok */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${activeTab === 'tiktok' ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('tiktok')}
          >
            <Clapperboard size={13.5} color={activeTab === 'tiktok' ? '#fff' : '#00f2fe'} />
            <span>TikTok</span>
            {tiktokBadge > 0 && (
              <span
                style={{
                  fontSize: 10,
                  padding: '1px 5px',
                  borderRadius: 10,
                  background: activeTab === 'tiktok' ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-card)',
                  color: activeTab === 'tiktok' ? '#fff' : 'var(--text-secondary)'
                }}
              >
                {tiktokBadge}
              </span>
            )}
          </button>

          {/* LinkedIn */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${activeTab === 'linkedin' ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('linkedin')}
          >
            <Briefcase size={13.5} color={activeTab === 'linkedin' ? '#fff' : '#0a66c2'} />
            <span>LinkedIn</span>
          </button>

          {/* Snapchat */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${activeTab === 'snapchat' ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('snapchat')}
          >
            <Ghost size={13.5} color={activeTab === 'snapchat' ? '#fff' : '#eab308'} />
            <span>Snapchat</span>
          </button>

          {/* WhatsApp */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${activeTab === 'whatsapp' ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('whatsapp')}
          >
            <MessageCircle size={13.5} color={activeTab === 'whatsapp' ? '#fff' : '#25D366'} />
            <span>WhatsApp</span>
          </button>

          {/* External API / Integrations */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${activeTab === 'integrations' ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('integrations')}
          >
            <Webhook size={13.5} color={activeTab === 'integrations' ? '#fff' : '#6366f1'} />
            <span>API / ربط خارجي</span>
          </button>

          {/* Insta + FB (Multi-Post) */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${isOmniActive ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('omni')}
          >
            <Share2 size={13.5} />
            <span>Insta + FB</span>
            {omniBadge > 0 && (
              <span
                style={{
                  fontSize: 10,
                  padding: '1px 5px',
                  borderRadius: 10,
                  background: isOmniActive ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-card)',
                  color: isOmniActive ? '#fff' : 'var(--text-secondary)'
                }}
              >
                {omniBadge}
              </span>
            )}
          </button>


          {/* Analytics */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${activeTab === 'analytics' ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('analytics')}
          >
            <BarChart3 size={13.5} />
            <span>Analytics</span>
            {analyticsCount > 0 && (
              <span
                style={{
                  fontSize: 10,
                  padding: '1px 5px',
                  borderRadius: 10,
                  background: activeTab === 'analytics' ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-card)',
                  color: activeTab === 'analytics' ? '#fff' : 'var(--text-secondary)'
                }}
              >
                {analyticsCount}
              </span>
            )}
          </button>

          {/* Schedule & Agenda */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${activeTab === 'schedule' ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('schedule')}
          >
            <Calendar size={13.5} />
            <span>الأجندة والمؤقت</span>
            {(runtime.pendingScheduleCount || 0) > 0 && (
              <span
                style={{
                  fontSize: 10,
                  padding: '1px 5px',
                  borderRadius: 10,
                  background: activeTab === 'schedule' ? 'rgba(255, 255, 255, 0.25)' : '#8b5cf6',
                  color: '#fff'
                }}
              >
                {runtime.pendingScheduleCount}
              </span>
            )}
          </button>

          {/* Google Flow AI */}
          <button
            type="button"
            className={`tk-f6656b ${`top-tab ${activeTab === 'flow' ? 'is-active' : ''}`}`}
            onClick={() => onChangeTab('flow')}
          >
            <Sparkles size={13.5} />
            <span>Flow</span>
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

      {/* Sub-navigation for Facebook Tools (Groups, Friends Growth, Auto-Comments) */}
      {isFacebookActive && (
        <div
          className="tk-0ffda8"
        >
          <button
            type="button"
            className={`tk-d34670 ${`btn btn-sm ${activeTab === 'studio' || activeTab === 'groups' ? 'btn-primary' : 'btn-ghost'}`}`}
            onClick={() => onChangeTab('studio')}
          >
            <LayoutGrid size={13} />
            <span>نشر المجموعات (Campaign Studio) ({groupsCount})</span>
          </button>

          <button
            type="button"
            className={`tk-d34670 ${`btn btn-sm ${activeTab === 'marketplace' ? 'btn-primary' : 'btn-ghost'}`}`}
            onClick={() => onChangeTab('marketplace')}
          >
            <Store size={13} />
            <span>ماركتبليس الجزائر (Marketplace 58)</span>
          </button>

          <button
            type="button"
            className={`tk-d34670 ${`btn btn-sm ${activeTab === 'friends' ? 'btn-primary' : 'btn-ghost'}`}`}
            onClick={() => onChangeTab('friends')}
          >
            <UserPlus size={13} />
            <span>Add Friends Automation (إضافة الأصدقاء) ({friendsBadge})</span>
          </button>

          <button
            type="button"
            className={`tk-d34670 ${`btn btn-sm ${activeTab === 'comments' ? 'btn-primary' : 'btn-ghost'}`}`}
            onClick={() => onChangeTab('comments')}
          >
            <MessageSquare size={13} />
            <span>Auto Comments Automation (التعليقات التلقائية) ({commentsBadge})</span>
          </button>

          <button
            type="button"
            className={`tk-d34670 ${`btn btn-sm ${activeTab === 'messaging' ? 'btn-primary' : 'btn-ghost'}`}`}
            onClick={() => onChangeTab('messaging')}
          >
            <Send size={13} />
            <span>قسم المراسلة وإضافة الأصدقاء</span>
          </button>
        </div>
      )}

      {isInstagramActive && (
        <div
          className="fb-subnav tk-0ffda8"
        >
          <button
            type="button"
            className={`tk-d34670 ${`btn btn-sm ${activeTab === 'instagram' ? 'btn-primary' : 'btn-ghost'}`}`}
            onClick={() => onChangeTab('instagram')}
          >
            <Instagram size={13} />
            <span>نشر الريلز والمنشورات (Reels &amp; Posts)</span>
          </button>

          <button
            type="button"
            className={`tk-d34670 ${`btn btn-sm ${activeTab === 'instagram_comments' ? 'btn-primary' : 'btn-ghost'}`}`}
            onClick={() => onChangeTab('instagram_comments')}
          >
            <MessageSquare size={13} />
            <span>التعليقات التلقائية + n8n (Auto Comments)</span>
          </button>

          <button
            type="button"
            className={`tk-d34670 ${`btn btn-sm ${activeTab === 'instagram_outreach' ? 'btn-primary' : 'btn-ghost'}`}`}
            onClick={() => onChangeTab('instagram_outreach')}
          >
            <Send size={13} />
            <span>قسم المراسلة والمتابعة (DM &amp; Follow)</span>
          </button>
        </div>
      )}
    </header>
  );
}
