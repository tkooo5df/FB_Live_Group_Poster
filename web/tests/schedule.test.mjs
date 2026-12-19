import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import {
  addScheduledPost,
  cancelScheduledPost,
  defaultSocialState,
  getAllPendingScheduledPosts,
  getScheduledPosts,
  loadState,
  removeScheduledPost,
  saveState,
  updateScheduledPost
} from '../server/store.mjs';
import { createApp } from '../server/index.mjs';
import { engine } from '../server/engine.mjs';
import { TelegramPublisherBot } from '../server/telegramBot.mjs';

function invokeApp(app, { method = 'GET', url = '/', body = undefined } = {}) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = { 'content-type': 'application/json' };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.body = body;
    if (body !== undefined) {
      req._body = true;
    }

    const headers = {};
    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.setHeader = (k, v) => {
      headers[k.toLowerCase()] = v;
      return res;
    };
    res.getHeader = (k) => headers[k.toLowerCase()];
    res.status = (c) => {
      res.statusCode = c;
      return res;
    };
    res.write = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {}
      resolve({ status: res.statusCode, headers, text, json });
    };

    try {
      app.handle(req, res, (err) => {
        if (err) reject(err);
        else resolve({ status: res.statusCode, headers, text: '', json: null });
      });
    } catch (err) {
      reject(err);
    }
  });
}

describe('Smart Agenda & Schedule System', () => {
  it('adds, sorts, updates, and cancels scheduled posts in store', () => {
    const state = loadState();
    state.social = state.social || defaultSocialState();
    state.social.scheduleQueue = [];
    saveState(state);

    const post1 = addScheduledPost(null, {
      scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      caption: 'Post in 1 hour',
      destinations: ['tiktok', 'instagram']
    });

    const post2 = addScheduledPost(null, {
      scheduledAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      caption: 'Post in 15 minutes',
      destinations: ['insta_fb']
    });

    const queue = getScheduledPosts(null);
    expect(queue.length).toBe(2);
    // Should be sorted chronologically: post2 (15min) before post1 (60min)
    expect(queue[0].caption).toBe('Post in 15 minutes');
    expect(queue[1].caption).toBe('Post in 1 hour');

    // Update status
    updateScheduledPost(null, post2.id, { note: 'Ready for cross-posting' });
    const updatedQueue = getScheduledPosts(null);
    expect(updatedQueue[0].note).toBe('Ready for cross-posting');

    // Cancel post
    cancelScheduledPost(null, post1.id);
    const afterCancel = getScheduledPosts(null);
    const found1 = afterCancel.find((p) => p.id === post1.id);
    expect(found1?.status).toBe('cancelled');

    // Pending filter
    const pending = getAllPendingScheduledPosts();
    expect(pending.some((p) => p.id === post2.id)).toBe(true);
    expect(pending.some((p) => p.id === post1.id)).toBe(false);

    // Remove
    removeScheduledPost(null, post1.id);
    removeScheduledPost(null, post2.id);
  });

  it('serves /api/schedule endpoints correctly via Express', async () => {
    const app = createApp();

    // 1. GET /api/schedule
    const getRes = await invokeApp(app, { method: 'GET', url: '/api/schedule' });
    expect(getRes.status).toBe(200);
    expect(Array.isArray(getRes.json.queue)).toBe(true);

    // 2. POST /api/schedule
    const futureIso = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const createRes = await invokeApp(app, {
      method: 'POST',
      url: '/api/schedule',
      body: {
        scheduledAt: futureIso,
        caption: 'Automated launch test',
        destinations: ['insta_fb']
      }
    });
    expect(createRes.status).toBe(200);
    expect(createRes.json.ok).toBe(true);
    const createdId = createRes.json.item.id;
    expect(createdId).toBeTruthy();

    // 3. Toggle master auto-scheduler
    const toggleRes = await invokeApp(app, {
      method: 'POST',
      url: '/api/schedule/toggle-auto',
      body: { enabled: true }
    });
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.json.scheduleEnabled).toBe(true);

    // 4. DELETE /api/schedule/:id
    const delRes = await invokeApp(app, {
      method: 'DELETE',
      url: `/api/schedule/${createdId}`
    });
    expect(delRes.status).toBe(200);
    expect(delRes.json.ok).toBe(true);
  });

  it('TelegramPublisherBot correctly parses user time inputs', () => {
    const bot = new TelegramPublisherBot(engine);

    // Test HH:mm format
    const t1 = bot.parseUserTimeString('18:30');
    expect(t1).toBeInstanceOf(Date);
    expect(t1.getHours()).toBe(18);
    expect(t1.getMinutes()).toBe(30);

    // Test full YYYY-MM-DD HH:mm format
    const futureYear = new Date().getFullYear() + 1;
    const t2 = bot.parseUserTimeString(`${futureYear}-05-20 14:45`);
    expect(t2).toBeInstanceOf(Date);
    expect(t2.getFullYear()).toBe(futureYear);
    expect(t2.getMonth()).toBe(4); // 0-indexed May
    expect(t2.getDate()).toBe(20);
    expect(t2.getHours()).toBe(14);
    expect(t2.getMinutes()).toBe(45);

    // Invalid format
    const tInvalid = bot.parseUserTimeString('invalid time string');
    expect(tInvalid).toBeNull();
  });
});
