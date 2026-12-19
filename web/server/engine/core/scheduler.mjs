import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import {
  DATA_DIR,
  UPLOADS_DIR,
  addScheduledPost,
  buildCommentText,
  buildFirstCommentText,
  buildIgDmText,
  buildLinkedInText,
  buildPostText,
  buildSocialCaption,
  buildOutreachMessageText,
  cancelScheduledPost,
  compactGroupLabel,
  defaultSocialState,
  enforceDelay,
  getActiveWorkspaceId,
  getAllPendingScheduledPosts,
  getScheduledPosts,
  getWorkspaceProfileDir,
  getWorkspaceUploadsDir,
  loadState,
  loadWorkspacesIndex,
  localDateKey,
  mergeTargets,
  normalizeCommentSettings,
  normalizeFriendSettings,
  normalizeIgCommentSettings,
  normalizeIgOutreachSettings,
  normalizeLinkedInSettings,
  normalizeMessagingSettings,
  normalizeSocialSettings,
  parseCommentSourceUrls,
  parseMemberCount,
  parseSpintax,
  recordCommentEvent,
  recordFriendRequestEvent,
  recordFriendsCountSnapshot,
  recordIgCommentEvent,
  recordIgOutreachEvent,
  recordLinkedInEvent,
  recordMessagingEvent,
  recordSocialPublishEvent,
  removeScheduledPost,
  saveState,
  setActiveWorkspaceId,
  updateScheduledPost,
  ALGERIAN_WILAYAS,
  DEFAULT_MARKETPLACE_SETTINGS,
  DEFAULT_MARKETPLACE_LISTING,
  defaultMarketplaceState,
  normalizeMarketplaceSettings,
  normalizeMarketplaceState
} from '../../store.mjs';
import {
  checkFriendRateLimitDialogInPage,
  checkInstagramLoginInPage,
  checkLoginStateInPage,
  checkTikTokLoginInPage,
  closePostModalIfOpenInPage,
  collectDiscoverableGroupsInPage,
  collectFriendCandidateInPage,
  collectGroupLinksInPage,
  detectPostOutcomeInPage,
  detectSocialLoginStateInPage,
  dumpInteractiveDomInPage,
  extractCurrentFriendsCountInPage,
  extractGroupMemberCountInPage,
  extractPostMetricsInPage,
  fillComposerInPage,
  findCommentSubmitButtonInPage,
  findCommentTextboxInTargetPostInPage,
  findCommentablePostInPage,
  findComposerTextboxInPage,
  findComposerTriggerInPage,
  findMediaTriggerInPage,
  findNewestPostHoverTargetInPage,
  findPostButtonInPage,
  findResolvedPostPermalinkInPage,
  handleGroupJoinModalInPage,
  inspectSocialDomInPage,
  navigateToSearchGroupsTabInPage,
  readPendingApprovalStateInPage,
  scrollGroupsPageDownInPage,
  searchKeywordInFacebookInPage,
  tagGroupJoinButtonInPage,
  verifyCommentSubmittedInPage,
  verifyLastFriendClickInPage
} from '../../domScripts.mjs';
import {
  generateScenePlan,
  buildDirectorPrompt,
  buildFinalScenes,
  extractJson,
  validate,
  snapDuration,
  FLOW_INSTRUCTION,
  VALID_DURATIONS
} from '../../director.mjs';

import {
  SERVER_DIR,
  isScheduleDurationExpired,
  computeNextScheduledAt,
  resolveMediaPaths,
  findBrowserExecutable,
  sanitizePromptForVeoSafety,
  detectStoryDomain,
  synthesizeCreativeVisualScene
} from '../core/helpers.mjs';

