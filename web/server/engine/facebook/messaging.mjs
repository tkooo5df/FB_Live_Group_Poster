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

export const facebook_messaging_mjs_methods = {
  async sleepWithMessagingCheck(ms, token) {
    const step = 300;
    let elapsed = 0;
    while (elapsed < ms) {
      if (this.messagingRunId !== token) return false;
      await this.waitIfMessagingPaused(token);
      if (this.messagingRunId !== token) return false;
      const chunk = Math.min(step, ms - elapsed);
      await new Promise((r) => setTimeout(r, chunk));
      elapsed += chunk;
    }
    return this.messagingRunId === token;
  },

  async waitIfMessagingPaused(token) {
    while (this.runtime.messagingStatus === 'paused' && this.messagingRunId === token) {
      await new Promise((resolve) => {
        this.messagingPauseResolver = resolve;
      });
    }
  },

  buildMessagingTargets(state, settings) {
    const customList = parseCommentSourceUrls(settings.customUrls).map((url) => ({
      url,
      label: url.replace(/^https?:\/\/(www\.)?facebook\.com\/?/i, '') || url
    }));

    if (settings.sourceMode === 'feed_posts') {
      return [
        {
          url: 'https://www.facebook.com/',
          label: 'Home Feed'
        },
        ...customList
      ];
    }

    if (settings.sourceMode === 'group_members') {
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

    return customList;
  },

  async collectMessagingProfilesFromSource(page, target, settings, seenKeys, token) {
    const collected = [];
    const pushProfile = (rawUrl, rawName, role) => {
      if (!rawUrl) return;
      try {
        const u = new URL(rawUrl, 'https://www.facebook.com');
        if (!/facebook\.com$/i.test(u.hostname)) return;
        let p = u.pathname.replace(/\/+$/, '');
        const grpUserMatch = p.match(/^\/groups\/[^/]+\/user\/(\d+)/i);
        if (grpUserMatch) {
          p = '/profile.php';
          u.searchParams.set('id', grpUserMatch[1]);
        }
        if (!p || p === '/' || /^\/(groups|posts|watch|reel|photo|events|pages|marketplace|hashtag|search|notifications|messages|friends|gaming|bookmarks|settings|help|privacy|policies|story\.php)/i.test(p)) {
          return;
        }
        const cleanUrl = p === '/profile.php' && u.searchParams.get('id')
          ? `https://www.facebook.com/profile.php?id=${u.searchParams.get('id')}`
          : `https://www.facebook.com${p}`;
        const key = cleanUrl.toLowerCase();
        if (seenKeys.has(key)) return;
        const cleanName = String(rawName || '').trim();
        if (!cleanName || /^(\d+[smhdwy]|like|reply|share|comment|أعجبني|رد|مشاركة|تعليق)$/i.test(cleanName)) {
          return;
        }
        seenKeys.add(key);
        collected.push({
          profileUrl: cleanUrl,
          dedupeKey: key,
          name: cleanName,
          role,
          sourceLabel: target.label
        });
      } catch {
        // ignore invalid URL
      }
    };

    const targetUrl = settings.sourceMode === 'group_members'
      ? `${target.url.replace(/\/+$/, '').replace(/\/members$/i, '')}/members`
      : target.url;

    this.log('info', `[Messaging] فتح المصدر: ${target.label} (${settings.sourceMode})`);
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!(await this.sleepWithMessagingCheck(2600, token))) return [];

    const scrolls = Math.min(10, Math.max(2, settings.maxScrolls || 6));

    if (settings.sourceMode === 'group_members') {
      for (let s = 0; s < scrolls; s++) {
        if (this.messagingRunId !== token) break;
        const found = await page.evaluate(() => {
          const out = [];
          const links = Array.from(document.querySelectorAll('div[role="main"] a[href]'));
          for (const a of links) {
            const href = a.getAttribute('href') || '';
            const txt = (a.innerText || a.getAttribute('aria-label') || '').trim();
            if (!txt || txt.length < 2 || txt.length > 60) continue;
            if (href.includes('/user/') || href.includes('/profile.php') || /^https:\/\/www\.facebook\.com\/[a-zA-Z0-9._-]+(\?|$)/.test(a.href)) {
              let resolved = a.href;
              const userMatch = href.match(/\/groups\/[^/]+\/user\/(\d+)/);
              if (userMatch) resolved = `https://www.facebook.com/profile.php?id=${userMatch[1]}`;
              out.push({ url: resolved, name: txt });
            }
          }
          return out;
        }).catch(() => []);
        for (const item of found) pushProfile(item.url, item.name, 'member');
        if (collected.length >= settings.targetCountPerRun * 2) break;
        await page.evaluate(() => window.scrollBy(0, 700));
        if (!(await this.sleepWithMessagingCheck(1200, token))) break;
      }
      return collected;
    }

    // feed_posts | post_url | page_posts
    const roles = settings.targetRoles || { author: true, commenters: true, reactors: true };
    const maxPosts = settings.sourceMode === 'post_url' ? 1 : Math.max(1, settings.maxPostsToScan || 5);

    for (let s = 0; s < scrolls; s++) {
      if (this.messagingRunId !== token) break;
      const scan = await page.evaluate(({ wantAuthor, wantCommenters, skipSponsored, includeKw, excludeKw, maxPostsLimit, isPostUrl }) => {
        const authors = [];
        const commenters = [];
        const reactionTriggers = [];

        let articles = Array.from(document.querySelectorAll('div[role="article"], div[data-pagelet^="FeedUnit"], div[aria-posinset]')).slice(0, maxPostsLimit * 4);
        if (articles.length === 0 && isPostUrl) {
          const fallbackRoot = document.querySelector('div[role="main"]') || document.body;
          if (fallbackRoot) articles = [fallbackRoot];
        }
        for (const art of articles) {
          const text = (art.innerText || '').toLowerCase();
          if (skipSponsored && !isPostUrl && (text.includes('sponsored') || text.includes('مُموَّل') || text.includes('ممول'))) continue;
          if (includeKw.length > 0 && !includeKw.some((k) => text.includes(k))) continue;
          if (excludeKw.length > 0 && excludeKw.some((k) => text.includes(k))) continue;

          if (wantAuthor) {
            const headerLinks = Array.from(art.querySelectorAll('h2 a[href], h3 a[href], h4 a[href], strong a[href], a[href*="sk=reels_tab"]'));
            for (const hl of headerLinks) {
              const nm = (hl.innerText || '').trim();
              if (nm && nm.length >= 2 && nm.length <= 60) {
                authors.push({ url: hl.href, name: nm });
              }
            }
            if (isPostUrl && authors.length === 0) {
              const anyProfile = Array.from(art.querySelectorAll('a[href]')).find((a) => {
                const t = (a.innerText || '').trim();
                return t.length >= 2 && t.length <= 60 && /facebook\.com\//.test(a.href) && !/\/(reel|watch|hashtag|groups|friends|marketplace|posts)\//.test(a.href);
              });
              if (anyProfile) authors.push({ url: anyProfile.href, name: (anyProfile.innerText || '').trim() });
            }
          }
          if (wantCommenters) {
            const commentLinks = Array.from(art.querySelectorAll('a[href*="comment_id="], div[aria-label*="Comment"] a[href], div[aria-label*="تعليق"] a[href], ul a[href]'));
            for (const cl of commentLinks) {
              const t = (cl.innerText || '').trim();
              if (t && t.length >= 2 && t.length <= 60 && !cl.href.includes('/posts/') && !cl.href.includes('/reel/') && !cl.href.includes('/watch/')) {
                commenters.push({ url: cl.href, name: t });
              }
            }
          }
        }

        const reactBtns = Array.from(document.querySelectorAll('span[role="toolbar"] div[role="button"], div[aria-label*="reactions"], div[aria-label*="تفاعلات"]')).slice(0, 3);
        for (const rb of reactBtns) {
          if (rb.getBoundingClientRect().height > 5) {
            reactionTriggers.push(true);
            break;
          }
        }

        return { authors, commenters, hasReactions: reactionTriggers.length > 0 };
      }, {
        wantAuthor: Boolean(roles.author),
        wantCommenters: Boolean(roles.commenters),
        skipSponsored: Boolean(settings.skipSponsored),
        includeKw: String(settings.includeKeywords || '').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean),
        excludeKw: String(settings.excludeKeywords || '').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean),
        maxPostsLimit: maxPosts,
        isPostUrl: settings.sourceMode === 'post_url'
      }).catch(() => ({ authors: [], commenters: [], hasReactions: false }));

      for (const a of scan.authors) pushProfile(a.url, a.name, 'author');
      for (const c of scan.commenters) pushProfile(c.url, c.name, 'commenter');

      // Optionally open reactions dialog to collect reactors
      if (roles.reactors && collected.length < settings.targetCountPerRun * 2) {
        const reactSelectors = [
          'div[role="button"][aria-label*="see who reacted" i]:visible',
          'div[role="button"][aria-label*="reactions" i]:visible',
          'div[role="button"][aria-label*="تفاعلات"]:visible',
          'div[role="button"][aria-label*="réactions" i]:visible',
          'span[role="toolbar"] div[role="button"]:visible'
        ];
        let clickedReact = false;
        for (const rSel of reactSelectors) {
          const cand = page.locator(rSel).first();
          if ((await cand.count()) > 0 && (await cand.isVisible().catch(() => false))) {
            await cand.scrollIntoViewIfNeeded().catch(() => {});
            await cand.click({ timeout: 4000 }).catch(() => {});
            clickedReact = true;
            break;
          }
        }
        if (clickedReact) {
          await this.sleepWithMessagingCheck(1600, token);
          const reactors = await page.evaluate(() => {
            const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]')).filter((d) => {
              const r = d.getBoundingClientRect();
              const aria = (d.getAttribute('aria-label') || '').toLowerCase();
              return r.height > 80 && !aria.includes('notification') && !aria.includes('إشعار');
            });
            const dlg =
              dialogs.find((d) => /reaction|تفاعل|réaction/i.test(d.getAttribute('aria-label') || '')) ||
              dialogs[dialogs.length - 1];
            if (!dlg) return [];
            return Array.from(dlg.querySelectorAll('a[href]'))
              .map((a) => ({ url: a.href, name: (a.innerText || '').trim() }))
              .filter((x) => x.name && x.name.length >= 2 && x.name.length <= 60);
          }).catch(() => []);
          for (const r of reactors) pushProfile(r.url, r.name, 'reactor');
          await page.keyboard.press('Escape').catch(() => {});
          await this.sleepWithMessagingCheck(500, token);
        }
      }

      if (collected.length >= settings.targetCountPerRun * 2 || settings.sourceMode === 'post_url') break;
      await page.evaluate(() => window.scrollBy(0, 850));
      if (!(await this.sleepWithMessagingCheck(1300, token))) break;
    }

    return collected;
  },

  async processMessagingProfile(page, profile, settings, messageText, token) {
    await page.goto(profile.profileUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!(await this.sleepWithMessagingCheck(2200, token))) return { status: 'stopped' };

    const safety = await page.evaluate(checkFriendRateLimitDialogInPage).catch(() => ({ blocked: false }));
    if (safety?.blocked) {
      return { status: 'safety_alert', alert: safety.text || 'تم تقييد الإجراء مؤقتاً من فيسبوك' };
    }

    let friendAdded = false;
    let messaged = false;

    if (settings.actionMode === 'add_and_message' || settings.actionMode === 'add_only') {
      const addSelectors = [
        'div[role="button"][aria-label*="Add Friend" i]:visible',
        'div[role="button"][aria-label*="إضافة صديق"]:visible',
        'div[role="button"][aria-label*="Ajouter" i]:visible',
        'div[role="button"]:has-text("Add friend"):visible',
        'div[role="button"]:has-text("إضافة صديق"):visible'
      ];
      for (const sel of addSelectors) {
        const btn = page.locator(sel).first();
        if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
          await btn.click({ timeout: 6000 }).catch(() => { });
          friendAdded = true;
          await this.sleepWithMessagingCheck(900, token);
          // Confirm "Do you know this person?" popup if shown
          const postAddSafety = await page.evaluate(checkFriendRateLimitDialogInPage).catch(() => ({ blocked: false }));
          if (postAddSafety?.blocked) {
            return { status: 'safety_alert', alert: postAddSafety.text || 'تم تقييد طلبات الصداقة مؤقتاً' };
          }
          if (postAddSafety?.confirmPopup) {
            const confirmBtn = page.locator('div[role="dialog"] div[role="button"]:has-text("Confirm"), div[role="dialog"] div[role="button"]:has-text("تأكيد")').first();
            if ((await confirmBtn.count()) > 0) {
              await confirmBtn.click({ timeout: 3000 }).catch(() => { });
              await this.sleepWithMessagingCheck(500, token);
            }
          }
          break;
        }
      }
    }

    if (settings.actionMode === 'add_and_message' || settings.actionMode === 'message_only') {
      const closeAllOpenChats = async () => {
        for (let c = 0; c < 6; c++) {
          const closeBtn = page
            .locator(
              'div[role="button"][aria-label="Close chat"]:visible, div[role="button"][aria-label*="Close chat" i]:visible, div[role="button"][aria-label*="إغلاق الدردشة"]:visible, div[role="button"][aria-label*="Fermer la discussion" i]:visible'
            )
            .first();
          if ((await closeBtn.count()) === 0) break;
          await closeBtn.click({ timeout: 2000 }).catch(() => {});
          await page.waitForTimeout(250);
        }
      };

      // 1. Always close any leftover floating Messenger popups from previous profiles
      await closeAllOpenChats();

      const msgSelectors = [
        'div[role="button"][aria-label="Message"]:visible',
        'div[role="button"][aria-label="مراسلة"]:visible',
        'div[role="button"][aria-label="Envoyer un message"]:visible',
        'div[role="button"]:has-text("Message"):visible',
        'div[role="button"]:has-text("مراسلة"):visible',
        'a[href*="/messages/t/"]:visible'
      ];
      let clickedMsg = false;
      for (const sel of msgSelectors) {
        const btn = page.locator(sel).first();
        if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
          await btn.click({ timeout: 8000 }).catch(() => {});
          clickedMsg = true;
          break;
        }
      }

      if (clickedMsg) {
        if (!(await this.sleepWithMessagingCheck(1800, token))) return { status: 'stopped' };

        // 2. Locate ONLY Messenger chatbox and verify it matches the target person's name
        const nameTokens = String(profile.name || '')
          .toLowerCase()
          .split(/\s+/)
          .map((w) => w.trim())
          .filter((w) => w.length >= 2);

        const targetChatLabel = await page
          .evaluate((tokens) => {
            const cands = Array.from(
              document.querySelectorAll(
                'div[role="textbox"][aria-label^="Write to" i], div[role="textbox"][aria-label*="Écrire à" i], div[role="textbox"][aria-label*="Message" i], div[role="textbox"][aria-label*="رسالة"], div[role="textbox"][aria-label="Aa"]'
              )
            ).filter((el) => el.getBoundingClientRect().height > 10);

            if (cands.length === 0) return null;

            // Prefer a chatbox whose aria-label explicitly contains one of the target person's name tokens
            for (const el of cands) {
              const aria = (el.getAttribute('aria-label') || '').trim();
              const low = aria.toLowerCase();
              if (tokens.length > 0 && tokens.some((t) => low.includes(t))) {
                return { aria, matchedName: true };
              }
            }

            // If it's a "Write to <SomeoneElse>" that does NOT match our target, refuse to send!
            const last = cands[cands.length - 1];
            const lastAria = (last.getAttribute('aria-label') || '').trim();
            const isNamedBox = /^(write to|écrire à|مراسلة)\s+/i.test(lastAria);
            if (isNamedBox && tokens.length > 0) {
              return { aria: lastAria, matchedName: false };
            }
            return { aria: lastAria, matchedName: true };
          }, nameTokens)
          .catch(() => null);

        if (targetChatLabel && targetChatLabel.matchedName) {
          const escapedAria = targetChatLabel.aria.replace(/"/g, '\\"');
          const chatBox = page.locator(`div[role="textbox"][aria-label="${escapedAria}"]:visible`).last();
          if ((await chatBox.count()) > 0 && (await chatBox.isVisible().catch(() => false))) {
            await chatBox.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(250);
            await page.keyboard.insertText(messageText).catch(() => {});
            await page.waitForTimeout(300);
            await page.keyboard.press('Enter').catch(() => {});
            messaged = true;
            await this.sleepWithMessagingCheck(1100, token);
          }
        } else if (targetChatLabel && !targetChatLabel.matchedName) {
          this.log(
            'warn',
            `[Messaging] تم تخطي الإرسال لـ "${profile.name}" لأن نافذة الشات المفتوحة تخص "${targetChatLabel.aria}".`
          );
        }

        // 3. Close all chat popups after sending so the next profile starts clean
        await closeAllOpenChats();
      }
    }

    if (!friendAdded && !messaged) {
      return { status: 'skipped' };
    }
    return { status: 'sent', friendAdded, messaged };
  },

  async startAutoMessaging({ triggeredBy = 'manual' } = {}) {
    if (this.isMessagingActive()) {
      throw new Error('أتمتة المراسلة قيد التشغيل بالفعل.');
    }

    const state = loadState();
    const settings = normalizeMessagingSettings(state.messaging?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.messaging?.dailyStats || []).find((d) => d.date === todayKey)?.messagesSent || 0;
    const remainingDaily = Math.max(0, settings.dailyLimit - sentToday);

    if (remainingDaily <= 0 && settings.actionMode !== 'add_only') {
      throw new Error(`تم الوصول للحد اليومي للرسائل (${settings.dailyLimit}) اليوم.`);
    }

    const targetSources = this.buildMessagingTargets(state, settings);
    if (targetSources.length === 0) {
      throw new Error('أضف رابط منشور/صفحة/مجموعة أو اختر مجموعة واحدة على الأقل قبل البدء.');
    }

    const effectiveTarget = Math.min(settings.targetCountPerRun, Math.max(1, remainingDaily));
    const token = ++this.messagingRunId;

    this.runtime.messagingStatus = 'messaging';
    this.runtime.messagingCountdownSeconds = 0;
    this.runtime.safetyAlert = '';
    this.runtime.messagingRun = {
      target: effectiveTarget,
      sent: 0,
      added: 0,
      skipped: 0,
      failed: 0,
      sentSinceBreak: 0,
      currentTarget: ''
    };
    this.log('info', `[Messaging] بدء أتمتة المراسلة (${triggeredBy}) · النمط: ${settings.actionMode} · المصدر: ${settings.sourceMode}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.messagingPage = await this.context.newPage();
      const page = this.messagingPage;

      const historySet = new Set(
        (state.messaging?.history || []).map((h) => String(h.dedupeKey || '').toLowerCase()).filter(Boolean)
      );
      const seenKeys = new Set(settings.skipContactedBefore ? historySet : []);

      let processedCount = 0;
      for (const source of targetSources) {
        if (this.messagingRunId !== token || processedCount >= effectiveTarget) break;
        const profiles = await this.collectMessagingProfilesFromSource(page, source, settings, seenKeys, token);
        this.log('info', `[Messaging] تم استخراج ${profiles.length} ملف شخصي من "${source.label}".`);

        for (const profile of profiles) {
          if (this.messagingRunId !== token || processedCount >= effectiveTarget) break;
          await this.waitIfMessagingPaused(token);
          if (this.messagingRunId !== token) break;

          this.runtime.messagingRun.currentTarget = profile.name;
          this.emit();

          const messageText = buildOutreachMessageText(settings, processedCount, profile.name, profile.sourceLabel);
          const result = await this.processMessagingProfile(page, profile, settings, messageText, token);

          if (result.status === 'stopped') break;
          if (result.status === 'safety_alert') {
            this.runtime.safetyAlert = result.alert;
            this.log('error', `[Messaging] تنبيه حماية فيسبوك: ${result.alert}`);
            this.runtime.messagingStatus = 'error';
            this.emit();
            return;
          }

          const freshState = loadState();
          recordMessagingEvent(freshState.messaging, {
            dedupeKey: profile.dedupeKey,
            profileUrl: profile.profileUrl,
            name: profile.name,
            role: profile.role,
            sourceMode: settings.sourceMode,
            sourceLabel: profile.sourceLabel,
            messageText,
            friendAdded: result.friendAdded,
            messaged: result.messaged,
            status: result.status
          });
          saveState(freshState);

          if (result.status === 'sent') {
            processedCount += 1;
            if (result.messaged) this.runtime.messagingRun.sent += 1;
            if (result.friendAdded) this.runtime.messagingRun.added += 1;
            this.runtime.messagingRun.sentSinceBreak += 1;
            this.log(
              'success',
              `[Messaging] ${profile.name}: ${result.friendAdded ? '+صديق ' : ''}${result.messaged ? 'تمت المراسلة' : ''} (${processedCount}/${effectiveTarget})`
            );
          } else {
            this.runtime.messagingRun.skipped += 1;
          }
          this.emit();

          if (processedCount >= effectiveTarget) break;

          if (settings.breakAfterCount > 0 && this.runtime.messagingRun.sentSinceBreak >= settings.breakAfterCount) {
            this.runtime.messagingRun.sentSinceBreak = 0;
            this.runtime.messagingStatus = 'messaging_break';
            this.log('info', `[Messaging] استراحة أمان لمدة ${settings.breakDurationSeconds} ثانية...`);
            for (let rem = settings.breakDurationSeconds; rem > 0; rem--) {
              if (this.messagingRunId !== token) break;
              this.runtime.messagingCountdownSeconds = rem;
              this.emit();
              if (!(await this.sleepWithMessagingCheck(1000, token))) break;
            }
            this.runtime.messagingCountdownSeconds = 0;
            if (this.messagingRunId === token) this.runtime.messagingStatus = 'messaging';
          } else {
            const minS = Math.max(5, settings.delayMinSeconds || 20);
            const maxS = Math.max(minS, settings.delayMaxSeconds || 45);
            const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
            this.runtime.messagingStatus = 'messaging_wait';
            for (let rem = delaySec; rem > 0; rem--) {
              if (this.messagingRunId !== token) break;
              this.runtime.messagingCountdownSeconds = rem;
              this.emit();
              if (!(await this.sleepWithMessagingCheck(1000, token))) break;
            }
            this.runtime.messagingCountdownSeconds = 0;
            if (this.messagingRunId === token) this.runtime.messagingStatus = 'messaging';
          }
        }
      }

      if (this.messagingRunId === token) {
        this.runtime.messagingStatus = 'completed';
        this.log('success', `[Messaging] اكتملت الحملة! رسائل: ${this.runtime.messagingRun.sent} · صداقات: ${this.runtime.messagingRun.added}`);
      }
    } catch (err) {
      if (this.messagingRunId === token) {
        this.runtime.messagingStatus = 'error';
        this.log('error', `[Messaging] خطأ: ${err.message}`);
      }
    } finally {
      if (this.messagingPage && !this.messagingPage.isClosed()) {
        await this.messagingPage.close().catch(() => { });
        this.messagingPage = null;
      }
      this.runtime.messagingCountdownSeconds = 0;
      this.emit();
    }
  }
};
