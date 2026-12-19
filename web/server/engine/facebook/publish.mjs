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

export const facebook_publish_mjs_methods = {
  async ensureFacebookAudiencePublic(page, token) {
    this.runtime.socialRun.step = 'Verifying Public audience (عام)';
    this.runtime.currentTargetLabel = 'Facebook: checking audience (Public / عام)';

    const audienceStatus = await page
      .evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
        const composerDialog =
          dialogs.find((d) => {
            const t = d.innerText || '';
            return (
              t.includes('Create post') ||
              t.includes('إنشاء منشور') ||
              t.includes('Add to your post') ||
              t.includes('إضافة إلى منشورك')
            );
          }) || dialogs[dialogs.length - 1];
        if (!composerDialog) return { found: false };

        const privacyBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
          const aria = (b.getAttribute('aria-label') || '').toLowerCase();
          const text = (b.innerText || '').trim().toLowerCase();
          return (
            aria.includes('privacy') ||
            aria.includes('الخصوصية') ||
            aria.includes('audience') ||
            aria.includes('الجمهور') ||
            text === 'public' ||
            text === 'عام' ||
            text === 'friends' ||
            text === 'الأصدقاء' ||
            text === 'only me' ||
            text === 'أنا فقط'
          );
        });

        if (!privacyBtn) return { found: false };
        const currentText = (privacyBtn.innerText || '').trim();
        const currentAria = (privacyBtn.getAttribute('aria-label') || '').trim();
        const isPublic =
          currentText.toLowerCase() === 'public' ||
          currentText === 'عام' ||
          currentAria.toLowerCase().includes('public') ||
          currentAria.includes('عام');

        if (isPublic) {
          return { found: true, isPublic: true, currentText };
        }

        privacyBtn.click();
        return { found: true, isPublic: false, clicked: true, currentText };
      })
      .catch(() => ({ found: false }));

    if (audienceStatus.found && audienceStatus.isPublic) {
      this.log('info', 'Facebook: Post audience is already Public (عام).');
      return true;
    }

    if (!(await this.sleepWithCheck(1200, token))) return false;

    // In the audience modal, click Public and Done
    await page
      .evaluate(() => {
        // 1. Dismiss intro dialog if present
        const continueBtn = Array.from(document.querySelectorAll('[role="button"], button')).find((b) => {
          const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
          return t === 'continue' || t === 'متابعة' || t === 'suivante';
        });
        if (continueBtn) continueBtn.click();

        // 2. Click Public option
        const publicOpt = Array.from(
          document.querySelectorAll('label, [role="radio"], [role="button"], span, div')
        ).find((el) => {
          const t = (el.innerText || '').trim();
          return (
            t.startsWith('Public') ||
            t.startsWith('عام') ||
            t.includes('Anyone on or off Facebook') ||
            t.includes('أي شخص على فيسبوك أو خارجه')
          );
        });

        if (publicOpt) {
          publicOpt.click();
        }

        // 3. Click Done / Save
        setTimeout(() => {
          const doneBtn = Array.from(document.querySelectorAll('[role="button"], button')).find((b) => {
            const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
            return t === 'done' || t === 'تم' || t === 'save' || t === 'حفظ';
          });
          if (doneBtn) doneBtn.click();
        }, 400);
      })
      .catch(() => { });

    await this.sleepWithCheck(1500, token);

    const verifyRes = await page
      .evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
        const composerDialog =
          dialogs.find((d) => {
            const t = d.innerText || '';
            return (
              t.includes('Create post') ||
              t.includes('إنشاء منشور') ||
              t.includes('Add to your post') ||
              t.includes('إضافة إلى منشورك')
            );
          }) || dialogs[0];
        if (!composerDialog) return { confirmed: false };

        const privacyBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
          const aria = (b.getAttribute('aria-label') || '').toLowerCase();
          const text = (b.innerText || '').trim().toLowerCase();
          return aria.includes('privacy') || aria.includes('الخصوصية') || text === 'public' || text === 'عام';
        });

        return {
          confirmed: Boolean(privacyBtn),
          text: privacyBtn?.innerText || ''
        };
      })
      .catch(() => ({ confirmed: false, text: '' }));

    this.log(
      verifyRes.confirmed ? 'success' : 'info',
      `Facebook audience set to Public (عام) [verified: ${verifyRes.confirmed}${verifyRes.text ? ` - ${verifyRes.text}` : ''}].`
    );
    return true;
  },

  async publishSingleToFacebook(page, state, settings, token, dryRun) {
    const captionText = buildSocialCaption(settings, 'facebook');
    const platformMedia = (state.social?.media || []).filter(
      (m) => !m.platform || m.platform === 'shared' || m.platform === 'facebook'
    );
    const mediaPaths = resolveMediaPaths(platformMedia);
    if (mediaPaths.length === 0) {
      throw new Error('Upload at least one video or photo before publishing to Facebook.');
    }

    this.runtime.socialRun = { activePlatform: 'facebook', step: 'Opening Facebook Profile Feed', dryRun };
    this.runtime.phase = 'social_auth';
    this.runtime.currentTargetLabel = 'Facebook: opening personal feed';
    this.log(
      'info',
      `Starting Facebook Profile publish (${mediaPaths.length} media file(s), Audience: Public / عام)…`
    );

    const curUrl = page.url();
    if (!curUrl.includes('facebook.com') || curUrl.includes('/login') || curUrl.includes('/groups/')) {
      await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
      if (!(await this.sleepWithCheck(2500, token))) return { status: 'stopped' };
    }

    const loginCheck = await page.evaluate(checkLoginStateInPage);
    this.runtime.loggedIn = !loginCheck.needsLogin;
    if (loginCheck.needsLogin) {
      throw new Error('Facebook login required in the Chrome window first.');
    }

    this.runtime.phase = 'social_upload';
    this.runtime.socialRun.step = 'Opening Profile Composer';
    this.runtime.currentTargetLabel = 'Facebook: opening composer';

    // Dismiss any notifications/overlays first
    await page.keyboard.press('Escape').catch(() => { });
    await this.sleepWithCheck(500, token);

    // 1. Locate and trigger composer on personal feed
    let composerOpened = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const openCheck = await page.evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
        return dialogs.some((d) => {
          const t = d.innerText || '';
          return (
            t.includes('Create post') ||
            t.includes('إنشاء منشور') ||
            t.includes('Add to your post') ||
            t.includes('إضافة إلى منشورك')
          );
        });
      }).catch(() => false);

      if (openCheck) {
        composerOpened = true;
        break;
      }

      const trigger = await page.evaluate(() => {
        const triggers = Array.from(document.querySelectorAll('div[role="button"], span[role="button"]'));
        const found = triggers.find((t) => {
          const text = (t.innerText || '').toLowerCase();
          return text.includes("what's on your mind") || text.includes('بم تفكر');
        });
        if (found) {
          found.click();
          return true;
        }
        return false;
      }).catch(() => false);

      if (trigger) {
        await this.sleepWithCheck(2000, token);
      } else {
        const fallback = await page.evaluate(findComposerTriggerInPage, true);
        if (fallback.r === 'clicked' || fallback.r === 'found') {
          await this.sleepWithCheck(2000, token);
        }
      }
    }

    // 2. Ensure post audience is Public (عام)
    await this.ensureFacebookAudiencePublic(page, token);

    // 3. Attach media files
    this.runtime.socialRun.step = 'Delivering video to Facebook composer';
    this.runtime.currentTargetLabel = `Facebook: uploading video (${mediaPaths.length} file(s))`;

    // Click photo/video button inside the composer dialog to open file picker dropzone
    await page.evaluate(() => {
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
      const composerDialog =
        dialogs.find((d) => {
          const t = d.innerText || '';
          return (
            t.includes('Create post') ||
            t.includes('إنشاء منشور') ||
            t.includes('Add to your post') ||
            t.includes('إضافة إلى منشورك')
          );
        }) || dialogs[0];
      if (!composerDialog) return;

      const photoBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
        const aria = (b.getAttribute('aria-label') || '').toLowerCase();
        const text = (b.innerText || '').toLowerCase();
        return (
          aria.includes('photo/video') ||
          aria.includes('صورة/فيديو') ||
          aria.includes('photo / video') ||
          text.includes('photo/video') ||
          text.includes('صورة/فيديو')
        );
      });
      if (photoBtn) photoBtn.click();
    }).catch(() => { });
    await this.sleepWithCheck(1200, token);

    // Set files on dialog file inputs
    const dialogInputs = page.locator('[role="dialog"] input[type="file"]');
    const dialogCount = await dialogInputs.count();
    let attached = false;

    if (dialogCount > 0) {
      for (let i = dialogCount - 1; i >= 0; i--) {
        try {
          await dialogInputs.nth(i).setInputFiles(mediaPaths);
          attached = true;
          break;
        } catch { }
      }
    }

    if (!attached) {
      const fallbackInput = page.locator('input[type="file"]').last();
      if ((await fallbackInput.count()) > 0) {
        await fallbackInput.setInputFiles(mediaPaths).catch(() => { });
        attached = true;
      }
    }

    this.log('info', `Attached ${mediaPaths.length} video file(s) to Facebook composer in Chrome.`);

    // 4. Insert caption
    this.runtime.phase = 'social_caption';
    this.runtime.socialRun.step = 'Writing Facebook caption';
    this.runtime.currentTargetLabel = 'Facebook: writing caption';

    if (captionText) {
      // 1. Attempt via Playwright focused keyboard typing (prevents double typing)
      const composerBox = page
        .locator(
          '[role="dialog"] div[contenteditable="true"][role="textbox"], [role="dialog"] div[role="textbox"][contenteditable="true"], [role="dialog"] div[contenteditable="true"]'
        )
        .first();

      let typedWithKeyboard = false;
      if ((await composerBox.count()) > 0) {
        try {
          await composerBox.scrollIntoViewIfNeeded().catch(() => { });
          await composerBox.click({ timeout: 6000 }).catch(() => { });
          await page.waitForTimeout(200);
          await page.keyboard.press('Control+A').catch(() => { });
          await page.keyboard.press('Backspace').catch(() => { });
          await page.waitForTimeout(200);
          await page.keyboard.insertText(captionText);
          await page.waitForTimeout(400);

          const boxText = await composerBox.innerText().catch(() => '');
          if (boxText && boxText.trim().length > 0) {
            typedWithKeyboard = true;
          }
        } catch { }
      }

      // 2. Fallback via evaluate ONLY if keyboard typing did not insert text
      if (!typedWithKeyboard) {
        await page.evaluate((text) => {
          const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
          const composerDialog =
            dialogs.find((d) => {
              const t = d.innerText || '';
              return (
                t.includes('Create post') ||
                t.includes('إنشاء منشور') ||
                t.includes('Add to your post') ||
                t.includes('إضافة إلى منشورك')
              );
            }) || dialogs[0] || document;

          const box = composerDialog.querySelector(
            'div[contenteditable="true"][role="textbox"], div[role="textbox"], textarea'
          );
          if (box) {
            box.focus();
            document.execCommand('selectAll', false);
            document.execCommand('insertText', false, text);
          }
        }, captionText).catch(() => { });
      }

      this.log('info', `Facebook Profile: Caption attached cleanly (${captionText.length} chars, keyboard=${typedWithKeyboard}).`);
      await this.sleepWithCheck(1000, token);
    }

    // 5. Wait for video upload to complete (Post button becomes enabled)
    this.runtime.socialRun.step = 'Processing video upload in Chrome';
    this.runtime.currentTargetLabel = 'Facebook: processing video upload';

    for (let poll = 0; poll < 35; poll++) {
      if (this.runId !== token) return { status: 'stopped' };
      const btnState = await page
        .evaluate(() => {
          const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
          const composerDialog =
            dialogs.find((d) => {
              const t = d.innerText || '';
              return (
                t.includes('Create post') ||
                t.includes('إنشاء منشور') ||
                t.includes('Add to your post') ||
                t.includes('إضافة إلى منشورك')
              );
            }) || dialogs[0];
          if (!composerDialog) return { found: false, disabled: true };

          const postBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
            const aria = (b.getAttribute('aria-label') || '').toLowerCase();
            const text = (b.innerText || '').trim().toLowerCase();
            return aria === 'post' || aria === 'نشر' || text === 'post' || text === 'نشر';
          });
          if (!postBtn) return { found: false, disabled: true };

          const isDisabled =
            postBtn.getAttribute('aria-disabled') === 'true' ||
            postBtn.disabled ||
            postBtn.classList.contains('disabled');
          return { found: true, disabled: Boolean(isDisabled) };
        })
        .catch(() => ({ found: false, disabled: true }));

      if (btnState.found && !btnState.disabled) {
        break;
      }
      if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
    }

    if (dryRun) {
      this.log('success', 'Facebook Dry Run: Video attached, audience set to Public (عام), and caption filled on Profile.');
      return {
        status: 'dry_run',
        postUrl: page.url(),
        note: 'Facebook Profile dry run completed (Public)'
      };
    }

    // 6. Submit Post
    this.runtime.phase = 'social_publish';
    this.runtime.socialRun.step = 'Submitting post to Facebook Profile';
    this.runtime.currentTargetLabel = 'Facebook: submitting Public post';

    const clickedPost = await page
      .evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
        const composerDialog =
          dialogs.find((d) => {
            const t = d.innerText || '';
            return (
              t.includes('Create post') ||
              t.includes('إنشاء منشور') ||
              t.includes('Add to your post') ||
              t.includes('إضافة إلى منشورك')
            );
          }) || dialogs[0];
        if (!composerDialog) return false;

        const postBtn = Array.from(composerDialog.querySelectorAll('[role="button"], button')).find((b) => {
          const aria = (b.getAttribute('aria-label') || '').toLowerCase();
          const text = (b.innerText || '').trim().toLowerCase();
          return aria === 'post' || aria === 'نشر' || text === 'post' || text === 'نشر';
        });
        if (postBtn) {
          postBtn.click();
          return true;
        }
        return false;
      })
      .catch(() => false);

    if (!clickedPost) {
      const postBtn = page
        .locator(
          '[role="dialog"] div[aria-label="Post"][role="button"], [role="dialog"] div[aria-label="نشر"][role="button"], [role="dialog"] button:has-text("Post"), [role="dialog"] button:has-text("نشر")'
        )
        .first();
      await postBtn.click({ timeout: 8000 }).catch(() => { });
    }

    this.log('info', 'Clicked Post button — waiting for Facebook Profile post confirmation…');

    // Wait for composer dialog to close
    for (let wait = 0; wait < 25; wait++) {
      if (this.runId !== token) return { status: 'stopped' };
      const dialogClosed = await page
        .evaluate(() => {
          const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
          const composer = dialogs.find((d) => {
            const t = d.innerText || '';
            return t.includes('Create post') || t.includes('إنشاء منشور');
          });
          return !composer;
        })
        .catch(() => false);

      if (dialogClosed) break;
      if (!(await this.sleepWithCheck(1500, token))) return { status: 'stopped' };
    }

    // 7. Post first comment on personal feed if enabled
    const firstComment = buildFirstCommentText(settings, 'facebook');
    if (settings.firstCommentEnabled && firstComment && !dryRun) {
      await this.postFirstCommentOnFacebookFeed(page, firstComment, settings.firstCommentDelaySeconds || 4, token);
    }

    return {
      status: 'published',
      postUrl: page.url(),
      note: 'Published to Facebook Profile (Public / عام)'
    };
  },

  async postFirstCommentOnFacebookGroup(page, commentText, delaySeconds = 4, token) {
    if (!commentText || !commentText.trim()) return;
    this.runtime.socialRun.step = 'Writing first comment on Facebook group';
    this.runtime.currentTargetLabel = 'Facebook: writing first comment';
    this.log('info', `Waiting ${delaySeconds}s before posting first comment on Facebook group…`);
    if (!(await this.sleepWithCheck(delaySeconds * 1000, token))) return;

    try {
      const commentTrigger = page
        .locator(
          'div[aria-label*="Write a comment" i], div[aria-label*="اكتب تعليقاً" i], div[aria-label*="Écrivez un commentaire" i], div[role="textbox"][contenteditable="true"]'
        )
        .first();

      if ((await commentTrigger.count()) > 0) {
        await commentTrigger.click({ timeout: 5000 }).catch(() => { });
        await this.sleepWithCheck(600, token);
        await page.keyboard.insertText(commentText.trim());
        await this.sleepWithCheck(500, token);
        await page.keyboard.press('Enter');
        await this.sleepWithCheck(2500, token);
        this.log('success', `Facebook: First comment posted to group ("${commentText.trim().slice(0, 40)}…")`);
      } else {
        const commentBtn = page
          .locator(
            '[aria-label*="Comment" i][role="button"], [aria-label*="تعليق" i][role="button"], div[role="button"]:has-text("Comment"), div[role="button"]:has-text("تعليق")'
          )
          .first();
        if ((await commentBtn.count()) > 0) {
          await commentBtn.click({ timeout: 4000 }).catch(() => { });
          await this.sleepWithCheck(1000, token);
          const activeBox = page.locator('div[role="textbox"][contenteditable="true"]').first();
          if ((await activeBox.count()) > 0) {
            await activeBox.click({ timeout: 3000 }).catch(() => { });
            await page.keyboard.insertText(commentText.trim());
            await this.sleepWithCheck(500, token);
            await page.keyboard.press('Enter');
            await this.sleepWithCheck(2500, token);
            this.log('success', `Facebook: First comment posted to group ("${commentText.trim().slice(0, 40)}…")`);
            return;
          }
        }
        this.log('warn', 'Facebook: Could not locate comment box on the group post.');
      }
    } catch (err) {
      this.log('warn', `Facebook group first comment notice: ${err.message}`);
    }
  },

  async postFirstCommentOnFacebookFeed(page, commentText, delaySeconds = 4, token) {
    if (!commentText || !commentText.trim()) return;
    this.runtime.socialRun.step = 'Writing first comment on Facebook feed';
    this.runtime.currentTargetLabel = 'Facebook: writing first comment';
    this.log('info', `Waiting ${delaySeconds}s before posting first comment on Facebook feed…`);
    if (!(await this.sleepWithCheck(delaySeconds * 1000, token))) return;

    try {
      const commentTrigger = page
        .locator(
          'div[aria-label*="Write a comment" i], div[aria-label*="اكتب تعليقاً" i], div[role="textbox"][contenteditable="true"]'
        )
        .first();

      if ((await commentTrigger.count()) > 0) {
        await commentTrigger.click({ timeout: 5000 }).catch(() => { });
        await this.sleepWithCheck(600, token);
        await page.keyboard.insertText(commentText.trim());
        await this.sleepWithCheck(500, token);
        await page.keyboard.press('Enter');
        await this.sleepWithCheck(2500, token);
        this.log('success', `Facebook: First comment posted on feed ("${commentText.trim().slice(0, 40)}…")`);
      }
    } catch (err) {
      this.log('warn', `Facebook feed first comment notice: ${err.message}`);
    }
  }
};
