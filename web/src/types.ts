export type AppTab =
  | 'home'
  | 'studio'
  | 'groups'
  | 'friends'
  | 'comments'
  | 'messaging'
  | 'growth'
  | 'marketplace'
  | 'analytics'
  | 'tiktok'
  | 'instagram'
  | 'instagram_comments'
  | 'instagram_outreach'
  | 'linkedin'
  | 'snapchat'
  | 'whatsapp'
  | 'integrations'
  | 'omni'
  | 'flow'
  | 'schedule';

export interface AndroidDeviceInfo {
  serial: string;
  state: string;
  online: boolean;
  model: string;
  device: string;
}

export interface AndroidStatusResponse {
  serial: string | null;
  online: boolean;
  devices: AndroidDeviceInfo[];
  width: number;
  height: number;
  androidVersion: string | null;
  snapchatInstalled: boolean;
  currentFocus: string;
  deviceHubOnline: boolean;
  deviceHubUrl: string;
}

export type PhonePlatform = 'android' | 'ios';

export interface IosDeviceInfo {
  udid: string;
  serial: string;
  name: string;
  model: string;
  iosVersion: string;
  connectionType: string;
}

export interface IosStatusResponse {
  online: boolean;
  udid: string | null;
  serial: string | null;
  name: string;
  model: string;
  iosVersion: string | null;
  tunneldOnline: boolean;
  wdaRunning: boolean;
  wdaUrl: string | null;
  wdaMjpegUrl: string | null;
  wdaBundleId: string | null;
  width: number;
  height: number;
  scale: number;
  snapchatInstalled: boolean;
  activeApp: string;
  devices: IosDeviceInfo[];
}

export interface AndroidLayoutElement {
  windowTitle: string;
  text: string;
  contentDesc: string;
  resourceId: string;
  interactions: string[];
  bounds: string;
  x: number;
  y: number;
}

export interface SnapchatCleanupSettings {
  maxRemovePerRun: number;
  delaySeconds: number;
  maxScrolls: number;
  dryRun: boolean;
}

export interface SnapchatRemovedPerson {
  id: string;
  name: string;
  username: string;
  serial: string;
  removedAt: string;
  dryRun?: boolean;
}

