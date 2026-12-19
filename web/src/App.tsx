import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Power, X } from 'lucide-react';
import { api } from './api';
import { AnalyticsTab } from './components/AnalyticsTab';
import { CommentsTab } from './components/CommentsTab';
import { MessagingTab } from './components/MessagingTab';
import { ContentComposer } from './components/ContentComposer';
import { ExecutionDeck } from './components/ExecutionDeck';
import { FriendsTab } from './components/FriendsTab';
import { GroupManager } from './components/GroupManager';
import { GroupsDirectoryTab } from './components/GroupsDirectoryTab';
import { InstagramPage } from './components/InstagramPage';
import { LinkedInPage } from './components/LinkedInPage';
import { ManualAddModal } from './components/ManualAddModal';
import { AutoDiscoverGroupsModal } from './components/AutoDiscoverGroupsModal';
import { OmniPublisherPage } from './components/OmniPublisherPage';
import { GoogleFlowPage } from './components/GoogleFlowPage';
import { SchedulePage } from './components/SchedulePage';
import { SnapchatPage } from './components/SnapchatPage';
import { WhatsAppPage } from './components/WhatsAppPage';
import { IntegrationsPage } from './components/IntegrationsPage';
import { TikTokPage } from './components/TikTokPage';
import { MarketplaceTab } from './components/MarketplaceTab';
import { AppShell } from './components/AppShell';
import { DashboardHome } from './components/DashboardHome';
import { LivePreviewPane } from './components/LivePreviewPane';
import { WorkspaceManagerModal } from './components/WorkspaceManagerModal';
import type {
  AppSnapshot,
  AppTab,
  CampaignMode,
  CommentAutomationSettings,
  CommentsStoreState,
  FriendAutomationSettings,
  FriendsStoreState,
  IgCommentAutomationSettings,
  IgCommentsStoreState,
  IgOutreachSettings,
  IgOutreachStoreState,
  LinkedInSettings,
  LinkedInStoreState,
  MessagingAutomationSettings,
  MessagingStoreState,
  SocialAutomationSettings,
  SocialStoreState
} from './types';

const DEFAULT_FRIENDS_FALLBACK: FriendsStoreState = {
  currentFriendsCount: null,
  currentFriendsUpdatedAt: null,
  baselineFriendsCount: null,
  settings: {
    targetCountPerRun: 20,
    dailyLimit: 40,
    delayMinSeconds: 12,
    delayMaxSeconds: 24,
    breakAfterCount: 10,
    breakDurationSeconds: 120,
    scheduleEnabled: false,
    scheduleTime: '09:00',
    lastScheduledRunDate: null,
    sourceMode: 'suggestions',
    sourceGroupUrl: '',
    searchQuery: '',
    minMutualFriends: 0,
    skipNoPhoto: false,
    skipSentBefore: true,
    includeKeywords: '',
    excludeKeywords: '',
    maxScrolls: 15
  },
  sentHistory: [],
  dailyStats: [],
  countSnapshots: []
};

const DEFAULT_COMMENTS_FALLBACK: CommentsStoreState = {
  settings: {
    targetCountPerRun: 15,
    dailyLimit: 35,
    delayMinSeconds: 15,
    delayMaxSeconds: 30,
    breakAfterCount: 8,
    breakDurationSeconds: 120,
    scheduleEnabled: false,
    scheduleTime: '11:00',
    lastScheduledRunDate: null,
    sourceMode: 'groups',
    useSelectedGroups: true,
    friendsFeedMode: true,
    customUrls: '',
    postsPerTarget: 2,
    templates: [
      '{مرحباً|أهلاً|تحياتي}، شكراً على المشاركة المفيدة!',
      'موضوع رائع جداً، بالتوفيق!'
    ],
    commentLink: '',
    rotationMode: 'round_robin',
    likeBeforeComment: true,
    skipCommentedBefore: true,
    skipSponsored: true,
    includeKeywords: '',
    excludeKeywords: '',
    maxScrolls: 15
  },
  history: [],
  dailyStats: []
};

const DEFAULT_MESSAGING_FALLBACK: MessagingStoreState = {
  settings: {
    actionMode: 'add_and_message',
    sourceMode: 'feed_posts',
    targetRoles: { author: true, commenters: true, reactors: true },
    customUrls: '',
    useSelectedGroups: true,
    maxPostsToScan: 5,
    maxScrolls: 15,
    templates: [
      '{مرحباً|أهلاً|سلام} {firstName}، تشرفت بالتواصل معك!',
      'أهلاً {name}، أعجبني تفاعلك وأود التواصل معك بخصوص {source}.'
    ],
    messageLink: '',
    rotationMode: 'round_robin',
    skipContactedBefore: true,
    skipSponsored: true,
    includeKeywords: '',
    excludeKeywords: '',
    targetCountPerRun: 15,
    dailyLimit: 30,
    delayMinSeconds: 20,
    delayMaxSeconds: 45,
    breakAfterCount: 6,
    breakDurationSeconds: 180,
    scheduleEnabled: false,
    scheduleMode: 'daily',
    scheduleTime: '12:00',
    scheduleDate: '',
    scheduleIntervalHours: 6,
    scheduleDurationDays: 0,
    scheduleStartDate: null,
    lastScheduledRunDate: null,
    lastScheduledRunAt: null
  },
  history: [],
  dailyStats: []
};

const DEFAULT_IG_COMMENTS_FALLBACK: IgCommentsStoreState = {
  settings: {
    sourceMode: 'feed',
    customUrls: '',
    hashtags: 'algeria, travel, tourism',
    postsPerTarget: 2,
    maxScrolls: 12,
    templates: ['{ما شاء الله|رائع جداً|محتوى مميز} 🔥', 'تحياتي لك، محتوى جميل جداً 👏'],
    rotationMode: 'round_robin',
    likeBeforeComment: true,
    skipCommentedBefore: true,
    targetCountPerRun: 12,
    dailyLimit: 30,
    delayMinSeconds: 18,
    delayMaxSeconds: 40,
    breakAfterCount: 6,
    breakDurationSeconds: 150,
    scheduleEnabled: false,
    scheduleMode: 'daily',
    scheduleTime: '13:00',
    scheduleDate: '',
    scheduleIntervalHours: 6,
    scheduleDurationDays: 0,
    scheduleStartDate: null,
    lastScheduledRunDate: null,
    lastScheduledRunAt: null,
    workflow: null
  },
  history: [],
  dailyStats: []
};

const DEFAULT_IG_OUTREACH_FALLBACK: IgOutreachStoreState = {
  settings: {
    actionMode: 'follow_and_dm',
    sourceMode: 'feed_posts',
    targetRoles: { author: true, commenters: true, reactors: true },
    customUrls: '',
    maxPostsToScan: 5,
    maxScrolls: 10,
    templates: [
      '{مرحباً|أهلاً|سلام} @{username}، أعجبني محتواك وأود التواصل معك!',
      'أهلاً {name}، تشرفت بمتابعتك بخصوص {source}.'
    ],
    messageLink: '',
    rotationMode: 'round_robin',
    skipContactedBefore: true,
    targetCountPerRun: 12,
    dailyLimit: 25,
    delayMinSeconds: 22,
    delayMaxSeconds: 45,
    breakAfterCount: 5,
    breakDurationSeconds: 180,
    scheduleEnabled: false,
    scheduleMode: 'daily',
    scheduleTime: '15:00',
    scheduleDate: '',
    scheduleIntervalHours: 6,
    scheduleDurationDays: 0,
    scheduleStartDate: null,
    lastScheduledRunDate: null,
    lastScheduledRunAt: null
  },
  history: [],
  dailyStats: []
};

