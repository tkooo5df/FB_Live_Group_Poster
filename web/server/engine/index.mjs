import {
  getActiveWorkspaceId,
  loadState,
  normalizeCommentSettings,
  normalizeFriendSettings,
  normalizeIgCommentSettings,
  normalizeIgOutreachSettings,
  normalizeLinkedInSettings,
  normalizeMessagingSettings,
  normalizeSocialSettings,
  saveState
} from '../store.mjs';
import {
  computeNextScheduledAt,
  sanitizePromptForVeoSafety,
  detectStoryDomain,
  synthesizeCreativeVisualScene
} from './core/helpers.mjs';
import { core_browserSession_mjs_methods } from './core/browserSession.mjs';
import { core_scheduler_mjs_methods } from './core/scheduler.mjs';
import { facebook_groups_mjs_methods } from './facebook/groups.mjs';
import { facebook_friends_mjs_methods } from './facebook/friends.mjs';
import { facebook_comments_mjs_methods } from './facebook/comments.mjs';
import { facebook_messaging_mjs_methods } from './facebook/messaging.mjs';
import { facebook_marketplace_mjs_methods } from './facebook/marketplace.mjs';
import { facebook_publish_mjs_methods } from './facebook/publish.mjs';
import { instagram_publish_mjs_methods } from './instagram/publish.mjs';
import { instagram_outreach_mjs_methods } from './instagram/outreach.mjs';
import { tiktok_publish_mjs_methods } from './tiktok/publish.mjs';
import { linkedin_index_mjs_methods } from './linkedin/index.mjs';
import { flow_studio_mjs_methods } from './flow/studio.mjs';
import { omni_socialOrchestrator_mjs_methods } from './omni/socialOrchestrator.mjs';