export interface SnapchatCleanupLog {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

export interface SnapchatLearnedPoints {
  avatarTapX: number | null;
  threeDots: { x: number; y: number } | null;
  addedBtn: { x: number; y: number } | null;
  yesBtn: { x: number; y: number } | null;
}

export interface SnapchatCleanupStateResponse {
  runtime: {
    status: 'idle' | 'running' | 'paused' | 'stopping' | 'completed' | 'error';
    platform?: PhonePlatform;
    serial: string | null;
    inspectedCount: number;
    removedCount: number;
    skippedCount: number;
    currentTarget: string;
    startedAt: string | null;
    finishedAt: string | null;
    lastError: string;
    logs: SnapchatCleanupLog[];
  };
  settings: SnapchatCleanupSettings;
  learnedPoints?: SnapchatLearnedPoints;
  removedOffset?: number;
  totalRemovedCount?: number;
  removedHistory: SnapchatRemovedPerson[];
}

export interface RecordedTouchStep {
  id: string;
  type: 'tap' | 'swipe' | 'key' | 'text';
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  durationMs?: number;
  keycode?: string;
  text?: string;
  submit?: boolean;
  delayBeforeMs: number;
  source: 'phone_touch' | 'web_ui';
  label: string;
  createdAt: string;
}

export interface SavedTouchWorkflow {
  id: string;
  name: string;
  platform?: PhonePlatform;
  serial: string | null;
  screenWidth: number;
  screenHeight: number;
  steps: RecordedTouchStep[];
  createdAt: string;
}

export interface TouchRecorderStateResponse {
  recording: boolean;
  platform?: PhonePlatform;
  serial: string | null;
  touchDevice: string | null;
  touchDeviceName: string | null;
  steps: RecordedTouchStep[];
  workflows: SavedTouchWorkflow[];
  replay: {
    status: 'idle' | 'running' | 'stopping' | 'completed' | 'error';
    workflowId: string | null;
    currentLoop: number;
    totalLoops: number;
    currentStepIndex: number;
    error: string;
    logs: SnapchatCleanupLog[];
  };
}
export type TargetType = 'url' | 'name';
export type TargetRunStatus =
  | 'idle'
  | 'pending'
  | 'posted'
  | 'pending_approval'
  | 'skipped'
  | 'manual_ready';
export type CampaignMode = 'manual_review' | 'auto_post' | 'dry_run';
export type EngineStatus =
  | 'idle'
  | 'importing'
  | 'discovering_groups'
  | 'syncing_members'
  | 'refreshing_analytics'
  | 'syncing_friends_count'
  | 'adding_friends'
  | 'friends_break'
  | 'commenting'
  | 'comments_break'
  | 'social_checking'
  | 'social_publishing'
  | 'marketplace_publishing'
  | 'running'
  | 'paused'
  | 'waiting_manual'
  | 'completed'
  | 'stopped'
  | 'error';

export type EnginePhase =
  | 'idle'
  | 'import'
  | 'discover_groups'
  | 'join_groups'
  | 'sync_members'
  | 'analytics'
  | 'friends_count'
  | 'friends_navigate'
  | 'friends_send'
  | 'friends_break'
  | 'friends_wait'
  | 'comments_navigate'
  | 'comments_write'
  | 'comments_wait'
  | 'comments_break'
  | 'social_auth'
  | 'social_upload'
  | 'social_caption'
  | 'social_publish'
  | 'marketplace_navigate'
  | 'marketplace_fill'
  | 'marketplace_upload'
  | 'marketplace_publish'
  | 'resolve'
  | 'composer'
  | 'fill'
  | 'media'
  | 'manual_wait'
  | 'post'
  | 'wait_next';

export interface GroupTarget {
  id: string;
  type: TargetType;
  value: string;
  name?: string;
  selected: boolean;
  category?: string;
  memberCount?: number | null;
  memberCountText?: string;
  membersUpdatedAt?: string | null;
  lastPostUrl?: string;
  lastStatus?: TargetRunStatus;
  lastMessage?: string;
  lastRunAt?: string | null;
}

export interface CampaignSession {
  id: string;
  startedAt: string;
  updatedAt: string;
  status: 'running' | 'stopped' | 'completed' | 'error';
  mode: CampaignMode;
  totalTargets: number;
  completedTargetIds: string[];
  skippedTargetIds: string[];
  lastProcessedIndex: number;
}

export interface AnalyticsSnapshot {
  checkedAt: string;
  likes: number;
  comments: number;
  shares: number;
  reach: number | null;
}

export interface PublishedPostRecord {
  id: string;
  sessionId: string | null;
  targetId: string;
  groupName: string;
  groupUrl: string;
  postUrl: string;
  messageSnippet: string;
  publishedAt: string;
  status: 'posted' | 'pending_approval';
  likes: number;
  comments: number;
  shares: number;
  reach: number | null;
  lastCheckedAt: string | null;
  history: AnalyticsSnapshot[];
}

export interface MediaAsset {
  id: string;
  originalName: string;
  filename: string;
  mimeType: string;
  size: number;
  url: string;
  platform?: 'tiktok' | 'instagram' | 'shared';
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
  detail?: string;
}

export type FriendSourceMode = 'suggestions' | 'group_members' | 'search';

export interface FriendAutomationSettings {
  targetCountPerRun: number;
  dailyLimit: number;
  delayMinSeconds: number;
  delayMaxSeconds: number;
  breakAfterCount: number;
  breakDurationSeconds: number;
  scheduleEnabled: boolean;
  scheduleTime: string;
  lastScheduledRunDate: string | null;
  sourceMode: FriendSourceMode;
  sourceGroupUrl: string;
  searchQuery: string;
  minMutualFriends: number;
  skipNoPhoto: boolean;
  skipSentBefore: boolean;
  includeKeywords: string;
  excludeKeywords: string;
  maxScrolls: number;
}

export interface FriendSentEntry {
  id: string;
  profileUrl: string;
  name: string;
  mutualCount: number | null;
  sentAt: string;
  dateKey: string;
  status: 'sent' | 'skipped' | 'failed';
  source: string;
}

export interface FriendDailyStat {
  date: string;
  requestsSent: number;
  skipped: number;
  failed: number;
  friendsCountStart: number | null;
  friendsCountEnd: number | null;
  friendsGained: number;
  acceptanceRatePct: number | null;
  listGrowthPct: number | null;
}

export interface FriendCountSnapshot {
  checkedAt: string;
  count: number;
}

export interface FriendsStoreState {
  currentFriendsCount: number | null;
  currentFriendsUpdatedAt: string | null;
  baselineFriendsCount: number | null;
  settings: FriendAutomationSettings;
  sentHistory: FriendSentEntry[];
  dailyStats: FriendDailyStat[];
  countSnapshots: FriendCountSnapshot[];
}

export type CommentSourceMode = 'feed' | 'groups' | 'pages' | 'friends' | 'post_urls';
export type CommentScheduleMode = 'daily' | 'once' | 'interval';

export interface CommentWorkflowNodeState {
  id: string;
  type: 'trigger' | 'source' | 'filter' | 'action' | 'analytics';
  title: string;
  enabled: boolean;
  x: number;
  y: number;
}

export interface CommentAutomationSettings {
  targetCountPerRun: number;
  dailyLimit: number;
  delayMinSeconds: number;
  delayMaxSeconds: number;
  breakAfterCount: number;
  breakDurationSeconds: number;
  scheduleEnabled: boolean;
  scheduleMode?: CommentScheduleMode;
  scheduleTime: string;
  scheduleDate?: string;
  scheduleIntervalHours?: number;
  scheduleDurationDays?: number;
  scheduleStartDate?: string | null;
  lastScheduledRunDate: string | null;
  lastScheduledRunAt?: string | null;
  workflow?: {
    presetId?: string;
    name?: string;
    nodes?: CommentWorkflowNodeState[];
  } | null;
  sourceMode: CommentSourceMode;
  useSelectedGroups: boolean;
  friendsFeedMode: boolean;
  customUrls: string;
  postsPerTarget: number;
  templates: string[];
  commentLink: string;
  rotationMode: 'round_robin' | 'random';
  likeBeforeComment: boolean;
  skipCommentedBefore: boolean;
  skipSponsored: boolean;
  includeKeywords: string;
  excludeKeywords: string;
  maxScrolls: number;
}

export interface CommentHistoryEntry {
  id: string;
  dedupeKey: string;
  postUrl: string;
  targetLabel: string;
  sourceMode: string;
  postSnippet: string;
  commentText: string;
  liked: boolean;
  commentedAt: string;
  dateKey: string;
  status: 'sent' | 'skipped' | 'failed';
}

export interface CommentDailyStat {
  date: string;
  commentsSent: number;
  likesGiven: number;
  skipped: number;
  failed: number;
}

export interface CommentsStoreState {
  settings: CommentAutomationSettings;
  history: CommentHistoryEntry[];
  dailyStats: CommentDailyStat[];
}

export type SocialPlatformTarget = 'both' | 'tiktok' | 'instagram' | 'omni';
export type TikTokPrivacyLevel = 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'SELF_ONLY';

export interface SocialAutomationSettings {
  platforms: SocialPlatformTarget;
  caption: string;
  hashtags: string;
  tiktokCaption: string;
  tiktokHashtags: string;
  instagramCaption: string;
  instagramHashtags: string;
  tiktokPrivacy: TikTokPrivacyLevel;
  tiktokAllowComments: boolean;
  tiktokAllowDuet: boolean;
  tiktokAllowStitch: boolean;
  tiktokHighQualityUpload?: boolean;
  instagramPostType: 'reel' | 'post' | 'story';
  instagramShareToFeed?: boolean;
  instagramShareToFacebook?: boolean;
  instagramHighQualityUpload?: boolean;
  instagramLocation: string;
  instagramDisableComments: boolean;
  instagramHideLikeCounts: boolean;
  delayBetweenPlatformsSeconds: number;
  scheduleEnabled: boolean;
  scheduleTime: string;
  lastScheduledRunDate: string | null;
  tiktokScheduleEnabled: boolean;
  tiktokScheduleTime: string;
  tiktokLastScheduledRunDate: string | null;
  instagramScheduleEnabled: boolean;
  instagramScheduleTime: string;
  instagramLastScheduledRunDate: string | null;
  omniDestinations: {
    tiktok: boolean;
    instagram: boolean;
    facebook: boolean;
    insta_fb?: boolean;
    linkedin?: boolean;
  };
  omniCaption: string;
  omniHashtags: string;
  omniCustomCaptionsEnabled: boolean;
  omniTiktokCaption: string;
  omniInstagramCaption: string;
  omniFacebookCaption: string;
  firstCommentEnabled: boolean;
  firstCommentText: string;
  firstCommentCustomEnabled: boolean;
  tiktokFirstComment: string;
  instagramFirstComment: string;
  facebookFirstComment: string;
  firstCommentDelaySeconds: number;
  telegramEnabled?: boolean;
  telegramBotToken?: string;
  telegramChatId?: string;
  telegramAutoPublish?: boolean;
}

export interface SocialPublishHistoryEntry {
  id: string;
  platform: 'tiktok' | 'instagram' | 'facebook' | 'omni' | 'insta_fb';
  status: 'published' | 'failed' | 'dry_run';
  captionSnippet: string;
  postUrl: string;
  mediaNames: string[];
  note: string;
  publishedAt: string;
  dateKey: string;
}

export interface SocialDomInspection {
  inspectedAt: string;
  tiktok: {
    auth: { needsLogin: boolean; loggedIn: boolean; url: string };
    dom: {
      url: string;
      title: string;
      fileInputs: { accept: string; multiple: boolean; id: string }[];
      editors: { tag: string; role: string; aria: string; placeholder: string }[];
      controls: { tag: string; role: string; text: string; aria: string; e2e: string }[];
    } | null;
  } | null;
  instagram: {
    auth: { needsLogin: boolean; loggedIn: boolean; hasCreateTrigger?: boolean; url: string };
    dom: {
      url: string;
      title: string;
      fileInputs: { accept: string; multiple: boolean; id: string }[];
      editors: { tag: string; role: string; aria: string; placeholder: string }[];
      controls: { tag: string; role: string; text: string; aria: string; e2e: string }[];
    } | null;
  } | null;
}

export type ScheduledPostStatus = 'pending' | 'publishing' | 'completed' | 'failed' | 'cancelled';

export interface ScheduledPostItem {
  id: string;
  workspaceId: string;
  workspaceName?: string;
  caption: string;
  destinations: ('tiktok' | 'instagram' | 'facebook' | 'insta_fb' | 'linkedin')[];
  mediaNames: string[];
  scheduledAt: string;
  status: ScheduledPostStatus;
  createdAt: string;
  executedAt?: string | null;
  postUrl?: string | null;
  error?: string | null;
  note?: string | null;
  source: 'web' | 'telegram' | 'cron';
}

export interface SocialStoreState {
  settings: SocialAutomationSettings;
  media: MediaAsset[];
  history: SocialPublishHistoryEntry[];
  scheduleQueue?: ScheduledPostItem[];
  lastInspection: SocialDomInspection | null;
}

export interface CampaignStoreState {
  link: string;
  message: string;
  firstCommentEnabled?: boolean;
  firstCommentText?: string;
  spintaxEnabled?: boolean;
  humanWarmupEnabled?: boolean;
  randomDelayEnabled?: boolean;
  randomDelayJitter?: number;
  delaySeconds: number;
  mode: CampaignMode;
  darkTheme: boolean;
  hashtagPresets: string[];
  categories?: string[];
  targets: GroupTarget[];
  media: MediaAsset[];
  activeSessionId?: string | null;
  sessions?: CampaignSession[];
  analyticsPosts?: PublishedPostRecord[];
  friends?: FriendsStoreState;
  comments?: CommentsStoreState;
  messaging?: MessagingStoreState;
  instagramComments?: IgCommentsStoreState;
  instagramOutreach?: IgOutreachStoreState;
  linkedin?: LinkedInStoreState;
  social?: SocialStoreState;
}

export type MessagingActionMode = 'add_and_message' | 'message_only' | 'add_only';
export type MessagingSourceMode = 'feed_posts' | 'post_url' | 'page_posts' | 'group_members';

export interface MessagingAutomationSettings {
  actionMode: MessagingActionMode;
  sourceMode: MessagingSourceMode;
  targetRoles: {
    author: boolean;
    commenters: boolean;
    reactors: boolean;
  };
  customUrls: string;
  useSelectedGroups: boolean;
  maxPostsToScan: number;
  maxScrolls: number;
  templates: string[];
  messageLink: string;
  rotationMode: 'round_robin' | 'random';
  skipContactedBefore: boolean;
  skipSponsored: boolean;
  includeKeywords: string;
  excludeKeywords: string;
  targetCountPerRun: number;
  dailyLimit: number;
  delayMinSeconds: number;
  delayMaxSeconds: number;
  breakAfterCount: number;
  breakDurationSeconds: number;
  scheduleEnabled: boolean;
  scheduleMode?: CommentScheduleMode;
  scheduleTime: string;
  scheduleDate?: string;
  scheduleIntervalHours?: number;
  scheduleDurationDays?: number;
  scheduleStartDate?: string | null;
  lastScheduledRunDate: string | null;
  lastScheduledRunAt?: string | null;
}

export interface MessagingHistoryEntry {
  id: string;
  dedupeKey: string;
  profileUrl: string;
  name: string;
  role: string;
  sourceMode: string;
  sourceLabel: string;
  messageText: string;
  friendAdded: boolean;
  messaged: boolean;
  contactedAt: string;
  dateKey: string;
  status: 'sent' | 'skipped' | 'failed';
}

export interface MessagingDailyStat {
  date: string;
  messagesSent: number;
  friendsAdded: number;
  skipped: number;
  failed: number;
}

export interface MessagingStoreState {
  settings: MessagingAutomationSettings;
  history: MessagingHistoryEntry[];
  dailyStats: MessagingDailyStat[];
}

export type IgCommentSourceMode = 'feed' | 'reels' | 'explore' | 'profiles' | 'post_urls';

export interface IgCommentAutomationSettings {
  sourceMode: IgCommentSourceMode;
  customUrls: string;
  hashtags: string;
  postsPerTarget: number;
  maxScrolls: number;
  templates: string[];
  rotationMode: 'round_robin' | 'random';
  likeBeforeComment: boolean;
  skipCommentedBefore: boolean;
  targetCountPerRun: number;
  dailyLimit: number;
  delayMinSeconds: number;
  delayMaxSeconds: number;
  breakAfterCount: number;
  breakDurationSeconds: number;
  scheduleEnabled: boolean;
  scheduleMode?: CommentScheduleMode;
  scheduleTime: string;
  scheduleDate?: string;
  scheduleIntervalHours?: number;
  scheduleDurationDays?: number;
  scheduleStartDate?: string | null;
  lastScheduledRunDate: string | null;
  lastScheduledRunAt?: string | null;
  workflow?: {
    presetId?: string;
    name?: string;
    nodes?: CommentWorkflowNodeState[];
  } | null;
}

export interface IgCommentsStoreState {
  settings: IgCommentAutomationSettings;
  history: Array<{
    id: string;
    dedupeKey: string;
    postUrl: string;
    targetLabel: string;
    sourceMode: string;
    commentText: string;
    liked: boolean;
    commentedAt: string;
    dateKey: string;
    status: 'sent' | 'skipped' | 'failed';
  }>;
  dailyStats: CommentDailyStat[];
}

export type IgOutreachActionMode = 'follow_and_dm' | 'dm_only' | 'follow_only';
export type IgOutreachSourceMode = 'feed_posts' | 'post_url' | 'profile_posts' | 'profile_followers';

export interface IgOutreachSettings {
  actionMode: IgOutreachActionMode;
  sourceMode: IgOutreachSourceMode;
  targetRoles: {
    author: boolean;
    commenters: boolean;
    reactors: boolean;
  };
  customUrls: string;
  maxPostsToScan: number;
  maxScrolls: number;
  templates: string[];
  messageLink: string;
  rotationMode: 'round_robin' | 'random';
  skipContactedBefore: boolean;
  targetCountPerRun: number;
  dailyLimit: number;
  delayMinSeconds: number;
  delayMaxSeconds: number;
  breakAfterCount: number;
  breakDurationSeconds: number;
  scheduleEnabled: boolean;
  scheduleMode?: CommentScheduleMode;
  scheduleTime: string;
  scheduleDate?: string;
  scheduleIntervalHours?: number;
  scheduleDurationDays?: number;
  scheduleStartDate?: string | null;
  lastScheduledRunDate: string | null;
  lastScheduledRunAt?: string | null;
}

export interface IgOutreachStoreState {
  settings: IgOutreachSettings;
  history: Array<{
    id: string;
    dedupeKey: string;
    profileUrl: string;
    username: string;
    role: string;
    sourceMode: string;
    sourceLabel: string;
    messageText: string;
    followed: boolean;
    messaged: boolean;
    contactedAt: string;
    dateKey: string;
    status: 'sent' | 'skipped' | 'failed';
  }>;
  dailyStats: Array<{
    date: string;
    dmsSent: number;
    followed: number;
    skipped: number;
    failed: number;
  }>;
}

export type LinkedInActionMode = 'connect_only' | 'connect_with_note' | 'connect_and_message' | 'message_only';
export type LinkedInSourceMode = 'feed_posts' | 'post_url' | 'profile_posts' | 'people_search' | 'mynetwork_grow';

export interface LinkedInSettings {
  actionMode: LinkedInActionMode;
  sourceMode: LinkedInSourceMode;
  targetRoles: {
    author: boolean;
    commenters: boolean;
    reactors: boolean;
  };
  customUrls: string;
  maxPostsToScan: number;
  maxScrolls: number;
  templates: string[];
  messageLink: string;
  rotationMode: 'round_robin' | 'random';
  skipContactedBefore: boolean;
  targetCountPerRun: number;
  dailyLimit: number;
  delayMinSeconds: number;
  delayMaxSeconds: number;
  breakAfterCount: number;
  breakDurationSeconds: number;
  scheduleEnabled: boolean;
  scheduleMode?: CommentScheduleMode;
  scheduleTime: string;
  scheduleDate?: string;
  scheduleIntervalHours?: number;
  scheduleDurationDays?: number;
  scheduleStartDate?: string | null;
  lastScheduledRunDate: string | null;
  lastScheduledRunAt?: string | null;
  postCaption?: string;
  firstCommentEnabled?: boolean;
  firstCommentText?: string;
}

export interface LinkedInStoreState {
  settings: LinkedInSettings;
  media?: MediaAsset[];
  history: Array<{
    id: string;
    dedupeKey: string;
    profileUrl: string;
    name: string;
    role: string;
    sourceMode: string;
    sourceLabel: string;
    messageText: string;
    connected: boolean;
    messaged: boolean;
    contactedAt: string;
    dateKey: string;
    status: 'sent' | 'skipped' | 'failed';
  }>;
  dailyStats: Array<{
    date: string;
    connectsSent: number;
    messagesSent: number;
    skipped: number;
    failed: number;
  }>;
}

export interface FlowLiveSettings {
  mode: 'video' | 'image';
  aspectRatio: string;
  model: string;
  outputsCount: 'x1' | 'x2' | 'x3' | 'x4';
  durationSeconds: number;
  resolution: string;
  creditCost?: string;
  triggerLabel?: string;
  isProjectOpen: boolean;
  projectUrl?: string;
  syncedAt: string;
}

export interface FlowGeneratedResult {
  id: string;
  prompt: string;
  aspectRatio: string;
  durationSeconds: number;
  outputsCount: string;
  status: 'generating' | 'ready' | 'downloading' | 'completed' | 'failed';
  progress?: string;
  thumbnailUrl?: string;
  videoTitle?: string;
  mediaUrl?: string;
  mediaAssetId?: string;
  projectUrl?: string;
  createdAt: string;
  completedAt?: string;
  error?: string;
}

export interface StoryboardScene {
  id: string;
  sceneNumber: number;
  title: string;
  durationSeconds: number;
  rawConcept: string;
  guessedPrompt: string;
  cameraMotion: string;
  visualStyle: string;
  lighting: string;
  status: 'pending' | 'synthesizing' | 'generating' | 'ready' | 'failed';
  flowResultId?: string;
  thumbnailUrl?: string;
  videoTitle?: string;
  progress?: string;
}

export interface StoryMontageProject {
  id: string;
  storyTitle: string;
  coreIdea: string;
  genre: 'drama' | 'commercial' | 'motivational' | 'documentary' | 'action';
  aspectRatio: '9:16' | '16:9';
  scenesCount: number;
  totalDurationSeconds: number;
  chatGptMode: 'auto_browser';
  status: 'idle' | 'storyboarding' | 'synthesizing_prompts' | 'generating_flow' | 'assembling_montage' | 'completed' | 'error';
  currentSceneIndex: number;
  scenes: StoryboardScene[];
  fullNarration: string;
  montageVideoUrl?: string;
  finalVideoUrl?: string;
  downloadedVideoPath?: string;
  projectUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RuntimeState {
  status: EngineStatus;
  campaignStatus?: EngineStatus;
  commentsStatus?: EngineStatus;
  messagingStatus?: EngineStatus;
  igCommentsStatus?: EngineStatus;
  igOutreachStatus?: EngineStatus;
  linkedinStatus?: EngineStatus;
  friendsStatus?: EngineStatus;
  marketplaceStatus?: EngineStatus;
  phase: EnginePhase;
  browserOpen: boolean;
  browserName: string | null;
  loggedIn: boolean;
  currentUrl: string;
  currentIndex: number;
  totalSelected: number;
  currentTargetLabel: string;
  countdownSeconds: number;
  campaignCountdownSeconds?: number;
  commentsCountdownSeconds?: number;
  messagingCountdownSeconds?: number;
  igCommentsCountdownSeconds?: number;
  igOutreachCountdownSeconds?: number;
  linkedinCountdownSeconds?: number;
  friendsCountdownSeconds?: number;
  safetyAlert?: string;
  lastAnalyticsAt?: string | null;
  nextAnalyticsAt?: string | null;
  nextScheduledFriendsAt?: string | null;
  nextScheduledCommentsAt?: string | null;
  nextScheduledMessagingAt?: string | null;
  nextScheduledIgCommentsAt?: string | null;
  nextScheduledIgOutreachAt?: string | null;
  nextScheduledLinkedInAt?: string | null;
  nextScheduledSocialAt?: string | null;
  nextScheduledPost?: ScheduledPostItem | null;
  pendingScheduleCount?: number;
  scheduleEnabled?: boolean;
  socialAuth?: {
    tiktokLoggedIn: boolean | null;
    instagramLoggedIn: boolean | null;
    checkedAt: string | null;
  };
  socialRun?: {
    activePlatform: string;
    step: string;
    dryRun: boolean;
  };
  friendsRun?: {
    target: number;
    sent: number;
    skipped: number;
    failed: number;
    sentSinceBreak: number;
    currentCandidate: string;
  };
  commentsRun?: {
    target: number;
    sent: number;
    liked: number;
    skipped: number;
    failed: number;
    sentSinceBreak: number;
    currentTarget: string;
  };
  messagingRun?: {
    target: number;
    sent: number;
    added: number;
    skipped: number;
    failed: number;
    sentSinceBreak: number;
    currentTarget: string;
  };
  igCommentsRun?: {
    target: number;
    sent: number;
    liked: number;
    skipped: number;
    failed: number;
    currentTarget: string;
  };
  igOutreachRun?: {
    target: number;
    sent: number;
    followed: number;
    skipped: number;
    failed: number;
    currentTarget: string;
  };
  linkedinRun?: {
    target: number;
    connected: number;
    sent: number;
    skipped: number;
    failed: number;
    currentTarget: string;
  };
  flowSettings?: FlowLiveSettings | null;
  flowResults?: FlowGeneratedResult[];
  storyMontage?: StoryMontageProject | null;
  summary: {
    posted: number;
    pendingApproval: number;
    skipped: number;
    remaining: number;
  };
  logs: LogEntry[];
}

export interface WorkspaceItem {
  id: string;
  name: string;
  color: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspacesState {
  activeId: string;
  list: WorkspaceItem[];
}

export interface AlgerianWilaya {
  code: string;
  nameAr: string;
  nameFr: string;
  searchKey: string;
}

export type MarketplaceCondition = 'new' | 'like_new' | 'good' | 'fair';

export interface MarketplaceListing {
  title: string;
  price: string;
  category: string;
  condition: MarketplaceCondition;
  description: string;
  selectedWilayas: string[];
}

export interface MarketplaceSettings {
  maxConcurrentWindows: number;
  delayBetweenWindowsSeconds: number;
  autoRetryFailed: boolean;
  dryRun: boolean;
  antiDuplicateDescription?: boolean;
  antiDuplicateImages?: boolean;
  cropVariationPercent?: number;
}

export interface MarketplacePublishRecord {
  id: string;
  wilayaCode: string;
  wilayaNameAr: string;
  wilayaNameFr: string;
  status: 'pending' | 'in_progress' | 'published' | 'dry_run' | 'failed' | 'skipped';
  startedAt: string | null;
  completedAt: string | null;
  postUrl: string | null;
  error: string | null;
  retryCount: number;
  note?: string | null;
}

export interface MarketplaceStoreState {
  settings: MarketplaceSettings;
  listing: MarketplaceListing;
  media: MediaAsset[];
  history: MarketplacePublishRecord[];
}

export interface AppSnapshot {
  runtime: RuntimeState;
  store: CampaignStoreState;
  workspaces?: WorkspacesState;
}

export interface WhatsAppStateResponse {
  runtime: {
    status: 'idle' | 'running' | 'stopping' | 'completed' | 'error';
    mode: '' | 'send' | 'group';
    browserOpen: boolean;
    loggedIn: boolean;
    sentCount: number;
    failedCount: number;
    totalCount: number;
    currentTarget: string;
    lastError: string;
    logs: Array<{ id: string; timestamp: string; level: string; message: string }>;
  };
  settings: {
    numbersText: string;
    message: string;
    groupName: string;
    delaySeconds: number;
    restEveryCount: number;
    restMinutes: number;
  };
  media: MediaAsset[];
  history: Array<{ id: string; type: 'message' | 'group'; target: string; status: string; createdAt: string }>;
}

export interface ExternalIntegrationKey {
  id: string;
  workspaceId: string;
  label: string;
  webhookUrl: string;
  apiKey: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
}

export interface ExternalIntegrationsResponse {
  workspaces: WorkspaceItem[];
  activeWorkspaceId: string;
  keys: ExternalIntegrationKey[];
  auditLogs: Array<{
    id: string;
    timestamp: string;
    label: string;
    workspaceId: string;
    endpoint: string;
    status: string;
    detail?: string;
  }>;
}