const DEFAULT_LINKEDIN_FALLBACK: LinkedInStoreState = {
  settings: {
    actionMode: 'connect_with_note',
    sourceMode: 'feed_posts',
    targetRoles: { author: true, commenters: true, reactors: true },
    customUrls: '',
    maxPostsToScan: 5,
    maxScrolls: 10,
    templates: [
      'مرحباً {firstName}، أعجبني نشاطك على لينكدإن وأتشرف بالتواصل معك.',
      'أهلاً {name}، يسعدني إضافتك لشبكة علاقاتي المهنية بخصوص {source}.'
    ],
    messageLink: '',
    rotationMode: 'round_robin',
    skipContactedBefore: true,
    targetCountPerRun: 15,
    dailyLimit: 25,
    delayMinSeconds: 20,
    delayMaxSeconds: 45,
    breakAfterCount: 6,
    breakDurationSeconds: 180,
    scheduleEnabled: false,
    scheduleMode: 'daily',
    scheduleTime: '10:30',
    scheduleDate: '',
    scheduleIntervalHours: 6,
    scheduleDurationDays: 0,
    scheduleStartDate: null,
    lastScheduledRunDate: null,
    lastScheduledRunAt: null
  },
  history: [],
  dailyStats: []
};

const DEFAULT_SOCIAL_FALLBACK: SocialStoreState = {
  settings: {
    platforms: 'both',
    caption: '',
    hashtags: '#fyp #viral #reels #trending',
    tiktokCaption: '',
    tiktokHashtags: '#fyp #viral #tiktok',
    instagramCaption: '',
    instagramHashtags: '#reels #instagram #trending',
    tiktokPrivacy: 'PUBLIC_TO_EVERYONE',
    tiktokAllowComments: true,
    tiktokAllowDuet: true,
    tiktokAllowStitch: true,
    instagramPostType: 'reel',
    instagramLocation: '',
    instagramDisableComments: false,
    instagramHideLikeCounts: false,
    delayBetweenPlatformsSeconds: 12,
    scheduleEnabled: false,
    scheduleTime: '14:00',
    lastScheduledRunDate: null,
    tiktokScheduleEnabled: false,
    tiktokScheduleTime: '14:00',
    tiktokLastScheduledRunDate: null,
    instagramScheduleEnabled: false,
    instagramScheduleTime: '15:00',
    instagramLastScheduledRunDate: null,
    omniDestinations: {
      tiktok: true,
      instagram: true,
      facebook: false
    },
    omniCaption: '',
    omniHashtags: '#viral #trending #reels #video',
    omniCustomCaptionsEnabled: false,
    omniTiktokCaption: '',
    omniInstagramCaption: '',
    omniFacebookCaption: '',
    firstCommentEnabled: false,
    firstCommentText: '',
    firstCommentCustomEnabled: false,
    tiktokFirstComment: '',
    instagramFirstComment: '',
    facebookFirstComment: '',
    firstCommentDelaySeconds: 4
  },
  media: [],
  history: [],
  lastInspection: null
};

