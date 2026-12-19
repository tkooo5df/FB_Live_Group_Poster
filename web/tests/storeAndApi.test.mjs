import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import {
  STORE_FILE,
  buildCommentText,
  buildPostText,
  buildSocialCaption,
  computeCommentsAnalyticsSummary,
  computeFriendsAnalyticsSummary,
  defaultCommentsState,
  defaultFriendsState,
  defaultSocialState,
  enforceDelay,
  isValidFacebookUrl,
  loadState,
  mergeTargets,
  normalizeCommentSettings,
  normalizeFriendSettings,
  normalizeGroupUrl,
  normalizeSocialSettings,
  parseCommentSourceUrls,
  parseGroupUrls,
  parseMemberCount,
  recordCommentEvent,
  recordFriendRequestEvent,
  recordFriendsCountSnapshot,
  recordSocialPublishEvent
} from '../server/store.mjs';
import { createApp } from '../server/index.mjs';
import { engine } from '../server/engine.mjs';

function invokeApp(app, { method = 'GET', url = '/', body = undefined } = {}) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = { 'content-type': 'application/json' };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.body = body;
    // Express 5 skips body-parser stream reading if _body is true
    if (body !== undefined) {
      req._body = true;
    }

    const headers = {};
    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.locals = {};
    res.setHeader = (k, v) => {
      headers[k.toLowerCase()] = v;
    };
    res.getHeader = (k) => headers[k.toLowerCase()];
    res.removeHeader = (k) => {
      delete headers[k.toLowerCase()];
    };
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.writeHead = (code, hdrs = {}) => {
      res.statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) {
        headers[k.toLowerCase()] = v;
      }
      return res;
    };
    res.write = (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk) => {
      if (chunk !== undefined) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      const text = Buffer.concat(chunks).toString('utf8');
      resolve({ status: res.statusCode, headers, text });
    };
    res.json = (obj) => {
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(obj));
      return res;
    };
    res.send = (val) => {
      res.end(typeof val === 'string' || Buffer.isBuffer(val) ? val : JSON.stringify(val));
      return res;
    };

    app(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: 404, headers, text: 'Not Found' });
    });
  });
}

describe('store helpers', () => {
  it('normalizes and filters Facebook group URLs', () => {
    expect(normalizeGroupUrl('https://www.facebook.com/groups/reactdevs/?ref=share')).toBe(
      'https://m.facebook.com/groups/reactdevs'
    );
    expect(normalizeGroupUrl('https://m.facebook.com/groups/feed')).toBeNull();
    expect(normalizeGroupUrl('https://facebook.com/groups/discover/')).toBeNull();
  });

  it('parses multiline manual group URLs without duplicates', () => {
    const raw = [
      'https://www.facebook.com/groups/alpha/',
      'https://m.facebook.com/groups/alpha?ref=1',
      'https://facebook.com/groups/beta',
      'https://example.com/not-fb',
      'https://www.facebook.com/groups/yours'
    ].join('\n');

    expect(parseGroupUrls(raw)).toEqual([
      'https://m.facebook.com/groups/alpha',
      'https://m.facebook.com/groups/beta'
    ]);
  });

  it('merges targets without duplicates across url variants', () => {
    const first = mergeTargets([], [
      { type: 'url', value: 'https://www.facebook.com/groups/test1/', selected: true },
      { type: 'name', value: 'Live Streamers', selected: false }
    ]);
    expect(first.added).toBe(2);

    const second = mergeTargets(first.targets, [
      { type: 'url', value: 'https://m.facebook.com/groups/test1', selected: false },
      { type: 'name', value: 'live streamers', selected: true },
      { type: 'url', value: 'https://m.facebook.com/groups/test2', selected: false }
    ]);
    expect(second.added).toBe(1);
    expect(second.targets).toHaveLength(3);
    expect(second.targets[0].selected).toBe(true);
  });

  it('enforces minimum 10s safety delay and builds post text', () => {
    expect(enforceDelay(3)).toBe(10);
    expect(enforceDelay(undefined)).toBe(15);
    expect(enforceDelay(45)).toBe(45);
    expect(enforceDelay(999)).toBe(300);

    expect(buildPostText('Hello #Live', 'https://fb.watch/abc')).toBe(
      'Hello #Live\n\nhttps://fb.watch/abc'
    );
    expect(buildPostText('', 'https://fb.watch/abc')).toBe('https://fb.watch/abc');
    expect(buildPostText('Only text', '')).toBe('Only text');
    expect(isValidFacebookUrl('https://fb.watch/xyz')).toBe(true);
    expect(isValidFacebookUrl('https://evil.example.com/foo')).toBe(false);
  });

  it('parses member counts with Arabic and English numerals and suffixes', () => {
    expect(parseMemberCount('Public group · 24K members')).toBe(24000);
    expect(parseMemberCount('مجموعة عامة · ١٢ ألف عضو')).toBe(12000);
    expect(parseMemberCount('1.5M members')).toBe(1500000);
    expect(parseMemberCount('500 members')).toBe(500);
    expect(parseMemberCount('مجموعة خاصة · 350 عضو')).toBe(350);

    expect(parseMemberCount('374 members')).toBe(374);
    expect(parseMemberCount('12.5K members')).toBe(12500);
    expect(parseMemberCount('1.2M membres')).toBe(1200000);
    expect(parseMemberCount('45 ألف عضو')).toBe(45000);
    expect(parseMemberCount('1,240 members')).toBe(1240);
  });

  it('tracks friend settings, daily sent requests, growth, and acceptance rates', () => {
    const clean = normalizeFriendSettings({
      targetCountPerRun: 999,
      delayMinSeconds: 2,
      delayMaxSeconds: 4,
      breakAfterCount: 5,
      breakDurationSeconds: 90,
      scheduleEnabled: true,
      scheduleTime: '7:5'
    });
    expect(clean.targetCountPerRun).toBe(200);
    expect(clean.delayMinSeconds).toBe(5);
    expect(clean.delayMaxSeconds).toBe(5);
    expect(clean.scheduleTime).toBe('07:05');

    const friends = defaultFriendsState();
    recordFriendsCountSnapshot(friends, 500, '2026-11-10T09:00:00.000Z');
    for (let i = 0; i < 10; i++) {
      recordFriendRequestEvent(friends, {
        status: 'sent',
        name: `User ${i}`,
        profileUrl: `https://www.facebook.com/user.${i}`,
        sentAt: '2026-11-10T10:00:00.000Z',
        dateKey: '2026-11-10'
      });
    }
    recordFriendsCountSnapshot(friends, 506, '2026-11-10T18:00:00.000Z');

    const summary = computeFriendsAnalyticsSummary(friends, '2026-11-10');
    expect(summary.currentFriendsCount).toBe(506);
    expect(summary.totalGained).toBe(6);
    expect(summary.totalSent).toBe(10);
    expect(summary.overallAcceptancePct).toBe(60);
    expect(summary.sentToday).toBe(10);
    expect(summary.gainedToday).toBe(6);
  });
});