class CampaignEngine {
  constructor() {
    this.clients = new Set();
    this.context = null;
    this.page = null;
    this.runId = 0;
    this.campaignRunId = 0;
    this.commentsRunId = 0;
    this.messagingRunId = 0;
    this.igCommentsRunId = 0;
    this.igOutreachRunId = 0;
    this.linkedinRunId = 0;
    this.friendsRunId = 0;
    this.marketplaceRunId = 0;

    this.commentsPage = null;
    this.messagingPage = null;
    this.igCommentsPage = null;
    this.igOutreachPage = null;
    this.linkedinPage = null;
    this.friendsPage = null;

    this.commentsPauseResolver = null;
    this.messagingPauseResolver = null;
    this.friendsPauseResolver = null;

    this.currentWorkspaceId = getActiveWorkspaceId();

    const initialStore = loadState();
    this.pausedFromStatus = 'running';
    this.nativeChildPid = null;

    this.runtime = {
      status: 'idle', // idle | importing | running | paused | waiting_manual | completed | stopped | error | syncing_members | refreshing_analytics | syncing_friends_count | adding_friends | friends_break
      campaignStatus: 'idle',
      commentsStatus: 'idle',
      messagingStatus: 'idle',
      igCommentsStatus: 'idle',
      igOutreachStatus: 'idle',
      linkedinStatus: 'idle',
      friendsStatus: 'idle',
      marketplaceStatus: 'idle',
      phase: 'idle',
      browserOpen: false,
      browserName: null,
      loggedIn: false,
      currentUrl: '',
      currentIndex: 0,
      totalSelected: 0,
      currentTargetLabel: '',
      countdownSeconds: 0,
      campaignCountdownSeconds: 0,
      commentsCountdownSeconds: 0,
      messagingCountdownSeconds: 0,
      igCommentsCountdownSeconds: 0,
      igOutreachCountdownSeconds: 0,
      linkedinCountdownSeconds: 0,
      friendsCountdownSeconds: 0,
      safetyAlert: '',
      lastAnalyticsAt: null,
      nextAnalyticsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      nextScheduledFriendsAt: computeNextScheduledAt(normalizeFriendSettings(initialStore.friends?.settings)),
      nextScheduledCommentsAt: computeNextScheduledAt(normalizeCommentSettings(initialStore.comments?.settings)),
      nextScheduledMessagingAt: computeNextScheduledAt(normalizeMessagingSettings(initialStore.messaging?.settings)),
      nextScheduledIgCommentsAt: computeNextScheduledAt(normalizeIgCommentSettings(initialStore.instagramComments?.settings)),
      nextScheduledIgOutreachAt: computeNextScheduledAt(normalizeIgOutreachSettings(initialStore.instagramOutreach?.settings)),
      nextScheduledLinkedInAt: computeNextScheduledAt(normalizeLinkedInSettings(initialStore.linkedin?.settings)),
      nextScheduledSocialAt: computeNextScheduledAt(normalizeSocialSettings(initialStore.social?.settings)),
      socialAuth: {
        tiktokLoggedIn: null,
        instagramLoggedIn: null,
        checkedAt: null
      },
      socialRun: {
        activePlatform: '',
        step: '',
        dryRun: false
      },
      friendsRun: {
        target: 0,
        sent: 0,
        skipped: 0,
        failed: 0,
        sentSinceBreak: 0,
        currentCandidate: ''
      },
      commentsRun: {
        target: 0,
        sent: 0,
        liked: 0,
        skipped: 0,
        failed: 0,
        sentSinceBreak: 0,
        currentTarget: ''
      },
      messagingRun: {
        target: 0,
        sent: 0,
        added: 0,
        skipped: 0,
        failed: 0,
        sentSinceBreak: 0,
        currentTarget: ''
      },
      igCommentsRun: {
        target: 0,
        sent: 0,
        liked: 0,
        skipped: 0,
        failed: 0,
        currentTarget: ''
      },
      igOutreachRun: {
        target: 0,
        sent: 0,
        followed: 0,
        skipped: 0,
        failed: 0,
        currentTarget: ''
      },
      linkedinRun: {
        target: 0,
        connected: 0,
        sent: 0,
        skipped: 0,
        failed: 0,
        currentTarget: ''
      },
      marketplaceRun: {
        active: false,
        totalWilayas: 0,
        completed: 0,
        failed: 0,
        inProgress: 0,
        currentWilayas: [],
        dryRun: false,
        step: '',
        startedAt: null
      },
      summary: {
        posted: 0,
        pendingApproval: 0,
        skipped: 0,
        remaining: 0
      },
      flowSettings: {
        mode: 'video',
        aspectRatio: '9:16',
        model: 'Omni 1.2 Flash',
        outputsCount: 'x2',
        durationSeconds: 8,
        resolution: '720p',
        creditCost: '48 credits',
        triggerLabel: 'Video · 720p · 8s · 9:16 x2',
        isProjectOpen: false,
        projectUrl: '',
        syncedAt: new Date().toISOString()
      },
      flowResults: [],
      storyMontage: null,
      logs: []
    };

    this.manualResolver = null;
    this.pauseResolver = null;
    this.previewInFlight = null;
    this.lastPreviewBuffer = null;
    this.lastPreviewAt = 0;
    this.marketplaceCancelRequested = false;

    this.analyticsTimer = setInterval(() => {
      this.refreshAnalytics({ manual: false }).catch(() => { });
    }, 60 * 60 * 1000);
    if (typeof this.analyticsTimer.unref === 'function') {
      this.analyticsTimer.unref();
    }

    this.friendsScheduleTimer = setInterval(() => {
      this.checkDailySchedules().catch(() => { });
    }, 10000);
    if (typeof this.friendsScheduleTimer.unref === 'function') {
      this.friendsScheduleTimer.unref();
    }
  }
}

Object.assign(
  CampaignEngine.prototype,
  core_browserSession_mjs_methods,
  core_scheduler_mjs_methods,
  facebook_groups_mjs_methods,
  facebook_friends_mjs_methods,
  facebook_comments_mjs_methods,
  facebook_messaging_mjs_methods,
  facebook_marketplace_mjs_methods,
  facebook_publish_mjs_methods,
  instagram_publish_mjs_methods,
  instagram_outreach_mjs_methods,
  tiktok_publish_mjs_methods,
  linkedin_index_mjs_methods,
  flow_studio_mjs_methods,
  omni_socialOrchestrator_mjs_methods
);

export const engine = new CampaignEngine();
export {
  CampaignEngine,
  sanitizePromptForVeoSafety,
  detectStoryDomain,
  synthesizeCreativeVisualScene
};
