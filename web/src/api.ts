import type {
  AppSnapshot,
  CampaignStoreState,
  CommentAutomationSettings,
  IgCommentAutomationSettings,
  IgOutreachSettings,
  LinkedInSettings,
  MessagingAutomationSettings,
  FriendAutomationSettings,
  ScheduledPostItem,
  SocialAutomationSettings,
  WorkspaceItem,
  AlgerianWilaya,
  MarketplaceListing,
  MarketplaceSettings,
  MediaAsset,
  AndroidLayoutElement,
  AndroidStatusResponse,
  IosStatusResponse,
  PhonePlatform,
  SnapchatCleanupSettings,
  SnapchatCleanupStateResponse,
  WhatsAppStateResponse,
  ExternalIntegrationsResponse,
  TouchRecorderStateResponse
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getState: () => request<AppSnapshot>('/api/state'),

  updateCampaign: (patch: Partial<CampaignStoreState>) =>
    request<AppSnapshot>('/api/campaign', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),

  addManualTargets: (rawUrls: string, names: string[] = []) =>
    request<AppSnapshot & { added: number }>('/api/targets/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawUrls, names })
    }),

  updateTargets: (payload: {
    action:
      | 'select_all'
      | 'toggle'
      | 'remove'
      | 'remove_batch'
      | 'remove_category_groups'
      | 'clear'
      | 'sort'
      | 'set_category'
      | 'set_category_batch'
      | 'select_by_categories';
    id?: string;
    ids?: string[];
    selected?: boolean;
    category?: string;
    categories?: string[];
    direction?: 'asc' | 'desc';
  }) =>
    request<AppSnapshot>('/api/targets', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  addCategory: (name: string) =>
    request<AppSnapshot>('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    }),

  renameCategory: (oldName: string, newName: string) =>
    request<AppSnapshot>(`/api/categories/${encodeURIComponent(oldName)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName })
    }),

  deleteCategory: (name: string) =>
    request<AppSnapshot>(`/api/categories/${encodeURIComponent(name)}`, {
      method: 'DELETE'
    }),

  startCategoryCampaign: (category: string) =>
    request<{ ok: boolean; count: number; message: string }>('/api/campaign/start-category', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category })
    }),

  uploadMedia: (files: FileList | File[]) => {
    const form = new FormData();
    for (const f of Array.from(files)) {
      form.append('files', f);
    }
    return request<AppSnapshot>('/api/media', {
      method: 'POST',
      body: form
    });
  },

  deleteMedia: (id: string) =>
    request<AppSnapshot>(`/api/media/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  clearMedia: () =>
    request<AppSnapshot>('/api/media', {
      method: 'DELETE'
    }),

  launchBrowser: () => request<AppSnapshot>('/api/browser/launch', { method: 'POST' }),
  checkBrowser: () => request<AppSnapshot>('/api/browser/check', { method: 'POST' }),
  closeBrowser: () => request<AppSnapshot>('/api/browser/close', { method: 'POST' }),
  unlockBrowser: (forceAll = false) =>
    request<AppSnapshot & { unlock?: { ok: boolean; message: string } }>('/api/browser/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forceAll })
    }),
  launchNativeGoogle: (url?: string) =>
    request<AppSnapshot & { result?: { ok: boolean; message: string } }>('/api/browser/launch-native-google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    }),
  syncFlowSettings: () =>
    request<AppSnapshot>('/api/flow/sync-settings', { method: 'POST' }),
  generateGoogleFlowVideo: (payload: {
    prompt: string;
    aspectRatio?: string;
    durationSeconds?: number;
    outputsCount?: string;
    autoDownload?: boolean;
  }) =>
    request<AppSnapshot & { flowResult?: { ok: boolean; projectUrl: string; prompt: string } }>(
      '/api/flow/generate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }
    ),
  downloadFlowResult: (resultId: string) =>
    request<AppSnapshot & { localAsset?: any }>('/api/flow/download-result', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resultId })
    }),
  sendFlowToOmni: (resultId: string, caption?: string) =>
    request<AppSnapshot>('/api/flow/send-to-omni', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resultId, caption })
    }),
  createStoryMontageScript: (payload: {
    coreIdea: string;
    scenesCount?: number;
    durationPerScene?: number;
    genre?: string;
    aspectRatio?: string;
    chatGptMode?: string;
  }) =>
    request<AppSnapshot>('/api/flow/montage/create-script', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),
  runStoryMontageAgent: (payload?: {
    projectId?: string;
    autoGenerateAll?: boolean;
    coreIdea?: string;
    scenesCount?: number;
    durationPerScene?: number;
    genre?: string;
    aspectRatio?: string;
  }) =>
    request<AppSnapshot>('/api/flow/montage/run-agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }),
  assembleStoryMontage: (payload?: { projectId?: string }) =>
    request<AppSnapshot>('/api/flow/montage/assemble', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }),
  sendMontageToOmni: (payload: { projectId?: string; caption?: string }) =>
    request<AppSnapshot>('/api/flow/montage/send-to-omni', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  startImport: () => request<{ ok: boolean }>('/api/import/start', { method: 'POST' }),
  autoDiscoverAndJoinGroups: (payload: {
    mode?: 'keyword' | 'discover';
    keyword?: string;
    autoJoin?: boolean;
    maxGroups?: number;
    autoSelect?: boolean;
    delaySeconds?: number;
    category?: string;
  }) =>
    request<{ ok: boolean; message: string }>('/api/targets/auto-discover-join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),
  syncGroupMembers: (onlyMissing = true) =>
    request<{ ok: boolean }>('/api/targets/sync-members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ onlyMissing })
    }),
  startCampaign: (fresh = false) =>
    request<{ ok: boolean }>('/api/campaign/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fresh })
    }),
  resetSession: () => request<AppSnapshot>('/api/campaign/reset-session', { method: 'POST' }),
  refreshAnalytics: () => request<{ ok: boolean }>('/api/analytics/refresh', { method: 'POST' }),
  deleteAnalyticsPost: (id: string) =>
    request<AppSnapshot>(`/api/analytics/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  pauseCampaign: () => request<AppSnapshot>('/api/campaign/pause', { method: 'POST' }),
  resumeCampaign: () => request<AppSnapshot>('/api/campaign/resume', { method: 'POST' }),
  confirmManualNext: () => request<{ ok: boolean }>('/api/campaign/confirm-next', { method: 'POST' }),
  skipCurrent: () => request<{ ok: boolean }>('/api/campaign/skip', { method: 'POST' }),
  stopCampaign: () => request<AppSnapshot>('/api/campaign/stop', { method: 'POST' }),

  updateFriendSettings: (patch: Partial<FriendAutomationSettings>) =>
    request<AppSnapshot>('/api/friends/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),
  updateFriendCount: (count: number, resetBaseline = false) =>
    request<AppSnapshot>('/api/friends/count', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count, resetBaseline })
    }),
  syncFriendsCount: () => request<{ ok: boolean }>('/api/friends/sync-count', { method: 'POST' }),
  startAddFriends: () => request<{ ok: boolean }>('/api/friends/start', { method: 'POST' }),
  pauseAddFriends: () => request<AppSnapshot>('/api/friends/pause', { method: 'POST' }),
  resumeAddFriends: () => request<AppSnapshot>('/api/friends/resume', { method: 'POST' }),
  stopAddFriends: () => request<AppSnapshot>('/api/friends/stop', { method: 'POST' }),
  clearFriendHistory: (resetStats = false) =>
    request<AppSnapshot>('/api/friends/clear-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetStats })
    }),

  updateCommentSettings: (patch: Partial<CommentAutomationSettings>) =>
    request<AppSnapshot>('/api/comments/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),
  startAutoComments: () => request<{ ok: boolean }>('/api/comments/start', { method: 'POST' }),
  pauseAutoComments: () => request<AppSnapshot>('/api/comments/pause', { method: 'POST' }),
  resumeAutoComments: () => request<AppSnapshot>('/api/comments/resume', { method: 'POST' }),
  stopAutoComments: () => request<AppSnapshot>('/api/comments/stop', { method: 'POST' }),
  clearCommentHistory: (resetStats = false) =>
    request<AppSnapshot>('/api/comments/clear-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetStats })
    }),

  updateMessagingSettings: (patch: Partial<MessagingAutomationSettings>) =>
    request<AppSnapshot>('/api/messaging/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),
  startAutoMessaging: () => request<{ ok: boolean }>('/api/messaging/start', { method: 'POST' }),
  pauseAutoMessaging: () => request<AppSnapshot>('/api/messaging/pause', { method: 'POST' }),
  resumeAutoMessaging: () => request<AppSnapshot>('/api/messaging/resume', { method: 'POST' }),
  stopAutoMessaging: () => request<AppSnapshot>('/api/messaging/stop', { method: 'POST' }),
  clearMessagingHistory: (resetStats = false) =>
    request<AppSnapshot>('/api/messaging/clear-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetStats })
    }),

  updateIgCommentSettings: (patch: Partial<IgCommentAutomationSettings>) =>
    request<AppSnapshot>('/api/instagram/comments/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),
  startIgComments: () => request<{ ok: boolean }>('/api/instagram/comments/start', { method: 'POST' }),
  stopIgComments: () => request<AppSnapshot>('/api/instagram/comments/stop', { method: 'POST' }),
  clearIgCommentsHistory: (resetStats = false) =>
    request<AppSnapshot>('/api/instagram/comments/clear-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetStats })
    }),

  updateIgOutreachSettings: (patch: Partial<IgOutreachSettings>) =>
    request<AppSnapshot>('/api/instagram/outreach/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),
  startIgOutreach: () => request<{ ok: boolean }>('/api/instagram/outreach/start', { method: 'POST' }),
  stopIgOutreach: () => request<AppSnapshot>('/api/instagram/outreach/stop', { method: 'POST' }),
  clearIgOutreachHistory: (resetStats = false) =>
    request<AppSnapshot>('/api/instagram/outreach/clear-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetStats })
    }),

  updateLinkedInSettings: (patch: Partial<LinkedInSettings>) =>
    request<AppSnapshot>('/api/linkedin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),
  openLinkedInLogin: () => request<AppSnapshot>('/api/linkedin/login', { method: 'POST' }),
  startLinkedIn: () => request<{ ok: boolean }>('/api/linkedin/start', { method: 'POST' }),
  stopLinkedIn: () => request<AppSnapshot>('/api/linkedin/stop', { method: 'POST' }),
  clearLinkedInHistory: (resetStats = false) =>
    request<AppSnapshot>('/api/linkedin/clear-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetStats })
    }),
  uploadLinkedInMedia: (files: FileList | File[]) => {
    const form = new FormData();
    for (const f of Array.from(files)) form.append('files', f);
    return request<AppSnapshot>('/api/linkedin/media', { method: 'POST', body: form });
  },
  deleteLinkedInMedia: (id: string) => request<AppSnapshot>(`/api/linkedin/media/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearLinkedInMedia: () => request<AppSnapshot>('/api/linkedin/media', { method: 'DELETE' }),
  publishLinkedIn: (dryRun = false) =>
    request<{ ok: boolean }>('/api/linkedin/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun })
    }),

  updateSocialSettings: (patch: Partial<SocialAutomationSettings>) =>
    request<AppSnapshot>('/api/social/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),
  uploadSocialMedia: (files: FileList | File[], platform: 'tiktok' | 'instagram' | 'shared' = 'shared') => {
    const form = new FormData();
    for (const f of Array.from(files)) {
      form.append('files', f);
    }
    return request<AppSnapshot>(`/api/social/media?platform=${encodeURIComponent(platform)}`, {
      method: 'POST',
      body: form
    });
  },
  deleteSocialMedia: (id: string) =>
    request<AppSnapshot>(`/api/social/media/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearSocialMedia: (platform?: 'tiktok' | 'instagram') =>
    request<AppSnapshot>(
      platform ? `/api/social/media?platform=${encodeURIComponent(platform)}` : '/api/social/media',
      { method: 'DELETE' }
    ),
  openSocialLogin: (platform: 'tiktok' | 'instagram' | 'both' = 'both') =>
    request<AppSnapshot>('/api/social/open-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform })
    }),
  checkSocialLogin: (platform: 'tiktok' | 'instagram' | 'both' = 'both') =>
    request<AppSnapshot>('/api/social/check-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform })
    }),
  socialBrowserLogin: (payload: {
    platform: 'tiktok' | 'instagram';
    username: string;
    password: string;
    submit?: boolean;
  }) =>
    request<AppSnapshot & { loginResult?: { ok: boolean; loggedIn: boolean; challenge?: Record<string, boolean> } }>(
      '/api/social/browser-login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }
    ),
  browserInteract: (payload: {
    action: 'click' | 'type' | 'key' | 'goto' | 'bring_to_front';
    x?: number;
    y?: number;
    text?: string;
    key?: string;
    url?: string;
  }) =>
    request<AppSnapshot>('/api/browser/interact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),
  inspectSocialControls: (platform: 'tiktok' | 'instagram' | 'both' = 'both') =>
    request<AppSnapshot>('/api/social/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform })
    }),
  startSocialPublish: (
    dryRun = false,
    platform: 'tiktok' | 'instagram' | 'both' | 'omni' = 'both',
    destinations?: string[]
  ) =>
    request<{ ok: boolean }>('/api/social/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun, platform, destinations })
    }),
  clearSocialHistory: (platform?: 'tiktok' | 'instagram') =>
    request<AppSnapshot>('/api/social/clear-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform })
    }),

  getWorkspaces: () =>
    request<{ activeWorkspaceId: string; workspaces: WorkspaceItem[] }>('/api/workspaces'),
  createWorkspace: (data: { name: string; color?: string; description?: string }) =>
    request<{
      workspace: WorkspaceItem;
      index: { activeWorkspaceId: string; workspaces: WorkspaceItem[] };
      snapshot: AppSnapshot;
    }>('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }),
  updateWorkspace: (id: string, data: { name?: string; color?: string; description?: string }) =>
    request<{
      workspace: WorkspaceItem;
      index: { activeWorkspaceId: string; workspaces: WorkspaceItem[] };
      snapshot: AppSnapshot;
    }>(`/api/workspaces/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }),
  switchWorkspace: (id: string) =>
    request<AppSnapshot>('/api/workspaces/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    }),
  deleteWorkspace: (id: string) =>
    request<{
      index: { activeWorkspaceId: string; workspaces: WorkspaceItem[] };
      snapshot: AppSnapshot;
    }>(`/api/workspaces/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  getSchedule: () =>
    request<{
      workspaceId: string;
      queue: ScheduledPostItem[];
      nextJob: ScheduledPostItem | null;
      scheduleEnabled: boolean;
      count: number;
      pendingCount: number;
    }>('/api/schedule'),
  addScheduledPost: (data: {
    scheduledAt: string;
    caption?: string;
    destinations?: string[];
    mediaNames?: string[];
    workspaceId?: string;
  }) =>
    request<{ ok: boolean; item: ScheduledPostItem; snapshot: AppSnapshot }>('/api/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }),
  deleteScheduledPost: (id: string) =>
    request<{ ok: boolean; snapshot: AppSnapshot }>(`/api/schedule/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  publishScheduledPostNow: (id: string) =>
    request<{ ok: boolean; snapshot: AppSnapshot }>(
      `/api/schedule/${encodeURIComponent(id)}/publish-now`,
      { method: 'POST' }
    ),
  toggleAutoScheduler: (enabled?: boolean) =>
    request<{ ok: boolean; scheduleEnabled: boolean; snapshot: AppSnapshot }>(
      '/api/schedule/toggle-auto',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled })
      }
    ),

  getMarketplaceWilayas: () =>
    request<{ wilayas: AlgerianWilaya[] }>('/api/marketplace/wilayas'),

  updateMarketplaceSettings: (payload: {
    settings?: Partial<MarketplaceSettings>;
    listing?: Partial<MarketplaceListing>;
  }) =>
    request<{ ok: boolean; marketplace: any }>('/api/marketplace/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  uploadMarketplaceMedia: (formData: FormData) =>
    request<{ ok: boolean; media: MediaAsset[] }>('/api/marketplace/media', {
      method: 'POST',
      body: formData
    }),

  deleteMarketplaceMedia: (id: string) =>
    request<{ ok: boolean; media: MediaAsset[] }>(`/api/marketplace/media/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  startMarketplacePublish: (dryRun: boolean = false) =>
    request<{ ok: boolean }>('/api/marketplace/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun })
    }),

  stopMarketplacePublish: () =>
    request<{ ok: boolean }>('/api/marketplace/stop', {
      method: 'POST'
    }),

  clearMarketplaceHistory: () =>
    request<{ ok: boolean }>('/api/marketplace/clear-history', {
      method: 'POST'
    }),

  getAndroidStatus: (serial?: string) =>
    request<AndroidStatusResponse>(
      serial ? `/api/android/status?serial=${encodeURIComponent(serial)}` : '/api/android/status'
    ),

  getAndroidLayout: (serial?: string) =>
    request<{ serial: string; activeWindow: string; elements: AndroidLayoutElement[] }>(
      serial ? `/api/android/layout?serial=${encodeURIComponent(serial)}` : '/api/android/layout'
    ),

  androidTap: (payload: { serial?: string; x: number; y: number }) =>
    request<{ ok: boolean; serial: string; x: number; y: number }>('/api/android/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  androidSwipe: (payload: {
    serial?: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    durationMs?: number;
  }) =>
    request<{ ok: boolean; serial: string }>('/api/android/swipe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  androidText: (payload: { serial?: string; text: string; submit?: boolean }) =>
    request<{ ok: boolean; serial: string }>('/api/android/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  androidKey: (payload: { serial?: string; keycode: string }) =>
    request<{ ok: boolean; serial: string; keycode: string }>('/api/android/key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  launchSnapchat: (serial?: string) =>
    request<{ ok: boolean; serial: string }>('/api/android/snapchat/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serial })
    }),

  openSnapchatPlayStore: (serial?: string) =>
    request<{ ok: boolean; serial: string }>('/api/android/snapchat/playstore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serial })
    }),

  startAndroidEmulator: (avd = 'medium_phone') =>
    request<{ ok: boolean; alreadyRunning?: boolean; started?: boolean; serial?: string }>(
      '/api/android/emulator/start',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avd })
      }
    ),

  startDeviceHub: () =>
    request<{ ok: boolean; alreadyRunning?: boolean; started?: boolean; url: string }>(
      '/api/android/device-hub/start',
      { method: 'POST' }
    ),

  getSnapchatCleanupState: () =>
    request<SnapchatCleanupStateResponse>('/api/android/snapchat/cleanup/state'),

  updateSnapchatCleanupSettings: (patch: Partial<SnapchatCleanupSettings>) =>
    request<SnapchatCleanupStateResponse>('/api/android/snapchat/cleanup/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),

  startSnapchatCleanup: (payload?: {
    platform?: PhonePlatform;
    serial?: string;
    settings?: Partial<SnapchatCleanupSettings>;
  }) =>
    request<SnapchatCleanupStateResponse>('/api/android/snapchat/cleanup/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }),

  pauseSnapchatCleanup: () =>
    request<SnapchatCleanupStateResponse>('/api/android/snapchat/cleanup/pause', { method: 'POST' }),

  resumeSnapchatCleanup: () =>
    request<SnapchatCleanupStateResponse>('/api/android/snapchat/cleanup/resume', { method: 'POST' }),

  stopSnapchatCleanup: () =>
    request<SnapchatCleanupStateResponse>('/api/android/snapchat/cleanup/stop', { method: 'POST' }),

  clearSnapchatCleanupHistory: () =>
    request<SnapchatCleanupStateResponse>('/api/android/snapchat/cleanup/clear-history', { method: 'POST' }),

  teachSnapchatPoint: (payload: { role: 'avatarTapX' | 'threeDots' | 'addedBtn' | 'yesBtn'; x: number; y: number }) =>
    request<SnapchatCleanupStateResponse>('/api/android/snapchat/cleanup/teach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  clearSnapchatLearnedPoints: () =>
    request<SnapchatCleanupStateResponse>('/api/android/snapchat/cleanup/clear-learned', { method: 'POST' }),

  getRecorderState: () =>
    request<TouchRecorderStateResponse>('/api/android/recorder/state'),

  startRecorder: (serial?: string, platform: PhonePlatform = 'android') =>
    request<TouchRecorderStateResponse>('/api/android/recorder/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serial, platform })
    }),

  stopRecorder: () =>
    request<TouchRecorderStateResponse>('/api/android/recorder/stop', { method: 'POST' }),

  clearRecorderSteps: () =>
    request<TouchRecorderStateResponse>('/api/android/recorder/clear', { method: 'POST' }),

  removeRecorderStep: (id: string) =>
    request<TouchRecorderStateResponse>(`/api/android/recorder/steps/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  saveRecorderWorkflow: (name: string) =>
    request<TouchRecorderStateResponse>('/api/android/recorder/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    }),

  deleteRecorderWorkflow: (id: string) =>
    request<TouchRecorderStateResponse>(`/api/android/recorder/workflows/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  startRecorderReplay: (payload: {
    workflowId: string;
    serial?: string;
    platform?: PhonePlatform;
    repeatCount?: number;
  }) =>
    request<TouchRecorderStateResponse>('/api/android/recorder/replay/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  stopRecorderReplay: () =>
    request<TouchRecorderStateResponse>('/api/android/recorder/replay/stop', { method: 'POST' }),

  getIosStatus: (udid?: string) =>
    request<IosStatusResponse>(
      udid ? `/api/ios/status?udid=${encodeURIComponent(udid)}` : '/api/ios/status'
    ),

  discoverAndroidWifi: () =>
    request<{
      ok: boolean;
      devices: Array<{ name: string; service: string; type: 'connect' | 'pairing'; address: string }>;
    }>('/api/android/wifi/discover'),

  connectAndroidWifi: (address: string, pairCode?: string) =>
    request<{ ok: boolean; paired?: boolean; connected?: boolean; target: string; message: string }>(
      '/api/android/wifi/connect',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, pairCode })
      }
    ),

  getIosLayout: (udid?: string) =>
    request<{ serial: string; activeWindow: string; elements: AndroidLayoutElement[] }>(
      udid ? `/api/ios/layout?udid=${encodeURIComponent(udid)}` : '/api/ios/layout'
    ),

  iosTap: (payload: { udid?: string; x: number; y: number }) =>
    request<{ ok: boolean; serial: string; x: number; y: number }>('/api/ios/tap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  iosSwipe: (payload: {
    udid?: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    durationMs?: number;
  }) =>
    request<{ ok: boolean; serial: string }>('/api/ios/swipe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  iosText: (payload: { udid?: string; text: string; submit?: boolean }) =>
    request<{ ok: boolean; serial: string }>('/api/ios/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  iosKey: (payload: { udid?: string; keycode: string }) =>
    request<{ ok: boolean; serial: string; keycode: string }>('/api/ios/key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }),

  launchIosSnapchat: (udid?: string) =>
    request<{ ok: boolean; serial: string }>('/api/ios/snapchat/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ udid })
    }),

  startIosWda: (udid?: string) =>
    request<{ ok: boolean; udid: string; baseUrl?: string }>('/api/ios/wda/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ udid })
    }),

  stopIosWda: (udid?: string) =>
    request<{ ok: boolean; stopped?: boolean; udid?: string | null }>('/api/ios/wda/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ udid })
    }),

  connectIosWifi: (wifiIp: string) =>
    request<{ ok: boolean; wifiIp: string; baseUrl: string }>('/api/ios/wifi/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wifiIp })
    }),

  getSystemPower: () =>
    request<{ powerOn: boolean }>('/api/system/power'),

  setSystemPower: (powerOn: boolean) =>
    request<{ powerOn: boolean }>('/api/system/power', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ powerOn })
    }),

  getWhatsAppState: () => request<WhatsAppStateResponse>('/api/whatsapp/state'),

  updateWhatsAppSettings: (patch: Partial<WhatsAppStateResponse['settings']>) =>
    request<WhatsAppStateResponse>('/api/whatsapp/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }),

  launchWhatsAppBrowser: () =>
    request<WhatsAppStateResponse>('/api/whatsapp/browser/launch', { method: 'POST' }),

  checkWhatsAppLogin: () =>
    request<WhatsAppStateResponse>('/api/whatsapp/browser/check', { method: 'POST' }),

  closeWhatsAppBrowser: () =>
    request<WhatsAppStateResponse>('/api/whatsapp/browser/close', { method: 'POST' }),

  uploadWhatsAppMedia: (files: FileList | File[]) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('files', f));
    return request<WhatsAppStateResponse>('/api/whatsapp/media', { method: 'POST', body: fd });
  },

  deleteWhatsAppMedia: (id: string) =>
    request<WhatsAppStateResponse>(`/api/whatsapp/media/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  sendWhatsAppMessages: (payload?: Partial<WhatsAppStateResponse['settings']>) =>
    request<WhatsAppStateResponse>('/api/whatsapp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }),

  createWhatsAppGroup: (payload?: Partial<WhatsAppStateResponse['settings']>) =>
    request<WhatsAppStateResponse>('/api/whatsapp/group/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }),

  addWhatsAppGroupMembers: (payload: { groupLink?: string; numbersText?: string }) =>
    request<WhatsAppStateResponse>('/api/whatsapp/group/add-members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }),

  stopWhatsApp: () =>
    request<WhatsAppStateResponse>('/api/whatsapp/stop', { method: 'POST' }),

  getIntegrations: () =>
    request<ExternalIntegrationsResponse>('/api/integrations'),

  createIntegrationKey: (payload: { id?: string; workspaceId: string; label: string; webhookUrl?: string }) =>
    request<ExternalIntegrationsResponse & { ok: boolean; key: ExternalIntegrationsResponse['keys'][0] }>(
      '/api/integrations/key',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }
    ),

  deleteIntegrationKey: (id: string) =>
    request<ExternalIntegrationsResponse & { ok: boolean }>(`/api/integrations/key/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    })
};