export const core_scheduler_mjs_methods = {
  isWithinDailyScheduleWindow(settings, now = new Date()) {
    if (!settings?.scheduleEnabled) return false;
    const todayKey = localDateKey(now);
    if (settings.lastScheduledRunDate === todayKey) return false;
    const [hhStr, mmStr] = String(settings.scheduleTime || '09:00').split(':');
    const targetMinutes = (Number.parseInt(hhStr, 10) || 0) * 60 + (Number.parseInt(mmStr, 10) || 0);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const diff = nowMinutes - targetMinutes;
    return diff >= 0 && diff <= 20;
  },

  async checkDailySchedules() {
    const now = new Date();
    const nowMs = now.getTime();
    const todayKey = localDateKey(now);

    // 1. Process Smart Agenda Queue (المنشورات المجدولة في الأجندة وقائمة الانتظار)
    if (!this.isBusyOperation()) {
      try {
        const pendingJobs = getAllPendingScheduledPosts();
        const dueJob = pendingJobs.find((j) => {
          const t = new Date(j.scheduledAt).getTime();
          return t <= nowMs + 15000 && nowMs - t < 3 * 3600 * 1000;
        });

        if (dueJob) {
          const wsId = dueJob.workspaceId || getActiveWorkspaceId();
          const wsState = loadState(wsId);
          const ss = normalizeSocialSettings(wsState.social?.settings);

          if (ss.scheduleEnabled !== false) {
            this.log(
              'info',
              `⏰ Smart Scheduler: Executing scheduled post for "${wsId}" [${dueJob.destinations.join(' + ')}] scheduled for ${dueJob.scheduledAt}…`
            );

            if (this.currentWorkspaceId !== wsId) {
              await this.switchWorkspace(wsId).catch(() => { });
            }

            updateScheduledPost(wsId, dueJob.id, { status: 'publishing' });
            this.emit();

            const currentState = loadState(wsId);
            if (dueJob.caption) {
              currentState.social.settings.omniCaption = dueJob.caption;
              currentState.social.settings.useRawCaptionOnly = true;
            }
            if (Array.isArray(dueJob.mediaNames) && dueJob.mediaNames.length > 0) {
              const existingFilenames = new Set((currentState.social.media || []).map((m) => m.filename));
              for (const fn of dueJob.mediaNames) {
                if (!existingFilenames.has(fn)) {
                  currentState.social.media.unshift({
                    id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    originalName: fn,
                    filename: fn,
                    mimeType: 'video/mp4',
                    size: 0,
                    url: `/uploads/${fn}`,
                    platform: 'shared'
                  });
                }
              }
            }
            saveState(currentState, wsId);

            try {
              const res = await this.startSocialPublish({
                dryRun: false,
                triggeredBy: 'smart_scheduler',
                destinations: dueJob.destinations
              });

              updateScheduledPost(wsId, dueJob.id, {
                status: 'completed',
                executedAt: new Date().toISOString(),
                postUrl: res?.postUrl || '',
                note: res?.note || 'Published successfully by Smart Scheduler'
              });
              this.emit();

              if (this.telegramBot) {
                await this.telegramBot.notifyScheduledPublishSuccess(dueJob, wsId).catch(() => { });
              }
              return;
            } catch (pubErr) {
              this.log('error', `Smart Scheduler publish failed: ${pubErr.message}`);
              updateScheduledPost(wsId, dueJob.id, {
                status: 'failed',
                error: pubErr.message,
                executedAt: new Date().toISOString()
              });
              this.emit();

              if (this.telegramBot) {
                await this.telegramBot.notifyScheduledPublishFailure(dueJob, pubErr.message, wsId).catch(() => { });
              }
              return;
            }
          }
        }
      } catch (schedErr) {
        this.log('warn', `Schedule queue check notice: ${schedErr.message}`);
      }
    }

    const state = loadState();

    const friendSettings = normalizeFriendSettings(state.friends?.settings);
    this.runtime.nextScheduledFriendsAt = computeNextScheduledAt(friendSettings, now);
    if (this.isWithinDailyScheduleWindow(friendSettings, now) && !this.isFriendsActive()) {
      state.friends.settings = { ...friendSettings, lastScheduledRunDate: todayKey };
      saveState(state);
      this.log('info', `Daily Friend Automation schedule triggered (${friendSettings.scheduleTime}).`);
      await this.startAddFriends({ triggeredBy: 'schedule' }).catch(() => { });
      return;
    }

    const commentSettings = normalizeCommentSettings(state.comments?.settings);
    if (commentSettings.scheduleEnabled && isScheduleDurationExpired(commentSettings, now)) {
      state.comments.settings = { ...commentSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledCommentsAt = null;
      this.log(
        'info',
        `Auto-Comments schedule completed its ${commentSettings.scheduleDurationDays}-day duration and is now paused.`
      );
    } else {
      this.runtime.nextScheduledCommentsAt = computeNextScheduledAt(commentSettings, now);
      let shouldRunComments = false;
      if (commentSettings.scheduleEnabled && !this.isCommentsActive()) {
        const mode = commentSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(commentSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = commentSettings.lastScheduledRunAt ? new Date(commentSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunComments = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = commentSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(commentSettings, now)) {
            shouldRunComments = true;
          }
        } else {
          shouldRunComments = this.isWithinDailyScheduleWindow(commentSettings, now);
        }
      }
      if (shouldRunComments) {
        const isOnce = commentSettings.scheduleMode === 'once';
        state.comments.settings = {
          ...commentSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(isOnce ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        this.log(
          'info',
          `Auto-Comments schedule triggered (${commentSettings.scheduleMode || 'daily'} · ${commentSettings.scheduleTime}).`
        );
        await this.startAutoComments({ triggeredBy: 'schedule' }).catch(() => { });
        return;
      }
    }

    const messagingSettings = normalizeMessagingSettings(state.messaging?.settings);
    if (messagingSettings.scheduleEnabled && isScheduleDurationExpired(messagingSettings, now)) {
      state.messaging.settings = { ...messagingSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledMessagingAt = null;
      this.log(
        'info',
        `Auto-Messaging schedule completed its ${messagingSettings.scheduleDurationDays}-day duration and is now paused.`
      );
    } else {
      this.runtime.nextScheduledMessagingAt = computeNextScheduledAt(messagingSettings, now);
      let shouldRunMessaging = false;
      if (messagingSettings.scheduleEnabled && !this.isMessagingActive()) {
        const mode = messagingSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(messagingSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = messagingSettings.lastScheduledRunAt ? new Date(messagingSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunMessaging = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = messagingSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(messagingSettings, now)) {
            shouldRunMessaging = true;
          }
        } else {
          shouldRunMessaging = this.isWithinDailyScheduleWindow(messagingSettings, now);
        }
      }
      if (shouldRunMessaging) {
        const isOnce = messagingSettings.scheduleMode === 'once';
        state.messaging.settings = {
          ...messagingSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(isOnce ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        this.log(
          'info',
          `Auto-Messaging schedule triggered (${messagingSettings.scheduleMode || 'daily'} · ${messagingSettings.scheduleTime}).`
        );
        await this.startAutoMessaging({ triggeredBy: 'schedule' }).catch(() => { });
        return;
      }
    }

    const igCommentSettings = normalizeIgCommentSettings(state.instagramComments?.settings);
    if (igCommentSettings.scheduleEnabled && isScheduleDurationExpired(igCommentSettings, now)) {
      state.instagramComments.settings = { ...igCommentSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledIgCommentsAt = null;
    } else {
      this.runtime.nextScheduledIgCommentsAt = computeNextScheduledAt(igCommentSettings, now);
      let shouldRunIgC = false;
      if (igCommentSettings.scheduleEnabled && !this.isIgCommentsActive()) {
        const mode = igCommentSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(igCommentSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = igCommentSettings.lastScheduledRunAt ? new Date(igCommentSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunIgC = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = igCommentSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(igCommentSettings, now)) shouldRunIgC = true;
        } else {
          shouldRunIgC = this.isWithinDailyScheduleWindow(igCommentSettings, now);
        }
      }
      if (shouldRunIgC) {
        state.instagramComments.settings = {
          ...igCommentSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(igCommentSettings.scheduleMode === 'once' ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        await this.startIgComments({ triggeredBy: 'schedule' }).catch(() => {});
        return;
      }
    }

    const igOutreachSettings = normalizeIgOutreachSettings(state.instagramOutreach?.settings);
    if (igOutreachSettings.scheduleEnabled && isScheduleDurationExpired(igOutreachSettings, now)) {
      state.instagramOutreach.settings = { ...igOutreachSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledIgOutreachAt = null;
    } else {
      this.runtime.nextScheduledIgOutreachAt = computeNextScheduledAt(igOutreachSettings, now);
      let shouldRunIgO = false;
      if (igOutreachSettings.scheduleEnabled && !this.isIgOutreachActive()) {
        const mode = igOutreachSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(igOutreachSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = igOutreachSettings.lastScheduledRunAt ? new Date(igOutreachSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunIgO = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = igOutreachSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(igOutreachSettings, now)) shouldRunIgO = true;
        } else {
          shouldRunIgO = this.isWithinDailyScheduleWindow(igOutreachSettings, now);
        }
      }
      if (shouldRunIgO) {
        state.instagramOutreach.settings = {
          ...igOutreachSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(igOutreachSettings.scheduleMode === 'once' ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        await this.startIgOutreach({ triggeredBy: 'schedule' }).catch(() => {});
        return;
      }
    }

    const liSettings = normalizeLinkedInSettings(state.linkedin?.settings);
    if (liSettings.scheduleEnabled && isScheduleDurationExpired(liSettings, now)) {
      state.linkedin.settings = { ...liSettings, scheduleEnabled: false };
      saveState(state);
      this.runtime.nextScheduledLinkedInAt = null;
    } else {
      this.runtime.nextScheduledLinkedInAt = computeNextScheduledAt(liSettings, now);
      let shouldRunLi = false;
      if (liSettings.scheduleEnabled && !this.isLinkedInActive()) {
        const mode = liSettings.scheduleMode || 'daily';
        if (mode === 'interval') {
          const intervalMs = Math.max(1, Number(liSettings.scheduleIntervalHours) || 6) * 3600 * 1000;
          const lastAt = liSettings.lastScheduledRunAt ? new Date(liSettings.lastScheduledRunAt).getTime() : 0;
          shouldRunLi = !lastAt || Number.isNaN(lastAt) || nowMs - lastAt >= intervalMs;
        } else if (mode === 'once') {
          const targetDate = liSettings.scheduleDate || todayKey;
          if (targetDate === todayKey && this.isWithinDailyScheduleWindow(liSettings, now)) shouldRunLi = true;
        } else {
          shouldRunLi = this.isWithinDailyScheduleWindow(liSettings, now);
        }
      }
      if (shouldRunLi) {
        state.linkedin.settings = {
          ...liSettings,
          lastScheduledRunDate: todayKey,
          lastScheduledRunAt: now.toISOString(),
          ...(liSettings.scheduleMode === 'once' ? { scheduleEnabled: false } : {})
        };
        saveState(state);
        await this.startLinkedInOutreach({ triggeredBy: 'schedule' }).catch(() => {});
        return;
      }
    }

    if (!this.isBusyOperation()) {
      const socialSettings = normalizeSocialSettings(state.social?.settings);
      const ttSchedule = {
        scheduleEnabled: socialSettings.tiktokScheduleEnabled,
        scheduleTime: socialSettings.tiktokScheduleTime,
        lastScheduledRunDate: socialSettings.tiktokLastScheduledRunDate
      };
      if (this.isWithinDailyScheduleWindow(ttSchedule, now)) {
        state.social.settings = { ...socialSettings, tiktokLastScheduledRunDate: todayKey };
        saveState(state);
        this.log('info', `Daily TikTok publish schedule triggered (${socialSettings.tiktokScheduleTime}).`);
        await this.startSocialPublish({ dryRun: false, triggeredBy: 'schedule', platform: 'tiktok' });
        return;
      }

      const igSchedule = {
        scheduleEnabled: socialSettings.instagramScheduleEnabled,
        scheduleTime: socialSettings.instagramScheduleTime,
        lastScheduledRunDate: socialSettings.instagramLastScheduledRunDate
      };
      if (this.isWithinDailyScheduleWindow(igSchedule, now)) {
        state.social.settings = { ...socialSettings, instagramLastScheduledRunDate: todayKey };
        saveState(state);
        this.log('info', `Daily Instagram publish schedule triggered (${socialSettings.instagramScheduleTime}).`);
        await this.startSocialPublish({ dryRun: false, triggeredBy: 'schedule', platform: 'instagram' });
        return;
      }

      if (this.isWithinDailyScheduleWindow(socialSettings, now)) {
        state.social.settings = { ...socialSettings, lastScheduledRunDate: todayKey };
        saveState(state);
        this.log('info', `Daily Social publish schedule triggered (${socialSettings.scheduleTime}).`);
        await this.startSocialPublish({ dryRun: false, triggeredBy: 'schedule' });
      }
    }
  },

  async publishScheduledPostNow(id, workspaceId = null) {
    const wsId = workspaceId || this.currentWorkspaceId || getActiveWorkspaceId();
    const posts = getScheduledPosts(wsId);
    const job = posts.find((p) => p.id === id);
    if (!job) throw new Error(`Scheduled post "${id}" not found.`);

    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is currently running.');
    }

    if (this.currentWorkspaceId !== wsId) {
      await this.switchWorkspace(wsId);
    }

    updateScheduledPost(wsId, id, { status: 'publishing' });
    this.emit();

    const currentState = loadState(wsId);
    if (job.caption) {
      currentState.social.settings.omniCaption = job.caption;
      currentState.social.settings.useRawCaptionOnly = true;
    }
    if (Array.isArray(job.mediaNames) && job.mediaNames.length > 0) {
      const existingFilenames = new Set((currentState.social.media || []).map((m) => m.filename));
      for (const fn of job.mediaNames) {
        if (!existingFilenames.has(fn)) {
          currentState.social.media.unshift({
            id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            originalName: fn,
            filename: fn,
            mimeType: 'video/mp4',
            size: 0,
            url: `/uploads/${fn}`,
            platform: 'shared'
          });
        }
      }
    }
    saveState(currentState, wsId);

    try {
      const res = await this.startSocialPublish({
        dryRun: false,
        triggeredBy: 'manual_schedule_now',
        destinations: job.destinations
      });
      updateScheduledPost(wsId, id, {
        status: 'completed',
        executedAt: new Date().toISOString(),
        postUrl: res?.postUrl || '',
        note: res?.note || 'Published manually now'
      });
      this.emit();
      return res;
    } catch (err) {
      updateScheduledPost(wsId, id, {
        status: 'failed',
        error: err.message,
        executedAt: new Date().toISOString()
      });
      this.emit();
      throw err;
    }
  }
};
