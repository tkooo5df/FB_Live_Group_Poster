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

export const facebook_groups_mjs_methods = {
  async importGroups() {
    if (this.isBusyOperation()) {
      throw new Error('Another operation is already active.');
    }

    const token = ++this.runId;
    this.runtime.status = 'importing';
    this.runtime.phase = 'import';
    this.runtime.countdownSeconds = 0;
    this.log('info', 'Starting deep group import from Your Groups (scrolling to bottom)…');

    try {
      const page = await this.ensureBrowser();
      await page.goto('https://www.facebook.com/groups/joins/?nav_source=tab&ordering=viewer_added', {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
      await this.sleepWithCheck(2800, token);
      if (this.runId !== token) return;

      const loginCheck = await page.evaluate(checkLoginStateInPage);
      if (loginCheck.needsLogin) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', 'Facebook login required inside the automation browser window before importing.');
        return;
      }

      let initialFound = await page.evaluate(collectGroupLinksInPage);
      if (initialFound.length === 0) {
        await page.goto('https://m.facebook.com/groups/', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await this.sleepWithCheck(2500, token);
        if (this.runId !== token) return;
      }

      const discoveredUrls = new Set();
      let staleRounds = 0;
      let totalAdded = 0;
      let prevScrollHeight = 0;

      for (let round = 0; round < 120; round++) {
        if (this.runId !== token) return;
        const found = await page.evaluate(collectGroupLinksInPage);

        let newInDom = 0;
        for (const g of found) {
          if (!discoveredUrls.has(g.url)) {
            discoveredUrls.add(g.url);
            newInDom++;
          }
        }

        const state = loadState();
        const incoming = found.map((g) => ({
          type: 'url',
          value: g.url,
          name: g.name,
          selected: false
        }));
        const { targets, added } = mergeTargets(state.targets, incoming);
        if (added > 0) {
          state.targets = targets;
          saveState(state);
          totalAdded += added;
          this.log('success', `Round ${round + 1}: +${added} new group(s) saved (${discoveredUrls.size} discovered, ${targets.length} total).`);
        } else if (newInDom > 0) {
          this.log('info', `Round ${round + 1}: scrolled past ${discoveredUrls.size} group(s) so far (already in list), continuing down…`);
        }

        // Scroll downward with both trusted mouse wheel + container/window scrolling
        await page.mouse.move(220, 450).catch(() => { });
        await page.mouse.wheel(0, 1400).catch(() => { });
        await this.sleepWithCheck(400, token);
        if (this.runId !== token) return;
        await page.mouse.wheel(0, 1400).catch(() => { });
        const scrollState = await page.evaluate(scrollGroupsPageDownInPage).catch(() => ({
          moved: false,
          maxScrollHeight: prevScrollHeight
        }));

        const heightGrew = scrollState.maxScrollHeight > prevScrollHeight + 20;
        prevScrollHeight = Math.max(prevScrollHeight, scrollState.maxScrollHeight);

        if (newInDom > 0 || heightGrew || scrollState.moved) {
          staleRounds = 0;
        } else {
          staleRounds++;
          this.log('info', `Round ${round + 1}: bottom check (${staleRounds}/4) — ${discoveredUrls.size} discovered.`);
          if (staleRounds >= 4) break;
        }

        const ok = await this.sleepWithCheck(1800, token);
        if (!ok) return;
      }

      // Final sweep after reaching bottom
      const finalFound = await page.evaluate(collectGroupLinksInPage);
      for (const g of finalFound) discoveredUrls.add(g.url);
      if (finalFound.length > 0) {
        const state = loadState();
        const { targets, added } = mergeTargets(
          state.targets,
          finalFound.map((g) => ({ type: 'url', value: g.url, name: g.name, selected: false }))
        );
        if (added > 0) {
          state.targets = targets;
          saveState(state);
          totalAdded += added;
        }
      }

      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.log(
        'success',
        `Import complete — scanned ${discoveredUrls.size} group(s), added ${totalAdded} new group(s). Select groups to include in your campaign.`
      );
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Import failed: ${err.message}`);
      }
    }
  },

  async autoDiscoverAndJoinGroups({
    mode = 'keyword',
    keyword = '',
    autoJoin = true,
    maxGroups = 10,
    autoSelect = true,
    delaySeconds = 10,
    category = 'عام'
  } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Another operation is already active.');
    }

    const cleanKeyword = String(keyword || '').trim();
    if (mode === 'keyword' && !cleanKeyword) {
      throw new Error('Please enter search keywords (أدخل كلمات البحث للبدء).');
    }

    const capGroups = Math.max(1, Math.min(100, Number(maxGroups) || 10));
    const delay = Math.max(3, Math.min(60, Number(delaySeconds) || 10));
    const token = ++this.runId;

    this.runtime.status = 'discovering_groups';
    this.runtime.phase = 'discover_groups';
    this.runtime.countdownSeconds = 0;
    this.runtime.totalSelected = capGroups;
    this.runtime.currentIndex = 0;

    const modeLabel = mode === 'keyword' ? `Keyword Search: "${cleanKeyword}"` : 'Facebook Groups Discover (استكشاف فيسبوك)';
    this.log('info', `Starting Auto Group Discovery & Join (${modeLabel}) — target up to ${capGroups} groups…`);

    const targetUrl = mode === 'keyword'
      ? `https://www.facebook.com/search/groups/?q=${encodeURIComponent(cleanKeyword)}`
      : 'https://www.facebook.com/groups/discover/';

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
      this.runtime.currentTargetLabel = `Opening ${modeLabel}`;
      this.emit();

      if (mode === 'keyword') {
        this.log('info', `Navigating to search for keyword: "${cleanKeyword}"…`);
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => { });
        await this.sleepWithCheck(2500, token);
        if (this.runId !== token) return { ok: false, message: 'Stopped' };

        // Step 2: Ensure we explicitly switch/navigate to the Groups tab in search results ("وتتوجه للمجموعات")
        this.runtime.currentTargetLabel = `Selecting Groups tab for "${cleanKeyword}"`;
        this.emit();

        // Check if page already has /search/groups in URL
        if (!page.url().includes('/search/groups')) {
          const tabRes = await page.evaluate(navigateToSearchGroupsTabInPage, cleanKeyword).catch(() => ({ clicked: false }));
          if (tabRes.clicked) {
            this.log('info', `Switched to Facebook Groups tab (التوجه لتبويب المجموعات).`);
            await this.sleepWithCheck(2500, token);
          }
        }

        // Fallback: Use Playwright locators to find and click the Groups filter link/tab if still not on /search/groups
        if (!page.url().includes('/search/groups')) {
          const groupTabLocator = page.locator(
            'a[href*="/search/groups"], [role="navigation"] a:has-text("المجموعات"), [role="navigation"] a:has-text("Groups"), [role="navigation"] span:has-text("المجموعات"), [role="navigation"] span:has-text("Groups")'
          ).first();

          if (await groupTabLocator.isVisible({ timeout: 2000 }).catch(() => false)) {
            await groupTabLocator.click({ delay: 50 }).catch(() => { });
            this.log('info', `Clicked Groups filter tab in search navigation.`);
            await this.sleepWithCheck(2500, token);
          }
        }

        // Fallback: If still on home or search didn't fire, type into Facebook search box directly
        if (!page.url().includes('/search/')) {
          this.log('info', `Typing "${cleanKeyword}" into Facebook search bar…`);
          const searchInputRes = await page.evaluate(searchKeywordInFacebookInPage, cleanKeyword).catch(() => ({ found: false }));
          if (searchInputRes.found) {
            await page.keyboard.press('Enter');
            await this.sleepWithCheck(3000, token);
            await page.evaluate(navigateToSearchGroupsTabInPage, cleanKeyword).catch(() => { });
            await this.sleepWithCheck(2000, token);
          }
        }

        this.log('success', `Active on Facebook Groups search for "${cleanKeyword}". Starting discovery & joining…`);
      } else {
        // mode === 'discover'
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => { });
        await this.sleepWithCheck(2500, token);
        if (this.runId !== token) return { ok: false, message: 'Stopped' };
      }

      const loginCheck = await page.evaluate(checkLoginStateInPage).catch(() => ({ needsLogin: false }));
      if (loginCheck.needsLogin) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        throw new Error('Facebook login required inside the browser window first.');
      }

      const discoveredGroups = new Map();
      let totalJoined = 0;
      let totalAdded = 0;
      let staleRounds = 0;

      for (let round = 0; round < 30; round++) {
        if (this.runId !== token || discoveredGroups.size >= capGroups) break;

        const candidates = await page.evaluate(collectDiscoverableGroupsInPage).catch(() => []);
        let newThisRound = 0;

        for (const cand of candidates) {
          if (this.runId !== token || discoveredGroups.size >= capGroups) break;
          if (discoveredGroups.has(cand.url)) continue;

          discoveredGroups.set(cand.url, cand);
          newThisRound++;

          const countParsed = parseMemberCount(cand.memberCountRaw);
          cand.memberCount = countParsed;

          this.runtime.currentIndex = discoveredGroups.size;
          this.runtime.currentTargetLabel = `[${discoveredGroups.size}/${capGroups}] ${cand.name}`;
          this.emit();

          // If autoJoin is enabled and the group is not yet joined, attempt join
          let joinedNow = false;
          if (autoJoin && cand.hasJoinBtn && !cand.isJoined) {
            this.runtime.phase = 'join_groups';
            this.log('info', `[${discoveredGroups.size}/${capGroups}] Joining group "${cand.name}" (${countParsed ? countParsed.toLocaleString() : 'N/A'} members)…`);

            let clicked = false;
            // Strategy 1: Targeted DOM marking + Playwright native locator click
            const tagResult = await page.evaluate(tagGroupJoinButtonInPage, cand.url).catch(() => ({ found: false }));
            if (tagResult.found) {
              const targetBtn = page.locator('[data-target-join="true"]').first();
              if (await targetBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
                await targetBtn.scrollIntoViewIfNeeded().catch(() => { });
                await this.sleepWithCheck(400, token);
                await targetBtn.click({ delay: 50 }).catch(() => { });
                clicked = true;
                this.log('info', `Clicked Join button for "${cand.name}".`);
              }
            }

            // Strategy 2: Bounding rect coordinates fallback
            if (!clicked && cand.joinBtnCoords) {
              await page.mouse.click(cand.joinBtnCoords.x, cand.joinBtnCoords.y).catch(() => { });
              clicked = true;
            }

            // Strategy 3: Card DOM click fallback
            if (!clicked) {
              await page.evaluate((url) => {
                const links = Array.from(document.querySelectorAll(`a[href*="${url.replace(/^https?:\/\/[^/]+/i, '')}"]`));
                for (const a of links) {
                  let curr = a.parentElement;
                  for (let d = 0; d < 14 && curr; d++) {
                    const btn = curr.querySelector('[role="button"], button');
                    if (btn) { btn.click(); return; }
                    curr = curr.parentElement;
                  }
                }
              }, cand.url).catch(() => { });
            }

            await this.sleepWithCheck(2000, token);
            if (this.runId !== token) return { ok: false, message: 'Stopped' };

            // Handle membership questions / rules popup if shown
            const modalResult = await page.evaluate(handleGroupJoinModalInPage).catch(() => ({ handled: false }));
            if (modalResult.handled && modalResult.clicked && modalResult.clicked !== 'none') {
              this.log('info', `Handled group membership modal (clicked ${modalResult.clicked}).`);
              await this.sleepWithCheck(1000, token);
            }

            joinedNow = true;
            totalJoined++;
            this.log('success', `Joined / requested group: "${cand.name}"!`);

            // Safe delay between joins to avoid rate limits
            if (discoveredGroups.size < capGroups && this.runId === token) {
              await this.countdown(delay, token);
            }
          }

          // Add to state.targets immediately
          const curState = loadState();
          const incoming = [{
            type: 'url',
            value: cand.url,
            name: cand.name,
            selected: Boolean(autoSelect),
            category: category && String(category).trim() ? String(category).trim() : 'عام',
            memberCount: countParsed,
            memberCountText: cand.memberCountRaw,
            membersUpdatedAt: new Date().toISOString(),
            lastStatus: joinedNow ? 'pending_approval' : 'idle',
            lastMessage: joinedNow ? 'Auto-joined' : ''
          }];
          const { targets, added } = mergeTargets(curState.targets, incoming);
          if (added > 0) {
            curState.targets = targets;
            saveState(curState);
            totalAdded += added;
            this.emit();
          }
        }

        if (discoveredGroups.size >= capGroups) break;

        if (newThisRound === 0) {
          staleRounds++;
          if (staleRounds >= 3) {
            this.log('info', 'No more matching groups found; finishing discovery.');
            break;
          }
        } else {
          staleRounds = 0;
        }

        // Scroll down to load more groups
        await page.evaluate(scrollGroupsPageDownInPage).catch(() => { });
        await page.mouse.wheel(0, 1000).catch(() => { });
        await this.sleepWithCheck(2000, token);
      }

      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.currentTargetLabel = '';
      this.emit();
      this.log(
        'success',
        `Auto-discovery & Join complete: Discovered ${discoveredGroups.size} group(s), added ${totalAdded} new group(s) to Target Facebook Groups (${totalJoined} joined).`
      );

      return {
        ok: true,
        discovered: discoveredGroups.size,
        added: totalAdded,
        joined: totalJoined,
        message: `تم اكتشاف ${discoveredGroups.size} مجموعة وإضافة ${totalAdded} مجموعة جديدة بنجاح (${totalJoined} انضمام).`
      };
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Auto group discovery failed: ${err.message}`);
      }
      throw err;
    }
  },

  async startCampaign({ fresh = false } = {}) {
    if (this.isCampaignActive()) {
      throw new Error('A campaign or background job is already active.');
    }

    const state = loadState();
    const selected = state.targets.filter((t) => t.selected);
    const postText = buildPostText(state.message, state.link);
    const hasMedia = state.media.length > 0;

    if (selected.length === 0) {
      throw new Error('Select at least one group before starting.');
    }
    if (!postText && !hasMedia) {
      throw new Error('Add a live link, post text, or media attachment first.');
    }

    if (fresh) {
      state.activeSessionId = null;
    }

    const nowIso = new Date().toISOString();
    let session = state.activeSessionId
      ? (state.sessions || []).find((s) => s.id === state.activeSessionId && s.status !== 'completed')
      : null;

    let resumed = false;
    if (session) {
      resumed = true;
      session.status = 'running';
      session.mode = state.mode;
      session.totalTargets = selected.length;
      session.updatedAt = nowIso;
    } else {
      session = {
        id: crypto.randomUUID(),
        startedAt: nowIso,
        updatedAt: nowIso,
        status: 'running',
        mode: state.mode,
        totalTargets: selected.length,
        completedTargetIds: [],
        skippedTargetIds: [],
        lastProcessedIndex: 0
      };
      state.activeSessionId = session.id;
      state.sessions = [session, ...(state.sessions || [])].slice(0, 30);
    }

    const completedSet = new Set(session.completedTargetIds || []);
    const todoTargets = selected.filter((t) => !completedSet.has(t.id));

    if (todoTargets.length === 0) {
      session.status = 'completed';
      session.updatedAt = new Date().toISOString();
      state.activeSessionId = null;
      saveState(state);
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.log(
        'info',
        'All selected groups in this saved session were already processed. Click "Reset Session" to start a fresh round.'
      );
      return;
    }

    // Only queue targets that are not already completed in this saved session
    for (const t of state.targets) {
      if (t.selected && !completedSet.has(t.id)) {
        t.lastStatus = 'pending';
        t.lastMessage = 'Queued';
      }
    }
    saveState(state);

    let prePosted = 0;
    let prePendingApproval = 0;
    for (const t of selected) {
      if (completedSet.has(t.id)) {
        if (t.lastStatus === 'pending_approval') prePendingApproval++;
        else prePosted++;
      }
    }

    const delaySeconds = enforceDelay(state.delaySeconds);
    const token = ++this.campaignRunId;
    this.runId = token;

    this.runtime.campaignStatus = 'running';
    this.runtime.campaignCountdownSeconds = 0;
    this.runtime.status = 'running';
    this.runtime.phase = 'resolve';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = todoTargets.length;
    this.runtime.currentTargetLabel = compactGroupLabel(todoTargets[0]);
    this.runtime.countdownSeconds = 0;
    this.runtime.safetyAlert = '';
    this.runtime.summary = {
      posted: prePosted,
      pendingApproval: prePendingApproval,
      skipped: 0,
      remaining: todoTargets.length
    };

    if (resumed) {
      this.log(
        'info',
        `Resuming saved session — skipping ${completedSet.size} already posted/pending group(s), ${todoTargets.length} remaining (${delaySeconds}s safety delay).`
      );
    } else {
      this.log(
        'info',
        `Campaign started (${state.mode === 'dry_run' ? 'Dry-Run Simulation' : state.mode === 'auto_post' ? 'Auto-Post' : 'Safe Manual Review'}) for ${todoTargets.length} group(s), ${delaySeconds}s safety delay.`
      );
    }

    if (state.mode === 'dry_run') {
      await this.runDrySimulation(todoTargets, postText, state.media, delaySeconds, token, session.id);
      return;
    }

    try {
      const page = await this.ensureBrowser();

      for (let i = 0; i < todoTargets.length; i++) {
        if (this.runId !== token) return;
        const target = todoTargets[i];
        const label = compactGroupLabel(target);
        this.runtime.currentIndex = i;
        this.runtime.currentTargetLabel = label;

        const outcome = await this.processLiveTarget(page, target, postText, state.media, state.mode, i, todoTargets.length, token);
        if (this.runId !== token) return;

        this.recordTargetCheckpoint(session.id, target.id, outcome, postText, i);
        if (outcome.status === 'posted') {
          this.runtime.summary.posted++;
        } else if (outcome.status === 'pending_approval') {
          this.runtime.summary.pendingApproval++;
        } else {
          this.runtime.summary.skipped++;
        }
        this.runtime.summary.remaining = Math.max(0, todoTargets.length - (i + 1));
        this.emit();

        if (i < todoTargets.length - 1) {
          this.runtime.phase = 'wait_next';
          let waitTime = delaySeconds;
          if (state.randomDelayEnabled) {
            const jitter = state.randomDelayJitter || 15;
            const delta = Math.floor((Math.random() * 2 - 1) * jitter);
            waitTime = Math.max(10, delaySeconds + delta);
            this.log('info', `Safety delay (randomized): waiting ${waitTime}s (base: ${delaySeconds}s) before group ${i + 2}/${todoTargets.length}…`);
          } else {
            this.log('info', `Safety delay: waiting ${delaySeconds}s before group ${i + 2}/${todoTargets.length}…`);
          }
          const ok = await this.countdown(waitTime, token, { checkSafety: true });
          if (!ok) return;
        }
      }

      const endState = loadState();
      const s = (endState.sessions || []).find((x) => x.id === session.id);
      if (s) {
        s.status = 'completed';
        s.updatedAt = new Date().toISOString();
      }
      if (endState.activeSessionId === session.id) {
        endState.activeSessionId = null;
      }
      saveState(endState);

      this.runtime.campaignStatus = 'completed';
      this.runtime.campaignCountdownSeconds = 0;
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.runtime.countdownSeconds = 0;
      this.log(
        'success',
        `Campaign finished — ${this.runtime.summary.posted} published, ${this.runtime.summary.pendingApproval} pending approval, ${this.runtime.summary.skipped} skipped.`
      );
    } catch (err) {
      if (this.campaignRunId === token || this.runId === token) {
        const errState = loadState();
        const s = (errState.sessions || []).find((x) => x.id === session.id);
        if (s) {
          s.status = 'error';
          s.updatedAt = new Date().toISOString();
          saveState(errState);
        }
        this.runtime.campaignStatus = 'error';
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Campaign halted: ${err.message}`);
      }
    } finally {
      if (this.runtime.campaignStatus === 'running') {
        this.runtime.campaignStatus = 'idle';
      }
      if (this.runtime.status === 'running') {
        this.runtime.status = 'idle';
      }
      this.runtime.campaignCountdownSeconds = 0;
      this.emit();
    }
  },

  async performHumanWarmup(page, label, token) {
    try {
      this.log('info', `Human warm-up: scrolling feed in "${label}" to establish trust…`);
      await this.sleepWithCheck(1000, token);
      if (this.runId !== token) return;

      // Natural scroll down
      await page.mouse.wheel(0, 450).catch(() => { });
      await this.sleepWithCheck(1400, token);

      // Mouse move
      await page.mouse.move(320 + Math.random() * 200, 320 + Math.random() * 200).catch(() => { });
      await this.sleepWithCheck(1100, token);

      // Scroll back up to top
      await page.mouse.wheel(0, -500).catch(() => { });
      await this.sleepWithCheck(700, token);
    } catch {
      // Non-blocking warm-up
    }
  },

  async postFirstCommentToLatestPost(page, commentText, token, label) {
    try {
      this.log('info', `Posting auto first comment in "${label}"…`);
      await this.sleepWithCheck(1500, token);
      if (this.runId !== token) return;

      const located = await page.evaluate(() => {
        document.querySelectorAll('[data-target-first-comment]').forEach((el) => el.removeAttribute('data-target-first-comment'));
        const main = document.querySelector('[role="main"]') || document.body;

        // Check if there is an open comment textbox
        const textboxes = Array.from(main.querySelectorAll('div[contenteditable="true"][role="textbox"], textarea'));
        const activeBox = textboxes.find((tb) => {
          const l = (tb.getAttribute('aria-label') || '').toLowerCase();
          return l.includes('comment') || l.includes('تعليق') || l.includes('commenter');
        });
        if (activeBox) {
          activeBox.scrollIntoView({ block: 'center', behavior: 'instant' });
          activeBox.focus();
          activeBox.setAttribute('data-target-first-comment', 'true');
          return { found: true };
        }

        // If not found, find and click the first "Comment" button on top post
        const btns = Array.from(main.querySelectorAll('[role="button"], button'));
        const commentBtn = btns.find((b) => {
          const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
          return t === 'comment' || t === 'تعليق' || t.includes('comment');
        });
        if (commentBtn) {
          commentBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
          commentBtn.click();
          return { clickedBtn: true };
        }
        return { found: false };
      });

      if (located.clickedBtn) {
        await this.sleepWithCheck(1000, token);
        await page.evaluate(() => {
          const main = document.querySelector('[role="main"]') || document.body;
          const textboxes = Array.from(main.querySelectorAll('div[contenteditable="true"][role="textbox"], textarea'));
          const activeBox = textboxes.find((tb) => {
            const l = (tb.getAttribute('aria-label') || '').toLowerCase();
            return l.includes('comment') || l.includes('تعليق') || l.includes('commenter');
          });
          if (activeBox) {
            activeBox.scrollIntoView({ block: 'center', behavior: 'instant' });
            activeBox.focus();
            activeBox.setAttribute('data-target-first-comment', 'true');
          }
        });
      }

      const commentLocator = page.locator('[data-target-first-comment="true"]').first();
      if (await commentLocator.isVisible({ timeout: 2500 }).catch(() => false)) {
        await commentLocator.click();
        await this.sleepWithCheck(300, token);
        await page.keyboard.insertText(commentText).catch(() => { });
        await this.sleepWithCheck(500, token);
        await page.keyboard.press('Enter').catch(() => { });
        await this.sleepWithCheck(1000, token);
        this.log('success', `Auto first comment posted successfully in "${label}"!`);
      } else {
        this.log('warn', `Could not find first comment box on top post in "${label}".`);
      }
    } catch (err) {
      this.log('warn', `Failed to post first comment: ${err.message}`);
    }
  },

  async processLiveTarget(page, target, postText, media, mode, idx, total, token) {
    const label = compactGroupLabel(target);
    let targetUrl = target.value;

    // 1. Resolve name targets via FB group search
    if (target.type === 'name') {
      this.runtime.phase = 'resolve';
      this.log('info', `[${idx + 1}/${total}] Resolving group name "${target.value}"…`);
      const searchUrl = `https://www.facebook.com/search/groups/?q=${encodeURIComponent(target.value)}`;
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => { });
      if (!(await this.sleepWithCheck(2500, token))) return { status: 'skipped', message: 'Stopped' };

      const pairs = await page.evaluate(collectGroupLinksInPage);
      const q = target.value.toLowerCase();
      const match =
        pairs.find((p) => p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase())) ||
        pairs[0];

      if (!match) {
        const dom = await page.evaluate(dumpInteractiveDomInPage).catch(() => []);
        this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" — group not found in search.`, dom.join(' | '));
        return { status: 'skipped', message: 'Not found in search' };
      }
      targetUrl = match.url;
    }

    // 2. Open group page
    this.runtime.phase = 'resolve';
    this.log('info', `[${idx + 1}/${total}] Opening ${label}…`);
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => { });
    if (!(await this.sleepWithCheck(2500, token))) return { status: 'skipped', message: 'Stopped' };

    const loginCheck = await page.evaluate(checkLoginStateInPage);
    if (loginCheck.needsLogin) {
      throw new Error('Facebook login session expired — please log in inside the browser window.');
    }

    const memberInfo = await page.evaluate(extractGroupMemberCountInPage).catch(() => ({ rawLine: '' }));
    const memberCount = parseMemberCount(memberInfo.rawLine);
    if (memberCount !== null) {
      this.updateTargetMembers(target.id, memberCount, memberInfo.rawLine);
    }

    const beforeOutcomeState = await page.evaluate(readPendingApprovalStateInPage).catch(() => null);

    // Human Warm-up if enabled (simulates browsing to avoid "Hit-and-Run" penalty)
    const curState = loadState();
    if (curState.humanWarmupEnabled) {
      await this.performHumanWarmup(page, label, token);
      if (this.runId !== token) return { status: 'skipped', message: 'Stopped' };
    }

    // 3. Open composer (trusted click + poll + DOM fallback + effect-verified textbox check)
    this.runtime.phase = 'composer';
    let composerOpened = false;
    for (let attempt = 1; attempt <= 4; attempt++) {
      if (this.runId !== token) return { status: 'skipped', message: 'Stopped' };
      const trigger = await page.evaluate(findComposerTriggerInPage, false);
      if (trigger.r === 'composer-open') {
        composerOpened = true;
        break;
      }
      if (trigger.r === 'found') {
        await page.mouse.click(trigger.x, trigger.y).catch(() => { });
        for (let p = 0; p < 4; p++) {
          if (!(await this.sleepWithCheck(750, token))) return { status: 'skipped', message: 'Stopped' };
          const boxCheck = await page.evaluate(findComposerTextboxInPage);
          if (boxCheck.found) {
            composerOpened = true;
            break;
          }
        }
        if (composerOpened) break;

        // Fallback DOM click if trusted coordinate click hit an overlay
        await page.evaluate(findComposerTriggerInPage, true);
        for (let p = 0; p < 3; p++) {
          if (!(await this.sleepWithCheck(750, token))) return { status: 'skipped', message: 'Stopped' };
          const boxRetry = await page.evaluate(findComposerTextboxInPage);
          if (boxRetry.found) {
            composerOpened = true;
            break;
          }
        }
        if (composerOpened) break;
      }
      this.log('info', `[${idx + 1}/${total}] Waiting for composer (attempt ${attempt}/4)…`);
      if (!(await this.sleepWithCheck(1800, token))) return { status: 'skipped', message: 'Stopped' };
    }

    if (!composerOpened) {
      const dom = await page.evaluate(dumpInteractiveDomInPage).catch(() => []);
      this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" — composer not found.`, dom.join(' | '));
      return { status: 'skipped', message: 'Composer not found' };
    }
    if (!(await this.sleepWithCheck(1200, token))) return { status: 'skipped', message: 'Stopped' };

    // 4. Write text (trusted focus + keyboard insertText + effect-verified readback)
    const curPostText = curState.spintaxEnabled ? parseSpintax(postText) : postText;
    if (curPostText) {
      this.runtime.phase = 'fill';
      let filled = false;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const box = await page.evaluate(findComposerTextboxInPage);
        if (box.found) {
          await page.mouse.click(box.x, box.y).catch(() => { });
          await this.sleepWithCheck(250, token);

          if (attempt === 1) {
            await page.keyboard.insertText(curPostText).catch(() => { });
          } else if (attempt === 2) {
            await page.evaluate(fillComposerInPage, curPostText);
          } else {
            await page.keyboard.type(curPostText, { delay: 12 }).catch(() => { });
          }

          await this.sleepWithCheck(400, token);
          const verify = await page.evaluate(findComposerTextboxInPage);
          if (verify.found && verify.textLength > 0) {
            filled = true;
            break;
          }
        }
        if (!(await this.sleepWithCheck(1200, token))) return { status: 'skipped', message: 'Stopped' };
      }
      if (!filled) {
        const dom = await page.evaluate(dumpInteractiveDomInPage).catch(() => []);
        this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" — message box not found or text dropped.`, dom.join(' | '));
        return { status: 'skipped', message: 'Message box not found' };
      }
      this.log('info', `[${idx + 1}/${total}] Post text written (${curPostText.length} chars${curState.spintaxEnabled ? ', Spintax applied' : ''}) & verified.`);
    }

    // 5. Attach media files (if any)
    if (media.length > 0) {
      this.runtime.phase = 'media';
      const filePaths = media
        .map((m) => path.join(UPLOADS_DIR, m.filename))
        .filter((p) => fs.existsSync(p));

      if (filePaths.length > 0) {
        const trigger = await page.evaluate(findMediaTriggerInPage);
        if (trigger.r === 'found') {
          await page.mouse.click(trigger.x, trigger.y).catch(() => { });
          await this.sleepWithCheck(1000, token);
        }
        const fileInput = page.locator('input[type="file"]').first();
        const count = await fileInput.count();
        if (count > 0) {
          await fileInput.setInputFiles(filePaths);
          const uploadWaitMs = Math.min(45000, 4000 + filePaths.length * 3500);
          this.log('info', `[${idx + 1}/${total}] Attached ${filePaths.length} media file(s), waiting ${Math.round(uploadWaitMs / 1000)}s for upload…`);
          if (!(await this.sleepWithCheck(uploadWaitMs, token))) return { status: 'skipped', message: 'Stopped' };
        } else {
          this.log('warn', `[${idx + 1}/${total}] Media file input not found on page; continuing with text/link.`);
        }
      }
    }

    // 6. Post or wait for manual confirmation
    if (mode === 'manual_review') {
      this.runtime.status = 'waiting_manual';
      this.runtime.phase = 'manual_wait';
      this.log('warn', `[${idx + 1}/${total}] Composer ready in "${label}" — review & click Post in Facebook, then click "Mark Posted & Next".`);

      const manualOutcome = await new Promise((resolve) => {
        this.manualResolver = resolve;
      });
      if (this.runId !== token || manualOutcome === 'stopped') {
        return { status: 'skipped', message: 'Stopped' };
      }
      this.runtime.status = 'running';
      if (manualOutcome === 'skip') {
        this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" by user.`);
        return { status: 'skipped', message: 'Skipped by user' };
      }
      this.log('success', `[${idx + 1}/${total}] Marked as posted in "${label}".`);
      return { status: 'posted', message: 'Posted (manual review)' };
    }

    // auto_post mode — trusted mouse click + DOM fallback + verify composer closed & detect approval state
    this.runtime.phase = 'post';
    const maxAttempts = media.length > 0 ? 10 : 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (this.runId !== token) return { status: 'skipped', message: 'Stopped' };
      const postBtn = await page.evaluate(findPostButtonInPage, false);
      if (postBtn.r === 'found') {
        await page.mouse.click(postBtn.x, postBtn.y).catch(() => { });
        this.log('info', `[${idx + 1}/${total}] Clicked "${postBtn.label}" — confirming publish…`);

        let dismissed = false;
        for (let waitPoll = 0; waitPoll < 5; waitPoll++) {
          if (!(await this.sleepWithCheck(900, token))) return { status: 'skipped', message: 'Stopped' };
          const guard = await this.checkActivePageSafetyWarning();
          if (guard.blocked) {
            this.triggerSafetyAutoStop(guard.text);
            return { status: 'skipped', message: 'Auto-stopped: Facebook safety warning' };
          }
          const stillBtn = await page.evaluate(findPostButtonInPage, false);
          const stillBox = await page.evaluate(findComposerTextboxInPage);
          if (stillBtn.r !== 'found' && !stillBox.found) {
            dismissed = true;
            break;
          }
        }

        if (!dismissed) {
          await page.evaluate(findPostButtonInPage, true);
          for (let waitPoll = 0; waitPoll < 4; waitPoll++) {
            if (!(await this.sleepWithCheck(900, token))) return { status: 'skipped', message: 'Stopped' };
            const afterBtn = await page.evaluate(findPostButtonInPage, false);
            const afterBox = await page.evaluate(findComposerTextboxInPage);
            if (afterBtn.r !== 'found' && !afterBox.found) {
              dismissed = true;
              break;
            }
          }
        }

        if (dismissed) {
          await this.sleepWithCheck(500, token);
          let outcome = await page.evaluate(detectPostOutcomeInPage, beforeOutcomeState).catch(() => ({ pendingApproval: false }));
          if (!outcome.pendingApproval) {
            await this.sleepWithCheck(1200, token);
            outcome = await page.evaluate(detectPostOutcomeInPage, beforeOutcomeState).catch(() => ({ pendingApproval: false }));
          }
          if (outcome.pendingApproval) {
            this.log('info', `[${idx + 1}/${total}] Submitted to "${label}" — Pending Admin Approval.`);
            return { status: 'pending_approval', message: 'Pending admin approval', postUrl: targetUrl };
          }
          let postUrl = '';
          try {
            const snippet = String(postText || '').trim().slice(0, 32);
            const probe = await page.evaluate(findNewestPostHoverTargetInPage, snippet);
            if (probe.found && probe.url) {
              postUrl = probe.url;
            } else if (probe.needsHover) {
              await page.mouse.move(probe.x, probe.y).catch(() => { });
              await this.sleepWithCheck(800, token);
              const resolved = await page.evaluate(findResolvedPostPermalinkInPage, snippet);
              if (resolved.url) postUrl = resolved.url;
            }
          } catch {
            // Optional permalink capture fallback
          }
          this.log('success', `[${idx + 1}/${total}] Published directly to "${label}"${postUrl ? ` (${postUrl})` : ''}.`);

          // Auto First Comment if enabled (boosts reach, dwell time, and keeps main post clean of links/phones)
          if (curState.firstCommentEnabled && String(curState.firstCommentText || '').trim()) {
            const commentResolved = curState.spintaxEnabled ? parseSpintax(curState.firstCommentText) : curState.firstCommentText;
            await this.postFirstCommentToLatestPost(page, commentResolved, token, label);
          }

          return { status: 'posted', message: 'Published', postUrl: postUrl || targetUrl };
        }
      }
      if (!(await this.sleepWithCheck(2000, token))) return { status: 'skipped', message: 'Stopped' };
    }

    const dom = await page.evaluate(dumpInteractiveDomInPage).catch(() => []);
    this.log('warn', `[${idx + 1}/${total}] Skipped "${label}" — Post button stayed disabled or missing.`, dom.join(' | '));
    return { status: 'skipped', message: 'Post button not found' };
  },

  async runDrySimulation(selected, postText, media, delaySeconds, token, sessionId = null) {
    for (let i = 0; i < selected.length; i++) {
      if (this.runId !== token) return;
      const target = selected[i];
      const label = compactGroupLabel(target);
      this.runtime.currentIndex = i;
      this.runtime.currentTargetLabel = label;

      this.runtime.phase = 'resolve';
      this.log('info', `[Dry-Run ${i + 1}/${selected.length}] Opening ${label}…`);
      if (!(await this.sleepWithCheck(700, token))) return;

      this.runtime.phase = 'composer';
      this.log('info', `[Dry-Run ${i + 1}/${selected.length}] Composer located.`);
      if (!(await this.sleepWithCheck(600, token))) return;

      this.runtime.phase = 'fill';
      this.log('info', `[Dry-Run ${i + 1}/${selected.length}] Simulated filling ${postText.length} characters.`);
      if (!(await this.sleepWithCheck(600, token))) return;

      if (media.length > 0) {
        this.runtime.phase = 'media';
        this.log('info', `[Dry-Run ${i + 1}/${selected.length}] Simulated attaching ${media.length} media file(s).`);
        if (!(await this.sleepWithCheck(600, token))) return;
      }

      this.runtime.phase = 'post';
      this.log('success', `[Dry-Run ${i + 1}/${selected.length}] Simulated publish complete for "${label}".`);
      if (sessionId) {
        this.recordTargetCheckpoint(
          sessionId,
          target.id,
          { status: 'posted', message: 'Simulated OK', postUrl: target.value },
          postText,
          i
        );
      } else {
        this.updateTargetResult(target.id, 'posted', 'Simulated OK');
      }
      this.runtime.summary.posted++;
      this.runtime.summary.remaining = Math.max(0, selected.length - (i + 1));
      this.emit();

      if (i < selected.length - 1) {
        this.runtime.phase = 'wait_next';
        const simWait = Math.min(delaySeconds, 5);
        this.log('info', `[Dry-Run] Compressed safety countdown (${simWait}s of ${delaySeconds}s configured)…`);
        if (!(await this.countdown(simWait, token))) return;
      }
    }

    if (sessionId) {
      const endState = loadState();
      const s = (endState.sessions || []).find((x) => x.id === sessionId);
      if (s) {
        s.status = 'completed';
        s.updatedAt = new Date().toISOString();
      }
      if (endState.activeSessionId === sessionId) {
        endState.activeSessionId = null;
      }
      saveState(endState);
    }

    this.runtime.status = 'completed';
    this.runtime.phase = 'idle';
    this.runtime.countdownSeconds = 0;
    this.log('success', `Dry-Run simulation finished — ${selected.length} group(s) verified.`);
  },

  updateTargetMembers(targetId, memberCount, memberCountText) {
    const state = loadState();
    const target = state.targets.find((t) => t.id === targetId);
    if (target && Number.isFinite(memberCount)) {
      target.memberCount = memberCount;
      target.memberCountText = memberCountText;
      target.membersUpdatedAt = new Date().toISOString();
      saveState(state);
    }
  },

  recordTargetCheckpoint(sessionId, targetId, outcome, postText, idx) {
    const state = loadState();
    const now = new Date().toISOString();
    const target = state.targets.find((t) => t.id === targetId);
    if (target) {
      target.lastStatus = outcome.status;
      target.lastMessage = outcome.message;
      target.lastRunAt = now;
      if (outcome.postUrl) {
        target.lastPostUrl = outcome.postUrl;
      }
    }

    const session = (state.sessions || []).find((s) => s.id === sessionId);
    if (session) {
      session.updatedAt = now;
      session.lastProcessedIndex = idx;
      if (outcome.status === 'posted' || outcome.status === 'pending_approval') {
        const done = new Set(session.completedTargetIds || []);
        done.add(targetId);
        session.completedTargetIds = Array.from(done);
      } else {
        const skipped = new Set(session.skippedTargetIds || []);
        skipped.add(targetId);
        session.skippedTargetIds = Array.from(skipped);
      }
    }

    if ((outcome.status === 'posted' || outcome.status === 'pending_approval') && target) {
      const record = {
        id: crypto.randomUUID(),
        sessionId,
        targetId: target.id,
        groupName: compactGroupLabel(target),
        groupUrl: target.value,
        postUrl: outcome.postUrl || target.value,
        messageSnippet: String(postText || '').trim().slice(0, 120),
        publishedAt: now,
        status: outcome.status,
        likes: 0,
        comments: 0,
        shares: 0,
        reach: null,
        lastCheckedAt: null,
        history: []
      };
      state.analyticsPosts = [record, ...(state.analyticsPosts || [])].slice(0, 200);
    }

    saveState(state);
  },

  async syncGroupMembers({ onlyMissing = true, batchSize = 20 } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Another operation is already active.');
    }

    const state = loadState();
    const urlTargets = state.targets.filter((t) => t.type === 'url');
    const queue = onlyMissing
      ? urlTargets.filter((t) => typeof t.memberCount !== 'number')
      : urlTargets;
    const targetsToScan = queue.length > 0 ? queue : urlTargets;

    if (targetsToScan.length === 0) {
      throw new Error('No group URLs found to sync member counts.');
    }

    const concurrency = Math.max(1, Math.min(20, Number(batchSize) || 20));
    const token = ++this.runId;
    this.runtime.status = 'syncing_members';
    this.runtime.phase = 'sync_members';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = targetsToScan.length;
    this.runtime.countdownSeconds = 0;
    this.log(
      'info',
      `Syncing member counts for ${targetsToScan.length} group(s) in batches of ${concurrency} parallel tabs…`
    );

    try {
      let totalUpdated = 0;

      await this.runBatchInTabs(
        targetsToScan,
        concurrency,
        token,
        async (results, offset, count) => {
          const curState = loadState();
          const nowIso = new Date().toISOString();
          let batchUpdated = 0;
          let needsLoginError = false;

          for (const r of results) {
            if (!r.ok) {
              if (r.error === 'LOGIN_REQUIRED') needsLoginError = true;
              continue;
            }
            if (r.data && typeof r.data.memberCount === 'number') {
              const target = curState.targets.find((t) => t.id === r.item.id);
              if (target) {
                target.memberCount = r.data.memberCount;
                target.memberCountText = r.data.rawLine;
                target.membersUpdatedAt = nowIso;
                batchUpdated++;
                totalUpdated++;
              }
            }
          }

          if (batchUpdated > 0) saveState(curState);
          if (needsLoginError) {
            throw new Error('Facebook login session expired — please log in inside the browser window.');
          }

          this.runtime.currentIndex = Math.min(targetsToScan.length - 1, offset + count - 1);
          this.runtime.currentTargetLabel = `Batch ${offset + 1}–${offset + count} of ${targetsToScan.length}`;
          this.log(
            'info',
            `Batch ${offset + 1}–${offset + count}: synced ${batchUpdated}/${count} group(s) (${totalUpdated} total).`
          );
        },
        async (tab, t) => {
          await tab.goto(t.value, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => { });
          for (let p = 0; p < 10; p++) {
            if (this.runId !== token) return null;
            const loginCheck = await tab.evaluate(checkLoginStateInPage).catch(() => ({ needsLogin: false }));
            if (loginCheck.needsLogin) throw new Error('LOGIN_REQUIRED');
            const info = await tab.evaluate(extractGroupMemberCountInPage).catch(() => ({ rawLine: '' }));
            const memberCount = parseMemberCount(info.rawLine);
            if (memberCount !== null) {
              return { memberCount, rawLine: info.rawLine };
            }
            if (!(await this.sleepWithCheck(450, token))) return null;
          }
          return { memberCount: null, rawLine: '' };
        }
      );

      if (this.runId !== token) return;
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.log('success', `Member count sync complete — updated ${totalUpdated} of ${targetsToScan.length} group(s).`);
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Member sync failed: ${err.message}`);
      }
    }
  },

  async refreshAnalytics({ manual = false, batchSize = 20 } = {}) {
    if (this.isBusyOperation()) {
      if (manual) throw new Error('Another operation is currently active.');
      return;
    }

    const state = loadState();
    const trackable = (state.analyticsPosts || []).filter((p) =>
      /\/groups\/[^/]+\/(?:posts|permalink)\//i.test(p.postUrl || '')
    );

    if (trackable.length === 0) {
      if (manual) {
        this.log('info', 'No direct published post links tracked yet. Direct posts saved after publishing will appear here.');
      }
      this.runtime.nextAnalyticsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      this.emit();
      return;
    }

    const concurrency = Math.max(1, Math.min(20, Number(batchSize) || 20));
    const token = ++this.runId;
    const batch = trackable.slice(0, 120);
    this.runtime.status = 'refreshing_analytics';
    this.runtime.phase = 'analytics';
    this.runtime.currentIndex = 0;
    this.runtime.totalSelected = batch.length;
    this.log(
      'info',
      `Refreshing post analytics for ${batch.length} published post(s) in batches of ${concurrency} parallel tabs…`
    );

    try {
      let updatedCount = 0;

      await this.runBatchInTabs(
        batch,
        concurrency,
        token,
        async (results, offset, count) => {
          const curState = loadState();
          const nowIso = new Date().toISOString();
          let batchUpdated = 0;

          for (const r of results) {
            if (!r.ok || !r.data) continue;
            const item = (curState.analyticsPosts || []).find((x) => x.id === r.item.id);
            if (item) {
              item.likes = r.data.likes;
              item.comments = r.data.comments;
              item.shares = r.data.shares;
              item.reach = r.data.reach;
              item.lastCheckedAt = nowIso;
              item.history = [
                ...(item.history || []),
                {
                  checkedAt: nowIso,
                  likes: r.data.likes,
                  comments: r.data.comments,
                  shares: r.data.shares,
                  reach: r.data.reach
                }
              ].slice(-48);
              batchUpdated++;
              updatedCount++;
            }
          }

          if (batchUpdated > 0) saveState(curState);
          this.runtime.currentIndex = Math.min(batch.length - 1, offset + count - 1);
          this.runtime.currentTargetLabel = `Analytics ${offset + 1}–${offset + count} of ${batch.length}`;
          this.log('info', `Analytics batch ${offset + 1}–${offset + count}: refreshed ${batchUpdated}/${count} post(s).`);
        },
        async (tab, post) => {
          await tab.goto(post.postUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => { });
          if (!(await this.sleepWithCheck(2200, token))) return null;
          return await tab.evaluate(extractPostMetricsInPage).catch(() => ({
            likes: post.likes || 0,
            comments: post.comments || 0,
            shares: post.shares || 0,
            reach: post.reach ?? null
          }));
        }
      );

      if (this.runId !== token) return;
      const doneNow = new Date();
      this.runtime.lastAnalyticsAt = doneNow.toISOString();
      this.runtime.nextAnalyticsAt = new Date(doneNow.getTime() + 60 * 60 * 1000).toISOString();
      this.runtime.status = 'completed';
      this.runtime.phase = 'idle';
      this.log('success', `Analytics updated for ${updatedCount} post(s). Next automatic hourly check in 60 min.`);
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        this.log('error', `Analytics refresh failed: ${err.message}`);
      }
    }
  },

  updateTargetResult(targetId, status, message) {
    const state = loadState();
    const target = state.targets.find((t) => t.id === targetId);
    if (target) {
      target.lastStatus = status;
      target.lastMessage = message;
      target.lastRunAt = new Date().toISOString();
      saveState(state);
    }
  }
};