describe('Express API endpoints', () => {
  it('serves state, validates campaign updates, manages targets, and exports CSV', async () => {
    const hadStore = fs.existsSync(STORE_FILE);
    const prevStore = hadStore ? fs.readFileSync(STORE_FILE, 'utf8') : null;
    const app = createApp();

    try {
      const stateRes = await invokeApp(app, { method: 'GET', url: '/api/state' });
      expect(stateRes.status).toBe(200);
      const stateBody = JSON.parse(stateRes.text);
      expect(stateBody.store).toBeDefined();
      expect(stateBody.runtime).toBeDefined();

      const badRes = await invokeApp(app, {
        method: 'PUT',
        url: '/api/campaign',
        body: { link: 'https://not-facebook.example.org/video' }
      });
      expect(badRes.status).toBe(400);

      const okRes = await invokeApp(app, {
        method: 'PUT',
        url: '/api/campaign',
        body: { delaySeconds: 5, mode: 'dry_run' }
      });
      expect(okRes.status).toBe(200);
      const okBody = JSON.parse(okRes.text);
      expect(okBody.store.delaySeconds).toBe(10);
      expect(okBody.store.mode).toBe('dry_run');

      const qaSlug = `qa-group-${Date.now()}`;
      const addRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/targets/manual',
        body: { rawUrls: `https://www.facebook.com/groups/${qaSlug}` }
      });
      expect(addRes.status).toBe(200);
      const addBody = JSON.parse(addRes.text);
      expect(addBody.added).toBeGreaterThanOrEqual(1);

      const csvRes = await invokeApp(app, { method: 'GET', url: '/api/report/csv' });
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text).toContain(qaSlug);

      const previewRes = await invokeApp(app, { method: 'GET', url: '/api/browser/preview' });
      expect(previewRes.status).toBe(204);

      const resetRes = await invokeApp(app, { method: 'POST', url: '/api/campaign/reset-session' });
      expect(resetRes.status).toBe(200);
      const resetBody = JSON.parse(resetRes.text);
      expect(resetBody.store.activeSessionId).toBeNull();

      // Friends automation settings, count, and CSV endpoints
      const frSettingsRes = await invokeApp(app, {
        method: 'PUT',
        url: '/api/friends/settings',
        body: {
          targetCountPerRun: 25,
          breakAfterCount: 8,
          breakDurationSeconds: 180,
          scheduleEnabled: true,
          scheduleTime: '14:30',
          minMutualFriends: 3
        }
      });
      expect(frSettingsRes.status).toBe(200);
      const frBody = JSON.parse(frSettingsRes.text);
      expect(frBody.store.friends.settings.targetCountPerRun).toBe(25);
      expect(frBody.store.friends.settings.breakAfterCount).toBe(8);
      expect(frBody.store.friends.settings.breakDurationSeconds).toBe(180);
      expect(frBody.store.friends.settings.scheduleEnabled).toBe(true);
      expect(frBody.store.friends.settings.scheduleTime).toBe('14:30');
      expect(frBody.runtime.nextScheduledFriendsAt).toBeTruthy();

      const frCountRes = await invokeApp(app, {
        method: 'PUT',
        url: '/api/friends/count',
        body: { count: 1200, resetBaseline: true }
      });
      expect(frCountRes.status).toBe(200);
      expect(JSON.parse(frCountRes.text).store.friends.currentFriendsCount).toBe(1200);

      const frCsvRes = await invokeApp(app, { method: 'GET', url: '/api/friends/csv' });
      expect(frCsvRes.status).toBe(200);
      expect(frCsvRes.headers['content-type']).toContain('text/csv');
      expect(frCsvRes.text).toContain('Requests Sent');

      const frClearRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/friends/clear-history',
        body: { resetStats: true }
      });
      expect(frClearRes.status).toBe(200);
      expect(JSON.parse(frClearRes.text).store.friends.dailyStats).toEqual([]);

      // Safety auto-stop resets countdown, sets safetyAlert, and locks schedule for today
      engine.runtime.countdownSeconds = 19;
      engine.runtime.status = 'adding_friends';
      engine.triggerSafetyAutoStop("You can't use this feature at the moment", { lockScheduleToday: false });
      expect(engine.runtime.status).toBe('error');
      expect(engine.runtime.phase).toBe('idle');
      expect(engine.runtime.countdownSeconds).toBe(0);
      expect(engine.runtime.safetyAlert).toContain("You can't use this feature at the moment");

      engine.stopCampaign('Reset after safety test');
      expect(engine.runtime.status).toBe('stopped');
      expect(engine.runtime.safetyAlert).toBe('');

      // Auto-comments settings, targets, Spintax, analytics & CSV export
      const cmDefaults = normalizeCommentSettings({
        sourceMode: 'pages',
        targetCountPerRun: 12,
        dailyLimit: 30,
        postsPerTarget: 3,
        scheduleEnabled: true,
        scheduleTime: '18:15',
        customUrls: 'https://m.facebook.com/SomePage\nhttps://www.facebook.com/SomePage\nnot-a-url'
      });
      expect(cmDefaults.sourceMode).toBe('pages');
      expect(cmDefaults.postsPerTarget).toBe(3);
      expect(parseCommentSourceUrls(cmDefaults.customUrls)).toEqual([
        'https://www.facebook.com/SomePage'
      ]);

      const renderedComment = buildCommentText(
        {
          templates: ['{Hello|Hi} from {group}'],
          rotationMode: 'round_robin',
          commentLink: 'https://example.com'
        },
        0,
        'Design Club'
      );
      expect(renderedComment).toMatch(/^(Hello|Hi) from Design Club\nhttps:\/\/example\.com$/);

      const cmState = defaultCommentsState();
      recordCommentEvent(cmState, {
        status: 'sent',
        liked: true,
        dedupeKey: 'url:https://www.facebook.com/groups/1/posts/2',
        postUrl: 'https://www.facebook.com/groups/1/posts/2',
        targetLabel: 'Design Club',
        sourceMode: 'groups',
        commentText: renderedComment,
        dateKey: '2026-11-12'
      });
      recordCommentEvent(cmState, { status: 'skipped', dateKey: '2026-11-12' });
      const cmSummary = computeCommentsAnalyticsSummary(cmState, '2026-11-12');
      expect(cmSummary.sentToday).toBe(1);
      expect(cmSummary.likesToday).toBe(1);
      expect(cmSummary.totalSkipped).toBe(1);

      const cmSettingsRes = await invokeApp(app, {
        method: 'PUT',
        url: '/api/comments/settings',
        body: {
          sourceMode: 'friends',
          friendsFeedMode: false,
          customUrls: '',
          targetCountPerRun: 18,
          dailyLimit: 45,
          scheduleEnabled: true,
          scheduleTime: '16:45',
          likeBeforeComment: true
        }
      });
      expect(cmSettingsRes.status).toBe(200);
      const cmBody = JSON.parse(cmSettingsRes.text);
      expect(cmBody.store.comments.settings.sourceMode).toBe('friends');
      expect(cmBody.store.comments.settings.targetCountPerRun).toBe(18);
      expect(cmBody.runtime.nextScheduledCommentsAt).toBeTruthy();

      const cmFeedSettings = normalizeCommentSettings({ sourceMode: 'feed', skipSponsored: true });
      expect(cmFeedSettings.sourceMode).toBe('feed');
      expect(engine.buildCommentTargets(loadState(), cmFeedSettings)[0].url).toBe('https://www.facebook.com/');

      const cmStartBlockedRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/comments/start'
      });
      expect(cmStartBlockedRes.status).toBe(400);

      const cmCsvRes = await invokeApp(app, { method: 'GET', url: '/api/comments/csv' });
      expect(cmCsvRes.status).toBe(200);
      expect(cmCsvRes.headers['content-type']).toContain('text/csv');
      expect(cmCsvRes.text).toContain('Comments Sent');

      const cmClearRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/comments/clear-history',
        body: { resetStats: true }
      });
      expect(cmClearRes.status).toBe(200);
      expect(JSON.parse(cmClearRes.text).store.comments.dailyStats).toEqual([]);

      // Separated TikTok & Instagram settings, captions, login validation & API
      const socNorm = normalizeSocialSettings({
        tiktokCaption: 'TikTok video!',
        tiktokHashtags: '#fyp #tiktok',
        instagramCaption: 'IG reel!',
        instagramHashtags: '#reels',
        tiktokPrivacy: 'SELF_ONLY',
        instagramPostType: 'reel',
        tiktokScheduleEnabled: true,
        tiktokScheduleTime: '20:30'
      });
      expect(socNorm.tiktokPrivacy).toBe('SELF_ONLY');
      expect(buildSocialCaption(socNorm, 'tiktok')).toBe('TikTok video!\n\n#fyp #tiktok');
      expect(buildSocialCaption(socNorm, 'instagram')).toBe('IG reel!\n\n#reels');

      const socState = defaultSocialState();
      recordSocialPublishEvent(socState, {
        platform: 'tiktok',
        status: 'published',
        captionSnippet: 'TikTok video!',
        mediaNames: ['clip.mp4']
      });
      expect(socState.history.length).toBe(1);

      const socSettingsRes = await invokeApp(app, {
        method: 'PUT',
        url: '/api/social/settings',
        body: { tiktokCaption: 'Clip 1', tiktokScheduleEnabled: true, tiktokScheduleTime: '19:15' }
      });
      expect(socSettingsRes.status).toBe(200);
      const socBody = JSON.parse(socSettingsRes.text);
      expect(socBody.store.social.settings.tiktokCaption).toBe('Clip 1');
      expect(socBody.runtime.nextScheduledSocialAt).toBeTruthy();

      const badBrowserLoginRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/social/browser-login',
        body: { platform: 'tiktok', username: '', password: '' }
      });
      expect(badBrowserLoginRes.status).toBe(400);

      const badInteractRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/browser/interact',
        body: { action: 'goto', url: 'javascript:alert(1)' }
      });
      expect(badInteractRes.status).toBe(400);

      await invokeApp(app, { method: 'DELETE', url: '/api/social/media' });
      const socPublishBlockedRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/social/publish',
        body: { dryRun: true, platform: 'tiktok' }
      });
      expect(socPublishBlockedRes.status).toBe(400);

      const socClearRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/social/clear-history',
        body: {}
      });
      expect(socClearRes.status).toBe(200);
      expect(JSON.parse(socClearRes.text).store.social.history).toEqual([]);

      const unlockRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/browser/unlock',
        body: { forceAll: false }
      });
      expect(unlockRes.status).toBe(200);
      const unlockBody = JSON.parse(unlockRes.text);
      expect(unlockBody.unlock.ok).toBe(true);
      expect(unlockBody.runtime.browserOpen).toBe(false);

      // Auto-Discover & Join Groups endpoint tests
      const badDiscoverRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/targets/auto-discover-join',
        body: { mode: 'keyword', keyword: '' }
      });
      expect(badDiscoverRes.status).toBe(400);

      const goodDiscoverRes = await invokeApp(app, {
        method: 'POST',
        url: '/api/targets/auto-discover-join',
        body: { mode: 'discover', autoJoin: true, maxGroups: 5 }
      });
      expect(goodDiscoverRes.status).toBe(200);
      expect(JSON.parse(goodDiscoverRes.text).ok).toBe(true);

      // Target sorting by member count test
      const sortTargetsRes = await invokeApp(app, {
        method: 'PUT',
        url: '/api/targets',
        body: { action: 'sort', direction: 'desc' }
      });
      expect(sortTargetsRes.status).toBe(200);
      const sortBody = JSON.parse(sortTargetsRes.text);
      expect(Array.isArray(sortBody.store.targets)).toBe(true);
    } finally {
      if (hadStore && prevStore !== null) {
        fs.writeFileSync(STORE_FILE, prevStore, 'utf8');
      } else if (fs.existsSync(STORE_FILE)) {
        fs.unlinkSync(STORE_FILE);
      }
    }
  }, 15000);
});
