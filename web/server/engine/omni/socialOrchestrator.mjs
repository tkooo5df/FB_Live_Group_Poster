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

export const omni_socialOrchestrator_mjs_methods = {
  async openSocialLoginPages(target = 'both') {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }
    const token = ++this.runId;
    this.runtime.status = 'social_checking';
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel =
      target === 'tiktok'
        ? 'Opening TikTok Studio'
        : target === 'instagram'
          ? 'Opening Instagram'
          : 'Opening TikTok & Instagram';
    this.emit();

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });

      const auth = {
        tiktokLoggedIn: this.runtime.socialAuth?.tiktokLoggedIn ?? null,
        instagramLoggedIn: this.runtime.socialAuth?.instagramLoggedIn ?? null,
        checkedAt: new Date().toISOString()
      };

      if (target === 'tiktok' || target === 'both') {
        await page
          .goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(2500);
        const tt = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
        auth.tiktokLoggedIn = Boolean(tt.loggedIn);
      }

      if (target === 'instagram' || target === 'both') {
        const igPage = target === 'both' ? await this.context.newPage() : page;
        await igPage.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
        await igPage
          .goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await igPage.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await igPage.waitForTimeout(2500);
        const ig = await igPage.evaluate(checkInstagramLoginInPage).catch(() => ({ loggedIn: false }));
        auth.instagramLoggedIn = Boolean(ig.loggedIn);
      }

      if (this.runId !== token) return this.runtime.socialAuth;
      this.runtime.socialAuth = auth;
      this.runtime.status = 'idle';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      this.log(
        'info',
        `Opened ${target} in Chrome — TikTok: ${auth.tiktokLoggedIn ? 'Connected' : 'Login needed'}, Instagram: ${auth.instagramLoggedIn ? 'Connected' : 'Login needed'}.`
      );
      return auth;
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Open TikTok/Instagram failed: ${err.message}`);
      }
      throw err;
    }
  },

  async checkSocialLogins(target = 'both') {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }
    const token = ++this.runId;
    this.runtime.status = 'social_checking';
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel =
      target === 'tiktok'
        ? 'Checking TikTok login'
        : target === 'instagram'
          ? 'Checking Instagram login'
          : 'Checking TikTok & Instagram logins';
    this.emit();

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });

      const auth = {
        tiktokLoggedIn: this.runtime.socialAuth?.tiktokLoggedIn ?? null,
        instagramLoggedIn: this.runtime.socialAuth?.instagramLoggedIn ?? null,
        checkedAt: new Date().toISOString()
      };

      if (target === 'tiktok' || target === 'both') {
        await page
          .goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(2500);
        const tt = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
        auth.tiktokLoggedIn = Boolean(tt.loggedIn);
      }

      if (target === 'instagram' || target === 'both') {
        await page
          .goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(2500);
        const ig = await page.evaluate(checkInstagramLoginInPage).catch(() => ({ loggedIn: false }));
        auth.instagramLoggedIn = Boolean(ig.loggedIn);
      }

      if (this.runId !== token) return this.runtime.socialAuth;
      this.runtime.socialAuth = auth;
      this.runtime.status = 'idle';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      this.log(
        'success',
        `Login check: TikTok=${auth.tiktokLoggedIn ? 'Connected' : 'Login needed'}, Instagram=${auth.instagramLoggedIn ? 'Connected' : 'Login needed'}.`
      );
      return this.runtime.socialAuth;
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Social login check failed: ${err.message}`);
      }
      throw err;
    }
  },

  async submitSocialBrowserLogin({ platform = 'tiktok', username = '', password = '', submit = true } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }
    const cleanPlatform = platform === 'instagram' ? 'instagram' : 'tiktok';
    const cleanUser = String(username || '').trim();
    const rawPass = String(password || '');
    if (!cleanUser || !rawPass) {
      throw new Error('Enter both username/email and password first.');
    }

    const token = ++this.runId;
    this.runtime.status = 'social_checking';
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel =
      cleanPlatform === 'tiktok' ? 'Signing into TikTok in Chrome' : 'Signing into Instagram in Chrome';
    this.emit();

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
      await page.bringToFront().catch(() => { });

      if (cleanPlatform === 'tiktok') {
        const curUrl = page.url();
        if (!curUrl.includes('tiktok.com/login')) {
          await page
            .goto('https://www.tiktok.com/login/phone-or-email/email', {
              waitUntil: 'domcontentloaded',
              timeout: 30000
            })
            .catch(() => { });
          await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
          await page.waitForTimeout(1800);
        }

        // If TikTok showed the general login chooser instead of email/username inputs, click email option
        const usePhoneOrEmail = page
          .locator(
            'div:has-text("Use phone / email / username"), a:has-text("Use phone / email / username"), p:has-text("Use phone / email / username")'
          )
          .first();
        if ((await page.locator('input[type="password"]').count()) === 0 && (await usePhoneOrEmail.count()) > 0) {
          await usePhoneOrEmail.click().catch(() => { });
          await page.waitForTimeout(1000);
        }
        const emailTab = page
          .locator(
            'a:has-text("Log in with email or username"), a[href*="/phone-or-email/email"], button:has-text("Email")'
          )
          .first();
        if ((await page.locator('input[type="password"]').count()) === 0 && (await emailTab.count()) > 0) {
          await emailTab.click().catch(() => { });
          await page.waitForTimeout(1000);
        }

        const userInput = page
          .locator(
            'input[name="username"], input[placeholder*="Email" i], input[placeholder*="username" i], input[type="text"]'
          )
          .first();
        const passInput = page.locator('input[type="password"]').first();

        await userInput.waitFor({ state: 'visible', timeout: 10000 });
        await userInput.click();
        await userInput.fill(cleanUser);
        await page.waitForTimeout(250);

        await passInput.waitFor({ state: 'visible', timeout: 8000 });
        await passInput.click();
        await passInput.fill(rawPass);
        await page.waitForTimeout(250);

        if (submit) {
          const submitBtn = page
            .locator('button[data-e2e="login-button"], button[type="submit"], button:has-text("Log in")')
            .last();
          await submitBtn.click({ timeout: 8000 }).catch(() => { });
          await page.waitForTimeout(4500);
        }

        const challenge = await page.evaluate(detectSocialLoginStateInPage).catch(() => ({}));
        const authRes = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
        let loggedIn = Boolean(authRes.loggedIn);
        if (!loggedIn && !challenge.hasCaptcha && !challenge.hasTwoFactorPrompt && !page.url().includes('/login')) {
          await page
            .goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 25000 })
            .catch(() => { });
          await page.waitForTimeout(2500);
          const studioCheck = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
          loggedIn = Boolean(studioCheck.loggedIn);
        }

        this.runtime.socialAuth = {
          ...(this.runtime.socialAuth || { instagramLoggedIn: null }),
          tiktokLoggedIn: loggedIn,
          checkedAt: new Date().toISOString()
        };

        this.runtime.status = 'idle';
        this.runtime.phase = 'idle';
        this.runtime.currentTargetLabel = '';
        await this.refreshBrowserStatus();

        if (loggedIn) {
          this.log('success', 'Signed into TikTok inside persistent Chrome session.');
        } else if (challenge.hasCaptcha || challenge.hasTwoFactorPrompt) {
          this.log(
            'warn',
            'TikTok requested verification / puzzle / 2FA code — complete it in Chrome or via Live Browser Remote Control.'
          );
        } else {
          this.log('warn', 'Credentials filled in TikTok Chrome window. Check preview for next prompt or error.');
        }
        return { ok: true, loggedIn, challenge };
      }

      // Instagram flow
      const curUrl = page.url();
      if (!curUrl.includes('instagram.com')) {
        await page
          .goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(1800);
      }

      const allowCookiesBtn = page
        .locator('button:has-text("Allow all cookies"), button:has-text("Accept")')
        .first();
      if ((await allowCookiesBtn.count()) > 0) {
        await allowCookiesBtn.click().catch(() => { });
        await page.waitForTimeout(800);
      }

      const igUserInput = page
        .locator(
          'input[name="username"], input[name="email"], input[aria-label*="username" i], input[aria-label*="Mobile number" i], input[type="text"]'
        )
        .first();
      const igPassInput = page
        .locator('input[name="password"], input[name="pass"], input[type="password"]')
        .first();

      await igUserInput.waitFor({ state: 'visible', timeout: 10000 });
      await igUserInput.click();
      await igUserInput.fill(cleanUser);
      await page.waitForTimeout(250);

      await igPassInput.waitFor({ state: 'visible', timeout: 8000 });
      await igPassInput.click();
      await igPassInput.fill(rawPass);
      await page.waitForTimeout(250);

      if (submit) {
        const igSubmitBtn = page
          .locator(
            'div[role="button"][aria-label="Log in"], button[type="submit"], [role="button"]:has-text("Log in"), button:has-text("Log in")'
          )
          .first();
        await igSubmitBtn.click({ timeout: 8000 }).catch(() => { });
        await page.waitForTimeout(5000);
      }

      const notNowBtn = page.locator('button:has-text("Not now"), [role="button"]:has-text("Not now")').first();
      if ((await notNowBtn.count()) > 0) {
        await notNowBtn.click().catch(() => { });
        await page.waitForTimeout(1200);
      }

      const igChallenge = await page.evaluate(detectSocialLoginStateInPage).catch(() => ({}));
      const igCheck = await page.evaluate(checkInstagramLoginInPage).catch(() => ({ loggedIn: false }));
      const igLoggedIn = Boolean(igCheck.loggedIn);

      this.runtime.socialAuth = {
        ...(this.runtime.socialAuth || { tiktokLoggedIn: null }),
        instagramLoggedIn: igLoggedIn,
        checkedAt: new Date().toISOString()
      };

      this.runtime.status = 'idle';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      await this.refreshBrowserStatus();

      if (igLoggedIn) {
        this.log('success', 'Signed into Instagram inside persistent Chrome session.');
      } else if (igChallenge.hasTwoFactorPrompt || igChallenge.hasCaptcha) {
        this.log(
          'warn',
          'Instagram requested verification / 2FA code — enter code in Live Browser Remote Control or Chrome window.'
        );
      } else {
        this.log('warn', 'Credentials entered in Instagram Chrome window. Check Live Preview for login result.');
      }
      return { ok: true, loggedIn: igLoggedIn, challenge: igChallenge };
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.runtime.currentTargetLabel = '';
        this.log('error', `Browser sign-in failed (${cleanPlatform}): ${err.message}`);
      }
      throw err;
    }
  },

  async inspectSocialControls(target = 'both') {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }
    const token = ++this.runId;
    this.runtime.status = 'social_checking';
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel = 'Inspecting live TikTok & Instagram controls';
    this.emit();

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });

      const result = {
        inspectedAt: new Date().toISOString(),
        tiktok: null,
        instagram: null
      };

      if (target === 'tiktok' || target === 'both') {
        await page
          .goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForTimeout(3000);
        const ttAuth = await page.evaluate(checkTikTokLoginInPage).catch(() => ({ loggedIn: false }));
        const ttDom = await page.evaluate(inspectSocialDomInPage, 'tiktok').catch(() => null);

        const frameDetails = [];
        for (const f of page.frames()) {
          const fInputs = await f.$$eval('input[type="file"]', (els) =>
            els.map((e) => ({
              accept: e.getAttribute('accept') || '',
              multiple: Boolean(e.multiple),
              id: e.id || '',
              name: e.name || '',
              className: (e.className || '').slice(0, 50)
            }))
          ).catch(() => []);

          const fButtons = await f.$$eval('button, [role="button"], a[role="link"]', (els) =>
            els
              .map((e) => ({
                text: (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
                role: e.getAttribute('role') || e.tagName,
                aria: (e.getAttribute('aria-label') || '').slice(0, 50)
              }))
              .filter((b) => b.text || b.aria)
              .slice(0, 25)
          ).catch(() => []);

          frameDetails.push({
            url: f.url(),
            name: f.name(),
            fileInputs: fInputs,
            buttons: fButtons
          });
        }

        result.tiktok = { auth: ttAuth, dom: ttDom, frames: frameDetails };
        this.runtime.socialAuth.tiktokLoggedIn = Boolean(ttAuth.loggedIn);
      }

      if (target === 'instagram' || target === 'both') {
        await page
          .goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 })
          .catch(() => { });
        await page.waitForTimeout(3000);
        const igAuth = await page.evaluate(checkInstagramLoginInPage).catch(() => ({ loggedIn: false }));
        const igDom = await page.evaluate(inspectSocialDomInPage, 'instagram').catch(() => null);
        result.instagram = { auth: igAuth, dom: igDom };
        this.runtime.socialAuth.instagramLoggedIn = Boolean(igAuth.loggedIn);
      }

      this.runtime.socialAuth.checkedAt = new Date().toISOString();
      const state = loadState();
      state.social = state.social || defaultSocialState();
      state.social.lastInspection = result;
      saveState(state);

      if (this.runId !== token) return result;
      this.runtime.status = 'idle';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      this.log(
        'success',
        `Inspected live controls — TikTok inputs: ${result.tiktok?.dom?.fileInputs?.length ?? 0}, Instagram controls: ${result.instagram?.dom?.controls?.length ?? 0}.`
      );
      return result;
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Social controls inspection failed: ${err.message}`);
      }
      throw err;
    }
  },

  async startSocialPublish({ dryRun = false, triggeredBy = 'manual', platform = null, destinations = null } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Another automation operation is already running.');
    }

    const state = loadState();
    const settings = normalizeSocialSettings(state.social?.settings);
    let targets = [];

    if (Array.isArray(destinations) && destinations.length > 0) {
      targets = destinations.filter((d) => ['tiktok', 'instagram', 'facebook', 'insta_fb', 'linkedin'].includes(d));
    } else if (platform === 'omni') {
      targets = [];
      if (settings.omniDestinations?.tiktok) targets.push('tiktok');
      if (settings.omniDestinations?.instagram) targets.push('instagram');
      if (settings.omniDestinations?.facebook) targets.push('facebook');
      if (settings.omniDestinations?.insta_fb) targets.push('insta_fb');
      if (settings.omniDestinations?.linkedin) targets.push('linkedin');
    } else if (platform === 'facebook') {
      targets = ['facebook'];
    } else if (platform === 'insta_fb') {
      targets = ['insta_fb'];
    } else if (platform === 'linkedin') {
      targets = ['linkedin'];
    } else {
      const chosenTarget = ['tiktok', 'instagram', 'both', 'insta_fb'].includes(platform)
        ? platform
        : settings.platforms;
      targets = chosenTarget === 'both' ? ['tiktok', 'instagram'] : [chosenTarget];
    }

    if (targets.length === 0) {
      throw new Error('Select at least one destination platform before publishing.');
    }

    const mediaList = (state.social?.media || []).filter(
      (m) =>
        targets.length > 1 ||
        !m.platform ||
        m.platform === 'shared' ||
        m.platform === targets[0] ||
        (targets[0] === 'insta_fb' && (m.platform === 'instagram' || m.platform === 'facebook'))
    );
    if (mediaList.length === 0) {
      throw new Error(`Upload a video or image file before publishing.`);
    }

    const token = ++this.runId;
    this.pausedFromStatus = 'social_publishing';
    this.runtime.status = 'social_publishing';
    this.runtime.phase = 'social_auth';
    this.runtime.safetyAlert = '';
    this.runtime.socialRun = { activePlatform: targets[0], step: 'Starting', dryRun: Boolean(dryRun) };
    const platformDisplayNames = {
      tiktok: 'TikTok',
      instagram: 'Instagram',
      facebook: 'Facebook',
      insta_fb: 'Instagram + Facebook Cross-Post',
      linkedin: 'LinkedIn'
    };
    this.log(
      'info',
      `Starting publish pipeline for ${targets.map((t) => platformDisplayNames[t] || t).join(' + ')} (${triggeredBy}, ${dryRun ? 'Dry Run' : 'Live'}).`
    );

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });

      for (let i = 0; i < targets.length; i++) {
        if (this.runId !== token) return;
        await this.waitIfPaused(token);
        if (this.runId !== token) return;

        const targetPlatform = targets[i];
        const relevantMedia = (loadState().social?.media || []).filter(
          (m) =>
            !m.platform ||
            m.platform === 'shared' ||
            m.platform === targetPlatform ||
            (targetPlatform === 'insta_fb' && (m.platform === 'instagram' || m.platform === 'facebook'))
        );
        try {
          let res;
          if (targetPlatform === 'tiktok') {
            res = await this.publishSingleToTikTok(page, loadState(), settings, token, dryRun);
          } else if (targetPlatform === 'instagram') {
            res = await this.publishSingleToInstagram(page, loadState(), settings, token, dryRun);
          } else if (targetPlatform === 'insta_fb') {
            res = await this.publishSingleToInstagram(
              page,
              loadState(),
              { ...settings, instagramShareToFacebook: true },
              token,
              dryRun
            );
          } else if (targetPlatform === 'linkedin') {
            res = await this.publishSingleToLinkedIn(page, loadState(), settings, token, dryRun);
          } else {
            res = await this.publishSingleToFacebook(page, loadState(), settings, token, dryRun);
          }

          if (res.status === 'stopped') return;
          const st = loadState();
          st.social = st.social || defaultSocialState();
          recordSocialPublishEvent(st.social, {
            platform: targetPlatform,
            status: res.status,
            captionSnippet: buildSocialCaption(settings, targetPlatform === 'insta_fb' ? 'instagram' : targetPlatform),
            postUrl: res.postUrl,
            mediaNames: relevantMedia.map((m) => m.originalName),
            note: res.note
          });
          saveState(st);
          this.log('success', `${platformDisplayNames[targetPlatform] || targetPlatform}: ${res.note}`);
        } catch (err) {
          const st = loadState();
          st.social = st.social || defaultSocialState();
          recordSocialPublishEvent(st.social, {
            platform: targetPlatform,
            status: 'failed',
            captionSnippet: buildSocialCaption(settings, targetPlatform),
            mediaNames: relevantMedia.map((m) => m.originalName),
            note: err.message
          });
          saveState(st);
          this.log(
            'error',
            `${platformDisplayNames[targetPlatform] || targetPlatform} publish error: ${err.message}`
          );
        }

        if (i < targets.length - 1 && this.runId === token) {
          await this.countdown(settings.delayBetweenPlatformsSeconds, token);
        }
      }

      if (this.runId !== token) return;
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.countdownSeconds = 0;
      this.runtime.socialRun = { activePlatform: '', step: '', dryRun: Boolean(dryRun) };
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Social publish failed: ${err.message}`);
      }
    }
  }
};
