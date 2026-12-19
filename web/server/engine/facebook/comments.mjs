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

export const facebook_comments_mjs_methods = {
  buildCommentTargets(state, settings) {
    const customList = parseCommentSourceUrls(settings.customUrls).map((url) => ({
      url,
      label: url.replace(/^https?:\/\/(www\.)?facebook\.com\/?/i, '') || url
    }));

    if (settings.sourceMode === 'feed') {
      return [
        {
          url: 'https://www.facebook.com/',
          label: 'Free Feed Scroll'
        },
        ...customList
      ];
    }

    if (settings.sourceMode === 'groups') {
      const selectedGroups = settings.useSelectedGroups
        ? (state.targets || [])
          .filter((t) => t.selected && t.type === 'url')
          .map((t) => ({
            url: t.value.replace(/^https?:\/\/(?:m|mbasic)\.facebook\.com/i, 'https://www.facebook.com'),
            label: compactGroupLabel(t)
          }))
        : [];
      const seen = new Set(selectedGroups.map((g) => g.url.toLowerCase()));
      const merged = [...selectedGroups];
      for (const c of customList) {
        if (!seen.has(c.url.toLowerCase())) {
          seen.add(c.url.toLowerCase());
          merged.push(c);
        }
      }
      return merged;
    }

    if (settings.sourceMode === 'friends') {
      if (settings.friendsFeedMode) {
        return [
          {
            url: 'https://www.facebook.com/?filter=friends&sk=h_chr',
            label: 'Friends Feed'
          },
          ...customList
        ];
      }
      return customList;
    }

    return customList;
  },

  async startAutoComments({ triggeredBy = 'manual' } = {}) {
    if (this.isCommentsActive()) {
      throw new Error('Auto Comments is already running.');
    }

    const state = loadState();
    const settings = normalizeCommentSettings(state.comments?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.comments?.dailyStats || []).find((d) => d.date === todayKey)?.commentsSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);

    if (remainingDaily <= 0) {
      throw new Error(`Daily comment limit (${settings.dailyLimit}) already reached for today.`);
    }

    const targetUrls = this.buildCommentTargets(state, settings);
    if (targetUrls.length === 0) {
      throw new Error('Add target URLs or select at least one group before starting Auto Comments.');
    }
    if (!Array.isArray(settings.templates) || settings.templates.length === 0) {
      throw new Error('Add at least one comment template before starting.');
    }

    const effectiveTarget = Math.min(settings.targetCountPerRun, remainingDaily);
    const directPostMode = settings.sourceMode === 'post_urls';
    const token = ++this.commentsRunId;

    this.runtime.commentsStatus = 'commenting';
    this.runtime.commentsCountdownSeconds = 0;
    if (!this.isCampaignActive()) {
      this.runtime.status = 'commenting';
    }
    this.runtime.phase = 'comments_navigate';
    this.runtime.countdownSeconds = 0;
    this.runtime.safetyAlert = '';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = effectiveTarget;
    this.runtime.currentTargetLabel = targetUrls[0].label;
    this.runtime.commentsRun = {
      target: effectiveTarget,
      sent: 0,
      liked: 0,
      skipped: 0,
      failed: 0,
      sentSinceBreak: 0,
      currentTarget: targetUrls[0].label
    };

    this.log(
      'info',
      `Starting Auto Comments (${triggeredBy === 'schedule' ? 'daily schedule' : 'manual'}) — source "${settings.sourceMode}", ${targetUrls.length} target(s), cap ${effectiveTarget} comment(s).`
    );

    const includeKeywords = settings.includeKeywords
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const excludeKeywords = settings.excludeKeywords
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const excludeKeys = new Set();
    if (settings.skipCommentedBefore) {
      for (const h of state.comments?.history || []) {
        if (h.dedupeKey) excludeKeys.add(h.dedupeKey.toLowerCase());
      }
    }

    let consecutiveUnverified = 0;
    let commentsPage = null;

    try {
      commentsPage = await this.createDedicatedTab('Auto Comments');
      this.commentsPage = commentsPage;
      const page = commentsPage;

      for (const target of targetUrls) {
        if (this.commentsRunId !== token || this.runtime.commentsRun.sent >= effectiveTarget) break;

        this.runtime.phase = 'comments_navigate';
        this.runtime.commentsRun.currentTarget = target.label;
        this.runtime.currentTargetLabel = target.label;
        this.log('info', `Opening comment target: ${target.label} (${target.url})`);

        await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        if (!(await this.sleepWithCheck(2800, token, 'comments'))) return;

        const loginCheck = await page.evaluate(checkLoginStateInPage).catch(() => ({ needsLogin: false }));
        if (loginCheck.needsLogin) {
          this.runtime.commentsStatus = 'error';
          this.runtime.phase = 'idle';
          this.log('error', 'Facebook login required inside the browser window.');
          return;
        }

        const initialGuard = await this.checkActivePageSafetyWarning(page);
        if (initialGuard.blocked) {
          this.triggerCommentsSafetyAutoStop(initialGuard.text);
          return;
        }

        const isContinuousFeed =
          settings.sourceMode === 'feed' ||
          (settings.sourceMode === 'friends' && target.url.includes('filter=friends'));
        const postsGoalForTarget = directPostMode
          ? 1
          : isContinuousFeed
            ? effectiveTarget
            : settings.postsPerTarget;
        const maxScrollBudget = isContinuousFeed
          ? Math.max(settings.maxScrolls, effectiveTarget * 3)
          : settings.maxScrolls;
        let commentsInTarget = 0;
        let scrollCount = 0;
        let emptyScrollStreak = 0;

        while (
          this.commentsRunId === token &&
          this.runtime.commentsRun.sent < effectiveTarget &&
          commentsInTarget < postsGoalForTarget
        ) {
          await this.waitIfPaused(token, 'comments');
          if (this.commentsRunId !== token) return;

          const guard = await this.checkActivePageSafetyWarning(page);
          if (guard.blocked) {
            this.triggerCommentsSafetyAutoStop(guard.text);
            return;
          }

          this.runtime.phase = 'comments_write';
          const scan = await page
            .evaluate(findCommentablePostInPage, {
              excludeKeys: Array.from(excludeKeys),
              includeKeywords,
              excludeKeywords,
              likeBeforeComment: settings.likeBeforeComment,
              directPostMode,
              skipSponsored: settings.skipSponsored !== false
            })
            .catch(() => ({ found: false, skippedCount: 0 }));

          if (scan.skippedCount > 0) {
            this.runtime.commentsRun.skipped += scan.skippedCount;
            const st = loadState();
            for (let k = 0; k < scan.skippedCount; k++) {
              recordCommentEvent(st.comments, { status: 'skipped', sourceMode: settings.sourceMode });
            }
            saveState(st);
          }

          if (!scan.found) {
            if (directPostMode || scrollCount >= maxScrollBudget || emptyScrollStreak >= 6) {
              break;
            }
            scrollCount++;
            emptyScrollStreak++;
            await page.evaluate(scrollGroupsPageDownInPage).catch(() => { });
            await page.mouse.wheel(0, 950).catch(() => { });
            if (!(await this.sleepWithCheck(2000, token, 'comments'))) return;
            continue;
          }

          emptyScrollStreak = 0;
          excludeKeys.add(scan.dedupeKey);

          let likedNow = false;
          if (settings.likeBeforeComment && scan.hasLikeBtn) {
            try {
              await page.locator('[data-fb-gp-like-btn="target"]').first().click({ timeout: 4000 });
              likedNow = true;
              if (!(await this.sleepWithCheck(700, token, 'comments'))) return;
            } catch {
              // ignore like click timeout and proceed to commenting
            }
          }

          if (!scan.hasOpenBox) {
            if (!scan.hasCommentBtn) continue;
            try {
              await page.locator('[data-fb-gp-comment-btn="target"]').first().click({ timeout: 4000 });
            } catch {
              const clickedViaDom = await page
                .evaluate(() => {
                  const el = document.querySelector('[data-fb-gp-comment-btn="target"]');
                  if (!el) return false;
                  el.scrollIntoView({ block: 'center', behavior: 'instant' });
                  el.click();
                  return true;
                })
                .catch(() => false);
              if (!clickedViaDom) {
                this.log('warn', `Could not click Comment button in "${target.label}" — skipping.`);
                continue;
              }
            }
            let boxProbe = { found: false };
            for (let attempt = 0; attempt < 8; attempt++) {
              if (!(await this.sleepWithCheck(450, token, 'comments'))) return;
              boxProbe = await page.evaluate(findCommentTextboxInTargetPostInPage).catch(() => ({ found: false }));
              if (boxProbe.found) break;
            }
            if (!boxProbe.found) {
              this.log('warn', `Could not open comment box on post in "${target.label}" — skipping.`);
              await page.evaluate(closePostModalIfOpenInPage).catch(() => { });
              await page.keyboard.press('Escape').catch(() => { });
              continue;
            }
          }

          const commentText = buildCommentText(settings, this.runtime.commentsRun.sent, target.label);
          try {
            await page.locator('[data-fb-gp-comment-box="target"]').first().click({ timeout: 4000 });
          } catch {
            const focusedViaDom = await page
              .evaluate(() => {
                const el = document.querySelector('[data-fb-gp-comment-box="target"]');
                if (!el) return false;
                el.scrollIntoView({ block: 'center', behavior: 'instant' });
                el.click();
                el.focus();
                return true;
              })
              .catch(() => false);
            if (!focusedViaDom) {
              this.log('warn', `Could not focus comment input in "${target.label}" — skipping.`);
              await page.evaluate(closePostModalIfOpenInPage).catch(() => { });
              continue;
            }
          }
          if (!(await this.sleepWithCheck(350, token, 'comments'))) return;

          const lines = commentText.split('\n');
          for (let li = 0; li < lines.length; li++) {
            if (li > 0) await page.keyboard.press('Shift+Enter').catch(() => { });
            if (lines[li]) await page.keyboard.insertText(lines[li]).catch(() => { });
          }
          if (!(await this.sleepWithCheck(550, token, 'comments'))) return;

          const submitBtnProbe = await page.evaluate(findCommentSubmitButtonInPage).catch(() => ({ found: false }));
          if (submitBtnProbe.found) {
            await page
              .locator('[data-fb-gp-comment-submit="target"]')
              .first()
              .click({ timeout: 4000 })
              .catch(async () => {
                await page.keyboard.press('Enter').catch(() => { });
              });
          } else {
            await page.keyboard.press('Enter').catch(() => { });
          }

          let confirmed = false;
          for (let p = 0; p < 8; p++) {
            if (!(await this.sleepWithCheck(500, token, 'comments'))) return;
            const postGuard = await this.checkActivePageSafetyWarning(page);
            if (postGuard.blocked) {
              this.triggerCommentsSafetyAutoStop(postGuard.text);
              return;
            }
            const ver = await page
              .evaluate(verifyCommentSubmittedInPage, commentText, false)
              .catch(() => ({ confirmed: true }));
            if (ver.confirmed) {
              confirmed = true;
              break;
            }
          }

          if (!confirmed) {
            await page.evaluate(verifyCommentSubmittedInPage, commentText, true).catch(() => { });
            await page.evaluate(closePostModalIfOpenInPage).catch(() => { });
            await page.keyboard.press('Escape').catch(() => { });
            consecutiveUnverified += 1;
            this.runtime.commentsRun.failed += 1;
            const st = loadState();
            recordCommentEvent(st.comments, { status: 'failed', sourceMode: settings.sourceMode });
            saveState(st);
            this.log('warn', `Comment in "${target.label}" did not confirm submission (${consecutiveUnverified}/2).`);
            if (consecutiveUnverified >= 2) {
              this.triggerCommentsSafetyAutoStop('2 consecutive comments failed submission — auto-stopped safely.');
              return;
            }
            continue;
          }

          // Close any opened post dialog modal so feed scrolling continues smoothly
          await page.evaluate(closePostModalIfOpenInPage).catch(() => { });

          consecutiveUnverified = 0;
          commentsInTarget++;
          this.runtime.commentsRun.sent += 1;
          if (likedNow) this.runtime.commentsRun.liked += 1;
          this.runtime.commentsRun.sentSinceBreak += 1;
          this.runtime.currentIndex = Math.max(0, this.runtime.commentsRun.sent - 1);

          const st = loadState();
          recordCommentEvent(st.comments, {
            status: 'sent',
            dedupeKey: scan.dedupeKey,
            postUrl: scan.postUrl,
            targetLabel: target.label,
            sourceMode: settings.sourceMode,
            postSnippet: scan.snippet,
            commentText,
            liked: likedNow
          });
          saveState(st);

          this.log(
            'success',
            `Comment #${this.runtime.commentsRun.sent}/${effectiveTarget} posted in "${target.label}"${likedNow ? ' (+Liked)' : ''}.`
          );

          await page.keyboard.press('Escape').catch(() => { });

          if (this.runtime.commentsRun.sent >= effectiveTarget) {
            break;
          }

          if (settings.breakAfterCount > 0 && this.runtime.commentsRun.sentSinceBreak >= settings.breakAfterCount) {
            this.runtime.commentsRun.sentSinceBreak = 0;
            this.runtime.commentsStatus = 'comments_break';
            this.runtime.phase = 'comments_break';
            this.runtime.currentTargetLabel = `Rest break (${settings.breakDurationSeconds}s)`;
            this.log('info', `Taking rest break for ${settings.breakDurationSeconds}s after ${settings.breakAfterCount} comments…`);
            if (!(await this.countdown(settings.breakDurationSeconds, token, { checkSafety: true, taskType: 'comments', page }))) return;
            if (this.commentsRunId !== token) return;
            this.runtime.commentsStatus = 'commenting';
          } else {
            const minD = settings.delayMinSeconds;
            const maxD = settings.delayMaxSeconds;
            const waitSec = minD + Math.floor(Math.random() * (maxD - minD + 1));
            this.runtime.phase = 'comments_wait';
            this.runtime.currentTargetLabel = `Waiting ${waitSec}s before next comment`;
            if (!(await this.countdown(waitSec, token, { checkSafety: true, taskType: 'comments', page }))) return;
          }
        }
      }

      if (this.commentsRunId !== token) return;
      this.runtime.commentsStatus = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.commentsCountdownSeconds = 0;
      this.runtime.countdownSeconds = 0;
      this.log(
        'success',
        `Auto Comments completed: ${this.runtime.commentsRun.sent} comment(s) posted, ${this.runtime.commentsRun.liked} liked, ${this.runtime.commentsRun.skipped} skipped.`
      );
    } catch (err) {
      if (this.commentsRunId === token) {
        this.runtime.commentsStatus = 'error';
        this.runtime.phase = 'idle';
        this.runtime.commentsCountdownSeconds = 0;
        this.runtime.countdownSeconds = 0;
        this.log('error', `Auto Comments failed: ${err.message}`);
      }
    } finally {
      if (commentsPage && !commentsPage.isClosed()) {
        await commentsPage.close().catch(() => { });
      }
      this.commentsPage = null;
      if (this.runtime.commentsStatus === 'commenting' || this.runtime.commentsStatus === 'comments_break') {
        this.runtime.commentsStatus = 'idle';
      }
      this.runtime.commentsCountdownSeconds = 0;
      if (this.runtime.status === 'commenting' || this.runtime.status === 'comments_break') {
        this.runtime.status = this.isCampaignActive() ? (this.runtime.campaignStatus || 'running') : 'idle';
      }
      this.emit();
    }
  }
};