function readInitialTab(): AppTab {
  if (typeof window === 'undefined') return 'studio';
  const h = window.location.hash.replace(/^#/, '');
  if (
    h === 'studio' ||
    h === 'flow' ||
    h === 'omni' ||
    h === 'tiktok' ||
    h === 'instagram' ||
    h === 'instagram_comments' ||
    h === 'instagram_outreach' ||
    h === 'linkedin' ||
    h === 'snapchat' ||
    h === 'whatsapp' ||
    h === 'integrations' ||
    h === 'schedule' ||
    h === 'groups' ||
    h === 'friends' ||
    h === 'comments' ||
    h === 'messaging' ||
    h === 'analytics'
  ) {
    return h as AppTab;
  }
  return 'studio';
}

const FB_URL_PATTERN = /^https?:\/\/(?:www\.|m\.|mbasic\.|fb\.)?(?:facebook\.com|fb\.watch)\/\S+$/i;

export default function App() {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTabState] = useState<AppTab>(readInitialTab);
  const [rtl, setRtl] = useState(true);
  useEffect(() => {
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [rtl]);
  const setActiveTab = useCallback((tab: AppTab) => {
    setActiveTabState(tab);
    if (typeof window !== 'undefined') {
      window.location.hash = tab === 'studio' ? '' : `#${tab}`;
    }
  }, []);
  const [errorBanner, setErrorBanner] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [busyBrowser, setBusyBrowser] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [autoDiscoverModalOpen, setAutoDiscoverModalOpen] = useState(false);
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);
  const saveTimerRef = useRef<number | null>(null);
  const pendingPatchRef = useRef<Partial<AppSnapshot['store']>>({});
  const dirtyFieldsRef = useRef<Set<keyof AppSnapshot['store']>>(new Set());
  const friendsSaveTimerRef = useRef<number | null>(null);
  const pendingFriendsPatchRef = useRef<Partial<FriendAutomationSettings>>({});
  const commentsSaveTimerRef = useRef<number | null>(null);
  const messagingSaveTimerRef = useRef<number | null>(null);
  const pendingMessagingPatchRef = useRef<Partial<MessagingAutomationSettings>>({});
  const pendingCommentsPatchRef = useRef<Partial<CommentAutomationSettings>>({});
  const socialSaveTimerRef = useRef<number | null>(null);
  const pendingSocialPatchRef = useRef<Partial<SocialAutomationSettings>>({});

  useEffect(() => {
    let active = true;
    api
      .getState()
      .then((data) => {
        if (active) setSnapshot(data);
      })
      .catch((err) => {
        if (active) setErrorBanner(err instanceof Error ? err.message : 'Unable to load state');
      });

    const es = new EventSource('/api/events');
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as AppSnapshot;
        setSnapshot((prev) => {
          if (!prev) return parsed;
          const prevWsId = prev.workspaces?.activeId || 'default';
          const nextWsId = parsed.workspaces?.activeId || 'default';
          if (prevWsId !== nextWsId) {
            dirtyFieldsRef.current.clear();
            pendingPatchRef.current = {};
            pendingFriendsPatchRef.current = {};
            pendingCommentsPatchRef.current = {};
            pendingSocialPatchRef.current = {};
            return parsed;
          }
          const nextStore = { ...parsed.store };
          for (const key of dirtyFieldsRef.current) {
            (nextStore as Record<string, unknown>)[key] = prev.store[key];
          }
          return {
            runtime: parsed.runtime,
            store: nextStore,
            workspaces: parsed.workspaces || prev.workspaces
          };
        });
      } catch {
        // Ignore malformed heartbeat
      }
    };

    return () => {
      active = false;
      es.close();
    };
  }, []);

  useEffect(() => {
    const theme = snapshot?.store.darkTheme ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
  }, [snapshot?.store.darkTheme]);

  const [powerOn, setPowerOn] = useState(true);
  const [busyPower, setBusyPower] = useState(false);

  useEffect(() => {
    void api.getSystemPower().then((res) => setPowerOn(res.powerOn)).catch(() => {});
  }, []);

  const handleTogglePower = useCallback(async () => {
    if (busyPower) return;
    setBusyPower(true);
    try {
      const res = await api.setSystemPower(!powerOn);
      setPowerOn(res.powerOn);
    } catch {
      // Ignore transient error
    } finally {
      setBusyPower(false);
    }
  }, [busyPower, powerOn]);

  const linkError = useMemo(() => {
    const val = snapshot?.store.link.trim() || '';
    if (!val) return '';
    return FB_URL_PATTERN.test(val) ? '' : 'Paste a valid Facebook URL (or leave empty)';
  }, [snapshot?.store.link]);

  const scheduleCampaignSave = useCallback(
    (patch: Parameters<typeof api.updateCampaign>[0], immediate = false) => {
      setSaveStatus('saving');
      pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
      for (const k of Object.keys(patch) as (keyof AppSnapshot['store'])[]) {
        dirtyFieldsRef.current.add(k);
      }

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      const run = async () => {
        const toSend = pendingPatchRef.current;
        pendingPatchRef.current = {};
        try {
          await api.updateCampaign(toSend);
          for (const k of Object.keys(toSend) as (keyof AppSnapshot['store'])[]) {
            if (!(k in pendingPatchRef.current)) {
              dirtyFieldsRef.current.delete(k);
            }
          }
          setSaveStatus('saved');
        } catch (err) {
          setSaveStatus('saved');
          setErrorBanner(err instanceof Error ? err.message : 'Save failed');
        }
      };
      if (immediate) {
        void run();
      } else {
        saveTimerRef.current = window.setTimeout(() => void run(), 300);
      }
    },
    []
  );

  const patchLocalStore = useCallback(
    (updater: (prev: AppSnapshot['store']) => AppSnapshot['store']) => {
      setSnapshot((prev) => (prev ? { ...prev, store: updater(prev.store) } : prev));
    },
    []
  );

  const scheduleFriendsSettingsSave = useCallback(
    (patch: Partial<FriendAutomationSettings>, immediate = false) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        const curFriends = prev.store.friends || DEFAULT_FRIENDS_FALLBACK;
        return {
          ...prev,
          store: {
            ...prev.store,
            friends: {
              ...curFriends,
              settings: { ...curFriends.settings, ...patch }
            }
          }
        };
      });

      setSaveStatus('saving');
      dirtyFieldsRef.current.add('friends');
      pendingFriendsPatchRef.current = { ...pendingFriendsPatchRef.current, ...patch };
      if (friendsSaveTimerRef.current !== null) {
        window.clearTimeout(friendsSaveTimerRef.current);
      }

      const run = async () => {
        const toSend = pendingFriendsPatchRef.current;
        pendingFriendsPatchRef.current = {};
        try {
          await api.updateFriendSettings(toSend);
          if (Object.keys(pendingFriendsPatchRef.current).length === 0) {
            dirtyFieldsRef.current.delete('friends');
          }
          setSaveStatus('saved');
        } catch (err) {
          dirtyFieldsRef.current.delete('friends');
          setSaveStatus('saved');
          setErrorBanner(err instanceof Error ? err.message : 'Save failed');
        }
      };

      if (immediate) {
        void run();
      } else {
        friendsSaveTimerRef.current = window.setTimeout(() => void run(), 300);
      }
    },
    []
  );

  const scheduleCommentsSettingsSave = useCallback(
    (patch: Partial<CommentAutomationSettings>, immediate = false) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        const curComments = prev.store.comments || DEFAULT_COMMENTS_FALLBACK;
        return {
          ...prev,
          store: {
            ...prev.store,
            comments: {
              ...curComments,
              settings: { ...curComments.settings, ...patch }
            }
          }
        };
      });

      setSaveStatus('saving');
      dirtyFieldsRef.current.add('comments');
      pendingCommentsPatchRef.current = { ...pendingCommentsPatchRef.current, ...patch };
      if (commentsSaveTimerRef.current !== null) {
        window.clearTimeout(commentsSaveTimerRef.current);
      }

      const run = async () => {
        const toSend = pendingCommentsPatchRef.current;
        pendingCommentsPatchRef.current = {};
        try {
          await api.updateCommentSettings(toSend);
          if (Object.keys(pendingCommentsPatchRef.current).length === 0) {
            dirtyFieldsRef.current.delete('comments');
          }
          setSaveStatus('saved');
        } catch (err) {
          dirtyFieldsRef.current.delete('comments');
          setSaveStatus('saved');
          setErrorBanner(err instanceof Error ? err.message : 'Save failed');
        }
      };

      if (immediate) {
        void run();
      } else {
        commentsSaveTimerRef.current = window.setTimeout(() => void run(), 300);
      }
    },
    []
  );

  const scheduleMessagingSettingsSave = useCallback(
    (patch: Partial<MessagingAutomationSettings>, immediate = false) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        const curMessaging = prev.store.messaging || DEFAULT_MESSAGING_FALLBACK;
        return {
          ...prev,
          store: {
            ...prev.store,
            messaging: {
              ...curMessaging,
              settings: { ...curMessaging.settings, ...patch }
            }
          }
        };
      });

      setSaveStatus('saving');
      dirtyFieldsRef.current.add('messaging');
      pendingMessagingPatchRef.current = { ...pendingMessagingPatchRef.current, ...patch };
      if (messagingSaveTimerRef.current !== null) {
        window.clearTimeout(messagingSaveTimerRef.current);
      }

      const run = async () => {
        const toSend = pendingMessagingPatchRef.current;
        pendingMessagingPatchRef.current = {};
        try {
          await api.updateMessagingSettings(toSend);
          if (Object.keys(pendingMessagingPatchRef.current).length === 0) {
            dirtyFieldsRef.current.delete('messaging');
          }
          setSaveStatus('saved');
        } catch (err) {
          dirtyFieldsRef.current.delete('messaging');
          setSaveStatus('saved');
          setErrorBanner(err instanceof Error ? err.message : 'Save failed');
        }
      };

      if (immediate) {
        void run();
      } else {
        messagingSaveTimerRef.current = window.setTimeout(() => void run(), 300);
      }
    },
    []
  );

  const scheduleSocialSettingsSave = useCallback(
    (patch: Partial<SocialAutomationSettings>, immediate = false) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        const curSocial = prev.store.social || DEFAULT_SOCIAL_FALLBACK;
        return {
          ...prev,
          store: {
            ...prev.store,
            social: {
              ...curSocial,
              settings: { ...curSocial.settings, ...patch }
            }
          }
        };
      });

      setSaveStatus('saving');
      dirtyFieldsRef.current.add('social');
      pendingSocialPatchRef.current = { ...pendingSocialPatchRef.current, ...patch };
      if (socialSaveTimerRef.current !== null) {
        window.clearTimeout(socialSaveTimerRef.current);
      }

      const run = async () => {
        const toSend = pendingSocialPatchRef.current;
        pendingSocialPatchRef.current = {};
        try {
          await api.updateSocialSettings(toSend);
          if (Object.keys(pendingSocialPatchRef.current).length === 0) {
            dirtyFieldsRef.current.delete('social');
          }
          setSaveStatus('saved');
        } catch (err) {
          dirtyFieldsRef.current.delete('social');
          setSaveStatus('saved');
          setErrorBanner(err instanceof Error ? err.message : 'Save failed');
        }
      };

      if (immediate) {
        void run();
      } else {
        socialSaveTimerRef.current = window.setTimeout(() => void run(), 300);
      }
    },
    []
  );

  const handleAction = async (fn: () => Promise<unknown>) => {
    setErrorBanner('');
    try {
      await fn();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Operation failed');
    }
  };

  const refreshSnapshot = () => {
    void handleAction(async () => {
      const data = await api.getState();
      setSnapshot(data);
    });
  };

  const handleUnlockBrowser = async (forceAll = false) => {
    setBusyBrowser(true);
    await handleAction(async () => {
      const updated = await api.unlockBrowser(forceAll);
      setSnapshot(updated);
    }).finally(() => setBusyBrowser(false));
  };

  const clearAllPendingTimers = () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (friendsSaveTimerRef.current !== null) {
      window.clearTimeout(friendsSaveTimerRef.current);
      friendsSaveTimerRef.current = null;
    }
    if (commentsSaveTimerRef.current !== null) {
      window.clearTimeout(commentsSaveTimerRef.current);
      commentsSaveTimerRef.current = null;
    }
    if (socialSaveTimerRef.current !== null) {
      window.clearTimeout(socialSaveTimerRef.current);
      socialSaveTimerRef.current = null;
    }
    pendingPatchRef.current = {};
    pendingFriendsPatchRef.current = {};
    pendingCommentsPatchRef.current = {};
    pendingSocialPatchRef.current = {};
    dirtyFieldsRef.current.clear();
    setSaveStatus('saved');
  };

  const handleSwitchWorkspace = async (id: string) => {
    clearAllPendingTimers();
    setSwitchingWorkspace(true);
    await handleAction(async () => {
      const updated = await api.switchWorkspace(id);
      setSnapshot(updated);
    }).finally(() => {
      setSwitchingWorkspace(false);
    });
  };

  const handleCreateWorkspace = async (data: { name: string; color?: string; description?: string }) => {
    clearAllPendingTimers();
    await handleAction(async () => {
      const res = await api.createWorkspace(data);
      setSnapshot(res.snapshot);
    });
  };

  const handleUpdateWorkspace = async (id: string, data: { name?: string; color?: string; description?: string }) => {
    await handleAction(async () => {
      const res = await api.updateWorkspace(id, data);
      setSnapshot(res.snapshot);
    });
  };

  const handleDeleteWorkspace = async (id: string) => {
    clearAllPendingTimers();
    await handleAction(async () => {
      const res = await api.deleteWorkspace(id);
      setSnapshot(res.snapshot);
    });
  };

  if (!snapshot) {
    return (
      <div className="app-shell tk-c3abe9">
        <div className="tk-e67784">
          Loading FB Live Group Poster Web Studio…
        </div>
      </div>
    );
  }

  const { store, runtime } = snapshot;
  const selectedTargets = store.targets.filter((t) => t.selected);
  const selectedCount = selectedTargets.length;
  const hasContent = Boolean(store.link.trim() || store.message.trim() || store.media.length > 0);
  const busyCampaign =
    runtime.status === 'running' ||
    runtime.status === 'paused' ||
    runtime.status === 'waiting_manual' ||
    runtime.status === 'adding_friends' ||
    runtime.status === 'friends_break' ||
    runtime.status === 'syncing_friends_count' ||
    runtime.status === 'commenting' ||
    runtime.status === 'comments_break' ||
    runtime.status === 'social_checking' ||
    runtime.status === 'social_publishing';

  const activeSession =
    store.activeSessionId && Array.isArray(store.sessions)
      ? store.sessions.find((s) => s.id === store.activeSessionId && s.status !== 'completed') || null
      : null;
  const completedSessionSet = new Set(activeSession?.completedTargetIds || []);
  const completedInSession = selectedTargets.filter((t) => completedSessionSet.has(t.id)).length;
  const remainingInSession = selectedTargets.filter((t) => !completedSessionSet.has(t.id)).length;
  const analyticsPosts = store.analyticsPosts || [];
  const friendsState = store.friends || DEFAULT_FRIENDS_FALLBACK;
  const commentsState = store.comments || DEFAULT_COMMENTS_FALLBACK;
  const messagingState = store.messaging || DEFAULT_MESSAGING_FALLBACK;
  const igCommentsState = store.instagramComments || DEFAULT_IG_COMMENTS_FALLBACK;
  const igOutreachState = store.instagramOutreach || DEFAULT_IG_OUTREACH_FALLBACK;
  const linkedinState = store.linkedin || DEFAULT_LINKEDIN_FALLBACK;
  const socialState = store.social || DEFAULT_SOCIAL_FALLBACK;
  const friendsBadge =
    friendsState.currentFriendsCount !== null
      ? friendsState.currentFriendsCount.toLocaleString()
      : friendsState.sentHistory.length;
  const commentsBadge = commentsState.history.length;
  const tiktokBadge = socialState.history.filter((h) => h.platform === 'tiktok').length;
  const instagramBadge = socialState.history.filter((h) => h.platform === 'instagram').length;

  return (
    <AppShell
      runtime={runtime}
      darkTheme={store.darkTheme}
      rtl={rtl}
      onToggleDir={() => setRtl((v) => !v)}
      busyBrowser={busyBrowser}
      activeTab={activeTab}
      workspaces={snapshot.workspaces?.list || []}
      activeWorkspaceId={snapshot.workspaces?.activeId || 'default'}
      switchingWorkspace={switchingWorkspace}
      onSwitchWorkspace={handleSwitchWorkspace}
      onOpenWorkspaceManager={() => setWorkspaceModalOpen(true)}
      groupsCount={store.targets.length}
      friendsBadge={friendsBadge}
      commentsBadge={commentsBadge}
      tiktokBadge={tiktokBadge}
      instagramBadge={instagramBadge}
      omniBadge={(socialState.history || []).length}
      analyticsCount={analyticsPosts.length}
      onChangeTab={setActiveTab}
      onToggleTheme={() => {
        const next = !store.darkTheme;
        patchLocalStore((s) => ({ ...s, darkTheme: next }));
        scheduleCampaignSave({ darkTheme: next }, true);
      }}
      onLaunchBrowser={() => {
        setBusyBrowser(true);
        void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
      }}
      onCheckBrowser={() => {
        setBusyBrowser(true);
        void handleAction(() => api.checkBrowser()).finally(() => setBusyBrowser(false));
      }}
      onCloseBrowser={() => {
        setBusyBrowser(true);
        void handleAction(() => api.closeBrowser()).finally(() => setBusyBrowser(false));
      }}
      powerOn={powerOn}
      onTogglePower={() => void handleTogglePower()}
    >

      {!powerOn ? (
        <main
          className="tk-a00a50"
        >
          <button
            type="button"
            disabled={busyPower}
            onClick={() => void handleTogglePower()}
            className="tk-555aba"
          >
            <Power size={44} />
            <span className="tk-b71a43">OFF</span>
          </button>
          <div>
            <h2 className="tk-f0c2b2">
              البرنامج متوقف مؤقتاً (وضع الاستعداد)
            </h2>
            <p className="tk-b7ab92">
              تم إيقاف جميع المهام التلقائية. اضغط على زر <strong>OFF</strong> في الوسط لإعادة تشغيل البرنامج فوراً.
            </p>
          </div>
        </main>
      ) : (
        <>

      {errorBanner && (
        <div className="tk-b8343d">
          <div className="banner banner-warn tk-83d4c8">
            <span className="tk-fabb9c">
              <AlertCircle size={16} />
              <span>{errorBanner}</span>
            </span>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              onClick={() => setErrorBanner('')}
              aria-label="Dismiss alert"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {activeTab === 'home' && (
        <DashboardHome
          runtime={runtime}
          groupsCount={store.targets.length}
          selectedGroupsCount={store.targets.filter((t) => t.selected).length}
          scheduledPosts={snapshot.scheduledPosts || []}
          socialHistory={socialState.history || []}
          errorBanner={errorBanner}
          onNavigate={setActiveTab}
          onLaunchBrowser={() => {
            setBusyBrowser(true);
            void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
          }}
        />
      )}

      {activeTab === 'studio' && (
        <main className="composer-3pane">
          <div className="composer-pane">
            <ContentComposer
              link={store.link}
              message={store.message}
              media={store.media}
              hashtagPresets={store.hashtagPresets}
              saveStatus={saveStatus}
              linkError={linkError}
              firstCommentEnabled={store.firstCommentEnabled}
              firstCommentText={store.firstCommentText}
              spintaxEnabled={store.spintaxEnabled}
              onChangeFirstCommentEnabled={(value) => {
                patchLocalStore((s) => ({ ...s, firstCommentEnabled: value }));
                scheduleCampaignSave({ firstCommentEnabled: value });
              }}
              onChangeFirstCommentText={(value) => {
                patchLocalStore((s) => ({ ...s, firstCommentText: value }));
                scheduleCampaignSave({ firstCommentText: value });
              }}
              onChangeSpintaxEnabled={(value) => {
                patchLocalStore((s) => ({ ...s, spintaxEnabled: value }));
                scheduleCampaignSave({ spintaxEnabled: value });
              }}
              onChangeLink={(value) => {
                patchLocalStore((s) => ({ ...s, link: value }));
                if (!value.trim() || FB_URL_PATTERN.test(value.trim())) {
                  scheduleCampaignSave({ link: value });
                }
              }}
              onChangeMessage={(value) => {
                patchLocalStore((s) => ({ ...s, message: value }));
                scheduleCampaignSave({ message: value });
              }}
              onUploadMedia={async (files) => {
                await handleAction(async () => {
                  const updated = await api.uploadMedia(files);
                  setSnapshot(updated);
                });
              }}
              onDeleteMedia={async (id) => {
                await handleAction(async () => {
                  const updated = await api.deleteMedia(id);
                  setSnapshot(updated);
                });
              }}
              onClearMedia={async () => {
                await handleAction(async () => {
                  const updated = await api.clearMedia();
                  setSnapshot(updated);
                });
              }}
            />
          </div>

          <div className="composer-pane">
            <LivePreviewPane
              workspaceName={
                (snapshot.workspaces?.list || []).find((w) => w.id === (snapshot.workspaces?.activeId || 'default'))
                  ?.name || 'Studio Workspace'
              }
              message={store.message}
              link={store.link}
              linkError={linkError}
              media={store.media}
              firstCommentEnabled={store.firstCommentEnabled}
              firstCommentText={store.firstCommentText}
              saveStatus={saveStatus}
            />
          </div>

          <div className="composer-pane">
            <GroupManager
              targets={store.targets}
              categories={store.categories || []}
              importing={runtime.status === 'importing'}
              busyCampaign={busyCampaign}
              campaignStatus={runtime.status}
              campaignCurrentIndex={runtime.currentIndex}
              onStartImport={() => void handleAction(() => api.startImport())}
              onOpenManualModal={() => setManualModalOpen(true)}
              onOpenAutoDiscoverModal={() => setAutoDiscoverModalOpen(true)}
              onTriggerAutoDiscover={async (payload) => {
                await handleAction(async () => {
                  await api.autoDiscoverAndJoinGroups(payload);
                });
              }}
              discoveringGroups={runtime.status === 'discovering_groups'}
              onSyncMembers={() => void handleAction(() => api.syncGroupMembers(false))}
              syncingMembers={runtime.status === 'syncing_members'}
              onSelectAll={(selected) =>
                void handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'select_all', selected });
                  setSnapshot(updated);
                })
              }
              onToggleTarget={(id, selected) =>
                void handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'toggle', id, selected });
                  setSnapshot(updated);
                })
              }
              onRemoveTarget={(id) =>
                void handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'remove', id });
                  setSnapshot(updated);
                })
              }
              onBatchRemoveTargets={(ids) =>
                void handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'remove_batch', ids });
                  setSnapshot(updated);
                })
              }
              onRemoveCategoryGroups={(category) =>
                void handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'remove_category_groups', category });
                  setSnapshot(updated);
                })
              }
              onClearTargets={() =>
                void handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'clear' });
                  setSnapshot(updated);
                })
              }
              onSortTargets={(direction) =>
                void handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'sort', direction });
                  setSnapshot(updated);
                })
              }
              onSetTargetCategory={(id, category) =>
                void handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'set_category', id, category });
                  setSnapshot(updated);
                })
              }
              onBatchSetCategory={(ids, category) =>
                void handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'set_category_batch', ids, category });
                  setSnapshot(updated);
                })
              }
              onAddCategory={async (name) => {
                await handleAction(async () => {
                  const updated = await api.addCategory(name);
                  setSnapshot(updated);
                });
              }}
              onRenameCategory={async (oldName, newName) => {
                await handleAction(async () => {
                  const updated = await api.renameCategory(oldName, newName);
                  setSnapshot(updated);
                });
              }}
              onDeleteCategory={async (name) => {
                await handleAction(async () => {
                  const updated = await api.deleteCategory(name);
                  setSnapshot(updated);
                });
              }}
              onSelectByCategories={async (categories) => {
                await handleAction(async () => {
                  const updated = await api.updateTargets({ action: 'select_by_categories', categories });
                  setSnapshot(updated);
                });
              }}
              onStartCampaign={() => void handleAction(() => api.startCampaign(false))}
              onStartCategoryCampaign={(category) => void handleAction(() => api.startCategoryCampaign(category))}
              onPauseCampaign={() => void handleAction(() => api.pauseCampaign())}
              onResumeCampaign={() => void handleAction(() => api.resumeCampaign())}
              onStopCampaign={() => void handleAction(() => api.stopCampaign())}
            />

          <ExecutionDeck
            mode={store.mode}
            delaySeconds={store.delaySeconds}
            selectedCount={selectedCount}
            remainingInSession={remainingInSession}
            completedInSession={completedInSession}
            activeSession={activeSession}
            hasContent={hasContent}
            runtime={runtime}
            busyBrowser={busyBrowser}
            humanWarmupEnabled={store.humanWarmupEnabled}
            randomDelayEnabled={store.randomDelayEnabled}
            spintaxEnabled={store.spintaxEnabled}
            onChangeHumanWarmup={(enabled) => {
              patchLocalStore((s) => ({ ...s, humanWarmupEnabled: enabled }));
              scheduleCampaignSave({ humanWarmupEnabled: enabled });
            }}
            onChangeRandomDelay={(enabled) => {
              patchLocalStore((s) => ({ ...s, randomDelayEnabled: enabled }));
              scheduleCampaignSave({ randomDelayEnabled: enabled });
            }}
            onChangeSpintax={(enabled) => {
              patchLocalStore((s) => ({ ...s, spintaxEnabled: enabled }));
              scheduleCampaignSave({ spintaxEnabled: enabled });
            }}
            onLaunchBrowser={() => {
              setBusyBrowser(true);
              void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
            }}
            onChangeMode={(mode: CampaignMode) => {
              patchLocalStore((s) => ({ ...s, mode }));
              scheduleCampaignSave({ mode }, true);
            }}
            onChangeDelay={(seconds) => {
              const safe = Number.isFinite(seconds) ? Math.max(10, Math.min(300, seconds)) : 15;
              patchLocalStore((s) => ({ ...s, delaySeconds: safe }));
              scheduleCampaignSave({ delaySeconds: safe });
            }}
            onStartCampaign={() => void handleAction(() => api.startCampaign(false))}
            onResetSession={() =>
              void handleAction(async () => {
                const updated = await api.resetSession();
                setSnapshot(updated);
              })
            }
            onPauseCampaign={() => void handleAction(() => api.pauseCampaign())}
            onResumeCampaign={() => void handleAction(() => api.resumeCampaign())}
            onConfirmManualNext={() => void handleAction(() => api.confirmManualNext())}
            onSkipCurrent={() => void handleAction(() => api.skipCurrent())}
            onStopCampaign={() => void handleAction(() => api.stopCampaign())}
          />
          </div>
        </main>
      )}

      {activeTab === 'groups' && (
        <main className="workspace-single">
          <GroupsDirectoryTab
            targets={store.targets}
            categories={store.categories || []}
            runtime={runtime}
            onToggleTarget={(id, selected) =>
              void handleAction(async () => {
                const updated = await api.updateTargets({ action: 'toggle', id, selected });
                setSnapshot(updated);
              })
            }
            onSelectAll={(selected) =>
              void handleAction(async () => {
                const updated = await api.updateTargets({ action: 'select_all', selected });
                setSnapshot(updated);
              })
            }
            onSetTargetCategory={(id, category) =>
              void handleAction(async () => {
                const updated = await api.updateTargets({ action: 'set_category', id, category });
                setSnapshot(updated);
              })
            }
            onBatchSetCategory={(ids, category) =>
              void handleAction(async () => {
                const updated = await api.updateTargets({ action: 'set_category_batch', ids, category });
                setSnapshot(updated);
              })
            }
            onSelectByCategories={(categories) =>
              void handleAction(async () => {
                const updated = await api.updateTargets({ action: 'select_by_categories', categories });
                setSnapshot(updated);
              })
            }
            onAddCategory={(name) =>
              void handleAction(async () => {
                const updated = await api.addCategory(name);
                setSnapshot(updated);
              })
            }
            onRenameCategory={(oldName, newName) =>
              void handleAction(async () => {
                const updated = await api.renameCategory(oldName, newName);
                setSnapshot(updated);
              })
            }
            onDeleteCategory={(name) =>
              void handleAction(async () => {
                const updated = await api.deleteCategory(name);
                setSnapshot(updated);
              })
            }
            onBatchRemoveTargets={(ids) =>
              void handleAction(async () => {
                const updated = await api.updateTargets({ action: 'remove_batch', ids });
                setSnapshot(updated);
              })
            }
            onRemoveCategoryGroups={(category) =>
              void handleAction(async () => {
                const updated = await api.updateTargets({ action: 'remove_category_groups', category });
                setSnapshot(updated);
              })
            }
            onSyncMembers={(onlyMissing) =>
              void handleAction(() => api.syncGroupMembers(onlyMissing))
            }
            onStopJob={() => void handleAction(() => api.stopCampaign())}
            onStartImport={() => void handleAction(() => api.startImport())}
            onTriggerAutoDiscover={async (payload) => {
              await handleAction(async () => {
                await api.autoDiscoverAndJoinGroups(payload);
              });
            }}
            discoveringGroups={runtime.status === 'discovering_groups'}
            onStartCampaign={(fresh) => void handleAction(() => api.startCampaign(Boolean(fresh)))}
            onStartCategoryCampaign={(category) =>
              void handleAction(async () => {
                await api.startCategoryCampaign(category);
              })
            }
            onPauseCampaign={() => void handleAction(() => api.pauseCampaign())}
            onResumeCampaign={() => void handleAction(() => api.resumeCampaign())}
            onRemoveTarget={(id) =>
              void handleAction(async () => {
                const updated = await api.updateTargets({ action: 'remove', id });
                setSnapshot(updated);
              })
            }
          />
        </main>
      )}

      {activeTab === 'friends' && (
        <FriendsTab
          friends={friendsState}
          groups={store.targets}
          runtime={runtime}
          busyBrowser={busyBrowser}
          onUpdateSettings={scheduleFriendsSettingsSave}
          onSetManualCount={async (count, resetBaseline) => {
            await handleAction(async () => {
              const updated = await api.updateFriendCount(count, Boolean(resetBaseline));
              setSnapshot(updated);
            });
          }}
          onSyncCount={() => void handleAction(() => api.syncFriendsCount())}
          onStartAdding={() => void handleAction(() => api.startAddFriends())}
          onPause={() => void handleAction(() => api.pauseAddFriends())}
          onResume={() => void handleAction(() => api.resumeAddFriends())}
          onStop={() => void handleAction(() => api.stopAddFriends())}
          onClearHistory={(resetStats) =>
            void handleAction(async () => {
              const updated = await api.clearFriendHistory(resetStats);
              setSnapshot(updated);
            })
          }
          onLaunchBrowser={() => {
            setBusyBrowser(true);
            void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
          }}
        />
      )}

      {activeTab === 'comments' && (
        <CommentsTab
          comments={commentsState}
          groups={store.targets}
          runtime={runtime}
          busyBrowser={busyBrowser}
          onUpdateSettings={scheduleCommentsSettingsSave}
          onStartComments={() => void handleAction(() => api.startAutoComments())}
          onPause={() => void handleAction(() => api.pauseAutoComments())}
          onResume={() => void handleAction(() => api.resumeAutoComments())}
          onStop={() => void handleAction(() => api.stopAutoComments())}
          onClearHistory={(resetStats) =>
            void handleAction(async () => {
              const updated = await api.clearCommentHistory(resetStats);
              setSnapshot(updated);
            })
          }
          onLaunchBrowser={() => {
            setBusyBrowser(true);
            void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
          }}
        />
      )}

      {activeTab === 'messaging' && (
        <MessagingTab
          messaging={messagingState}
          groups={store.targets}
          runtime={runtime}
          busyBrowser={busyBrowser}
          onUpdateSettings={scheduleMessagingSettingsSave}
          onStartMessaging={() => void handleAction(() => api.startAutoMessaging())}
          onPause={() => void handleAction(() => api.pauseAutoMessaging())}
          onResume={() => void handleAction(() => api.resumeAutoMessaging())}
          onStop={() => void handleAction(() => api.stopAutoMessaging())}
          onClearHistory={(resetStats) =>
            void handleAction(async () => {
              const updated = await api.clearMessagingHistory(resetStats);
              setSnapshot(updated);
            })
          }
          onLaunchBrowser={() => {
            setBusyBrowser(true);
            void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
          }}
        />
      )}

      {activeTab === 'marketplace' && (
        <MarketplaceTab
          marketplace={store?.marketplace}
          runtime={runtime}
          busyBrowser={busyBrowser}
          onRefresh={refreshSnapshot}
        />
      )}

      {activeTab === 'tiktok' && (
        <TikTokPage
          social={socialState}
          runtime={runtime}
          busyBrowser={busyBrowser}
          onUpdateSettings={scheduleSocialSettingsSave}
          onUploadMedia={(files) =>
            void handleAction(async () => {
              const updated = await api.uploadSocialMedia(files, 'tiktok');
              setSnapshot(updated);
            })
          }
          onDeleteMedia={(id) =>
            void handleAction(async () => {
              const updated = await api.deleteSocialMedia(id);
              setSnapshot(updated);
            })
          }
          onClearMedia={() =>
            void handleAction(async () => {
              const updated = await api.clearSocialMedia('tiktok');
              setSnapshot(updated);
            })
          }
          onOpenLogin={() =>
            void handleAction(async () => {
              const updated = await api.openSocialLogin('tiktok');
              setSnapshot(updated);
            })
          }
          onCheckLogin={() =>
            void handleAction(async () => {
              const updated = await api.checkSocialLogin('tiktok');
              setSnapshot(updated);
            })
          }
          onInspectControls={() =>
            void handleAction(async () => {
              const updated = await api.inspectSocialControls('tiktok');
              setSnapshot(updated);
            })
          }
          onSubmitBrowserLogin={async ({ username, password }) => {
            await handleAction(async () => {
              const updated = await api.socialBrowserLogin({
                platform: 'tiktok',
                username,
                password,
                submit: true
              });
              setSnapshot(updated);
            });
          }}
          onFocusBrowser={async () => {
            await handleAction(async () => {
              const updated = await api.browserInteract({ action: 'bring_to_front' });
              setSnapshot(updated);
            });
          }}
          onStartPublish={(dryRun) => void handleAction(() => api.startSocialPublish(dryRun, 'tiktok'))}
          onPause={() => void handleAction(() => api.pauseCampaign())}
          onResume={() => void handleAction(() => api.resumeCampaign())}
          onStop={() => void handleAction(() => api.stopCampaign())}
          onClearHistory={() =>
            void handleAction(async () => {
              const updated = await api.clearSocialHistory('tiktok');
              setSnapshot(updated);
            })
          }
          onLaunchBrowser={() => {
            setBusyBrowser(true);
            void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
          }}
        />
      )}

      {(activeTab === 'instagram' || activeTab === 'instagram_comments' || activeTab === 'instagram_outreach') && (
        <InstagramPage
          section={
            activeTab === 'instagram_comments'
              ? 'comments'
              : activeTab === 'instagram_outreach'
                ? 'outreach'
                : 'publish'
          }
          onChangeSection={(sec) =>
            setActiveTab(
              sec === 'comments' ? 'instagram_comments' : sec === 'outreach' ? 'instagram_outreach' : 'instagram'
            )
          }
          social={socialState}
          igComments={igCommentsState}
          igOutreach={igOutreachState}
          runtime={runtime}
          busyBrowser={busyBrowser}
          onUpdateSettings={scheduleSocialSettingsSave}
          onUpdateIgComments={(patch: Partial<IgCommentAutomationSettings>) => {
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    store: {
                      ...prev.store,
                      instagramComments: {
                        ...(prev.store.instagramComments || DEFAULT_IG_COMMENTS_FALLBACK),
                        settings: {
                          ...(prev.store.instagramComments?.settings || DEFAULT_IG_COMMENTS_FALLBACK.settings),
                          ...patch
                        }
                      }
                    }
                  }
                : prev
            );
            void api.updateIgCommentSettings(patch).catch(() => {});
          }}
          onStartIgComments={() => void handleAction(() => api.startIgComments())}
          onStopIgComments={() => void handleAction(() => api.stopIgComments())}
          onClearIgCommentsHistory={(resetStats) =>
            void handleAction(async () => {
              const updated = await api.clearIgCommentsHistory(resetStats);
              setSnapshot(updated);
            })
          }
          onUpdateIgOutreach={(patch: Partial<IgOutreachSettings>) => {
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    store: {
                      ...prev.store,
                      instagramOutreach: {
                        ...(prev.store.instagramOutreach || DEFAULT_IG_OUTREACH_FALLBACK),
                        settings: {
                          ...(prev.store.instagramOutreach?.settings || DEFAULT_IG_OUTREACH_FALLBACK.settings),
                          ...patch
                        }
                      }
                    }
                  }
                : prev
            );
            void api.updateIgOutreachSettings(patch).catch(() => {});
          }}
          onStartIgOutreach={() => void handleAction(() => api.startIgOutreach())}
          onStopIgOutreach={() => void handleAction(() => api.stopIgOutreach())}
          onClearIgOutreachHistory={(resetStats) =>
            void handleAction(async () => {
              const updated = await api.clearIgOutreachHistory(resetStats);
              setSnapshot(updated);
            })
          }
          onUploadMedia={(files) =>
            void handleAction(async () => {
              const updated = await api.uploadSocialMedia(files, 'instagram');
              setSnapshot(updated);
            })
          }
          onDeleteMedia={(id) =>
            void handleAction(async () => {
              const updated = await api.deleteSocialMedia(id);
              setSnapshot(updated);
            })
          }
          onClearMedia={() =>
            void handleAction(async () => {
              const updated = await api.clearSocialMedia('instagram');
              setSnapshot(updated);
            })
          }
          onOpenLogin={() =>
            void handleAction(async () => {
              const updated = await api.openSocialLogin('instagram');
              setSnapshot(updated);
            })
          }
          onCheckLogin={() =>
            void handleAction(async () => {
              const updated = await api.checkSocialLogin('instagram');
              setSnapshot(updated);
            })
          }
          onInspectControls={() =>
            void handleAction(async () => {
              const updated = await api.inspectSocialControls('instagram');
              setSnapshot(updated);
            })
          }
          onSubmitBrowserLogin={async ({ username, password }) => {
            await handleAction(async () => {
              const updated = await api.socialBrowserLogin({
                platform: 'instagram',
                username,
                password,
                submit: true
              });
              setSnapshot(updated);
            });
          }}
          onFocusBrowser={async () => {
            await handleAction(async () => {
              const updated = await api.browserInteract({ action: 'bring_to_front' });
              setSnapshot(updated);
            });
          }}
          onStartPublish={(dryRun) => void handleAction(() => api.startSocialPublish(dryRun, 'instagram'))}
          onPause={() => void handleAction(() => api.pauseCampaign())}
          onResume={() => void handleAction(() => api.resumeCampaign())}
          onStop={() => void handleAction(() => api.stopCampaign())}
          onClearHistory={() =>
            void handleAction(async () => {
              const updated = await api.clearSocialHistory('instagram');
              setSnapshot(updated);
            })
          }
          onLaunchBrowser={() => {
            setBusyBrowser(true);
            void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
          }}
        />
      )}

      {activeTab === 'linkedin' && (
        <LinkedInPage
          linkedin={linkedinState}
          runtime={runtime}
          busyBrowser={busyBrowser}
          onUpdateSettings={(patch: Partial<LinkedInSettings>) => {
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    store: {
                      ...prev.store,
                      linkedin: {
                        ...(prev.store.linkedin || DEFAULT_LINKEDIN_FALLBACK),
                        settings: {
                          ...(prev.store.linkedin?.settings || DEFAULT_LINKEDIN_FALLBACK.settings),
                          ...patch
                        }
                      }
                    }
                  }
                : prev
            );
            void api.updateLinkedInSettings(patch).catch(() => {});
          }}
          onOpenLogin={() =>
            void handleAction(async () => {
              const updated = await api.openLinkedInLogin();
              setSnapshot(updated);
            })
          }
          onStart={() => void handleAction(() => api.startLinkedIn())}
          onStop={() => void handleAction(() => api.stopLinkedIn())}
          onClearHistory={(resetStats) =>
            void handleAction(async () => {
              const updated = await api.clearLinkedInHistory(resetStats);
              setSnapshot(updated);
            })
          }
          onUploadMedia={(files) =>
            void handleAction(async () => {
              const updated = await api.uploadLinkedInMedia(files);
              setSnapshot(updated);
            })
          }
          onDeleteMedia={(id) =>
            void handleAction(async () => {
              const updated = await api.deleteLinkedInMedia(id);
              setSnapshot(updated);
            })
          }
          onClearMedia={() =>
            void handleAction(async () => {
              const updated = await api.clearLinkedInMedia();
              setSnapshot(updated);
            })
          }
          onPublish={(dryRun) => void handleAction(() => api.publishLinkedIn(dryRun))}
          onLaunchBrowser={() => {
            setBusyBrowser(true);
            void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
          }}
        />
      )}

      {activeTab === 'snapchat' && <SnapchatPage />}

      {activeTab === 'whatsapp' && <WhatsAppPage />}

      {activeTab === 'integrations' && <IntegrationsPage />}

      {activeTab === 'omni' && (
        <OmniPublisherPage
          social={socialState}
          runtime={runtime}
          groups={store.targets}
          busyBrowser={busyBrowser}
          onUpdateSettings={scheduleSocialSettingsSave}
          onUploadMedia={(files) =>
            void handleAction(async () => {
              const updated = await api.uploadSocialMedia(files, 'shared');
              setSnapshot(updated);
            })
          }
          onDeleteMedia={(id) =>
            void handleAction(async () => {
              const updated = await api.deleteSocialMedia(id);
              setSnapshot(updated);
            })
          }
          onClearMedia={() =>
            void handleAction(async () => {
              const updated = await api.clearSocialMedia();
              setSnapshot(updated);
            })
          }
          onOpenLogin={(platform) =>
            void handleAction(async () => {
              const updated = await api.openSocialLogin(platform);
              setSnapshot(updated);
            })
          }
          onCheckLogin={(platform) =>
            void handleAction(async () => {
              const updated = await api.checkSocialLogin(platform);
              setSnapshot(updated);
            })
          }
          onFocusBrowser={async () => {
            await handleAction(async () => {
              const updated = await api.browserInteract({ action: 'bring_to_front' });
              setSnapshot(updated);
            });
          }}
          onStartPublish={(dryRun, destinations) =>
            void handleAction(() => api.startSocialPublish(dryRun, 'omni', destinations))
          }
          onPause={() => void handleAction(() => api.pauseCampaign())}
          onResume={() => void handleAction(() => api.resumeCampaign())}
          onStop={() => void handleAction(() => api.stopCampaign())}
          onClearHistory={() =>
            void handleAction(async () => {
              const updated = await api.clearSocialHistory();
              setSnapshot(updated);
            })
          }
          onLaunchBrowser={() => {
            setBusyBrowser(true);
            void handleAction(() => api.launchBrowser()).finally(() => setBusyBrowser(false));
          }}
          onNavigateToGroups={() => setActiveTab('groups')}
        />
      )}

      {activeTab === 'flow' && (
        <GoogleFlowPage
          runtime={runtime}
          social={socialState}
          busyBrowser={busyBrowser}
          onFocusBrowser={async () => {
            await handleAction(async () => {
              const updated = await api.browserInteract({ action: 'bring_to_front' });
              setSnapshot(updated);
            });
          }}
          onNavigateUrl={async (url) => {
            await handleAction(async () => {
              const updated = await api.browserInteract({ action: 'goto', url });
              setSnapshot(updated);
            });
          }}
          onUploadMedia={(files) => {
            void handleAction(async () => {
              const updated = await api.uploadSocialMedia(files, 'shared');
              setSnapshot(updated);
            });
          }}
          onNavigateToOmni={() => setActiveTab('omni')}
          onLaunchNativeGoogle={async (url) => {
            await handleAction(async () => {
              const updated = await api.launchNativeGoogle(url);
              setSnapshot(updated);
            });
          }}
          onRefreshBrowser={async () => {
            setBusyBrowser(true);
            await handleAction(async () => {
              const updated = await api.launchBrowser();
              setSnapshot(updated);
            }).finally(() => setBusyBrowser(false));
          }}
          onUnlockBrowser={handleUnlockBrowser}
          onSyncFlowSettings={async () => {
            setBusyBrowser(true);
            await handleAction(async () => {
              const updated = await api.syncFlowSettings();
              setSnapshot(updated);
            }).finally(() => setBusyBrowser(false));
          }}
          onGenerateFlowVideo={async (payload) => {
            setBusyBrowser(true);
            await handleAction(async () => {
              const updated = await api.generateGoogleFlowVideo(payload);
              setSnapshot(updated);
            }).finally(() => setBusyBrowser(false));
          }}
          onSendFlowToOmni={async (resultId, caption) => {
            await handleAction(async () => {
              const updated = await api.sendFlowToOmni(resultId, caption);
              setSnapshot(updated);
              setActiveTab('omni');
            });
          }}
          onCreateStoryMontageScript={async (payload) => {
            setBusyBrowser(true);
            try {
              const updated = await api.createStoryMontageScript(payload);
              setSnapshot(updated);
            } catch (err: any) {
              const msg = err?.message || 'تعذر تفكيك القصة';
              setErrorBanner(msg);
              throw new Error(msg);
            } finally {
              setBusyBrowser(false);
            }
          }}
          onRunStoryMontageAgent={async (payload) => {
            setBusyBrowser(true);
            try {
              const updated = await api.runStoryMontageAgent(payload);
              setSnapshot(updated);
            } catch (err: any) {
              const msg = err?.message || 'تعذر تشغيل وكيل المونتاج';
              setErrorBanner(msg);
              throw new Error(msg);
            } finally {
              setBusyBrowser(false);
            }
          }}
          onAssembleStoryMontage={async (payload) => {
            setBusyBrowser(true);
            try {
              const updated = await api.assembleStoryMontage(payload);
              setSnapshot(updated);
            } catch (err: any) {
              const msg = err?.message || 'تعذر تجميع المونتاج';
              setErrorBanner(msg);
              throw new Error(msg);
            } finally {
              setBusyBrowser(false);
            }
          }}
          onSendMontageToOmni={async (payload) => {
            try {
              const updated = await api.sendMontageToOmni(payload);
              setSnapshot(updated);
              setActiveTab('omni');
            } catch (err: any) {
              setErrorBanner(err?.message || 'تعذر تحويل المونتاج لـ Omni');
            }
          }}
        />
      )}

      {activeTab === 'schedule' && (
        <SchedulePage
          snapshot={snapshot}
          onRefresh={() => void refreshState()}
          mediaList={socialState?.media || []}
          socialSettings={socialState?.settings}
        />
      )}

      {activeTab === 'analytics' && (
        <main className="workspace-single">
          <AnalyticsTab
            posts={analyticsPosts}
            friends={friendsState}
            comments={commentsState}
            runtime={runtime}
            onRefreshAnalytics={() => void handleAction(() => api.refreshAnalytics())}
            onStopJob={() => void handleAction(() => api.stopCampaign())}
            onOpenFriendsTab={() => setActiveTab('friends')}
            onOpenCommentsTab={() => setActiveTab('comments')}
            onDeletePost={(id) =>
              void handleAction(async () => {
                const updated = await api.deleteAnalyticsPost(id);
                setSnapshot(updated);
              })
            }
          />
        </main>
      )}

      <footer className="footer">
        <span>
          FB Live Group Poster Web Studio · Local-only persistence (no passwords, cookies stay on your machine)
        </span>
        <span>
          Post only to groups where you are a member and rules allow your content.
        </span>
      </footer>

      <ManualAddModal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        onSubmit={async (rawUrls, names) => {
          const res = await api.addManualTargets(rawUrls, names);
          setSnapshot((prev) => ({ runtime: res.runtime, store: res.store, workspaces: prev?.workspaces }));
          return res.added;
        }}
      />

      <AutoDiscoverGroupsModal
        open={autoDiscoverModalOpen}
        onClose={() => setAutoDiscoverModalOpen(false)}
        onSubmit={async (payload) => {
          await handleAction(async () => {
            await api.autoDiscoverAndJoinGroups(payload);
          });
        }}
      />

      <WorkspaceManagerModal
        isOpen={workspaceModalOpen}
        onClose={() => setWorkspaceModalOpen(false)}
        workspaces={snapshot.workspaces?.list || []}
        activeWorkspaceId={snapshot.workspaces?.activeId || 'default'}
        switchingWorkspace={switchingWorkspace}
        onSwitchWorkspace={handleSwitchWorkspace}
        onCreateWorkspace={handleCreateWorkspace}
        onUpdateWorkspace={handleUpdateWorkspace}
        onDeleteWorkspace={handleDeleteWorkspace}
      />
        </>
      )}
    </AppShell>
  );
}

