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

export const facebook_friends_mjs_methods = {
  async readFriendsCountOnPage(page, token, taskType = 'friends') {
    await page.goto('https://www.facebook.com/me/friends', {
      waitUntil: 'domcontentloaded',
      timeout: 25000
    });
    for (let attempt = 0; attempt < 10; attempt++) {
      if (this.isTaskCancelled(taskType, token)) return null;
      const loginCheck = await page.evaluate(checkLoginStateInPage).catch(() => ({ needsLogin: false }));
      if (loginCheck.needsLogin) {
        throw new Error('Facebook login required inside the browser window first.');
      }
      const res = await page.evaluate(extractCurrentFriendsCountInPage).catch(() => ({ rawLine: '' }));
      const count = parseMemberCount(res.rawLine);
      if (count !== null) {
        return { count, rawLine: res.rawLine };
      }
      if (!(await this.sleepWithCheck(650, token, taskType))) return null;
    }
    return { count: null, rawLine: '' };
  },

  async syncFriendsCount() {
    if (this.isBusyOperation()) {
      throw new Error('Another operation is already active.');
    }

    const token = ++this.runId;
    this.runtime.status = 'syncing_friends_count';
    this.runtime.phase = 'friends_count';
    this.runtime.countdownSeconds = 0;
    this.runtime.currentTargetLabel = 'Reading current friends count…';
    this.log('info', 'Syncing current Facebook friends count…');

    try {
      const page = await this.ensureBrowser();
      const result = await this.readFriendsCountOnPage(page, token);
      if (this.runId !== token) return;

      if (result && typeof result.count === 'number') {
        const state = loadState();
        recordFriendsCountSnapshot(state.friends, result.count);
        saveState(state);
        this.runtime.status = 'completed';
        this.runtime.phase = 'idle';
        this.log('success', `Current friends count synced: ${result.count.toLocaleString()} (${result.rawLine}).`);
      } else {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('warn', 'Could not detect total friends count on profile page. You can verify login or enter it manually.');
      }
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Friend count sync failed: ${err.message}`);
      }
    }
  },

  buildFriendsSourceUrl(settings) {
    if (settings.sourceMode === 'group_members' && settings.sourceGroupUrl) {
      const cleaned = settings.sourceGroupUrl
        .trim()
        .replace(/^https?:\/\/(?:m|mbasic)\.facebook\.com/i, 'https://www.facebook.com')
        .split('?')[0]
        .split('#')[0]
        .replace(/\/+$/, '');
      if (/\/members$/i.test(cleaned)) return cleaned;
      return `${cleaned}/members`;
    }
    if (settings.sourceMode === 'search' && settings.searchQuery) {
      return `https://www.facebook.com/search/people/?q=${encodeURIComponent(settings.searchQuery)}`;
    }
    return 'https://www.facebook.com/friends/suggestions';
  },

  async startAddFriends({ triggeredBy = 'manual' } = {}) {
    if (this.isFriendsActive()) {
      throw new Error('Add Friends automation is already active.');
    }

    const state = loadState();
    const settings = normalizeFriendSettings(state.friends?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.friends?.dailyStats || []).find((d) => d.date === todayKey)?.requestsSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);

    if (remainingDaily <= 0) {
      throw new Error(`Daily limit (${settings.dailyLimit} requests) already reached for today.`);
    }

    if (settings.sourceMode === 'group_members' && !settings.sourceGroupUrl) {
      throw new Error('Select a group or paste a Facebook group URL before starting.');
    }
    if (settings.sourceMode === 'search' && !settings.searchQuery) {
      throw new Error('Enter a search query for People Search before starting.');
    }

    const effectiveTarget = Math.min(settings.targetCountPerRun, remainingDaily);
    const token = ++this.friendsRunId;

    this.runtime.friendsStatus = 'adding_friends';
    this.runtime.friendsCountdownSeconds = 0;
    if (!this.isCampaignActive()) {
      this.runtime.status = 'adding_friends';
    }
    this.runtime.phase = 'friends_count';
    this.runtime.countdownSeconds = 0;
    this.runtime.safetyAlert = '';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = effectiveTarget;
    this.runtime.currentTargetLabel = 'Syncing friend count baseline…';
    this.runtime.friendsRun = {
      target: effectiveTarget,
      sent: 0,
      skipped: 0,
      failed: 0,
      sentSinceBreak: 0,
      currentCandidate: ''
    };
    this.log(
      'info',
      `Starting Add Friends automation (${triggeredBy === 'schedule' ? 'daily schedule' : 'manual'}) — target ${effectiveTarget} request(s), rest break ${settings.breakAfterCount > 0 ? `every ${settings.breakAfterCount} for ${settings.breakDurationSeconds}s` : 'off'}.`
    );

    let friendsPage = null;
    try {
      friendsPage = await this.createDedicatedTab('Add Friends');
      this.friendsPage = friendsPage;
      const page = friendsPage;

      // Step 1: capture starting friends count so daily net gain & acceptance % stay accurate
      try {
        const beforeCount = await this.readFriendsCountOnPage(page, token, 'friends');
        if (this.friendsRunId !== token) return;
        if (beforeCount && typeof beforeCount.count === 'number') {
          const cur = loadState();
          recordFriendsCountSnapshot(cur.friends, beforeCount.count);
          saveState(cur);
          this.log('info', `Pre-run friends count: ${beforeCount.count.toLocaleString()}.`);
        }
      } catch (err) {
        if (/login/i.test(err.message)) throw err;
        this.log('warn', `Skipped pre-run friends count check (${err.message}).`);
      }

      if (this.friendsRunId !== token) return;

      // Step 2: navigate to candidate source
      const sourceUrl = this.buildFriendsSourceUrl(settings);
      this.runtime.phase = 'friends_navigate';
      this.runtime.currentTargetLabel = sourceUrl;
      this.log('info', `Opening friend source: ${sourceUrl}`);
      await page.goto(sourceUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (!(await this.sleepWithCheck(2800, token, 'friends'))) return;

      const loginCheck = await page.evaluate(checkLoginStateInPage);
      if (loginCheck.needsLogin) {
        this.runtime.friendsStatus = 'error';
        this.runtime.phase = 'idle';
        this.log('error', 'Facebook login required inside the browser window.');
        return;
      }

      const includeKeywords = settings.includeKeywords
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const excludeKeywords = settings.excludeKeywords
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const excludeSet = new Set();
      if (settings.skipSentBefore) {
        const latest = loadState();
        for (const h of latest.friends?.sentHistory || []) {
          if (h.profileUrl) excludeSet.add(h.profileUrl.toLowerCase());
        }
      }

      let scrollCount = 0;
      let emptyScrollStreak = 0;
      let consecutiveUnverified = 0;

      const initialGuard = await this.checkActivePageSafetyWarning(page);
      if (initialGuard.blocked) {
        this.triggerFriendsSafetyAutoStop(initialGuard.text);
        return;
      }

      while (this.friendsRunId === token && this.runtime.friendsRun.sent < effectiveTarget) {
        await this.waitIfPaused(token, 'friends');
        if (this.friendsRunId !== token) return;

        const guard = await this.checkActivePageSafetyWarning(page);
        if (guard.blocked) {
          this.triggerFriendsSafetyAutoStop(guard.text);
          return;
        }

        this.runtime.phase = 'friends_send';
        const scan = await page
          .evaluate(collectFriendCandidateInPage, {
            excludeUrls: Array.from(excludeSet),
            includeKeywords,
            excludeKeywords,
            minMutual: settings.minMutualFriends,
            skipNoPhoto: settings.skipNoPhoto
          })
          .catch(() => ({ found: false, skippedCount: 0 }));

        if (scan.skippedCount > 0) {
          this.runtime.friendsRun.skipped += scan.skippedCount;
          const st = loadState();
          for (let k = 0; k < scan.skippedCount; k++) {
            recordFriendRequestEvent(st.friends, { status: 'skipped', source: settings.sourceMode });
          }
          saveState(st);
        }

        if (scan.found && scan.candidate) {
          emptyScrollStreak = 0;
          const c = scan.candidate;
          this.runtime.friendsRun.currentCandidate = c.name;
          this.runtime.currentTargetLabel = `${c.name}${typeof c.mutualCount === 'number' ? ` (${c.mutualCount} mutual)` : ''}`;
          this.emit();

          await page.mouse.move(c.x, c.y, { steps: 6 }).catch(() => { });
          await page.mouse.click(c.x, c.y);

          let postGuard = { blocked: false, confirmPopup: false, text: '' };
          let verified = { confirmed: false, changedText: '' };

          for (let p = 0; p < 7; p++) {
            if (!(await this.sleepWithCheck(400, token, 'friends'))) return;
            postGuard = await this.checkActivePageSafetyWarning(page);
            if (postGuard.blocked) {
              this.triggerFriendsSafetyAutoStop(postGuard.text);
              return;
            }
            if (postGuard.confirmPopup) {
              break;
            }
            verified = await page.evaluate(verifyLastFriendClickInPage, false).catch(() => ({
              confirmed: false,
              changedText: ''
            }));
            if (verified.confirmed) {
              break;
            }
          }

          if (postGuard.confirmPopup) {
            await page.evaluate(verifyLastFriendClickInPage, true).catch(() => { });
            await page.keyboard.press('Escape').catch(() => { });
            excludeSet.add(c.dedupeKey);
            this.runtime.friendsRun.skipped += 1;
            const st = loadState();
            recordFriendRequestEvent(st.friends, { status: 'skipped', source: settings.sourceMode });
            saveState(st);
            this.log('warn', `Skipped "${c.name}" because Facebook asked for personal confirmation.`);
            if (!(await this.sleepWithCheck(1200, token, 'friends'))) return;
            continue;
          }

          excludeSet.add(c.dedupeKey);

          if (!verified.confirmed) {
            await page.evaluate(verifyLastFriendClickInPage, true).catch(() => { });
            consecutiveUnverified += 1;
            this.runtime.friendsRun.failed += 1;
            const st = loadState();
            recordFriendRequestEvent(st.friends, { status: 'failed', source: settings.sourceMode });
            saveState(st);
            this.log(
              'warn',
              `Request to "${c.name}" did not confirm sending (${consecutiveUnverified}/2 unverified).`
            );
            if (consecutiveUnverified >= 2) {
              this.triggerFriendsSafetyAutoStop(
                '2 consecutive friend request clicks did not confirm — stopped automatically to protect your account.'
              );
              return;
            }
            if (!(await this.sleepWithCheck(1500, token, 'friends'))) return;
            continue;
          }

          consecutiveUnverified = 0;
          const st = loadState();
          recordFriendRequestEvent(st.friends, {
            status: 'sent',
            name: c.name,
            profileUrl: c.profileUrl,
            mutualCount: c.mutualCount,
            source: settings.sourceMode
          });
          saveState(st);

          this.runtime.friendsRun.sent += 1;
          this.runtime.friendsRun.sentSinceBreak += 1;
          this.runtime.currentIndex = Math.max(0, this.runtime.friendsRun.sent - 1);
          this.log(
            'success',
            `Sent friend request #${this.runtime.friendsRun.sent}/${effectiveTarget}: ${c.name}${typeof c.mutualCount === 'number' ? ` (${c.mutualCount} mutual)` : ''}.`
          );

          if (this.runtime.friendsRun.sent >= effectiveTarget) {
            break;
          }

          // Rest break check (فترة الاستراحة)
          if (settings.breakAfterCount > 0 && this.runtime.friendsRun.sentSinceBreak >= settings.breakAfterCount) {
            this.runtime.friendsRun.sentSinceBreak = 0;
            this.runtime.friendsStatus = 'friends_break';
            this.runtime.phase = 'friends_break';
            this.runtime.currentTargetLabel = `Rest break (${settings.breakDurationSeconds}s)`;
            this.log('info', `Taking rest break for ${settings.breakDurationSeconds}s after ${settings.breakAfterCount} requests…`);
            if (!(await this.countdown(settings.breakDurationSeconds, token, { checkSafety: true, taskType: 'friends', page }))) return;
            if (this.friendsRunId !== token) return;
            this.runtime.friendsStatus = 'adding_friends';
          } else {
            const minD = settings.delayMinSeconds;
            const maxD = settings.delayMaxSeconds;
            const waitSec = minD + Math.floor(Math.random() * (maxD - minD + 1));
            this.runtime.phase = 'friends_wait';
            this.runtime.currentTargetLabel = `Waiting ${waitSec}s before next request`;
            if (!(await this.countdown(waitSec, token, { checkSafety: true, taskType: 'friends', page }))) return;
          }
        } else {
          // Scroll down to load more people
          if (scrollCount >= settings.maxScrolls || emptyScrollStreak >= 5) {
            this.log('info', 'No more matching people found on page; finishing run.');
            break;
          }
          scrollCount++;
          emptyScrollStreak++;
          this.runtime.phase = 'friends_navigate';
          this.runtime.currentTargetLabel = `Scrolling for more candidates (${scrollCount}/${settings.maxScrolls})…`;
          this.emit();
          await page.evaluate(scrollGroupsPageDownInPage).catch(() => { });
          await page.mouse.wheel(0, 900).catch(() => { });
          if (!(await this.sleepWithCheck(2000, token, 'friends'))) return;
        }
      }

      if (this.friendsRunId !== token) return;

      // Step 3: post-run friends count sync so growth & acceptance % are fresh
      try {
        this.runtime.phase = 'friends_count';
        this.runtime.currentTargetLabel = 'Updating post-run friends count…';
        const afterCount = await this.readFriendsCountOnPage(page, token, 'friends');
        if (this.friendsRunId !== token) return;
        if (afterCount && typeof afterCount.count === 'number') {
          const cur = loadState();
          recordFriendsCountSnapshot(cur.friends, afterCount.count);
          saveState(cur);
          this.log('info', `Post-run friends count updated: ${afterCount.count.toLocaleString()}.`);
        }
      } catch {
        // non-fatal post-sync error
      }

      this.runtime.friendsStatus = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.friendsCountdownSeconds = 0;
      this.runtime.countdownSeconds = 0;
      this.log(
        'success',
        `Add Friends run completed: ${this.runtime.friendsRun.sent} request(s) sent, ${this.runtime.friendsRun.skipped} skipped.`
      );
    } catch (err) {
      if (this.friendsRunId === token) {
        this.runtime.friendsStatus = 'error';
        this.runtime.phase = 'idle';
        this.runtime.friendsCountdownSeconds = 0;
        this.runtime.countdownSeconds = 0;
        this.log('error', `Add Friends automation failed: ${err.message}`);
      }
    } finally {
      if (friendsPage && !friendsPage.isClosed()) {
        await friendsPage.close().catch(() => { });
      }
      this.friendsPage = null;
      if (this.runtime.friendsStatus === 'adding_friends' || this.runtime.friendsStatus === 'friends_break') {
        this.runtime.friendsStatus = 'idle';
      }
      this.runtime.friendsCountdownSeconds = 0;
      if (this.runtime.status === 'adding_friends' || this.runtime.status === 'friends_break') {
        this.runtime.status = this.isCampaignActive() ? (this.runtime.campaignStatus || 'running') : 'idle';
      }
      this.emit();
    }
  }
};
