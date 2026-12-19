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

export const linkedin_index_mjs_methods = {
  async openLinkedInLogin() {
    await this.ensureBrowser();
    const page = await this.context.newPage();
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
    await page.bringToFront().catch(() => {});
    this.log('info', '[LinkedIn] تم فتح LinkedIn في Chrome — سجّل الدخول إذا لم تكن مسجلاً.');
    this.emit();
    return { ok: true, url: page.url() };
  },

  async importLinkedInCookies(rawCookies = []) {
    const arr = Array.isArray(rawCookies) ? rawCookies : [];
    if (arr.length === 0) throw new Error('قائمة الكوكيز فارغة.');
    await this.ensureBrowser();

    const normalized = arr
      .filter((c) => c && c.name && c.value !== undefined && c.domain)
      .map((c) => {
        const rawSame = String(c.sameSite || '').toLowerCase();
        let sameSite = 'Lax';
        if (rawSame === 'no_restriction' || rawSame === 'none') sameSite = 'None';
        else if (rawSame === 'strict') sameSite = 'Strict';

        const cookie = {
          name: String(c.name),
          value: String(c.value),
          domain: String(c.domain),
          path: String(c.path || '/'),
          httpOnly: Boolean(c.httpOnly),
          secure: sameSite === 'None' ? true : Boolean(c.secure),
          sameSite
        };
        if (c.expirationDate && !c.session) {
          cookie.expires = Math.floor(Number(c.expirationDate));
        }
        return cookie;
      });

    await this.context.addCookies(normalized);
    const page = await this.context.newPage();
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(2000);
    await page.bringToFront().catch(() => {});
    const loggedIn = !page.url().includes('/login') && !page.url().includes('/uas/login');
    this.log(loggedIn ? 'success' : 'warn', `[LinkedIn] تم استيراد ${normalized.length} كوكيز — الحالة: ${loggedIn ? 'تم تسجيل الدخول بنجاح' : page.url()}`);
    this.emit();
    return { ok: true, count: normalized.length, loggedIn, url: page.url() };
  },

  buildLinkedInUrlsFromRaw(raw) {
    return String(raw || '')
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter((s) => /^https?:\/\/(?:www\.)?linkedin\.com\/\S+$/i.test(s));
  },

  async startLinkedInOutreach({ triggeredBy = 'manual' } = {}) {
    if (this.isLinkedInActive()) throw new Error('أتمتة لينكدإن قيد التشغيل بالفعل.');
    const state = loadState();
    const settings = normalizeLinkedInSettings(state.linkedin?.settings);
    const todayKey = localDateKey();
    const sentToday = (state.linkedin?.dailyStats || []).find((d) => d.date === todayKey);
    const usedToday = Math.max(sentToday?.connectsSent || 0, sentToday?.messagesSent || 0);
    const remainingDaily = Math.max(0, settings.dailyLimit - usedToday);
    if (remainingDaily <= 0) throw new Error(`تم الوصول للحد اليومي للينكدإن (${settings.dailyLimit}).`);

    const customUrls = this.buildLinkedInUrlsFromRaw(settings.customUrls);
    const sourceUrls =
      settings.sourceMode === 'mynetwork_grow'
        ? ['https://www.linkedin.com/mynetwork/grow/']
        : settings.sourceMode === 'feed_posts'
          ? ['https://www.linkedin.com/feed/']
          : customUrls;
    if (sourceUrls.length === 0) throw new Error('أضف رابط منشور أو حساب أو بحث LinkedIn قبل البدء.');

    const effectiveTarget = Math.min(settings.targetCountPerRun, remainingDaily);
    const token = ++this.linkedinRunId;
    this.runtime.linkedinStatus = 'messaging';
    this.runtime.linkedinCountdownSeconds = 0;
    this.runtime.linkedinRun = { target: effectiveTarget, connected: 0, sent: 0, skipped: 0, failed: 0, currentTarget: '' };
    this.log('info', `[LinkedIn] بدء الأتمتة (${triggeredBy}) · النمط: ${settings.actionMode} · المصدر: ${settings.sourceMode}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.linkedinPage = await this.context.newPage();
      const page = this.linkedinPage;

      // Fast direct Connect mode on https://www.linkedin.com/mynetwork/grow/
      if (settings.sourceMode === 'mynetwork_grow') {
        await page.goto('https://www.linkedin.com/mynetwork/grow/', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2800);
        if (page.url().includes('/login') || page.url().includes('/checkpoint')) {
          throw new Error('يرجى تسجيل الدخول إلى حساب LinkedIn في Chrome أولاً.');
        }

        const clickedNames = new Set(
          settings.skipContactedBefore
            ? (state.linkedin?.history || []).map((h) => String(h.name || '').toLowerCase()).filter(Boolean)
            : []
        );
        let connectedCount = 0;

        for (let pass = 0; pass < 8 && connectedCount < effectiveTarget && this.linkedinRunId === token; pass++) {
          const candidates = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('button[aria-label*="Invite" i], button')).filter((b) => {
              const r = b.getBoundingClientRect();
              if (r.width < 10 || r.height < 10 || r.y < 80) return false;
              const t = (b.innerText || '').trim();
              const a = b.getAttribute('aria-label') || '';
              return /^Connect$/i.test(t) || /Invite .+ to connect/i.test(a);
            }).map((b) => {
              const aria = b.getAttribute('aria-label') || '';
              const m = aria.match(/Invite (.+?) to connect/i);
              return { aria, name: m ? m[1].trim() : 'LinkedIn Member' };
            });
          }).catch(() => []);

          let didAny = false;
          for (const cand of candidates) {
            if (this.linkedinRunId !== token || connectedCount >= effectiveTarget) break;
            if (clickedNames.has(cand.name.toLowerCase())) continue;
            clickedNames.add(cand.name.toLowerCase());

            const escapedAria = cand.aria.replace(/"/g, '\\"');
            const btn = escapedAria
              ? page.locator(`button[aria-label="${escapedAria}"]:visible`).first()
              : page.locator('button:has-text("Connect"):visible').first();
            if ((await btn.count()) === 0) continue;

            this.runtime.linkedinRun.currentTarget = cand.name;
            this.emit();
            await btn.scrollIntoViewIfNeeded().catch(() => {});
            await btn.click({ timeout: 4000 }).catch(() => {});
            didAny = true;
            connectedCount += 1;
            this.runtime.linkedinRun.connected += 1;

            const st = loadState();
            recordLinkedInEvent(st.linkedin, {
              dedupeKey: `mynetwork:${cand.name.toLowerCase()}`,
              profileUrl: 'https://www.linkedin.com/mynetwork/grow/',
              name: cand.name,
              role: 'network',
              sourceMode: 'mynetwork_grow',
              sourceLabel: 'mynetwork/grow',
              messageText: '',
              connected: true,
              messaged: false,
              status: 'sent'
            });
            saveState(st);
            this.log('success', `[LinkedIn] ${cand.name}: +Connect (${connectedCount}/${effectiveTarget})`);
            this.emit();

            if (connectedCount >= effectiveTarget) break;
            const minS = Math.max(4, settings.delayMinSeconds || 10);
            const maxS = Math.max(minS, settings.delayMaxSeconds || 20);
            const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
            this.runtime.linkedinStatus = 'messaging_wait';
            for (let rem = delaySec; rem > 0; rem--) {
              if (this.linkedinRunId !== token) break;
              this.runtime.linkedinCountdownSeconds = rem;
              this.emit();
              await page.waitForTimeout(1000);
            }
            this.runtime.linkedinCountdownSeconds = 0;
            if (this.linkedinRunId === token) this.runtime.linkedinStatus = 'messaging';
          }

          if (connectedCount >= effectiveTarget) break;
          await page.evaluate(() => window.scrollBy(0, 750));
          await page.waitForTimeout(didAny ? 1200 : 1800);
        }

        if (this.linkedinRunId === token) {
          this.runtime.linkedinStatus = 'completed';
          this.log('success', `[LinkedIn] اكتملت حملة Connect من mynetwork/grow! الإجمالي: ${connectedCount}`);
        }
        return;
      }

      const historySet = new Set(
        (state.linkedin?.history || []).map((h) => String(h.dedupeKey || '').toLowerCase()).filter(Boolean)
      );
      const seenProfiles = new Set(settings.skipContactedBefore ? historySet : []);
      const profiles = [];

      const pushLiProfile = (rawHref, rawName, role, sourceLabel) => {
        if (!rawHref) return;
        try {
          const u = new URL(rawHref, 'https://www.linkedin.com');
          if (!/linkedin\.com$/i.test(u.hostname)) return;
          const m = u.pathname.match(/^\/in\/([^/]+)/i);
          if (!m) return;
          const cleanUrl = `https://www.linkedin.com/in/${m[1]}/`;
          const key = cleanUrl.toLowerCase();
          if (seenProfiles.has(key)) return;
          const cleanName = String(rawName || '')
            .replace(/\s*[•·]\s*(1st|2nd|3rd\+?|\d+(?:st|nd|rd|th)\+?)\b.*$/i, '')
            .replace(/\s+/g, ' ')
            .trim();
          if (!cleanName || cleanName.length < 2) return;
          seenProfiles.add(key);
          profiles.push({ profileUrl: cleanUrl, dedupeKey: key, name: cleanName, role, sourceLabel });
        } catch {
          // ignore
        }
      };

      const roles = settings.targetRoles || { author: true, commenters: true, reactors: true };

      for (const srcUrl of sourceUrls) {
        if (this.linkedinRunId !== token || profiles.length >= effectiveTarget * 2) break;
        const label = srcUrl.replace(/^https?:\/\/(www\.)?linkedin\.com\/?/i, '') || 'LinkedIn Feed';
        await page.goto(srcUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2800);

        if (page.url().includes('/login') || page.url().includes('/checkpoint')) {
          throw new Error('يرجى تسجيل الدخول إلى حساب LinkedIn في Chrome أولاً.');
        }

        const selfHref = await page.evaluate(() => {
          const me = document.querySelector('.feed-identity-module a[href*="/in/"], aside a[href*="/in/"]');
          return me ? me.href : null;
        }).catch(() => null);
        if (selfHref) {
          const sm = selfHref.match(/\/in\/([^/?#]+)/i);
          if (sm) seenProfiles.add(`https://www.linkedin.com/in/${sm[1]}/`.toLowerCase());
        }

        if (settings.sourceMode === 'people_search') {
          const found = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('a[href*="/in/"]'))
              .map((a) => ({ url: a.href, name: (a.innerText || '').trim().split('\n')[0] }))
              .filter((x) => x.name && x.name.length >= 2);
          }).catch(() => []);
          for (const f of found) pushLiProfile(f.url, f.name, 'search', label);
        } else {
          const scrolls = settings.sourceMode === 'post_url' ? 1 : Math.min(5, Math.max(1, settings.maxScrolls || 3));
          for (let s = 0; s < scrolls; s++) {
            if (this.linkedinRunId !== token || profiles.length >= effectiveTarget * 2) break;
            const scan = await page.evaluate(({ wantAuthor, wantCommenters }) => {
              const authors = [];
              const commenters = [];
              if (wantAuthor) {
                for (const a of document.querySelectorAll('.update-components-actor a[href*="/in/"], .feed-shared-actor a[href*="/in/"], a.update-components-actor__meta-link[href*="/in/"]')) {
                  authors.push({ url: a.href, name: (a.innerText || '').trim().split('\n')[0] });
                }
                if (authors.length === 0) {
                  for (const a of Array.from(document.querySelectorAll('main a[href*="/in/"]')).slice(0, 6)) {
                    authors.push({ url: a.href, name: (a.innerText || '').trim().split('\n')[0] });
                  }
                }
              }
              if (wantCommenters) {
                for (const a of document.querySelectorAll('.comments-comment-item a[href*="/in/"], .comments-comment-entity a[href*="/in/"]')) {
                  commenters.push({ url: a.href, name: (a.innerText || '').trim().split('\n')[0] });
                }
              }
              return { authors, commenters };
            }, { wantAuthor: Boolean(roles.author), wantCommenters: Boolean(roles.commenters) }).catch(() => ({ authors: [], commenters: [] }));

            for (const a of scan.authors) pushLiProfile(a.url, a.name, 'author', label);
            for (const c of scan.commenters) pushLiProfile(c.url, c.name, 'commenter', label);

            if (roles.reactors && profiles.length < effectiveTarget * 2) {
              const reactBtn = page.locator('button.social-details-social-counts__count-value:visible, button[data-reaction-details]:visible').first();
              if ((await reactBtn.count()) > 0 && (await reactBtn.isVisible().catch(() => false))) {
                await reactBtn.click({ timeout: 3000 }).catch(() => {});
                await page.waitForTimeout(1600);
                const reactors = await page.evaluate(() => {
                  const dlg = document.querySelector('div[role="dialog"]');
                  if (!dlg) return [];
                  return Array.from(dlg.querySelectorAll('a[href*="/in/"]')).map((a) => ({
                    url: a.href,
                    name: (a.innerText || '').trim().split('\n')[0]
                  }));
                }).catch(() => []);
                for (const r of reactors) pushLiProfile(r.url, r.name, 'reactor', label);
                await page.keyboard.press('Escape').catch(() => {});
                await page.waitForTimeout(500);
              }
            }

            if (settings.sourceMode === 'post_url') break;
            await page.evaluate(() => window.scrollBy(0, 850));
            await page.waitForTimeout(1400);
          }
        }
      }

      this.log('info', `[LinkedIn] تم استخراج ${profiles.length} ملف شخصي.`);

      let processed = 0;
      for (const prof of profiles) {
        if (this.linkedinRunId !== token || processed >= effectiveTarget) break;
        this.runtime.linkedinRun.currentTarget = prof.name;
        this.emit();

        await page.goto(prof.profileUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2400);

        let connected = false;
        let messaged = false;
        const msgText = buildLinkedInText(settings, processed, prof.name, prof.sourceLabel);

        // 1) Connect (alone or with note)
        if (settings.actionMode === 'connect_only' || settings.actionMode === 'connect_with_note' || settings.actionMode === 'connect_and_message') {
          const firstToken = String(prof.name || '').split(/\s+/)[0] || '';
          const connectCoords = await page.evaluate((tok) => {
            const cands = Array.from(document.querySelectorAll('a[aria-label*="Invite" i], button[aria-label*="Invite" i], main a, main button'));
            for (const el of cands) {
              const r = el.getBoundingClientRect();
              if (r.width < 10 || r.height < 10 || r.y < 100) continue; // skip sticky top navbar
              const aria = (el.getAttribute('aria-label') || '').toLowerCase();
              const txt = (el.innerText || '').trim().toLowerCase();
              if (tok && aria.includes(`invite ${tok.toLowerCase()}`)) {
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              }
              if (txt === 'connect' || txt === 'تواصل' || txt === 'se connecter') {
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              }
            }
            return null;
          }, firstToken).catch(() => null);

          let clickedConnect = false;
          if (connectCoords) {
            await page.mouse.click(connectCoords.x, connectCoords.y);
            clickedConnect = true;
          } else {
            const moreBtn = page.locator('button[aria-label="More"]:visible, main button:has-text("More"):visible, main button:has-text("المزيد"):visible').first();
            if ((await moreBtn.count()) > 0) {
              await moreBtn.click({ timeout: 3000 }).catch(() => {});
              await page.waitForTimeout(600);
              const menuConnect = page
                .locator('div[role="button"]:has-text("Connect"):visible, div[role="menuitem"]:has-text("Connect"):visible, a:has-text("Connect"):visible, div[role="button"]:has-text("تواصل"):visible')
                .first();
              if ((await menuConnect.count()) > 0) {
                await menuConnect.click({ timeout: 4000 }).catch(() => {});
                clickedConnect = true;
              }
            }
          }

          if (clickedConnect) {
            await page.waitForTimeout(1500);
            if (settings.actionMode === 'connect_with_note') {
              const addNoteBtn = page.locator('a:has-text("Add a note"):visible, button:has-text("Add a note"):visible, a:has-text("إضافة ملاحظة"):visible, button:has-text("إضافة ملاحظة"):visible').first();
              if ((await addNoteBtn.count()) > 0) {
                await addNoteBtn.click({ timeout: 3000 }).catch(() => {});
                await page.waitForTimeout(600);
                const noteBox = page.locator('textarea[name="message"]:visible, dialog textarea:visible, div[role="dialog"] textarea:visible').first();
                if ((await noteBox.count()) > 0) {
                  await noteBox.fill(msgText.slice(0, 300)).catch(() => {});
                  await page.waitForTimeout(300);
                }
              }
            }
            const sendBtn = page.locator(
              'button:has-text("Send without a note"):visible, dialog button:has-text("Send"):visible, div[role="dialog"] button:has-text("Send"):visible, button[aria-label*="Send" i]:visible, dialog button:has-text("إرسال"):visible, div[role="dialog"] button:has-text("إرسال"):visible'
            ).first();
            if ((await sendBtn.count()) > 0) {
              await sendBtn.click({ timeout: 4000 }).catch(() => {});
              connected = true;
              if (settings.actionMode === 'connect_with_note') messaged = true;
              await page.waitForTimeout(900);
            }
          }
        }

        // 2) Direct Message (DM)
        if (settings.actionMode === 'connect_and_message' || settings.actionMode === 'message_only') {
          const closeExisting = page.locator('button.msg-overlay-bubble-header__control:has-text("Close"), button[aria-label*="Close your conversation" i]:visible').first();
          if ((await closeExisting.count()) > 0) {
            await closeExisting.click({ timeout: 2000 }).catch(() => {});
            await page.waitForTimeout(300);
          }

          const msgBtn = page.locator('a[href*="/messaging/compose/"]:visible, main button:has-text("Message"):visible, main a:has-text("Message"):visible, main button:has-text("رسالة"):visible').first();
          if ((await msgBtn.count()) > 0 && (await msgBtn.isVisible().catch(() => false))) {
            await msgBtn.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(1800);
            const dmBox = page.locator('div.msg-form__contenteditable[role="textbox"]:visible, div[role="textbox"][aria-label*="Write a message" i]:visible').last();
            if ((await dmBox.count()) > 0 && (await dmBox.isVisible().catch(() => false))) {
              await dmBox.click({ timeout: 4000 }).catch(() => {});
              await page.waitForTimeout(250);
              await page.keyboard.insertText(msgText).catch(() => {});
              await page.waitForTimeout(300);
              const sendDmBtn = page.locator('button.msg-form__send-button:visible, button[type="submit"]:has-text("Send"):visible').last();
              if ((await sendDmBtn.count()) > 0) await sendDmBtn.click({ timeout: 3000 }).catch(() => {});
              else await page.keyboard.press('Enter').catch(() => {});
              messaged = true;
              await page.waitForTimeout(1000);
            }
          }
        }

        const st = loadState();
        if (connected || messaged) {
          processed += 1;
          if (connected) this.runtime.linkedinRun.connected += 1;
          if (messaged) this.runtime.linkedinRun.sent += 1;
          recordLinkedInEvent(st.linkedin, {
            dedupeKey: prof.dedupeKey,
            profileUrl: prof.profileUrl,
            name: prof.name,
            role: prof.role,
            sourceMode: settings.sourceMode,
            sourceLabel: prof.sourceLabel,
            messageText: msgText,
            connected,
            messaged,
            status: 'sent'
          });
          saveState(st);
          this.log('success', `[LinkedIn] ${prof.name}: ${connected ? '+Connect ' : ''}${messaged ? 'تم الإرسال' : ''} (${processed}/${effectiveTarget})`);
        } else {
          this.runtime.linkedinRun.skipped += 1;
          recordLinkedInEvent(st.linkedin, { status: 'skipped' });
          saveState(st);
        }
        this.emit();

        if (processed >= effectiveTarget) break;
        const minS = Math.max(5, settings.delayMinSeconds || 20);
        const maxS = Math.max(minS, settings.delayMaxSeconds || 45);
        const delaySec = Math.floor(minS + Math.random() * (maxS - minS + 1));
        this.runtime.linkedinStatus = 'messaging_wait';
        for (let rem = delaySec; rem > 0; rem--) {
          if (this.linkedinRunId !== token) break;
          this.runtime.linkedinCountdownSeconds = rem;
          this.emit();
          await page.waitForTimeout(1000);
        }
        this.runtime.linkedinCountdownSeconds = 0;
        if (this.linkedinRunId === token) this.runtime.linkedinStatus = 'messaging';
      }

      if (this.linkedinRunId === token) {
        this.runtime.linkedinStatus = 'completed';
        this.log('success', `[LinkedIn] اكتملت الحملة! Connects: ${this.runtime.linkedinRun.connected} · رسائل: ${this.runtime.linkedinRun.sent}`);
      }
    } catch (err) {
      if (this.linkedinRunId === token) {
        this.runtime.linkedinStatus = 'error';
        this.log('error', `[LinkedIn] خطأ: ${err.message}`);
      }
    } finally {
      if (this.linkedinPage && !this.linkedinPage.isClosed()) {
        await this.linkedinPage.close().catch(() => {});
        this.linkedinPage = null;
      }
      this.runtime.linkedinCountdownSeconds = 0;
      this.emit();
    }
  },

  async publishSingleToLinkedIn(page, state, settings, token, dryRun) {
    const caption = buildSocialCaption(settings, 'linkedin') || String(settings.omniCaption || '').trim();
    const mediaList = (state.social?.media || []).filter(
      (m) => !m.platform || m.platform === 'shared' || m.platform === 'linkedin'
    );
    const mediaPaths = resolveMediaPaths(mediaList);
    if (!caption && mediaPaths.length === 0) {
      throw new Error('Upload media or enter a caption before publishing to LinkedIn.');
    }

    this.runtime.socialRun = { activePlatform: 'linkedin', step: 'Opening LinkedIn Feed', dryRun: Boolean(dryRun) };
    this.emit();

    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await this.sleepWithCheck(2800, token);
    if (page.url().includes('/login') || page.url().includes('/checkpoint')) {
      throw new Error('LinkedIn is not logged in in Chrome.');
    }

    const startPostBtn = page.getByText('Start a post', { exact: false }).first();
    await startPostBtn.click({ timeout: 8000 });
    await this.sleepWithCheck(1600, token);

    if (mediaPaths.length > 0) {
      const mediaBtn = page.locator('button[aria-label="Media"]:visible, button[aria-label*="Add media" i]:visible').first();
      if ((await mediaBtn.count()) > 0) {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 10000 }).catch(() => null),
          mediaBtn.click({ timeout: 5000 }).catch(() => {})
        ]);
        if (chooser) {
          await chooser.setFiles(mediaPaths.slice(0, 9));
        } else {
          const fileInput = page.locator('input[type="file"]').first();
          if ((await fileInput.count()) > 0) await fileInput.setInputFiles(mediaPaths.slice(0, 9));
        }
        await this.sleepWithCheck(2500, token);
        const nextBtn = page.locator('dialog button:has-text("Next"):visible, div[role="dialog"] button:has-text("Next"):visible, dialog button:has-text("Done"):visible').first();
        if ((await nextBtn.count()) > 0 && (await nextBtn.isVisible().catch(() => false))) {
          await nextBtn.click({ timeout: 5000 }).catch(() => {});
          await this.sleepWithCheck(1500, token);
        }
      }
    }

    if (caption) {
      const editor = page.locator('dialog div[role="textbox"]:visible, div[role="dialog"] div[role="textbox"]:visible, [data-testid="dialog"] div[role="textbox"]:visible').first();
      await editor.click({ timeout: 6000 });
      await page.waitForTimeout(300);
      await page.keyboard.insertText(caption);
      await this.sleepWithCheck(700, token);
    }

    if (dryRun) {
      return { status: 'dry_run', postUrl: page.url(), note: 'LinkedIn Dry Run ready' };
    }

    const postBtn = page.locator('dialog button:has-text("Post"):visible, div[role="dialog"] button:has-text("Post"):visible, [data-testid="dialog"] button:has-text("Post"):visible').last();
    await postBtn.waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(500);
    await postBtn.click({ timeout: 10000 });
    await this.sleepWithCheck(4500, token);

    const firstComment = buildFirstCommentText(settings, 'linkedin');
    if (settings.firstCommentEnabled && firstComment) {
      const viewPostLink = page.locator('a:has-text("View post"):visible').first();
      if ((await viewPostLink.count()) > 0) {
        await viewPostLink.click({ timeout: 4000 }).catch(() => {});
        await this.sleepWithCheck(2500, token);
      }
      const commentOpenBtn = page.locator('main button[aria-label*="Comment" i]:visible, main button:has-text("Comment"):visible').first();
      if ((await commentOpenBtn.count()) > 0) {
        await commentOpenBtn.click({ timeout: 4000 }).catch(() => {});
        await this.sleepWithCheck(1000, token);
        const commentEditor = page.locator('div.comments-comment-box__form div[role="textbox"]:visible, div[aria-label*="Add a comment" i]:visible, div[role="textbox"][contenteditable="true"]:visible').first();
        if ((await commentEditor.count()) > 0) {
          await commentEditor.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(250);
          await page.keyboard.insertText(firstComment).catch(() => {});
          await page.waitForTimeout(400);
          const submitCommentBtn = page.locator('button.comments-comment-box__submit-button:visible, form.comments-comment-box__form button[type="submit"]:visible').first();
          if ((await submitCommentBtn.count()) > 0) await submitCommentBtn.click({ timeout: 4000 }).catch(() => {});
          else await page.keyboard.press('Enter').catch(() => {});
          await this.sleepWithCheck(1500, token);
        }
      }
    }

    return { status: 'published', postUrl: page.url(), note: 'Published on LinkedIn' };
  },

  async publishToLinkedIn({ dryRun = false } = {}) {
    if (this.isLinkedInActive()) throw new Error('أتمتة لينكدإن قيد التشغيل بالفعل.');
    const state = loadState();
    const settings = normalizeLinkedInSettings(state.linkedin?.settings);
    const caption = String(settings.postCaption || '').trim();
    const mediaPaths = resolveMediaPaths(state.linkedin?.media || []);
    if (!caption && mediaPaths.length === 0) {
      throw new Error('أضف وصفاً أو صورة/فيديو قبل النشر على LinkedIn.');
    }

    const token = ++this.linkedinRunId;
    this.runtime.linkedinStatus = 'messaging';
    this.runtime.linkedinRun = { target: 1, connected: 0, sent: 0, skipped: 0, failed: 0, currentTarget: 'LinkedIn Post' };
    this.log('info', `[LinkedIn Publish] بدء النشر على LinkedIn (${dryRun ? 'معاينة' : 'نشر فعلي'}) · وسائط: ${mediaPaths.length}`);
    this.emit();

    try {
      await this.ensureBrowser();
      this.linkedinPage = await this.context.newPage();
      const page = this.linkedinPage;

      await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2800);
      if (page.url().includes('/login') || page.url().includes('/checkpoint')) {
        throw new Error('يرجى تسجيل الدخول إلى LinkedIn في Chrome أولاً.');
      }

      const startPostBtn = page.getByText('Start a post', { exact: false }).first();
      await startPostBtn.click({ timeout: 8000 });
      await page.waitForTimeout(1600);

      // 1) Attach photo or video if present
      if (mediaPaths.length > 0) {
        const mediaBtn = page.locator('button[aria-label="Media"]:visible, button[aria-label*="Add media" i]:visible, button[aria-label*="photo" i]:visible, button[aria-label*="video" i]:visible').first();
        if ((await mediaBtn.count()) > 0) {
          const [chooser] = await Promise.all([
            page.waitForEvent('filechooser', { timeout: 10000 }).catch(() => null),
            mediaBtn.click({ timeout: 5000 }).catch(() => {})
          ]);
          if (chooser) {
            await chooser.setFiles(mediaPaths.slice(0, 9));
            this.log('info', `[LinkedIn Publish] تم إرفاق ${mediaPaths.length} ملف وسائط.`);
          } else {
            const fileInput = page.locator('input[type="file"]').first();
            if ((await fileInput.count()) > 0) {
              await fileInput.setInputFiles(mediaPaths.slice(0, 9));
            }
          }
          await page.waitForTimeout(2500);
          const nextBtn = page.locator('dialog button:has-text("Next"):visible, div[role="dialog"] button:has-text("Next"):visible, dialog button:has-text("Done"):visible').first();
          if ((await nextBtn.count()) > 0 && (await nextBtn.isVisible().catch(() => false))) {
            await nextBtn.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(1500);
          }
        }
      }

      // 2) Fill caption
      if (caption) {
        const editor = page.locator('dialog div[role="textbox"]:visible, div[role="dialog"] div[role="textbox"]:visible, [data-testid="dialog"] div[role="textbox"]:visible').first();
        await editor.click({ timeout: 6000 });
        await page.waitForTimeout(300);
        await page.keyboard.insertText(caption);
        await page.waitForTimeout(700);
        this.log('info', `[LinkedIn Publish] تم كتابة الوصف (${caption.length} حرف).`);
      }

      if (dryRun) {
        this.runtime.linkedinStatus = 'completed';
        this.log('success', '[LinkedIn Publish] اكتملت المعاينة (Dry Run) بدون نشر فعلي.');
        return { status: 'dry_run' };
      }

      // 3) Click Post
      const postBtn = page.locator('dialog button:has-text("Post"):visible, div[role="dialog"] button:has-text("Post"):visible, [data-testid="dialog"] button:has-text("Post"):visible').last();
      await postBtn.waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(500);
      await postBtn.click({ timeout: 10000 });
      this.log('info', '[LinkedIn Publish] تم النقر على Post — جاري تأكيد النشر...');
      await page.waitForTimeout(4500);

      // 4) Post First Comment if enabled
      const firstComment = String(settings.firstCommentText || '').trim();
      if (settings.firstCommentEnabled && firstComment) {
        const viewPostLink = page.locator('a:has-text("View post"):visible').first();
        if ((await viewPostLink.count()) > 0) {
          await viewPostLink.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(2500);
        }
        const commentOpenBtn = page.locator('main button[aria-label*="Comment" i]:visible, main button:has-text("Comment"):visible').first();
        if ((await commentOpenBtn.count()) > 0) {
          await commentOpenBtn.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(1000);
          const commentEditor = page.locator('div.comments-comment-box__form div[role="textbox"]:visible, div[aria-label*="Add a comment" i]:visible, div[role="textbox"][contenteditable="true"]:visible').first();
          if ((await commentEditor.count()) > 0) {
            await commentEditor.click({ timeout: 4000 }).catch(() => {});
            await page.waitForTimeout(250);
            await page.keyboard.insertText(firstComment).catch(() => {});
            await page.waitForTimeout(400);
            const submitCommentBtn = page.locator('button.comments-comment-box__submit-button:visible, form.comments-comment-box__form button[type="submit"]:visible').first();
            if ((await submitCommentBtn.count()) > 0) {
              await submitCommentBtn.click({ timeout: 4000 }).catch(() => {});
            } else {
              await page.keyboard.press('Enter').catch(() => {});
            }
            await page.waitForTimeout(1500);
            this.log('success', '[LinkedIn Publish] تم إضافة أول تعليق بنجاح!');
          }
        }
      }

      if (this.linkedinRunId === token) {
        this.runtime.linkedinRun.sent = 1;
        this.runtime.linkedinStatus = 'completed';
        this.log('success', '[LinkedIn Publish] تم نشر المنشور على LinkedIn بنجاح!');
      }
      return { status: 'published' };
    } catch (err) {
      if (this.linkedinRunId === token) {
        this.runtime.linkedinStatus = 'error';
        this.log('error', `[LinkedIn Publish] خطأ: ${err.message}`);
      }
      throw err;
    } finally {
      if (this.linkedinPage && !this.linkedinPage.isClosed()) {
        await this.linkedinPage.close().catch(() => {});
        this.linkedinPage = null;
      }
      this.emit();
    }
  }
};
