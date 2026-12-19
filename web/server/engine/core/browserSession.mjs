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

export const core_browserSession_mjs_methods = {
  subscribe(res) {
    this.clients.add(res);
    res.write(`data: ${JSON.stringify(this.getSnapshot())}\n\n`);
    return () => {
      this.clients.delete(res);
    };
  },

  emit(immediate = false) {
    if (immediate) {
      if (this.emitTimer) {
        clearTimeout(this.emitTimer);
        this.emitTimer = null;
      }
      this.broadcastSnapshot();
      return;
    }
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.broadcastSnapshot();
    }, 250);
  },

  broadcastSnapshot() {
    if (!this.clients || this.clients.size === 0) return;
    try {
      const payload = `data: ${JSON.stringify(this.getSnapshot())}\n\n`;
      for (const res of this.clients) {
        try {
          res.write(payload);
        } catch {
          this.clients.delete(res);
        }
      }
    } catch (err) {
      console.warn('[Engine] broadcastSnapshot error:', err.message);
    }
  },

  getProfileDir() {
    return getWorkspaceProfileDir(this.currentWorkspaceId);
  },

  async switchWorkspace(newWorkspaceId) {
    if (!newWorkspaceId) {
      throw new Error('Workspace ID is required.');
    }
    if (this.currentWorkspaceId === newWorkspaceId) {
      return this.getSnapshot();
    }

    // If an operation is running, stop it cleanly rather than blocking the user
    if (this.isBusyOperation() || this.runtime.status === 'running') {
      this.log('warn', `Stopping active operation in workspace "${this.currentWorkspaceId}" before switching to "${newWorkspaceId}".`);
      this.stopCampaign('Switched to another workspace.');
      await new Promise((r) => setTimeout(r, 200));
    }

    // Fast and clean browser close without blocking on heavy PowerShell CIM queries
    if (this.runtime.browserOpen || this.context || this.nativeChildPid) {
      this.log('info', `Closing browser before switching to workspace "${newWorkspaceId}".`);
      if (this.context) {
        await this.context.close().catch(() => { });
        this.context = null;
        this.page = null;
      }
      if (this.nativeChildPid) {
        try {
          process.kill(this.nativeChildPid, 'SIGKILL');
        } catch { }
        this.nativeChildPid = null;
      }
      this.runtime.browserOpen = false;
      this.runtime.loggedIn = false;
      this.runtime.currentUrl = '';
      this.lastPreviewBuffer = null;
      this.lastPreviewAt = 0;
    }

    // Clear stale locks in target profile directory so it can launch without friction
    const targetProfileDir = getWorkspaceProfileDir(newWorkspaceId);
    const lockNames = ['lockfile', 'SingletonLock', 'SingletonCookie', 'SingletonSocket'];
    for (const name of lockNames) {
      try {
        fs.rmSync(path.join(targetProfileDir, name), { force: true, recursive: true });
      } catch { }
    }

    setActiveWorkspaceId(newWorkspaceId);
    this.currentWorkspaceId = newWorkspaceId;
    this.runtime.browserOpen = false;
    this.runtime.loggedIn = false;
    this.runtime.currentUrl = '';
    this.runtime.status = 'idle';
    this.runtime.phase = 'idle';
    this.log('success', `Switched active workspace to "${newWorkspaceId}". All data loaded locally.`);
    this.emit();
    return this.getSnapshot();
  },

  getSnapshot() {
    const store = loadState(this.currentWorkspaceId);
    const wsIndex = loadWorkspacesIndex();
    this.runtime.nextScheduledFriendsAt = computeNextScheduledAt(normalizeFriendSettings(store.friends?.settings));
    this.runtime.nextScheduledCommentsAt = computeNextScheduledAt(normalizeCommentSettings(store.comments?.settings));
    const ss = normalizeSocialSettings(store.social?.settings);
    const nextTt = computeNextScheduledAt({
      scheduleEnabled: ss.tiktokScheduleEnabled,
      scheduleTime: ss.tiktokScheduleTime,
      lastScheduledRunDate: ss.tiktokLastScheduledRunDate
    });
    const nextIg = computeNextScheduledAt({
      scheduleEnabled: ss.instagramScheduleEnabled,
      scheduleTime: ss.instagramScheduleTime,
      lastScheduledRunDate: ss.instagramLastScheduledRunDate
    });
    const nextLegacy = computeNextScheduledAt(ss);
    const pendingQueue = getAllPendingScheduledPosts();
    const nextQueueJob = pendingQueue[0] || null;
    const nextCandidates = [nextTt, nextIg, nextLegacy].filter(Boolean);
    if (nextQueueJob?.scheduledAt) {
      nextCandidates.push(nextQueueJob.scheduledAt);
    }
    nextCandidates.sort();
    this.runtime.nextScheduledSocialAt = nextCandidates[0] || null;
    this.runtime.nextScheduledPost = nextQueueJob || null;
    this.runtime.pendingScheduleCount = pendingQueue.length;
    this.runtime.scheduleEnabled = ss.scheduleEnabled !== false;
    return {
      runtime: {
        ...this.runtime,
        socialAuth: { ...this.runtime.socialAuth },
        socialRun: { ...this.runtime.socialRun },
        friendsRun: { ...this.runtime.friendsRun },
        commentsRun: { ...this.runtime.commentsRun },
        summary: { ...this.runtime.summary }
      },
      store,
      workspaces: {
        activeId: this.currentWorkspaceId || wsIndex.activeWorkspaceId || 'default',
        list: wsIndex.workspaces || []
      }
    };
  },

  log(level, message, detail = '') {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      message,
      detail
    };
    this.runtime.logs = [entry, ...this.runtime.logs].slice(0, 120);
    this.emit();
  },

  async unlockBrowserProfile({ forceAll = false } = {}) {
    this.log('info', 'Unlocking browser profile and releasing locks…');
    if (this.context) {
      await this.context.close().catch(() => { });
      this.context = null;
      this.page = null;
    }
    if (this.nativeChildPid) {
      try {
        process.kill(this.nativeChildPid, 'SIGKILL');
      } catch { }
      this.nativeChildPid = null;
    }

    const { exec } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const execAsync = promisify(exec);

    const targetProfileDir = path.resolve(this.getProfileDir());
    if (process.platform === 'win32') {
      try {
        // Scope termination strictly to processes using THIS workspace's profile directory
        const escapedDir = targetProfileDir.replace(/'/g, "''");
        const psCmd = `Get-CimInstance Win32_Process -Filter "name = 'chrome.exe' or name = 'msedge.exe'" | Where-Object { $_.CommandLine -like '*${escapedDir}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
        await execAsync(`powershell -NoProfile -NonInteractive -Command "${psCmd}"`, { timeout: 10000 }).catch(() => { });
      } catch { }

      if (forceAll) {
        try {
          await execAsync('taskkill /F /T /IM chrome.exe', { timeout: 5000 }).catch(() => { });
        } catch { }
      }
    } else {
      try {
        const safeDir = targetProfileDir.replace(/"/g, '');
        await execAsync(`pkill -9 -f "${safeDir}"`, { timeout: 4000 }).catch(() => { });
      } catch { }
    }

    await new Promise((r) => setTimeout(r, 1000));

    // Remove lock files if left behind
    const lockNames = ['lockfile', 'SingletonLock', 'SingletonCookie', 'SingletonSocket'];
    for (const name of lockNames) {
      const lockPath = path.join(this.getProfileDir(), name);
      try {
        fs.rmSync(lockPath, { force: true, recursive: true });
      } catch { }
    }

    this.runtime.browserOpen = false;
    this.runtime.loggedIn = false;
    this.runtime.currentUrl = '';
    this.lastPreviewBuffer = null;
    this.lastPreviewAt = 0;
    this.marketplaceCancelRequested = false;
    this.emit();
    this.log('success', 'Browser profile unlocked and ready.');
    return { ok: true, message: 'Browser profile unlocked successfully.' };
  },

  async ensureBrowser({ navigateToHome = false, targetUrl = null } = {}) {
    if (this.context) {
      const openPages = (this.context.pages?.() || []).filter((p) => !p.isClosed());
      if (openPages.length > 0) {
        if (!this.page || this.page.isClosed()) {
          this.page = openPages[0];
        }
        await this.page.bringToFront().catch(() => { });
        if (targetUrl) {
          await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        }
        await this.refreshBrowserStatus();
        return this.page;
      }
      // Browser context exists cleanly without open pages — reuse existing context instead of launching a second Chrome
      try {
        this.page = await this.context.newPage();
        this.runtime.browserOpen = true;
        if (targetUrl) {
          await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        } else if (navigateToHome) {
          await this.page.goto('https://m.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        }
        await this.refreshBrowserStatus();
        return this.page;
      } catch {
        this.context = null;
        this.page = null;
      }
    }

    const executablePath = findBrowserExecutable();
    if (!executablePath) {
      throw new Error(
        'No local Chrome or Edge browser executable was found. Set CHROME_PATH or install Chrome/Edge.'
      );
    }

    const browserLabel = executablePath.toLowerCase().includes('msedge') ? 'Microsoft Edge' : 'Google Chrome';
    this.log('info', `Launching persistent ${browserLabel} session…`);

    const launchOpts = {
      executablePath,
      headless: false,
      viewport: null,
      ignoreDefaultArgs: ['--enable-automation'],
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-notifications',
        '--no-default-browser-check',
        '--no-first-run',
        '--start-maximized'
      ]
    };

    try {
      this.context = await chromium.launchPersistentContext(this.getProfileDir(), launchOpts);
    } catch (launchErr) {
      const msg = String(launchErr?.message || '');
      if (
        msg.includes('Opening in existing browser session') ||
        msg.includes('already in use') ||
        msg.includes('Target page, context or browser has been closed') ||
        msg.includes('Process singleton')
      ) {
        this.log('warn', 'Detected existing browser lock or profile conflict. Auto-releasing locks and retrying…');
        await this.unlockBrowserProfile({ forceAll: false });
        await new Promise((r) => setTimeout(r, 1500));
        try {
          this.context = await chromium.launchPersistentContext(this.getProfileDir(), launchOpts);
        } catch (retryErr) {
          this.log('warn', 'Retrying browser launch with deep unlock…');
          await this.unlockBrowserProfile({ forceAll: false });
          await new Promise((r) => setTimeout(r, 2000));
          this.context = await chromium.launchPersistentContext(this.getProfileDir(), launchOpts);
        }
      } else {
        throw launchErr;
      }
    }

    // Note: Do not inject custom getter on navigator.webdriver via addInitScript,
    // as Google Accounts explicitly detects monkey-patched navigator property descriptors
    // and throws "This browser or app may not be secure".
    // Flags --disable-blink-features=AutomationControlled in launchOpts handle this cleanly.

    this.context.on('close', () => {
      this.context = null;
      this.page = null;
      this.commentsPage = null;
      this.friendsPage = null;
      this.lastPreviewBuffer = null;
      this.lastPreviewAt = 0;
      this.runtime.browserOpen = false;
      this.runtime.loggedIn = false;
      this.runtime.currentUrl = '';
      this.campaignRunId++;
      this.commentsRunId++;
      this.friendsRunId++;
      this.marketplaceRunId++;
      this.runId++;
      this.runtime.campaignStatus = 'stopped';
      this.runtime.commentsStatus = 'stopped';
      this.runtime.friendsStatus = 'stopped';
      this.runtime.marketplaceStatus = 'stopped';
      this.runtime.status = 'stopped';
      this.runtime.phase = 'idle';
      this.log('warn', 'Automation browser window was closed.');
    });

    const pages = this.context.pages();
    this.page = pages.length > 0 ? pages[0] : await this.context.newPage();
    this.runtime.browserOpen = true;
    this.runtime.browserName = browserLabel;

    if (targetUrl) {
      await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
    } else if (navigateToHome || !this.page.url().includes('facebook.com')) {
      await this.page.goto('https://m.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
    }

    await this.refreshBrowserStatus();
    this.log('success', `${browserLabel} ready.`);
    return this.page;
  },

  async createDedicatedTab(taskName = 'tab') {
    await this.ensureBrowser();
    if (!this.context) {
      throw new Error('Browser session is not available.');
    }
    const page = await this.context.newPage();
    this.log('info', `Opened new dedicated browser tab for ${taskName}.`);
    return page;
  },

  async refreshBrowserStatus() {
    if (!this.page || this.page.isClosed()) {
      this.runtime.browserOpen = false;
      this.runtime.loggedIn = false;
      this.runtime.currentUrl = '';
      this.emit();
      return this.runtime;
    }
    try {
      const state = await this.page.evaluate(checkLoginStateInPage);
      this.runtime.browserOpen = true;
      this.runtime.loggedIn = Boolean(state.loggedIn);
      this.runtime.currentUrl = state.url || this.page.url();
    } catch {
      this.runtime.browserOpen = true;
      this.runtime.currentUrl = this.page.url();
    }
    this.emit();
    return this.runtime;
  },

  async closeBrowser() {
    this.stopCampaign('Browser closed by user.');
    if (this.context) {
      await this.context.close().catch(() => { });
      this.context = null;
      this.page = null;
    }
    if (this.nativeChildPid) {
      try {
        process.kill(this.nativeChildPid, 'SIGKILL');
      } catch { }
      this.nativeChildPid = null;
    }
    this.runtime.browserOpen = false;
    this.runtime.loggedIn = false;
    this.runtime.currentUrl = '';
    this.lastPreviewBuffer = null;
    this.lastPreviewAt = 0;
    this.marketplaceCancelRequested = false;
    this.emit();
    this.log('info', 'Automation browser closed.');
    return { ok: true, message: 'Browser closed.' };
  },

  async capturePreviewJpeg() {
    if (!this.page || this.page.isClosed()) {
      this.lastPreviewBuffer = null;
      return null;
    }
    const now = Date.now();
    if (this.lastPreviewBuffer && now - this.lastPreviewAt < 450) {
      return this.lastPreviewBuffer;
    }
    if (this.previewInFlight) {
      return this.previewInFlight;
    }

    const activePage = this.page;
    this.previewInFlight = (async () => {
      try {
        const buffer = await activePage.screenshot({
          type: 'jpeg',
          quality: 65,
          animations: 'allow'
        });
        if (buffer) {
          this.lastPreviewBuffer = buffer;
          this.lastPreviewAt = Date.now();
          try {
            this.runtime.currentUrl = activePage.url();
          } catch {
            // ignore closed page url read
          }
        }
        return buffer;
      } catch {
        return this.lastPreviewBuffer;
      } finally {
        this.previewInFlight = null;
      }
    })();

    return this.previewInFlight;
  },

  isTaskCancelled(taskType, token) {
    if (taskType === 'comments') {
      return this.commentsRunId !== token;
    }
    if (taskType === 'friends') {
      return this.friendsRunId !== token;
    }
    if (taskType === 'marketplace') {
      return this.marketplaceRunId !== token || this.marketplaceCancelRequested;
    }
    if (taskType === 'campaign') {
      return this.campaignRunId !== token && this.runId !== token;
    }
    return this.runId !== token;
  },

  async sleepWithCheck(ms, token, taskType = 'campaign') {
    const step = 250;
    let elapsed = 0;
    while (elapsed < ms) {
      if (this.isTaskCancelled(taskType, token)) return false;
      await this.waitIfPaused(token, taskType);
      if (this.isTaskCancelled(taskType, token)) return false;
      const chunk = Math.min(step, ms - elapsed);
      await new Promise((r) => setTimeout(r, chunk));
      elapsed += chunk;
    }
    return !this.isTaskCancelled(taskType, token);
  },

  async checkActivePageSafetyWarning(targetPage = null) {
    const p = targetPage || this.page;
    if (!p || p.isClosed()) return { blocked: false, confirmPopup: false, text: '' };
    return await p.evaluate(checkFriendRateLimitDialogInPage).catch(() => ({
      blocked: false,
      confirmPopup: false,
      text: ''
    }));
  },

  triggerSafetyAutoStop(reasonText, { lockScheduleToday = true } = {}) {
    this.campaignRunId++;
    this.runId++;
    if (this.pauseResolver) {
      const r = this.pauseResolver;
      this.pauseResolver = null;
      r();
    }
    if (this.manualResolver) {
      const r = this.manualResolver;
      this.manualResolver = null;
      r('stopped');
    }

    const cleanReason = String(reasonText || 'Facebook rate-limit or safety restriction detected.').trim();
    this.runtime.campaignStatus = 'error';
    this.runtime.status = 'error';
    this.runtime.phase = 'idle';
    this.runtime.countdownSeconds = 0;
    this.runtime.campaignCountdownSeconds = 0;
    this.runtime.currentTargetLabel = 'Auto-stopped: Facebook safety warning';
    this.runtime.safetyAlert = cleanReason;

    this.log('error', `Facebook safety warning detected — auto-stopped immediately: ${cleanReason}`);
    this.emit();
  },

  triggerCommentsSafetyAutoStop(reasonText, { lockScheduleToday = true } = {}) {
    this.commentsRunId++;
    if (this.commentsPauseResolver) {
      const r = this.commentsPauseResolver;
      this.commentsPauseResolver = null;
      r();
    }
    const cleanReason = String(reasonText || 'Facebook safety restriction detected in Auto Comments.').trim();
    this.runtime.commentsStatus = 'error';
    this.runtime.commentsCountdownSeconds = 0;
    this.runtime.safetyAlert = cleanReason;
    if (this.commentsPage && !this.commentsPage.isClosed()) {
      this.commentsPage.close().catch(() => { });
      this.commentsPage = null;
    }
    if (lockScheduleToday) {
      const st = loadState();
      if (st.comments?.settings) {
        st.comments.settings.lastScheduledRunDate = localDateKey();
        saveState(st);
      }
    }
    this.log('error', `Auto Comments stopped: ${cleanReason}`);
    this.emit();
  },

  triggerFriendsSafetyAutoStop(reasonText, { lockScheduleToday = true } = {}) {
    this.friendsRunId++;
    if (this.friendsPauseResolver) {
      const r = this.friendsPauseResolver;
      this.friendsPauseResolver = null;
      r();
    }
    const cleanReason = String(reasonText || 'Facebook safety restriction detected in Add Friends.').trim();
    this.runtime.friendsStatus = 'error';
    this.runtime.friendsCountdownSeconds = 0;
    this.runtime.safetyAlert = cleanReason;
    if (this.friendsPage && !this.friendsPage.isClosed()) {
      this.friendsPage.close().catch(() => { });
      this.friendsPage = null;
    }
    if (lockScheduleToday) {
      const st = loadState();
      if (st.friends?.settings) {
        st.friends.settings.lastScheduledRunDate = localDateKey();
        saveState(st);
      }
    }
    this.log('error', `Add Friends stopped: ${cleanReason}`);
    this.emit();
  },

  async countdown(seconds, token, { checkSafety = false, taskType = 'campaign', page = null } = {}) {
    const setCountdown = (sec) => {
      if (taskType === 'comments') {
        this.runtime.commentsCountdownSeconds = sec;
      } else if (taskType === 'friends') {
        this.runtime.friendsCountdownSeconds = sec;
      } else {
        this.runtime.campaignCountdownSeconds = sec;
      }
      this.runtime.countdownSeconds = sec;
    };

    for (let rem = seconds; rem > 0; rem--) {
      if (this.isTaskCancelled(taskType, token)) {
        setCountdown(0);
        this.emit();
        return false;
      }
      await this.waitIfPaused(token, taskType);
      if (this.isTaskCancelled(taskType, token)) {
        setCountdown(0);
        this.emit();
        return false;
      }
      setCountdown(rem);
      this.emit();

      for (let sub = 0; sub < 4; sub++) {
        if (this.isTaskCancelled(taskType, token)) {
          setCountdown(0);
          this.emit();
          return false;
        }
        await new Promise((r) => setTimeout(r, 250));
      }

      if (checkSafety && (rem % 2 === 0 || rem === seconds)) {
        const guard = await this.checkActivePageSafetyWarning(page);
        if (guard.blocked && !this.isTaskCancelled(taskType, token)) {
          if (taskType === 'comments') {
            this.triggerCommentsSafetyAutoStop(guard.text);
          } else if (taskType === 'friends') {
            this.triggerFriendsSafetyAutoStop(guard.text);
          } else {
            this.triggerSafetyAutoStop(guard.text);
          }
          return false;
        }
      }
    }
    setCountdown(0);
    this.emit();
    return !this.isTaskCancelled(taskType, token);
  },

  async waitIfPaused(token, taskType = 'campaign') {
    if (taskType === 'comments') {
      while (this.runtime.commentsStatus === 'paused' && this.commentsRunId === token) {
        await new Promise((resolve) => {
          this.commentsPauseResolver = resolve;
        });
      }
      return;
    }
    if (taskType === 'friends') {
      while (this.runtime.friendsStatus === 'paused' && this.friendsRunId === token) {
        await new Promise((resolve) => {
          this.friendsPauseResolver = resolve;
        });
      }
      return;
    }
    while (
      (this.runtime.campaignStatus === 'paused' || this.runtime.status === 'paused') &&
      (this.campaignRunId === token || this.runId === token)
    ) {
      await new Promise((resolve) => {
        this.pauseResolver = resolve;
      });
    }
  },

  pauseCampaign() {
    if (this.runtime.campaignStatus === 'running' || this.runtime.status === 'running') {
      this.pausedFromStatus = 'running';
      this.runtime.campaignStatus = 'paused';
      this.runtime.status = 'paused';
      this.log('warn', 'Campaign paused by user.');
      this.emit();
    }
  },

  resumeCampaign() {
    if (this.runtime.campaignStatus === 'paused' || this.runtime.status === 'paused') {
      this.runtime.campaignStatus = 'running';
      this.runtime.status = 'running';
      if (this.pauseResolver) {
        const resolve = this.pauseResolver;
        this.pauseResolver = null;
        resolve();
      }
      this.log('info', 'Campaign resumed.');
      this.emit();
    }
  },

  confirmManualNext(outcome = 'posted') {
    if (this.manualResolver) {
      const resolve = this.manualResolver;
      this.manualResolver = null;
      resolve(outcome);
    }
  },

  stopCampaign(reason = 'Campaign stopped by user.') {
    this.campaignRunId++;
    this.runId++;
    if (this.pauseResolver) {
      const r = this.pauseResolver;
      this.pauseResolver = null;
      r();
    }
    if (this.manualResolver) {
      const r = this.manualResolver;
      this.manualResolver = null;
      r('stopped');
    }
    this.runtime.campaignStatus = 'stopped';
    this.runtime.campaignCountdownSeconds = 0;
    this.runtime.status = 'stopped';
    this.runtime.phase = 'idle';
    this.runtime.countdownSeconds = 0;
    this.runtime.currentTargetLabel = '';
    this.runtime.safetyAlert = '';

    const state = loadState();
    if (state.activeSessionId && Array.isArray(state.sessions)) {
      const s = state.sessions.find((x) => x.id === state.activeSessionId);
      if (s && s.status === 'running') {
        s.status = 'stopped';
        s.updatedAt = new Date().toISOString();
        saveState(state);
      }
    }
    this.log('warn', reason);
    this.emit();
  },

  pauseAutoComments() {
    if (
      this.runtime.commentsStatus === 'commenting' ||
      this.runtime.commentsStatus === 'comments_break' ||
      this.runtime.commentsStatus === 'comments_wait'
    ) {
      this.runtime.commentsStatus = 'paused';
      this.log('warn', 'Auto Comments paused by user.');
      this.emit();
    }
  },

  resumeAutoComments() {
    if (this.runtime.commentsStatus === 'paused') {
      this.runtime.commentsStatus = 'commenting';
      if (this.commentsPauseResolver) {
        const resolve = this.commentsPauseResolver;
        this.commentsPauseResolver = null;
        resolve();
      }
      this.log('info', 'Auto Comments resumed.');
      this.emit();
    }
  },

  stopAutoComments(reason = 'Auto Comments stopped by user.') {
    this.commentsRunId++;
    if (this.commentsPauseResolver) {
      const r = this.commentsPauseResolver;
      this.commentsPauseResolver = null;
      r();
    }
    this.runtime.commentsStatus = 'stopped';
    this.runtime.commentsCountdownSeconds = 0;
    if (this.commentsPage && !this.commentsPage.isClosed()) {
      this.commentsPage.close().catch(() => { });
      this.commentsPage = null;
    }
    this.log('warn', reason);
    this.emit();
  },

  pauseAutoMessaging() {
    if (
      this.runtime.messagingStatus === 'messaging' ||
      this.runtime.messagingStatus === 'messaging_break' ||
      this.runtime.messagingStatus === 'messaging_wait'
    ) {
      this.runtime.messagingStatus = 'paused';
      this.log('warn', 'Auto Messaging paused by user.');
      this.emit();
    }
  },

  resumeAutoMessaging() {
    if (this.runtime.messagingStatus === 'paused') {
      this.runtime.messagingStatus = 'messaging';
      if (this.messagingPauseResolver) {
        const resolve = this.messagingPauseResolver;
        this.messagingPauseResolver = null;
        resolve();
      }
      this.log('info', 'Auto Messaging resumed.');
      this.emit();
    }
  },

  stopAutoMessaging(reason = 'Auto Messaging stopped by user.') {
    this.messagingRunId++;
    if (this.messagingPauseResolver) {
      const r = this.messagingPauseResolver;
      this.messagingPauseResolver = null;
      r();
    }
    this.runtime.messagingStatus = 'stopped';
    this.runtime.messagingCountdownSeconds = 0;
    if (this.messagingPage && !this.messagingPage.isClosed()) {
      this.messagingPage.close().catch(() => { });
      this.messagingPage = null;
    }
    this.log('warn', reason);
    this.emit();
  },

  pauseAddFriends() {
    if (
      this.runtime.friendsStatus === 'adding_friends' ||
      this.runtime.friendsStatus === 'friends_break' ||
      this.runtime.friendsStatus === 'friends_navigate' ||
      this.runtime.friendsStatus === 'friends_count'
    ) {
      this.runtime.friendsStatus = 'paused';
      this.log('warn', 'Add Friends paused by user.');
      this.emit();
    }
  },

  resumeAddFriends() {
    if (this.runtime.friendsStatus === 'paused') {
      this.runtime.friendsStatus = 'adding_friends';
      if (this.friendsPauseResolver) {
        const resolve = this.friendsPauseResolver;
        this.friendsPauseResolver = null;
        resolve();
      }
      this.log('info', 'Add Friends resumed.');
      this.emit();
    }
  },

  stopAddFriends(reason = 'Add Friends stopped by user.') {
    this.friendsRunId++;
    if (this.friendsPauseResolver) {
      const r = this.friendsPauseResolver;
      this.friendsPauseResolver = null;
      r();
    }
    this.runtime.friendsStatus = 'stopped';
    this.runtime.friendsCountdownSeconds = 0;
    if (this.friendsPage && !this.friendsPage.isClosed()) {
      this.friendsPage.close().catch(() => { });
      this.friendsPage = null;
    }
    this.log('warn', reason);
    this.emit();
  },

  isCampaignActive() {
    return (
      this.runtime.campaignStatus === 'running' ||
      this.runtime.campaignStatus === 'paused' ||
      this.runtime.campaignStatus === 'waiting_manual' ||
      this.runtime.status === 'running' ||
      this.runtime.status === 'waiting_manual'
    );
  },

  isCommentsActive() {
    return (
      this.runtime.commentsStatus === 'commenting' ||
      this.runtime.commentsStatus === 'comments_break' ||
      this.runtime.commentsStatus === 'comments_wait' ||
      this.runtime.commentsStatus === 'paused' ||
      (this.runtime.status === 'commenting' && !this.runtime.commentsStatus)
    );
  },

  isMessagingActive() {
    return (
      this.runtime.messagingStatus === 'messaging' ||
      this.runtime.messagingStatus === 'messaging_break' ||
      this.runtime.messagingStatus === 'messaging_wait' ||
      this.runtime.messagingStatus === 'paused'
    );
  },

  isIgCommentsActive() {
    return ['commenting', 'comments_wait', 'comments_break'].includes(this.runtime.igCommentsStatus);
  },

  isIgOutreachActive() {
    return ['messaging', 'messaging_wait', 'messaging_break'].includes(this.runtime.igOutreachStatus);
  },

  isLinkedInActive() {
    return ['messaging', 'messaging_wait', 'messaging_break'].includes(this.runtime.linkedinStatus);
  },

  stopLinkedInOutreach(reason = 'LinkedIn automation stopped by user.') {
    this.linkedinRunId++;
    this.runtime.linkedinStatus = 'stopped';
    this.runtime.linkedinCountdownSeconds = 0;
    if (this.linkedinPage && !this.linkedinPage.isClosed()) {
      this.linkedinPage.close().catch(() => {});
      this.linkedinPage = null;
    }
    this.log('warn', reason);
    this.emit();
  },

  stopIgComments(reason = 'Instagram Auto Comments stopped by user.') {
    this.igCommentsRunId++;
    this.runtime.igCommentsStatus = 'stopped';
    this.runtime.igCommentsCountdownSeconds = 0;
    if (this.igCommentsPage && !this.igCommentsPage.isClosed()) {
      this.igCommentsPage.close().catch(() => {});
      this.igCommentsPage = null;
    }
    this.log('warn', reason);
    this.emit();
  },

  stopIgOutreach(reason = 'Instagram Outreach stopped by user.') {
    this.igOutreachRunId++;
    this.runtime.igOutreachStatus = 'stopped';
    this.runtime.igOutreachCountdownSeconds = 0;
    if (this.igOutreachPage && !this.igOutreachPage.isClosed()) {
      this.igOutreachPage.close().catch(() => {});
      this.igOutreachPage = null;
    }
    this.log('warn', reason);
    this.emit();
  },

  isFriendsActive() {
    return (
      this.runtime.friendsStatus === 'adding_friends' ||
      this.runtime.friendsStatus === 'friends_break' ||
      this.runtime.friendsStatus === 'friends_navigate' ||
      this.runtime.friendsStatus === 'friends_count' ||
      this.runtime.friendsStatus === 'paused' ||
      (this.runtime.status === 'adding_friends' && !this.runtime.friendsStatus)
    );
  },

  isMarketplaceActive() {
    return (
      this.runtime.marketplaceStatus === 'marketplace_publishing' ||
      Boolean(this.runtime.marketplaceRun?.active)
    );
  },

  isBusyOperation(type = null) {
    if (type === 'campaign') return this.isCampaignActive();
    if (type === 'comments') return this.isCommentsActive();
    if (type === 'messaging') return this.isMessagingActive();
    if (type === 'ig_comments') return this.isIgCommentsActive();
    if (type === 'ig_outreach') return this.isIgOutreachActive();
    if (type === 'linkedin') return this.isLinkedInActive();
    if (type === 'friends') return this.isFriendsActive();
    if (type === 'marketplace') return this.isMarketplaceActive();
    return (
      this.runtime.status === 'importing' ||
      this.runtime.status === 'discovering_groups' ||
      this.runtime.status === 'syncing_members' ||
      this.runtime.status === 'refreshing_analytics' ||
      this.runtime.status === 'syncing_friends_count'
    );
  },

  async runBatchInTabs(items, batchSize, token, onBatch, workerFn) {
    const page = await this.ensureBrowser();
    for (let offset = 0; offset < items.length; offset += batchSize) {
      if (this.runId !== token || !this.context) break;
      const slice = items.slice(offset, offset + batchSize);
      const tabs = await Promise.all(
        slice.map(() => this.context.newPage().catch(() => null))
      );

      try {
        await Promise.all(
          tabs.filter(Boolean).map((tab) =>
            tab
              .route('**/*', (route) => {
                const rtype = route.request().resourceType();
                if (rtype === 'image' || rtype === 'media' || rtype === 'font') {
                  return route.abort();
                }
                return route.continue();
              })
              .catch(() => { })
          )
        );
        const results = await Promise.all(
          slice.map(async (item, localIdx) => {
            const tab = tabs[localIdx];
            if (!tab || this.runId !== token) return { item, ok: false, error: 'Stopped' };
            try {
              const data = await workerFn(tab, item, offset + localIdx);
              return { item, ok: true, data };
            } catch (err) {
              return { item, ok: false, error: err?.message || 'Failed' };
            }
          })
        );
        if (this.runId !== token) break;
        await onBatch(results, offset, slice.length);
      } finally {
        await Promise.all(tabs.filter(Boolean).map((t) => t.close().catch(() => { })));
        if (page && !page.isClosed()) {
          await page.bringToFront().catch(() => { });
        }
      }
    }
  },

  async browserInteract({ action = 'bring_to_front', x = 0, y = 0, text = '', key = '', url = '' } = {}) {
    if (this.isBusyOperation()) {
      throw new Error('Wait until current automation completes or pause it before interacting.');
    }
    const allowedActions = new Set(['bring_to_front', 'click', 'type', 'key', 'goto', 'eval', 'upload']);
    if (!allowedActions.has(action)) {
      throw new Error('Unsupported browser interaction action.');
    }
    const allowedKeys = new Set(['Enter', 'Tab', 'Backspace', 'Escape', 'Space', 'ArrowDown', 'ArrowUp']);
    if (action === 'key' && !allowedKeys.has(key)) {
      throw new Error('Unsupported key command.');
    }
    const cleanUrl = String(url || '').trim();
    if (action === 'goto' && !/^https?:\/\//i.test(cleanUrl)) {
      throw new Error('Invalid URL for browser navigation.');
    }

    const page = await this.ensureBrowser();
    await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
    await page.bringToFront().catch(() => { });

    if (action === 'click') {
      const cx = Math.max(1, Math.min(1279, Math.round(Number(x) || 0)));
      const cy = Math.max(1, Math.min(839, Math.round(Number(y) || 0)));
      await page.mouse.click(cx, cy);
      await page.waitForTimeout(450);
    } else if (action === 'type') {
      const val = String(text || '');
      if (val) {
        await page.keyboard.insertText(val);
        await page.waitForTimeout(250);
      }
    } else if (action === 'key') {
      await page.keyboard.press(key);
      await page.waitForTimeout(350);
    } else if (action === 'goto') {
      await page.goto(cleanUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      await page.waitForTimeout(1500);
    } else if (action === 'upload') {
      const targetPath = String(text || '').trim();
      const dialogInputs = page.locator('[role="dialog"] input[type="file"]');
      const count = await dialogInputs.count();
      if (count > 0) {
        for (let idx = 0; idx < count; idx++) {
          await dialogInputs.nth(idx).setInputFiles(targetPath).catch(() => { });
        }
      } else {
        const fileInput = page.locator('input[type="file"]').first();
        await fileInput.waitFor({ state: 'attached', timeout: 15000 });
        await fileInput.setInputFiles(targetPath);
      }
      await page.waitForTimeout(1500);
    } else if (action === 'eval') {
      const code = String(text || '');
      const evalRes = await page.evaluate(code).catch((err) => ({ error: err.message }));
      await this.refreshBrowserStatus();
      this.emit();
      return { ...this.getSnapshot(), evalRes };
    }

    await this.refreshBrowserStatus();
    this.emit();
    return this.getSnapshot();
  }
};
