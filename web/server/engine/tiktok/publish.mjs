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

export const tiktok_publish_mjs_methods = {
  async publishSingleToTikTok(page, state, settings, token, dryRun) {
    const captionText = buildSocialCaption(settings, 'tiktok');
    const platformMedia = (state.social?.media || []).filter(
      (m) => !m.platform || m.platform === 'shared' || m.platform === 'tiktok'
    );
    const mediaPaths = resolveMediaPaths(platformMedia);
    const targetFile = mediaPaths.find((p) => /\.(mp4|mov|webm|mkv|avi)$/i.test(p)) || mediaPaths[0];
    if (!targetFile) {
      throw new Error('Upload a video or photo on the TikTok page before publishing.');
    }

    const isImage = /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(targetFile);

    this.runtime.socialRun = { activePlatform: 'tiktok', step: 'Opening TikTok Studio', dryRun };
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel = 'TikTok: checking session';

    const currentUrl = page.url();
    if (!currentUrl.includes('/tiktokstudio/upload') && !currentUrl.includes('/creator-center/upload')) {
      await page.goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
      if (!(await this.sleepWithCheck(2500, token))) return { status: 'stopped' };
    }

    if (page.url().includes('/login') || page.url().includes('/signup')) {
      this.runtime.socialAuth.tiktokLoggedIn = false;
      throw new Error('يجب تسجيل الدخول إلى حساب TikTok في نافذة Chrome أولاً (TikTok login required).');
    }

    // Clear any previous post draft on TikTok Studio if left open (Discard button in editor)
    const discardBtn = page.locator('button:has-text("Discard"), [role="button"]:has-text("Discard")').first();
    if ((await discardBtn.count()) > 0 && (await discardBtn.isVisible().catch(() => false))) {
      await discardBtn.click().catch(() => { });
      await this.sleepWithCheck(800, token);
      const modalDiscard = page
        .locator(
          '[role="dialog"] button:has-text("Discard"), div[class*="modal"] button:has-text("Discard"), div[class*="Dialog"] button:has-text("Discard")'
        )
        .last();
      if ((await modalDiscard.count()) > 0) {
        await modalDiscard.click().catch(() => { });
        await this.sleepWithCheck(1500, token);
      }
    }

    // If still no file input present on page, reload cleanly to get the fresh uploader
    let fileInput = page.locator('input[type="file"]').first();
    if ((await fileInput.count()) === 0 && !page.url().includes('/login')) {
      await page.goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
      await this.sleepWithCheck(2000, token);

      const reloadDiscard = page.locator('button:has-text("Discard"), [role="button"]:has-text("Discard")').first();
      if ((await reloadDiscard.count()) > 0 && (await reloadDiscard.isVisible().catch(() => false))) {
        await reloadDiscard.click().catch(() => { });
        await this.sleepWithCheck(800, token);
        const mDiscard = page
          .locator('[role="dialog"] button:has-text("Discard"), div[class*="modal"] button:has-text("Discard")')
          .last();
        if ((await mDiscard.count()) > 0) {
          await mDiscard.click().catch(() => { });
          await this.sleepWithCheck(1500, token);
        }
      }
    }

    if (page.url().includes('/login') || page.url().includes('/signup')) {
      this.runtime.socialAuth.tiktokLoggedIn = false;
      throw new Error('يجب تسجيل الدخول إلى حساب TikTok في نافذة Chrome أولاً (TikTok login required).');
    }

    const auth = await page.evaluate(checkTikTokLoginInPage).catch(() => ({
      needsLogin: page.url().includes('/login'),
      loggedIn: !page.url().includes('/login')
    }));
    this.runtime.socialAuth.tiktokLoggedIn = !auth.needsLogin;
    if (auth.needsLogin || page.url().includes('/login')) {
      throw new Error('يجب تسجيل الدخول إلى حساب TikTok في نافذة Chrome أولاً (TikTok login required).');
    }

    this.runtime.phase = 'social_upload';
    this.runtime.socialRun.step = `Switching to ${isImage ? 'Photos' : 'Videos'} uploader`;
    this.runtime.currentTargetLabel = `TikTok: selecting ${isImage ? 'Photos' : 'Videos'}`;

    if (isImage) {
      const photoTab = page
        .locator('button:has-text("Photos"), [role="tab"]:has-text("Photos"), div:has-text("Photos")')
        .first();
      if ((await photoTab.count()) > 0) {
        await photoTab.click().catch(() => { });
        if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
      }
    } else {
      const videoTab = page
        .locator('button:has-text("Videos"), [role="tab"]:has-text("Videos"), div:has-text("Videos")')
        .first();
      if ((await videoTab.count()) > 0) {
        await videoTab.click().catch(() => { });
        if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
      }
    }

    this.runtime.socialRun.step = 'Delivering file to browser';
    this.runtime.currentTargetLabel = 'TikTok: uploading media';

    const filesToUpload = isImage
      ? mediaPaths.filter((p) => /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(p))
      : [targetFile];

    let delivered = false;
    for (let attempt = 0; attempt < 25; attempt++) {
      if (this.runId !== token) return { status: 'stopped' };

      // 1. Check main page input[type="file"]
      const mainInput = page.locator('input[type="file"]').first();
      if ((await mainInput.count()) > 0) {
        try {
          await mainInput.setInputFiles(filesToUpload);
          delivered = true;
          break;
        } catch { }
      }

      // 2. Check all child frames
      for (const f of page.frames()) {
        const frameInput = f.locator('input[type="file"]').first();
        if ((await frameInput.count()) > 0) {
          try {
            await frameInput.setInputFiles(filesToUpload);
            delivered = true;
            break;
          } catch { }
        }
      }
      if (delivered) break;

      // 3. Try triggering upload button or file chooser
      if (attempt % 4 === 2) {
        try {
          const [fileChooser] = await Promise.all([
            page.waitForEvent('filechooser', { timeout: 3500 }).catch(() => null),
            page.evaluate(() => {
              const btn = Array.from(
                document.querySelectorAll('button, [role="button"], div[class*="upload"], div[class*="select"]')
              ).find((el) => {
                const t = (el.innerText || '').toLowerCase();
                return (
                  t.includes('select video') ||
                  t.includes('select file') ||
                  t.includes('select files') ||
                  t.includes('تحميل فيديو') ||
                  t.includes('اختيار ملف') ||
                  t.includes('selectionner')
                );
              });
              if (btn) btn.click();
            }).catch(() => { })
          ]);

          if (fileChooser) {
            await fileChooser.setFiles(filesToUpload);
            delivered = true;
            break;
          }
        } catch { }
      }

      await this.sleepWithCheck(1000, token);
    }

    if (!delivered) {
      const lastInput = page.locator('input[type="file"]').first();
      if ((await lastInput.count()) > 0) {
        try {
          await lastInput.setInputFiles(filesToUpload, { timeout: 5000 });
          delivered = true;
        } catch { }
      }
    }

    if (!delivered) {
      if (page.url().includes('/login') || page.url().includes('/signup')) {
        this.runtime.socialAuth.tiktokLoggedIn = false;
        throw new Error('فشل الرفع: تم التحويل لصفحة تسجيل الدخول في TikTok. يرجى تسجيل الدخول لحساب TikTok في نافذة المتصفح أولاً.');
      }
      throw new Error('فشل العثور على حقل رفع الفيديو في TikTok Studio بعد عدة محاولات. يرجى التأكد من تسجيل الدخول وإبقاء صفحة الرفع جاهزة في المتصفح.');
    }
    this.log('info', `Delivered ${filesToUpload.length} file(s) to TikTok ${isImage ? 'Photos' : 'Video'} uploader in Chrome.`);

    this.runtime.phase = 'social_caption';
    this.runtime.socialRun.step = 'Processing upload & editor';
    this.runtime.currentTargetLabel = 'TikTok: processing upload';

    // Wait for the caption/description editor or details container to appear
    const captionSelectors = [
      'div[contenteditable="true"][role="textbox"]:visible',
      'div[class*="public-DraftEditor-content"]:visible',
      'div[contenteditable="true"]:visible',
      'textarea:visible',
    ];
    let captionEditor = null;

    for (let i = 0; i < 25; i++) {
      for (const sel of captionSelectors) {
        const candidate = page.locator(sel).first();
        if ((await candidate.count()) > 0 && (await candidate.isVisible().catch(() => false))) {
          captionEditor = candidate;
          break;
        }
      }
      if (captionEditor) break;
      if (!(await this.sleepWithCheck(1200, token))) return { status: 'stopped' };
    }

    if (captionEditor && captionText) {
      this.runtime.socialRun.step = 'Filling caption & tags';
      this.runtime.currentTargetLabel = 'TikTok: writing caption';
      await captionEditor.scrollIntoViewIfNeeded().catch(() => { });
      await captionEditor.click({ timeout: 8000 }).catch(() => { });
      await page.keyboard.press('Control+A').catch(() => { });
      await page.keyboard.press('Backspace').catch(() => { });
      await page.waitForTimeout(250);
      const clippedCaption = captionText.slice(0, 2200);
      await page.keyboard.insertText(clippedCaption).catch(() => { });
      this.log('info', `TikTok: Caption filled (${clippedCaption.length} chars).`);
      if (!(await this.sleepWithCheck(1000, token))) return { status: 'stopped' };
    } else if (captionText && !captionEditor) {
      this.log('warn', 'TikTok: Caption editor not found after waiting — posting without caption.');
    }

    // High quality HD upload check on TikTok
    if (settings.tiktokHighQualityUpload !== false) {
      this.runtime.socialRun.step = 'Enforcing high-quality HD setting';
      try {
        const showMoreBtn = page
          .locator(
            'button:has-text("Show more"), [role="button"]:has-text("Show more"), span:has-text("Show more"), button:has-text("عرض المزيد")'
          )
          .first();
        if ((await showMoreBtn.count()) > 0 && (await showMoreBtn.isVisible().catch(() => false))) {
          await showMoreBtn.click({ timeout: 3000 }).catch(() => { });
          await this.sleepWithCheck(500, token);
        }

        await page.evaluate(() => {
          const allSwitches = Array.from(document.querySelectorAll('input[type="checkbox"], [role="switch"]'));
          for (const sw of allSwitches) {
            const containerText = (
              sw.closest('label, div[class*="switch"], div[class*="item"], div[class*="setting"]')?.innerText || ''
            ).toLowerCase();
            if (
              containerText.includes('high-quality') ||
              containerText.includes('جودة عالية') ||
              containerText.includes('hd')
            ) {
              const isChecked = sw.checked || sw.getAttribute('aria-checked') === 'true';
              if (!isChecked) sw.click();
            }
          }
        });
        this.log('info', 'TikTok: HD / High-Quality upload mode ensured.');
      } catch { }
    }

    // 1. Ensure "Post now" (نشر الآن) is selected and "Schedule" (جدولة) is disabled
    try {
      await page.evaluate(() => {
        // Find and select "Post now" radio button
        const radios = Array.from(document.querySelectorAll('input[type="radio"], [role="radio"]'));
        for (const r of radios) {
          const container = (r.closest('label, div[class*="radio"], div[class*="item"], div[class*="schedule"]')?.innerText || '').toLowerCase();
          if (container.includes('post now') || container.includes('نشر الآن') || container.includes('maintenant')) {
            const isChecked = r.checked || r.getAttribute('aria-checked') === 'true';
            if (!isChecked) r.click();
          }
        }
        // If Schedule switch exists, turn it off
        const switches = Array.from(document.querySelectorAll('input[type="checkbox"], [role="switch"]'));
        for (const sw of switches) {
          const text = (sw.closest('label, div[class*="switch"], div[class*="setting"]')?.innerText || '').toLowerCase();
          if (text.includes('schedule') || text.includes('جدولة') || text.includes('programmer')) {
            const isChecked = sw.checked || sw.getAttribute('aria-checked') === 'true';
            if (isChecked) sw.click();
          }
        }
      });
      this.log('info', 'TikTok: "Post now" timing ensured (Schedule disabled).');
    } catch { }

    // 2. Disable "Run a copyright check" so TikTok does NOT hold the video in review queue
    try {
      await page.evaluate(() => {
        const allSwitches = Array.from(document.querySelectorAll('input[type="checkbox"], [role="switch"]'));
        for (const sw of allSwitches) {
          const label = (
            sw.closest('label, div[class*="switch"], div[class*="item"], div[class*="setting"], div[class*="row"]')?.innerText || ''
          ).toLowerCase();
          if (
            label.includes('copyright') ||
            label.includes('حقوق الطبع') ||
            label.includes('حقوق النشر') ||
            label.includes('droits d\'auteur')
          ) {
            const isChecked = sw.checked || sw.getAttribute('aria-checked') === 'true';
            if (isChecked) {
              sw.click();
            }
          }
        }
      });
      this.log('info', 'TikTok: Copyright check scan disabled (preventing review hold & queue delay).');
    } catch { }

    if (dryRun) {
      this.log('success', 'TikTok Dry Run: Media delivered and caption filled cleanly in Chrome (Post not clicked).');
      return { status: 'dry_run', postUrl: page.url(), note: 'Dry run prepared cleanly' };
    }

    this.runtime.phase = 'social_publish';
    this.runtime.socialRun.step = 'Waiting for upload completion';
    this.runtime.currentTargetLabel = 'TikTok: checking Post button';

    const e2ePostBtn = page.locator('button[data-e2e="post_video_button"]').first();
    const fallbackPostBtn = page
      .locator(
        'button[data-e2e="post_video_button"], button:has-text("Post"), button:has-text("نشر"), button[class*="Button"]:has-text("Post")'
      )
      .last();

    const useE2eBtn = (await e2ePostBtn.count()) > 0;
    const activePostBtn = useE2eBtn ? e2ePostBtn : fallbackPostBtn;
    await activePostBtn.waitFor({ state: 'visible', timeout: 60000 });

    // Wait up to 180s for upload/transcoding to finish on the exact target Post button
    for (let wait = 0; wait < 90; wait++) {
      if (this.runId !== token) return { status: 'stopped' };
      const isDisabledAttr = await activePostBtn.getAttribute('disabled').catch(() => null);
      const ariaDisabled = await activePostBtn.getAttribute('aria-disabled').catch(() => null);
      const dataDisabled = await activePostBtn.getAttribute('data-disabled').catch(() => null);
      const isPlaywrightDisabled = await activePostBtn.isDisabled().catch(() => false);
      if (
        isDisabledAttr === null &&
        ariaDisabled !== 'true' &&
        dataDisabled !== 'true' &&
        !isPlaywrightDisabled
      ) {
        break;
      }
      this.runtime.socialRun.step = `Uploading & processing on TikTok… (${(wait + 1) * 2}s)`;
      this.emit();
      if (!(await this.sleepWithCheck(2000, token))) return { status: 'stopped' };
    }

    this.runtime.socialRun.step = 'Publishing post';
    this.runtime.currentTargetLabel = 'TikTok: clicking Post';

    await activePostBtn.click({ timeout: 20000 });

    this.runtime.socialRun.step = 'Checking confirmation popups';
    this.runtime.currentTargetLabel = 'TikTok: confirming publish';
    this.log('info', 'Clicked Post button on TikTok — watching for confirmation popups and finalization…');

    // Give TikTok Studio a moment to open any confirmation modal or start submission
    if (!(await this.sleepWithCheck(1800, token))) return { status: 'stopped' };

    let publishConfirmed = false;
    // Poll for up to ~35 seconds for any confirmation dialog or redirect
    for (let wait = 0; wait < 20; wait++) {
      if (this.runId !== token) return { status: 'stopped' };

      const currentUrl = page.url();
      const bodyText = (await page.evaluate(() => document.body?.innerText || '')).toLowerCase();

      // Check if redirected to content manager or explicit success view
      if (
        currentUrl.includes('/tiktokstudio/content') ||
        bodyText.includes('your video has been uploaded') ||
        bodyText.includes('your photo has been uploaded') ||
        bodyText.includes('manage your posts') ||
        bodyText.includes('upload another') ||
        bodyText.includes('تم تحميل') ||
        bodyText.includes('تم نشر')
      ) {
        publishConfirmed = true;
        this.log('success', 'TikTok post published and confirmed cleanly!');
        break;
      }

      // 1. Smart Dialog Handling: Explicitly click "Post now" / "نشر الآن" and NEVER click "Wait for check"
      const modalAction = await page.evaluate(() => {
        const dialogs = document.querySelectorAll('[role="dialog"], div[class*="modal"], div[class*="Dialog"]');
        for (const dlg of dialogs) {
          const dlgText = (dlg.innerText || '').toLowerCase();
          if (
            dlgText.includes('checking') ||
            dlgText.includes('copyright') ||
            dlgText.includes('فحص') ||
            dlgText.includes('review') ||
            dlgText.includes('مراجعة') ||
            dlgText.includes('continue to post') ||
            dlgText.includes('هل تريد المتابعة')
          ) {
            const buttons = Array.from(dlg.querySelectorAll('button, [role="button"]'));
            // Step A: Look for exact "Post now" / "Post anyway" / "نشر الآن"
            for (const btn of buttons) {
              const bText = (btn.innerText || '').trim().toLowerCase();
              if (
                bText.includes('post now') ||
                bText.includes('post anyway') ||
                bText.includes('نشر الآن') ||
                bText.includes('نشر على أي حال') ||
                bText.includes('نشر على أية حال') ||
                bText.includes('publier maintenant')
              ) {
                btn.click();
                return { handled: true, text: bText };
              }
            }
            // Step B: If exact phrase not found, click button that does NOT say "wait" or "after"
            for (const btn of buttons) {
              const bText = (btn.innerText || '').trim().toLowerCase();
              if (
                !bText.includes('wait') &&
                !bText.includes('after') &&
                !bText.includes('انتظار') &&
                !bText.includes('بعد') &&
                !bText.includes('later') &&
                !bText.includes('لاحق') &&
                !bText.includes('cancel') &&
                !bText.includes('إلغاء') &&
                bText.length > 0
              ) {
                btn.click();
                return { handled: true, text: bText };
              }
            }
          }
        }
        return { handled: false };
      }).catch(() => ({ handled: false }));

      if (modalAction && modalAction.handled) {
        this.runtime.socialRun.step = 'Confirming immediate publish';
        this.log('info', `TikTok confirmation popup handled cleanly ("${modalAction.text}") — bypassing review delay.`);
        await this.sleepWithCheck(2000, token);
        continue;
      }

      // 2. Dismiss any informational tour tooltips/guides ("Got it" / "Close")
      const gotItBtn = page
        .locator(
          'div[class*="tooltip"] button:has-text("Got it"), div[class*="joyride"] button:has-text("Got it"), button:has-text("Got it"), button:has-text("حسناً")'
        )
        .first();
      if ((await gotItBtn.count()) > 0 && (await gotItBtn.isVisible().catch(() => false))) {
        await gotItBtn.click({ timeout: 3000 }).catch(() => { });
      }

      if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
    }

    if (!publishConfirmed) {
      this.log('warn', `TikTok: Post button clicked, but no final redirect/confirmation was detected within ~35s (current URL: ${page.url()}).`);
    }

    const firstComment = buildFirstCommentText(settings, 'tiktok');
    if (settings.firstCommentEnabled && firstComment && !dryRun) {
      await this.postFirstCommentOnTikTok(page, firstComment, settings.firstCommentDelaySeconds || 4, token);
    }

    return { status: 'published', postUrl: page.url(), note: 'Submitted on TikTok Studio' };
  },

  async postFirstCommentOnTikTok(page, commentText, delaySeconds = 4, token) {
    if (!commentText || !commentText.trim()) return;
    this.runtime.socialRun.step = 'Writing first comment on TikTok';
    this.runtime.currentTargetLabel = 'TikTok: writing first comment';
    this.log('info', `Waiting ${delaySeconds}s before navigating to post first comment on TikTok…`);
    if (!(await this.sleepWithCheck(delaySeconds * 1000, token))) return;

    try {
      const videoLink = await page
        .evaluate(() => {
          const row = document.querySelector('table tbody tr, [class*="table"] [class*="row"]');
          if (!row) return '';
          const a = row.querySelector('a[href*="/video/"]');
          return a ? a.href : '';
        })
        .catch(() => '');

      if (videoLink) {
        this.log('info', `Opening published TikTok video for first comment: ${videoLink}`);
        await page.goto(videoLink, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => { });
        await this.sleepWithCheck(2500, token);

        const commentBox = page
          .locator(
            '[data-e2e="comment-input"], div[contenteditable="true"][data-e2e="comment-input"], div[contenteditable="true"][role="textbox"], textarea[placeholder*="comment" i]'
          )
          .first();

        if ((await commentBox.count()) > 0) {
          await commentBox.click({ timeout: 6000 });
          await this.sleepWithCheck(500, token);
          await page.keyboard.insertText(commentText.trim());
          await this.sleepWithCheck(600, token);

          const submitBtn = page
            .locator('[data-e2e="comment-post"], button:has-text("Post"), button:has-text("نشر")')
            .first();

          if ((await submitBtn.count()) > 0 && (await submitBtn.isVisible().catch(() => false))) {
            await submitBtn.click({ timeout: 4000 });
          } else {
            await page.keyboard.press('Enter');
          }

          await this.sleepWithCheck(2000, token);
          this.log('success', `TikTok: First comment posted successfully ("${commentText.trim().slice(0, 40)}…")`);
        } else {
          this.log('warn', 'TikTok: Could not locate comment input on video page.');
        }
      } else {
        this.log('info', 'TikTok Studio: Video is queued in content manager. First comment ready for viewing.');
      }
    } catch (err) {
      this.log('warn', `TikTok first comment notice: ${err.message}`);
    }
  }
};
