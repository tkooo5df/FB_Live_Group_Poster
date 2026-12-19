import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Globe,
  Menu,
  Moon,
  Power,
  Search,
  Sun,
  X
} from 'lucide-react';
import type { AppTab, RuntimeState, WorkspaceItem } from '../types';
import { PlatformBadge, StudioIcon, type PlatformBadgeName, type StudioIconName } from './icons/StudioIcons';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

export interface AppShellProps {
  runtime: RuntimeState;
  darkTheme: boolean;
  rtl: boolean;
  onToggleDir: () => void;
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
  powerOn?: boolean;
  onTogglePower?: () => void;
  children?: ReactNode;
}

interface NavItemDef {
  tab: AppTab;
  label: string;
  icon: StudioIconName;
  platform?: PlatformBadgeName;
  badge?: string | number;
}

export function AppShell({
  runtime,
  darkTheme,
  rtl,
  onToggleDir,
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
  onCloseBrowser,
  powerOn = true,
  onTogglePower,
  children
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  const navGroups: { id: string; title: string; items: NavItemDef[] }[] = useMemo(
    () => [
      {
        id: 'publish',
        title: 'Publish • النشر',
        items: [
          { tab: 'home', label: 'الرئيسية', icon: 'workspace' },
          { tab: 'studio', label: 'محرر النشر (3-Pane)', icon: 'publish', badge: groupsCount || undefined },
          { tab: 'omni', label: 'النشر الموحد', icon: 'queue', badge: omniBadge || undefined },
          { tab: 'marketplace', label: 'ماركتبليس 58', icon: 'marketplace' },
          { tab: 'schedule', label: 'الأجندة والمؤقت', icon: 'schedule', badge: runtime.pendingScheduleCount || undefined },
          { tab: 'flow', label: 'Flow AI', icon: 'ai-flow' }
        ]
      },
      {
        id: 'engage',
        title: 'Engage • التفاعل',
        items: [
          { tab: 'comments', label: 'تعليقات فيسبوك', icon: 'comments', platform: 'facebook', badge: commentsBadge || undefined },
          { tab: 'messaging', label: 'مراسلة فيسبوك', icon: 'messages', platform: 'facebook' },
          { tab: 'instagram_comments', label: 'تعليقات إنستغرام', icon: 'comments', platform: 'instagram' },
          { tab: 'instagram_outreach', label: 'رسائل إنستغرام', icon: 'messages', platform: 'instagram' }
        ]
      },
      {
        id: 'grow',
        title: 'Grow • النمو',
        items: [
          { tab: 'friends', label: 'إضافة أصدقاء', icon: 'friends', platform: 'facebook', badge: friendsBadge || undefined },
          { tab: 'groups', label: 'دليل المجموعات', icon: 'groups', badge: groupsCount || undefined },
          { tab: 'analytics', label: 'التحليلات', icon: 'analytics', badge: analyticsCount || undefined }
        ]
      },
      {
        id: 'platforms',
        title: 'Platforms • المنصات',
        items: [
          { tab: 'instagram', label: 'Instagram', icon: 'publish', platform: 'instagram', badge: instagramBadge || undefined },
          { tab: 'tiktok', label: 'TikTok', icon: 'publish', platform: 'tiktok', badge: tiktokBadge || undefined },
          { tab: 'linkedin', label: 'LinkedIn', icon: 'growth', platform: 'linkedin' },
          { tab: 'snapchat', label: 'Snapchat', icon: 'android', platform: 'snapchat' },
          { tab: 'whatsapp', label: 'WhatsApp', icon: 'messages', platform: 'whatsapp' }
        ]
      },
      {
        id: 'settings',
        title: 'Settings • الإعدادات',
        items: [{ tab: 'integrations', label: 'API / ربط خارجي', icon: 'integrations' }]
      }
    ],
    [analyticsCount, commentsBadge, friendsBadge, groupsCount, instagramBadge, omniBadge, runtime.pendingScheduleCount, tiktokBadge]
  );

  const allItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);
  const filteredCmd = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter((i) => i.label.toLowerCase().includes(q) || i.tab.toLowerCase().includes(q));
  }, [allItems, cmdQuery]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const notifications = (runtime.logs || []).slice(-6).reverse();
  const isBrowserConnected = runtime.browserOpen && runtime.loggedIn;

  return (
    <div className="studio-shell" dir={rtl ? 'rtl' : 'ltr'}>
      <aside
        className={`studio-sidebar ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`}
      >
        <div className="studio-sidebar-head">
          <div className="studio-brand">
            <span className="studio-brand-mark">
              <StudioIcon name="publish" size={16} variant="filled" />
            </span>
            <span className="studio-brand-name">FB Studio</span>
          </div>
          <button
            type="button"
            className="ds-btn ds-btn-ghost"
            style={{ width: 28, height: 28, padding: 0 }}
            onClick={() => setCollapsed((v) => !v)}
            title="طي / توسيع القائمة"
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        <div className="studio-sidebar-scroll">
          {navGroups.map((group) => (
            <div key={group.id}>
              <div className="studio-nav-group-label">{group.title}</div>
              <div className="col" style={{ gap: 2 }}>
                {group.items.map((item) => {
                  const active = activeTab === item.tab;
                  return (
                    <button
                      key={`${group.id}-${item.tab}`}
                      type="button"
                      className={`studio-nav-item ${active ? 'is-active' : ''}`}
                      onClick={() => {
                        onChangeTab(item.tab);
                        setMobileOpen(false);
                      }}
                      title={item.label}
                    >
                      <StudioIcon name={item.icon} size={17} variant={active ? 'filled' : 'outline'} />
                      <span className="studio-nav-text" style={{ flex: 1 }}>
                        {item.label}
                      </span>
                      {item.platform && (
                        <span className="studio-nav-text">
                          <PlatformBadge platform={item.platform} size={14} />
                        </span>
                      )}
                      {item.badge !== undefined && Number(item.badge) > 0 && (
                        <span className="ds-badge studio-nav-text">{item.badge}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </aside>

      <div className="studio-main-wrap">
      {/* Top Bar */}
      <header className="studio-topbar">
        <div className="studio-topbar-start">
          <button
            type="button"
            className="ds-btn ds-btn-ghost studio-mobile-only"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle Menu"
          >
            <Menu size={17} />
          </button>

          {workspaces.length > 0 && onSwitchWorkspace && (
            <WorkspaceSwitcher
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              onSwitchWorkspace={onSwitchWorkspace}
              onOpenManageModal={onOpenWorkspaceManager}
              switching={switchingWorkspace}
            />
          )}

          <button
            type="button"
            className="studio-cmd-trigger"
            onClick={() => setCmdOpen(true)}
            title="Search pages & commands (Cmd/Ctrl+K)"
          >
            <span className="row" style={{ gap: 6 }}>
              <Search size={14} />
              <span>بحث سريع...</span>
            </span>
            <kbd className="studio-kbd">⌘K</kbd>
          </button>
        </div>

        <div className="studio-topbar-end">
          <button
            type="button"
            className="ds-btn"
            disabled={busyBrowser}
            onClick={runtime.browserOpen ? onCloseBrowser : onLaunchBrowser}
          >
            <Globe size={14} />
            <span className={`ds-badge ${isBrowserConnected ? 'ds-badge-success' : 'ds-badge-warn'}`}>
              {isBrowserConnected ? 'متصل' : runtime.browserOpen ? 'مفتوح' : 'مغلق'}
            </span>
          </button>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="ds-btn ds-btn-ghost"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Notifications"
            >
              <Bell size={16} />
              {notifications.length > 0 && <span className="ds-badge ds-badge-brand">{notifications.length}</span>}
            </button>
            {notifOpen && (
              <div
                className="ds-card"
                style={{
                  position: 'absolute',
                  top: 42,
                  insetInlineEnd: 0,
                  width: 320,
                  zIndex: 80,
                  padding: 12
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong style={{ fontSize: 'var(--text-sm)' }}>الإشعارات</strong>
                  <button type="button" className="ds-btn ds-btn-ghost" onClick={() => setNotifOpen(false)}>
                    <X size={14} />
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <div className="ds-empty-state" style={{ padding: 16 }}>
                    <span>لا توجد إشعارات جديدة.</span>
                  </div>
                ) : (
                  <div className="col" style={{ gap: 6 }}>
                    {notifications.map((n, i) => (
                      <div
                        key={n.id || i}
                        style={{
                          padding: 8,
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-surface-subtle)',
                          fontSize: 'var(--text-xs)'
                        }}
                      >
                        {n.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button type="button" className="ds-btn ds-btn-ghost" onClick={onToggleDir} title="RTL / LTR">
            {rtl ? 'LTR' : 'RTL'}
          </button>

          <button type="button" className="ds-btn ds-btn-ghost" onClick={onToggleTheme} title="Theme">
            {darkTheme ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {onTogglePower && (
            <button
              type="button"
              className={`ds-btn ${powerOn ? '' : 'ds-btn-danger'}`}
              onClick={onTogglePower}
              title="Power"
            >
              <Power size={15} />
            </button>
          )}
        </div>
      </header>
      {children}
      </div>

      {/* Cmd/Ctrl+K Command Palette Modal */}
      {cmdOpen && (
        <div className="ds-backdrop" onClick={() => setCmdOpen(false)}>
          <div className="ds-modal" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ gap: 8, marginBottom: 12 }}>
              <Search size={16} />
              <input
                autoFocus
                className="ds-input"
                placeholder="ابحث عن صفحة، منصة، أو أداة..."
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredCmd[0]) {
                    onChangeTab(filteredCmd[0].tab);
                    setCmdOpen(false);
                    setCmdQuery('');
                  }
                }}
              />
            </div>
            {filteredCmd.length === 0 ? (
              <div className="ds-empty-state" style={{ padding: 20 }}>
                <span>لا توجد نتائج مطابقة.</span>
              </div>
            ) : (
              <div className="col" style={{ gap: 4 }}>
                {filteredCmd.map((item) => (
                  <button
                    key={item.tab}
                    type="button"
                    className="studio-nav-item"
                    onClick={() => {
                      onChangeTab(item.tab);
                      setCmdOpen(false);
                      setCmdQuery('');
                    }}
                  >
                    <StudioIcon name={item.icon} size={16} />
                    <span style={{ flex: 1 }}>{item.label}</span>
                    {item.platform && <PlatformBadge platform={item.platform} size={14} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
