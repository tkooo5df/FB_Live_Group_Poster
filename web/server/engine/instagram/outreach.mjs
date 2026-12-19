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

export const instagram_outreach_mjs_methods = {
  buildIgUrlsFromRaw(raw) {
    return String(raw || '')
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter((s) => /^https?:\/\/(?:www\.)?instagram\.com\/\S+$/i.test(s));
  },

  async startIgComments({ triggeredBy = 'manual' } = {}) {
    if (this.isIgCommentsActive()) throw new Error('أتمتة تعليقات إنستغرام قيد التشغيل بالفعل.');
    const state = loadState();
    const settings = normalizeIgCommentSettings(state.instagramComments?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.instagramComments?.dailyStats || []).find((d) => d.date === todayKey)?.commentsSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);
    if (remainingDaily <= 0) throw new Error(`تم الوصول للحد اليومي للتعليقات (${settings.dailyLimit}).`);
    if (!settings.templates.length) throw new Error('أضف قالب تعليق واحد على الأقل.');

    const customUrls = this.buildIgUrlsFromRaw(settings.customUrls);
    let sourceUrls = [];
    if (settings.sourceMode === 'feed') sourceUrls = ['https://www.instagram.com/'];
    else if (settings.sourceMode === 'reels') sourceUrls = ['https://www.instagram.com/reels/'];
    else if (settings.sourceMode === 'explore') {
      const tags = String(settings.hashtags || '').split(/[\s,#]+/).map((t) => t.trim()).filter(Boolean);
      sourceUrls = tags.length > 0
        ? tags.slice(0, 5).map((t) => `https://www.instagram.com/explore/tags/${encodeURIComponent(t)}/`)
        : ['https://www.instagram.com/explore/'];
    } else {
      sourceUrls = customUrls;
    }
    if (sourceUrls.length === 0) throw new Error('أضف رابط حساب أو منشور إنستغرام قبل البدء.');

    const effectiveTarget = Math.min(settings.targetCountPerRun, remainingDaily);
    const token = ++this.igCommentsRunId;
    this.runtime.igCommentsStatus = 'commenting';
    this.runtime.igCommentsCountdownSeconds = 0;
    this.runtime.igCommentsRun = { target: effectiveTarget, sent: 0, liked: 0, skipped: 0, failed: 0, currentTarget: '' };
    this.log('info', `[IG Comments] بدء تعليقات إنستغرام (${triggeredBy}) · المصدر: ${settings.sourceMode}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.igCommentsPage = await this.context.newPage();
      const page = this.igCommentsPage;
      const seenPosts = new Set(
        settings.skipCommentedBefore
          ? (state.instagramComments?.history || []).map((h) => String(h.dedupeKey || '').toLowerCase()).filter(Boolean)
          : []
      );

      const postQueue = [];
      if (settings.sourceMode === 'post_urls') {
        for (const u of sourceUrls) postQueue.push({ url: u, label: u.replace(/^https?:\/\/(www\.)?instagram\.com/i, '') });
      } else {
        for (const srcUrl of sourceUrls) {
          if (this.igCommentsRunId !== token || postQueue.length >= effectiveTarget * 2) break;
          await page.goto(srcUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await page.waitForTimeout(2600);
          const links = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]'))
              .map((a) => a.href.split('?')[0])
              .filter(Boolean);
          }).catch(() => []);
          for (const l of links) {
            const k = l.toLowerCase();
            if (!seenPosts.has(k)) {
              seenPosts.add(k);
              postQueue.push({ url: l, label: l.replace(/^https?:\/\/(www\.)?instagram\.com/i, '') });
            }
          }
        }
      }

      let sentCount = 0;
      for (const post of postQueue) {
        if (this.igCommentsRunId !== token || sentCount >= effectiveTarget) break;
        this.runtime.igCommentsRun.currentTarget = post.label;
        this.emit();

        await page.goto(post.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2400);

        let liked = false;
        if (settings.likeBeforeComment) {
          const likeBtn = page.locator('svg[aria-label="Like"]:visible').first();
          if ((await likeBtn.count()) > 0) {
            await likeBtn.click({ timeout: 3000 }).catch(() => {});
            liked = true;
            await page.waitForTimeout(600);
          }
        }

        const commentText = buildCommentText(settings, sentCount, post.label);
        const box = page.locator('textarea[aria-label*="comment" i]:visible, textarea[placeholder*="comment" i]:visible, form textarea:visible').first();
        if ((await box.count()) > 0 && (await box.isVisible().catch(() => false))) {
          await box.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(250);
          await page.keyboard.insertText(commentText).catch(() => {});
          await page.waitForTimeout(300);
          await page.keyboard.press('Enter').catch(() => {});
          await page.waitForTimeout(1500);

          sentCount += 1;
          this.runtime.igCommentsRun.sent += 1;
          if (liked) this.runtime.igCommentsRun.liked += 1;

          const st = loadState();
          recordIgCommentEvent(st.instagramComments, {
            dedupeKey: post.url.toLowerCase(),
            postUrl: post.url,
            targetLabel: post.label,
            sourceMode: settings.sourceMode,
            commentText,
            liked,
            status: 'sent'
          });
          saveState(st);
          this.log('success', `[IG Comments] تم التعليق على ${post.label} (${sentCount}/${effectiveTarget})`);
          this.emit();

          if (sentCount >= effectiveTarget) break;
          const minS = Math.max(5, settings.delayMinSeconds || 18);
          const maxS = Math.max(minS, settings.delayMaxSeconds || 40);
          const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
          this.runtime.igCommentsStatus = 'comments_wait';
          for (let rem = delaySec; rem > 0; rem--) {
            if (this.igCommentsRunId !== token) break;
            this.runtime.igCommentsCountdownSeconds = rem;
            this.emit();
            await page.waitForTimeout(1000);
          }
          this.runtime.igCommentsCountdownSeconds = 0;
          if (this.igCommentsRunId === token) this.runtime.igCommentsStatus = 'commenting';
        } else {
          this.runtime.igCommentsRun.skipped += 1;
        }
      }

      if (this.igCommentsRunId === token) {
        this.runtime.igCommentsStatus = 'completed';
        this.log('success', `[IG Comments] اكتملت الحملة! تعليقات: ${sentCount}`);
      }
    } catch (err) {
      if (this.igCommentsRunId === token) {
        this.runtime.igCommentsStatus = 'error';
        this.log('error', `[IG Comments] خطأ: ${err.message}`);
      }
    } finally {
      if (this.igCommentsPage && !this.igCommentsPage.isClosed()) {
        await this.igCommentsPage.close().catch(() => {});
        this.igCommentsPage = null;
      }
      this.runtime.igCommentsCountdownSeconds = 0;
      this.emit();
    }
  },

  async startIgOutreach({ triggeredBy = 'manual' } = {}) {
    if (this.isIgOutreachActive()) throw new Error('أتمتة مراسلة إنستغرام قيد التشغيل بالفعل.');
    const state = loadState();
    const settings = normalizeIgOutreachSettings(state.instagramOutreach?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.instagramOutreach?.dailyStats || []).find((d) => d.date === todayKey)?.dmsSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);
    if (remainingDaily <= 0 && settings.actionMode !== 'follow_only') {
      throw new Error(`تم الوصول للحد اليومي لرسائل إنستغرام (${settings.dailyLimit}).`);
    }

    const customUrls = this.buildIgUrlsFromRaw(settings.customUrls);
    const sourceUrls = settings.sourceMode === 'feed_posts' ? ['https://www.instagram.com/'] : customUrls;
    if (sourceUrls.length === 0) throw new Error('أضف رابط منشور أو حساب إنستغرام قبل البدء.');

    const effectiveTarget = Math.min(settings.targetCountPerRun, Math.max(1, remainingDaily));
    const token = ++this.igOutreachRunId;
    this.runtime.igOutreachStatus = 'messaging';
    this.runtime.igOutreachCountdownSeconds = 0;
    this.runtime.igOutreachRun = { target: effectiveTarget, sent: 0, followed: 0, skipped: 0, failed: 0, currentTarget: '' };
    this.log('info', `[IG Outreach] بدء مراسلة إنستغرام (${triggeredBy}) · النمط: ${settings.actionMode} · المصدر: ${settings.sourceMode}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.igOutreachPage = await this.context.newPage();
      const page = this.igOutreachPage;

      const historySet = new Set(
        (state.instagramOutreach?.history || []).map((h) => String(h.dedupeKey || '').toLowerCase()).filter(Boolean)
      );
      const seenUsers = new Set(settings.skipContactedBefore ? historySet : []);
      const profiles = [];
      const pushIgUser = (rawHref, role, sourceLabel) => {
        if (!rawHref) return;
        const m = String(rawHref).match(/(?:https?:\/\/(?:www\.)?instagram\.com)?\/([a-zA-Z0-9._]{2,40})\/?(?:\?|$)/);
        if (!m) return;
        const username = m[1];
        if (/^(explore|reels|direct|accounts|p|reel|stories|about|legal|developer)$/i.test(username)) return;
        const profileUrl = `https://www.instagram.com/${username}/`;
        const key = profileUrl.toLowerCase();
        if (seenUsers.has(key)) return;
        seenUsers.add(key);
        profiles.push({ profileUrl, dedupeKey: key, username, role, sourceLabel });
      };

      const roles = settings.targetRoles || { author: true, commenters: true, reactors: true };

      for (const srcUrl of sourceUrls) {
        if (this.igOutreachRunId !== token || profiles.length >= effectiveTarget * 2) break;
        const label = srcUrl.replace(/^https?:\/\/(www\.)?instagram\.com\/?/i, '') || 'Instagram Feed';
        await page.goto(srcUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2600);

        if (settings.sourceMode === 'profile_followers') {
          const flwLink = page.locator('a[href*="/followers"]').first();
          if ((await flwLink.count()) > 0) {
            await flwLink.click({ timeout: 4000 }).catch(() => {});
            await page.waitForTimeout(2000);
            const users = await page.evaluate(() => {
              const dlg = document.querySelector('div[role="dialog"]');
              if (!dlg) return [];
              return Array.from(dlg.querySelectorAll('a[href^="/"]')).map((a) => a.getAttribute('href'));
            }).catch(() => []);
            for (const u of users) pushIgUser(u, 'follower', label);
          }
        } else {
          let postUrlsToScan = [];
          if (settings.sourceMode === 'post_url') {
            postUrlsToScan = [srcUrl];
          } else {
            postUrlsToScan = await page.evaluate(() => {
              return Array.from(document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]'))
                .map((a) => a.href.split('?')[0])
                .slice(0, 5);
            }).catch(() => []);
          }

          for (const pUrl of postUrlsToScan) {
            if (this.igOutreachRunId !== token || profiles.length >= effectiveTarget * 2) break;
            if (pUrl !== page.url()) {
              await page.goto(pUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
              await page.waitForTimeout(2200);
            }
            const extracted = await page.evaluate(() => {
              return Array.from(document.querySelectorAll('main a[href^="/"]'))
                .map((a) => a.getAttribute('href'))
                .filter((h) => /^\/[a-zA-Z0-9._]{2,40}\/$/.test(h));
            }).catch(() => []);
            if (extracted.length > 0 && roles.author) pushIgUser(extracted[0], 'author', label);
            if (roles.commenters) {
              for (const u of extracted.slice(1)) pushIgUser(u, 'commenter', label);
            }
            if (roles.reactors) {
              const likedLink = page.locator('a[href*="/liked_by/"]').first();
              if ((await likedLink.count()) > 0) {
                await likedLink.click({ timeout: 3000 }).catch(() => {});
                await page.waitForTimeout(1600);
                const likers = await page.evaluate(() => {
                  const dlg = document.querySelector('div[role="dialog"]');
                  if (!dlg) return [];
                  return Array.from(dlg.querySelectorAll('a[href^="/"]')).map((a) => a.getAttribute('href'));
                }).catch(() => []);
                for (const l of likers) pushIgUser(l, 'reactor', label);
                await page.keyboard.press('Escape').catch(() => {});
              }
            }
          }
        }
      }

      this.log('info', `[IG Outreach] تم استخراج ${profiles.length} حساب إنستغرام.`);

      let processed = 0;
      for (const prof of profiles) {
        if (this.igOutreachRunId !== token || processed >= effectiveTarget) break;
        this.runtime.igOutreachRun.currentTarget = `@${prof.username}`;
        this.emit();

        await page.goto(prof.profileUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2200);

        let followed = false;
        let messaged = false;

        if (settings.actionMode === 'follow_and_dm' || settings.actionMode === 'follow_only') {
          const followBtn = page.locator('header button:has-text("Follow"), header div[role="button"]:has-text("Follow"), header button:has-text("متابعة")').first();
          if ((await followBtn.count()) > 0 && (await followBtn.isVisible().catch(() => false))) {
            const btnTxt = (await followBtn.innerText().catch(() => '')).trim().toLowerCase();
            if (btnTxt === 'follow' || btnTxt === 'متابعة') {
              await followBtn.click({ timeout: 4000 }).catch(() => {});
              followed = true;
              await page.waitForTimeout(800);
            }
          }
        }

        const dmText = buildIgDmText(settings, processed, prof.username, prof.sourceLabel);
        if (settings.actionMode === 'follow_and_dm' || settings.actionMode === 'dm_only') {
          const msgBtn = page.locator('header div[role="button"]:has-text("Message"), header button:has-text("Message"), header div[role="button"]:has-text("مراسلة")').first();
          if ((await msgBtn.count()) > 0 && (await msgBtn.isVisible().catch(() => false))) {
            await msgBtn.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(2600);
            const dmBox = page.locator('div[role="textbox"][aria-label*="Message" i]:visible, div[role="textbox"][contenteditable="true"]:visible').last();
            if ((await dmBox.count()) > 0 && (await dmBox.isVisible().catch(() => false))) {
              await dmBox.click({ timeout: 4000 }).catch(() => {});
              await page.waitForTimeout(250);
              await page.keyboard.insertText(dmText).catch(() => {});
              await page.waitForTimeout(300);
              await page.keyboard.press('Enter').catch(() => {});
              messaged = true;
              await page.waitForTimeout(1200);
            }
          }
        }

        const st = loadState();
        if (followed || messaged) {
          processed += 1;
          if (messaged) this.runtime.igOutreachRun.sent += 1;
          if (followed) this.runtime.igOutreachRun.followed += 1;
          recordIgOutreachEvent(st.instagramOutreach, {
            dedupeKey: prof.dedupeKey,
            profileUrl: prof.profileUrl,
            username: prof.username,
            role: prof.role,
            sourceMode: settings.sourceMode,
            sourceLabel: prof.sourceLabel,
            messageText: dmText,
            followed,
            messaged,
            status: 'sent'
          });
          saveState(st);
          this.log('success', `[IG Outreach] @${prof.username}: ${followed ? '+متابعة ' : ''}${messaged ? 'تم إرسال DM' : ''} (${processed}/${effectiveTarget})`);
        } else {
          this.runtime.igOutreachRun.skipped += 1;
          recordIgOutreachEvent(st.instagramOutreach, { status: 'skipped' });
          saveState(st);
        }
        this.emit();

        if (processed >= effectiveTarget) break;
        const minS = Math.max(5, settings.delayMinSeconds || 22);
        const maxS = Math.max(minS, settings.delayMaxSeconds || 45);
        const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
        this.runtime.igOutreachStatus = 'messaging_wait';
        for (let rem = delaySec; rem > 0; rem--) {
          if (this.igOutreachRunId !== token) break;
          this.runtime.igOutreachCountdownSeconds = rem;
          this.emit();
          await page.waitForTimeout(1000);
        }
        this.runtime.igOutreachCountdownSeconds = 0;
        if (this.igOutreachRunId === token) this.runtime.igOutreachStatus = 'messaging';
      }

      if (this.igOutreachRunId === token) {
        this.runtime.igOutreachStatus = 'completed';
        this.log('success', `[IG Outreach] اكتملت الحملة! رسائل DM: ${this.runtime.igOutreachRun.sent} · متابعات: ${this.runtime.igOutreachRun.followed}`);
      }
    } catch (err) {
      if (this.igOutreachRunId === token) {
        this.runtime.igOutreachStatus = 'error';
        this.log('error', `[IG Outreach] خطأ: ${err.message}`);
      }
    } finally {
      if (this.igOutreachPage && !this.igOutreachPage.isClosed()) {
        await this.igOutreachPage.close().catch(() => {});
        this.igOutreachPage = null;
      }
      this.runtime.igOutreachCountdownSeconds = 0;
      this.emit();
    }
  }
};
