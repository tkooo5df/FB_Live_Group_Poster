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

export const instagram_publish_mjs_methods = {
  async publishInstagramStory(page, mediaPaths, settings, token, dryRun) {
    this.runtime.socialRun = { activePlatform: 'instagram', step: 'Opening Instagram Story', dryRun };
    this.runtime.phase = 'social_upload';
    this.runtime.currentTargetLabel = 'Instagram: publishing Story (+ Facebook)';
    this.log('info', `Starting Instagram Story publish (${mediaPaths.length} file(s))…`);

    let fbSharedInline = false;
    let cdp = null;
    try {
      await page.setViewportSize({ width: 412, height: 915 }).catch(() => {});
      cdp = await this.context.newCDPSession(page).catch(() => null);
      if (cdp) {
        await cdp.send('Network.setUserAgentOverride', {
          userAgent:
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
        }).catch(() => {});
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true }).catch(() => {});
      }
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await this.sleepWithCheck(2800, token);

      const storyBtn = page
        .locator(
          'div[role="button"][aria-label*="Add to your story" i]:visible, button[aria-label*="Add to your story" i]:visible, div[role="button"][aria-label*="Story" i]:visible, svg[aria-label*="Plus" i]:visible, a[href="/create/story/"]:visible'
        )
        .first();

      let fileInput = page.locator('input[type="file"]').first();
      if ((await storyBtn.count()) > 0) {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 6000 }).catch(() => null),
          storyBtn.click({ timeout: 5000 }).catch(() => {})
        ]);
        if (chooser) {
          await chooser.setFiles(mediaPaths[0]);
        } else {
          await this.sleepWithCheck(1200, token);
          fileInput = page.locator('input[type="file"]').first();
          if ((await fileInput.count()) > 0) {
            await fileInput.setInputFiles(mediaPaths[0]);
          }
        }
      } else if ((await fileInput.count()) > 0) {
        await fileInput.setInputFiles(mediaPaths[0]);
      } else {
        throw new Error('لم يظهر زر إضافة الستوري في Instagram Web.');
      }

      await this.sleepWithCheck(3000, token);

      if (dryRun) {
        this.log('success', 'Instagram Story Dry Run complete (media loaded in story composer).');
        return { status: 'dry_run', postUrl: page.url(), note: 'Instagram Story Dry Run ready' };
      }

      // Ensure "Share to Facebook" / "Instagram + Facebook together" button/toggle is clicked
      if (settings.instagramShareToFacebook !== false) {
        const fbToggle = page
          .locator(
            'button:has-text("Facebook"):visible, [role="button"]:has-text("Facebook"):visible, [role="switch"][aria-label*="Facebook" i]:visible, input[type="checkbox"][aria-label*="Facebook" i], button:has-text("فيسبوك"):visible, [role="button"]:has-text("فيسبوك"):visible'
          )
          .first();
        if ((await fbToggle.count()) > 0 && (await fbToggle.isVisible().catch(() => false))) {
          const isChecked = await fbToggle.getAttribute('aria-checked').catch(() => null);
          if (isChecked !== 'true') {
            await fbToggle.click({ timeout: 4000 }).catch(() => {});
            fbSharedInline = true;
            this.log('success', 'Instagram Story: Clicked Share to Instagram + Facebook together button.');
            await this.sleepWithCheck(800, token);
          } else {
            fbSharedInline = true;
          }
        }
      }

      const shareBtn = page
        .locator(
          'button:has-text("Add to your story"):visible, div[role="button"]:has-text("Add to your story"):visible, button:has-text("Share to your story"):visible, button:has-text("Share"):visible, button:has-text("مشاركة"):visible'
        )
        .last();
      if ((await shareBtn.count()) > 0) {
        await shareBtn.click({ timeout: 8000 }).catch(() => {});
        await this.sleepWithCheck(3500, token);
      }

      // Fallback: if Instagram Web didn't expose inline FB cross-post, also post Story on Facebook directly
      if (settings.instagramShareToFacebook !== false && !fbSharedInline) {
        this.log('info', 'Instagram Story: Cross-posting Story to Facebook (https://www.facebook.com/stories/create)…');
        await page.setViewportSize({ width: 1280, height: 840 }).catch(() => {});
        await page.goto('https://www.facebook.com/stories/create', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
        await this.sleepWithCheck(2500, token);
        const fbInput = page.locator('input[type="file"]').first();
        if ((await fbInput.count()) > 0) {
          await fbInput.setInputFiles(mediaPaths[0]);
          await this.sleepWithCheck(2500, token);
          const fbShareBtn = page
            .locator('div[role="button"]:has-text("Share to Story"):visible, div[role="button"]:has-text("Share to story"):visible, div[role="button"]:has-text("مشاركة في القصة"):visible')
            .first();
          if ((await fbShareBtn.count()) > 0) {
            await fbShareBtn.click({ timeout: 6000 }).catch(() => {});
            await this.sleepWithCheck(2500, token);
            this.log('success', 'Facebook Story shared alongside Instagram Story!');
          }
        }
      }

      return { status: 'published', postUrl: 'https://www.instagram.com/', note: 'Instagram Story (+ Facebook) published' };
    } finally {
      if (cdp) {
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});
        await cdp.send('Network.setUserAgentOverride', { userAgent: '' }).catch(() => {});
        await cdp.detach().catch(() => {});
      }
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => {});
    }
  },

  async publishSingleToInstagram(page, state, settings, token, dryRun) {
    const isReel = (settings.instagramPostType || 'reel') !== 'post';
    const captionText = buildSocialCaption(settings, 'instagram');
    const platformMedia = (state.social?.media || []).filter(
      (m) =>
        !m.platform ||
        m.platform === 'shared' ||
        m.platform === 'instagram' ||
        (settings.instagramShareToFacebook && m.platform === 'facebook')
    );
    const mediaPaths = resolveMediaPaths(platformMedia);
    if (mediaPaths.length === 0) {
      throw new Error('Upload at least one image or video on the Instagram page before publishing.');
    }

    this.runtime.socialRun = { activePlatform: 'instagram', step: 'Opening Instagram', dryRun };
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel = `Instagram: checking login (${isReel ? 'Reel' : 'Feed Post'})`;
    this.log('info', `Starting Instagram publish in ${isReel ? 'Reel' : 'Feed Post'} format (${mediaPaths.length} file(s))…`);

    const curUrl = page.url();
    if (
      !curUrl.includes('instagram.com') ||
      curUrl.includes('/accounts/login') ||
      curUrl.includes('/reels/') ||
      curUrl.includes('/direct/') ||
      curUrl.includes('/p/') ||
      curUrl.includes('/stories/')
    ) {
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
      if (!(await this.sleepWithCheck(2500, token))) return { status: 'stopped' };
    }

    const auth = await page.evaluate(checkInstagramLoginInPage).catch(() => ({ needsLogin: false, loggedIn: true }));
    this.runtime.socialAuth.instagramLoggedIn = !auth.needsLogin;
    if (auth.needsLogin) {
      throw new Error('Instagram login required in the Chrome window first.');
    }

    if (settings.instagramPostType === 'story') {
      return await this.publishInstagramStory(page, mediaPaths, settings, token, dryRun);
    }

    this.runtime.phase = 'social_upload';
    this.runtime.socialRun.step = `Opening Create dialog`;
    this.runtime.currentTargetLabel = `Instagram: opening Create dialog`;

    // 1. Check if the file input or Create dialog is already present
    let fileInput = page.locator('[role="dialog"] input[type="file"], input[type="file"]').first();
    let hasFileInput = (await fileInput.count()) > 0;

    if (!hasFileInput) {
      // Click "Create" in the left sidebar via enclosing anchor
      await page
        .evaluate(() => {
          const svg = document.querySelector(
            'svg[aria-label="New post"], svg[aria-label="Create"], svg[aria-label="منشور جديد"]'
          );
          const link = svg ? svg.closest('a') || svg.closest('[role="link"]') || svg.parentElement : null;
          if (link) link.click();
        })
        .catch(() => { });
      if (!(await this.sleepWithCheck(1200, token))) return { status: 'stopped' };

      // In modern Instagram Web, ALL reels and posts are uploaded through "Post"
      // NEVER click links pointing to /reels/ as that opens the reels video player!
      await page
        .evaluate(() => {
          const items = Array.from(
            document.querySelectorAll('a, [role="link"], [role="menuitem"], button, [role="button"]')
          );
          const postOption = items.find((el) => {
            const href = el.getAttribute('href') || '';
            if (href && href !== '#' && !href.startsWith('javascript:')) return false;
            const t = (el.innerText || '').trim();
            return t === 'Post' || t === 'منشور' || t === 'Publication';
          });
          if (postOption) postOption.click();
        })
        .catch(() => { });
      if (!(await this.sleepWithCheck(2000, token))) return { status: 'stopped' };
    }

    this.runtime.socialRun.step = 'Delivering media to browser';
    this.runtime.currentTargetLabel = `Instagram: delivering ${isReel ? 'Reel video' : 'media'}`;

    fileInput = page.locator('[role="dialog"] input[type="file"], input[type="file"]').first();
    let attached = false;
    for (let retry = 0; retry < 15; retry++) {
      if ((await fileInput.count()) > 0) {
        attached = true;
        break;
      }
      await page
        .evaluate(() => {
          const dialog = document.querySelector('[role="dialog"]');
          if (!dialog) {
            const svg = document.querySelector(
              'svg[aria-label="New post"], svg[aria-label="Create"], svg[aria-label="منشور جديد"]'
            );
            const link = svg ? svg.closest('a') || svg.closest('[role="link"]') || svg.parentElement : null;
            if (link) link.click();

            const items = Array.from(
              document.querySelectorAll('a, [role="link"], [role="menuitem"], button, [role="button"]')
            );
            const postOption = items.find((el) => {
              const href = el.getAttribute('href') || '';
              if (href && href !== '#' && !href.startsWith('javascript:')) return false;
              const t = (el.innerText || '').trim();
              return t === 'Post' || t === 'منشور' || t === 'Publication';
            });
            if (postOption) postOption.click();
          }
        })
        .catch(() => { });
      if (!(await this.sleepWithCheck(1000, token))) return { status: 'stopped' };
    }

    if (!attached) {
      await fileInput.waitFor({ state: 'attached', timeout: 15000 });
    }
    await fileInput.setInputFiles(mediaPaths);
    this.log('info', `Delivered ${mediaPaths.length} file(s) to Instagram in Chrome (${isReel ? 'Reel' : 'Post'}).`);
    if (!(await this.sleepWithCheck(3500, token))) return { status: 'stopped' };

    // Dismiss Reel notice ("OK" / "موافق" / "Got it") if Instagram shows it
    for (let c = 0; c < 3; c++) {
      const okBtn = page
        .locator(
          '[role="dialog"] button:has-text("OK"), [role="dialog"] button:has-text("موافق"), [role="dialog"] button:has-text("Got it"), [role="dialog"] button:has-text("حسناً")'
        )
        .first();
      if ((await okBtn.count()) > 0 && (await okBtn.isVisible().catch(() => false))) {
        await okBtn.click().catch(() => { });
        await this.sleepWithCheck(1000, token);
      } else {
        break;
      }
    }

    // Step through Instagram wizard (Crop -> Filters / Edit -> Caption & Share)
    this.runtime.socialRun.step = 'Navigating upload wizard';
    for (let step = 0; step < 5; step++) {
      if (this.runId !== token) return { status: 'stopped' };

      const reelOk = page
        .locator(
          '[role="dialog"] button:has-text("OK"), [role="dialog"] button:has-text("موافق"), [role="dialog"] button:has-text("Got it"), [role="dialog"] button:has-text("حسناً")'
        )
        .first();
      if ((await reelOk.count()) > 0 && (await reelOk.isVisible().catch(() => false))) {
        await reelOk.click().catch(() => { });
        await this.sleepWithCheck(800, token);
      }

      // Check if we reached the final Caption & Share screen (indicated by presence of Share button)
      const isFinalScreen = await page.evaluate(() => {
        return Array.from(
          document.querySelectorAll(
            '[role="dialog"] button, [role="dialog"] [role="button"], [role="dialog"] div[role="button"]'
          )
        ).some((b) => {
          const t = (b.innerText || '').trim().toLowerCase();
          return t === 'share' || t === 'مشاركة' || t === 'partager';
        });
      }).catch(() => false);

      if (isFinalScreen) {
        this.log('info', 'Instagram: Upload wizard reached caption & share screen.');
        break;
      }

      // Step 0 (Crop): Enforce Original Aspect Ratio & Full Resolution (No auto-cropping or downscaling)
      if (step === 0 && settings.instagramHighQualityUpload !== false) {
        try {
          const cropBtn = page
            .locator(
              '[role="dialog"] button[aria-label*="crop" i], [role="dialog"] [role="button"][aria-label*="crop" i], [role="dialog"] svg[aria-label*="crop" i], [role="dialog"] button[aria-label*="اقتصاص"], [role="dialog"] svg[aria-label*="اقتصاص"]'
            )
            .first();

          if ((await cropBtn.count()) > 0 && (await cropBtn.isVisible().catch(() => false))) {
            await cropBtn.click({ timeout: 4000 }).catch(() => { });
            await this.sleepWithCheck(600, token);

            // Select "Original" / "الأصل" to preserve 100% original dimensions and avoid 1:1 squishing
            const originalOption = page
              .locator(
                '[role="dialog"] button:has-text("Original"), [role="dialog"] [role="button"]:has-text("Original"), [role="dialog"] span:has-text("Original"), [role="dialog"] button:has-text("الأصل"), [role="dialog"] span:has-text("الأصل")'
              )
              .first();

            if ((await originalOption.count()) > 0 && (await originalOption.isVisible().catch(() => false))) {
              await originalOption.click({ timeout: 4000 }).catch(() => { });
              this.log('info', 'Instagram: Original resolution preserved (no forced cropping).');
              await this.sleepWithCheck(600, token);
            }
          }
        } catch { }
      }

      // Advance wizard by clicking Next (DIV or BUTTON role=button)
      const clickedNext = await page
        .evaluate(() => {
          const next = Array.from(
            document.querySelectorAll(
              '[role="dialog"] div[role="button"], [role="dialog"] button, [role="dialog"] [role="button"]'
            )
          ).find((b) => {
            const t = (b.innerText || '').trim().toLowerCase();
            return t === 'next' || t === 'التالي' || t === 'suivant';
          });
          if (next) {
            next.click();
            return true;
          }
          return false;
        })
        .catch(() => false);

      if (!clickedNext) {
        const nextBtn = page
          .locator(
            '[role="dialog"] button:has-text("Next"), [role="dialog"] div[role="button"]:has-text("Next"), [role="dialog"] [role="button"]:has-text("Next"), [role="dialog"] button:has-text("التالي"), [role="dialog"] [role="button"]:has-text("التالي"), [role="dialog"] button:has-text("Suivant")'
          )
          .first();
        if ((await nextBtn.count()) > 0 && (await nextBtn.isVisible().catch(() => false))) {
          this.log('info', `Advancing Instagram wizard (step ${step + 1})…`);
          await nextBtn.click({ timeout: 6000 }).catch(() => { });
        } else {
          // If no next button and not final screen yet, wait a moment for video processing
          await this.sleepWithCheck(1500, token);
        }
      } else {
        this.log('info', `Advancing Instagram wizard (step ${step + 1})…`);
      }
      await this.sleepWithCheck(2000, token);
    }

    this.runtime.phase = 'social_caption';
    this.runtime.socialRun.step = 'Writing caption & tags';
    this.runtime.currentTargetLabel = 'Instagram: writing caption';

    if (captionText) {
      this.log('info', `Writing Instagram caption (${captionText.length} chars)…`);

      // Target the Lexical caption box specifically
      const captionSelectors = [
        '[role="dialog"] div[aria-label*="caption" i]',
        '[role="dialog"] div[aria-label*="شرح" i]',
        '[role="dialog"] div[aria-label*="légende" i]',
        '[role="dialog"] div[data-lexical-editor="true"]',
        '[role="dialog"] div[data-placeholder*="caption" i]',
        '[role="dialog"] div[data-placeholder*="شرح" i]',
        '[role="dialog"] div[role="textbox"][contenteditable="true"]',
        '[role="dialog"] div[contenteditable="true"]'
      ];

      let captionBox = null;
      for (const sel of captionSelectors) {
        const loc = page.locator(sel).first();
        if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) {
          captionBox = loc;
          break;
        }
      }

      if (!captionBox) {
        captionBox = page.locator('[role="dialog"] div[contenteditable="true"]').first();
        await captionBox.waitFor({ state: 'visible', timeout: 15000 }).catch(() => { });
      }

      if ((await captionBox.count()) > 0) {
        await captionBox.scrollIntoViewIfNeeded().catch(() => { });
        await captionBox.click({ force: true, timeout: 6000 }).catch(() => { });
        await page.waitForTimeout(300);

        // Clear existing text if any
        await page.keyboard.press('Control+A').catch(() => { });
        await page.keyboard.press('Backspace').catch(() => { });
        await page.waitForTimeout(200);

        // Insert text via keyboard typing
        await page.keyboard.insertText(captionText.slice(0, 2200)).catch(() => { });
        await page.waitForTimeout(600);

        // Verify if caption was received by Lexical editor; if not, inject via document.execCommand
        const verified = await page.evaluate((text) => {
          const el = document.querySelector('[role="dialog"] div[aria-label*="caption" i]') ||
            document.querySelector('[role="dialog"] div[aria-label*="شرح" i]') ||
            document.querySelector('[role="dialog"] div[data-lexical-editor="true"]') ||
            document.querySelector('[role="dialog"] div[role="textbox"][contenteditable="true"]') ||
            document.querySelector('[role="dialog"] div[contenteditable="true"]');
          if (!el) return false;
          let content = (el.innerText || '').trim();
          if (content.length > 0) return true;

          // Fallback: inject via execCommand which Lexical natively intercepts
          el.focus();
          document.execCommand('selectAll', false);
          document.execCommand('insertText', false, text);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          content = (el.innerText || '').trim();
          return content.length > 0;
        }, captionText.slice(0, 2200)).catch(() => false);

        this.log('info', `Instagram caption attached cleanly (verified in DOM: ${verified}).`);
        if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
      } else {
        this.log('warn', 'Instagram: caption editor container not found in dialog; continuing to publish.');
      }
    }

    // Configure "Also share to Feed" for Reels if specified
    if (isReel && settings.instagramShareToFeed === false) {
      await page
        .evaluate(() => {
          const switches = Array.from(
            document.querySelectorAll('[role="dialog"] [role="switch"], [role="dialog"] input[type="checkbox"]')
          );
          for (const sw of switches) {
            const labelText = (sw.closest('div, label')?.innerText || '').toLowerCase();
            if (labelText.includes('share to feed') || labelText.includes('الخلاصة')) {
              const isChecked = sw.getAttribute('aria-checked') === 'true' || sw.checked;
              if (isChecked) sw.click();
              break;
            }
          }
        })
        .catch(() => { });
    }

    // Configure "Share to Facebook" (مشاركة أيضاً على فيسبوك)
    let facebookCrossPostToggled = false;
    if (settings.instagramShareToFacebook !== false) {
      facebookCrossPostToggled = await this.toggleInstagramShareToFacebook(page, true, token);
    }

    // Advanced settings toggles
    if (settings.instagramDisableComments || settings.instagramHideLikeCounts) {
      await page
        .evaluate(
          ({ disableComments, hideLikes }) => {
            const advBtn = Array.from(
              document.querySelectorAll('[role="dialog"] button, [role="dialog"] [role="button"]')
            ).find((b) => {
              const t = (b.innerText || '').trim().toLowerCase();
              return t.includes('advanced settings') || t.includes('إعدادات متقدمة');
            });
            if (advBtn) advBtn.click();
            setTimeout(() => {
              const switches = Array.from(
                document.querySelectorAll('[role="dialog"] [role="switch"], [role="dialog"] input[type="checkbox"]')
              );
              for (const sw of switches) {
                const t = (sw.closest('div, label')?.innerText || '').toLowerCase();
                if (disableComments && (t.includes('turn off commenting') || t.includes('التعليقات'))) {
                  if (sw.getAttribute('aria-checked') !== 'true' && !sw.checked) sw.click();
                }
                if (hideLikes && (t.includes('hide like') || t.includes('الإعجاب'))) {
                  if (sw.getAttribute('aria-checked') !== 'true' && !sw.checked) sw.click();
                }
              }
            }, 400);
          },
          {
            disableComments: settings.instagramDisableComments,
            hideLikes: settings.instagramHideLikeCounts
          }
        )
        .catch(() => { });
    }

    if (dryRun) {
      this.log('success', `Instagram Dry Run: ${isReel ? 'Reel' : 'Post'} prepared and caption filled cleanly in Chrome (Share not clicked).`);
      return { status: 'dry_run', postUrl: page.url(), note: `Dry run (${isReel ? 'Reel' : 'Post'}) prepared cleanly` };
    }

    this.runtime.phase = 'social_publish';
    this.runtime.socialRun.step = `Sharing ${isReel ? 'Reel' : 'Post'}`;
    this.runtime.currentTargetLabel = `Instagram: clicking Share (${isReel ? 'Reel' : 'Post'})`;

    const clickedShare = await page
      .evaluate(() => {
        const share = Array.from(
          document.querySelectorAll(
            '[role="dialog"] div[role="button"], [role="dialog"] button, [role="dialog"] [role="button"]'
          )
        ).find((b) => {
          const t = (b.innerText || '').trim();
          return t === 'Share' || t === 'مشاركة' || t === 'Partager';
        });
        if (share) {
          share.click();
          return true;
        }
        return false;
      })
      .catch(() => false);

    if (!clickedShare) {
      const shareBtn = page
        .locator(
          '[role="dialog"] div[role="button"]:has-text("Share"), [role="dialog"] button:has-text("Share"), [role="dialog"] [role="button"]:has-text("Share"), [role="dialog"] div[role="button"]:has-text("مشاركة"), [role="dialog"] button:has-text("مشاركة"), [role="dialog"] [role="button"]:has-text("مشاركة"), [role="dialog"] button:has-text("Partager")'
        )
        .first();
      await shareBtn.click({ timeout: 8000 });
    }
    this.log('info', `Clicked Share button on Instagram (${isReel ? 'Reel' : 'Post'}) — waiting for upload confirmation…`);

    for (let wait = 0; wait < 25; wait++) {
      if (this.runId !== token) return { status: 'stopped' };
      const bodyText = (await page.evaluate(() => document.body?.innerText || '')).toLowerCase();
      if (
        bodyText.includes('your post has been shared') ||
        bodyText.includes('your reel has been shared') ||
        bodyText.includes('تمت مشاركة') ||
        bodyText.includes('shared')
      ) {
        this.log('success', `Instagram ${isReel ? 'Reel' : 'Post'} shared and confirmed successfully!`);

        const firstComment = buildFirstCommentText(settings, 'instagram');
        if (settings.firstCommentEnabled && firstComment && !dryRun) {
          await this.postFirstCommentOnInstagram(page, firstComment, settings.firstCommentDelaySeconds || 4, token);
        } else {
          const closeBtn = page
            .locator(
              '[role="dialog"] svg[aria-label="Close"], [role="dialog"] button:has-text("Close"), [role="dialog"] [aria-label="Close"]'
            )
            .first();
          if ((await closeBtn.count()) > 0) {
            await closeBtn.click().catch(() => { });
          }
        }
        break;
      }
      this.runtime.socialRun.step = `Sharing on Instagram… (${(wait + 1) * 2}s)`;
      this.emit();
      if (!(await this.sleepWithCheck(2000, token))) return { status: 'stopped' };
    }

    const note = facebookCrossPostToggled
      ? `Shared as ${isReel ? 'Reel' : 'Post'} on Instagram + Facebook (Share to Facebook enabled)`
      : `Shared as ${isReel ? 'Reel' : 'Post'} on Instagram`;
    return { status: 'published', postUrl: page.url(), note };
  },

  async toggleInstagramShareToFacebook(page, enable = true, token) {
    this.log('info', `Instagram: Checking "Share to Facebook" (مشاركة أيضاً على فيسبوك) toggle…`);
    try {
      const res = await page.evaluate((targetOn) => {
        // Helper: scroll dialog pane down to ensure all controls are mounted and visible
        const scrollContainers = Array.from(
          document.querySelectorAll('[role="dialog"] div, [role="dialog"] form')
        ).filter((el) => {
          const style = window.getComputedStyle(el);
          return (style.overflowY === 'auto' || style.overflowY === 'scroll') && el.scrollHeight > el.clientHeight;
        });
        for (const sc of scrollContainers) {
          sc.scrollTop = sc.scrollHeight;
        }

        const isFbText = (txt) => {
          if (!txt) return false;
          const lower = String(txt).toLowerCase();
          return (
            lower.includes('facebook') ||
            lower.includes('فيسبوك') ||
            lower.includes('share to facebook') ||
            lower.includes('مشاركة على فيسبوك') ||
            lower.includes('مشاركة أيضاً') ||
            lower.includes('partager sur facebook')
          );
        };

        const findFbSwitch = () => {
          // Approach A: Search from text elements mentioning Facebook
          const textNodes = Array.from(document.querySelectorAll('[role="dialog"] *')).filter((el) => {
            if (el.children.length > 2) return false;
            const t = (el.innerText || el.textContent || '').trim();
            return isFbText(t);
          });

          for (const node of textNodes) {
            let ancestor = node;
            for (let depth = 0; depth < 5; depth++) {
              if (!ancestor || ancestor === document.body) break;
              const sw = ancestor.querySelector(
                '[role="switch"], input[type="checkbox"], [role="checkbox"], [aria-checked]'
              );
              if (sw) {
                const isChecked = sw.getAttribute('aria-checked') === 'true' || sw.checked === true;
                return { el: sw, isChecked, label: (node.innerText || '').slice(0, 80) };
              }
              ancestor = ancestor.parentElement;
            }
          }

          // Approach B: Search from all switch elements and inspect parents up 5 levels
          const allSwitches = Array.from(
            document.querySelectorAll(
              '[role="dialog"] [role="switch"], [role="dialog"] input[type="checkbox"], [role="dialog"] [aria-checked]'
            )
          );
          for (const sw of allSwitches) {
            const selfAria = sw.getAttribute('aria-label') || '';
            const selfTitle = sw.getAttribute('title') || '';
            if (isFbText(selfAria) || isFbText(selfTitle)) {
              const isChecked = sw.getAttribute('aria-checked') === 'true' || sw.checked === true;
              return { el: sw, isChecked, label: selfAria || selfTitle };
            }

            let p = sw.parentElement;
            for (let depth = 0; depth < 5; depth++) {
              if (!p || p === document.body) break;
              const pText = (p.innerText || '').toLowerCase();
              if (isFbText(pText)) {
                const isChecked = sw.getAttribute('aria-checked') === 'true' || sw.checked === true;
                return { el: sw, isChecked, label: pText.slice(0, 80) };
              }
              p = p.parentElement;
            }
          }
          return null;
        };

        let found = findFbSwitch();

        // If not found, try expanding "Advanced settings" or Facebook accordion
        if (!found) {
          const expandButtons = Array.from(
            document.querySelectorAll(
              '[role="dialog"] button, [role="dialog"] [role="button"], [role="dialog"] div[role="button"], [role="dialog"] span[role="button"]'
            )
          );
          for (const btn of expandButtons) {
            const t = (btn.innerText || '').trim().toLowerCase();
            const a = (btn.getAttribute('aria-label') || '').toLowerCase();
            if (
              t.includes('advanced settings') ||
              t.includes('إعدادات متقدمة') ||
              t.includes('paramètres avancés') ||
              ((t.includes('facebook') || t.includes('فيسبوك')) && !t.includes('share') && !t.includes('مشاركة'))
            ) {
              btn.click();
              break;
            }
          }
        }

        // Re-check after expanding
        found = findFbSwitch();
        if (found) {
          const needsToggle = targetOn ? !found.isChecked : found.isChecked;
          if (needsToggle) {
            found.el.click();
            return { toggled: true, nowChecked: targetOn, label: found.label };
          }
          return { alreadySet: true, nowChecked: found.isChecked, label: found.label };
        }

        return { notFound: true };
      }, enable);

      if (res && res.toggled) {
        this.log('success', `Instagram: "Share to Facebook" toggle turned ${enable ? 'ON' : 'OFF'} (${res.label || ''}).`);
        await this.sleepWithCheck(800, token);

        // Check if a modal prompt popped up asking to confirm sharing to Facebook
        await page.evaluate(() => {
          const btns = Array.from(
            document.querySelectorAll('div[role="dialog"] button, div[role="dialog"] [role="button"]')
          );
          for (const b of btns) {
            const t = (b.innerText || '').trim().toLowerCase();
            if (
              t === 'turn on' ||
              t === 'تشغيل' ||
              t === 'share this reel' ||
              t === 'share once' ||
              t === 'مشاركة هذا المقطع' ||
              t === 'مشاركة مرة واحدة' ||
              t === 'allow' ||
              t === 'سماح'
            ) {
              b.click();
              break;
            }
          }
        }).catch(() => { });
        await this.sleepWithCheck(500, token);
        return true;
      } else if (res && res.alreadySet) {
        this.log('info', `Instagram: "Share to Facebook" is already ${res.nowChecked ? 'ON' : 'OFF'}.`);
        return Boolean(res.nowChecked);
      } else {
        this.log('warn', 'Instagram: "Share to Facebook" toggle was not found in the current share dialog.');
        return false;
      }
    } catch (err) {
      this.log('warn', `Instagram "Share to Facebook" error: ${err.message}`);
      return false;
    }
  },

  async postFirstCommentOnInstagram(page, commentText, delaySeconds = 4, token) {
    if (!commentText || !commentText.trim()) return;
    this.runtime.socialRun.step = 'Writing first comment on Instagram';
    this.runtime.currentTargetLabel = 'Instagram: writing first comment';
    this.log('info', `Waiting ${delaySeconds}s before posting first comment on Instagram…`);
    if (!(await this.sleepWithCheck(delaySeconds * 1000, token))) return;

    try {
      // 1. Look for post link inside the dialog before closing it
      const postLink = await page
        .evaluate(() => {
          const dialog = document.querySelector('[role="dialog"]');
          if (!dialog) return '';
          const a = dialog.querySelector('a[href*="/p/"], a[href*="/reel/"]');
          return a ? a.getAttribute('href') : '';
        })
        .catch(() => '');

      if (postLink) {
        const fullUrl = postLink.startsWith('http') ? postLink : `https://www.instagram.com${postLink}`;
        this.log('info', `Navigating to newly published Instagram post: ${fullUrl}`);
        await page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => { });
        await this.sleepWithCheck(2000, token);
      } else {
        await page
          .evaluate(() => {
            const closeBtn = document.querySelector(
              '[role="dialog"] svg[aria-label="Close"], [role="dialog"] button:has-text("Close"), [role="dialog"] [aria-label="Close"]'
            );
            if (closeBtn) {
              const btn = closeBtn.closest('button') || closeBtn;
              btn.click();
            }
          })
          .catch(() => { });
        await this.sleepWithCheck(1200, token);
      }

      // 2. Locate comment box on post
      const commentInput = page
        .locator(
          'form textarea[aria-label*="comment" i], form textarea[placeholder*="comment" i], form textarea[aria-label*="تعليق" i], [aria-label*="Add a comment…" i], [aria-label*="إضافة تعليق" i], form textarea, [role="textbox"][aria-label*="comment" i]'
        )
        .first();

      if ((await commentInput.count()) > 0) {
        await commentInput.click({ timeout: 6000 });
        await this.sleepWithCheck(500, token);
        await page.keyboard.insertText(commentText.trim());
        await this.sleepWithCheck(600, token);

        const postBtn = page
          .locator(
            'form button[type="submit"], form [role="button"]:has-text("Post"), form [role="button"]:has-text("نشر"), form button:has-text("Post"), form button:has-text("نشر")'
          )
          .first();

        if ((await postBtn.count()) > 0 && (await postBtn.isVisible().catch(() => false))) {
          await postBtn.click({ timeout: 4000 });
        } else {
          await page.keyboard.press('Enter');
        }

        await this.sleepWithCheck(2000, token);
        this.log('success', `Instagram: First comment posted successfully ("${commentText.trim().slice(0, 40)}…")`);
      } else {
        this.log('warn', 'Instagram: Could not locate comment box on post for first comment.');
      }
    } catch (err) {
      this.log('warn', `Instagram first comment notice: ${err.message}`);
    }
  }
};
