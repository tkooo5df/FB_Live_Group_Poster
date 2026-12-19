import { describe, expect, it, vi } from 'vitest';
import { TelegramPublisherBot } from '../server/telegramBot.mjs';
import { createApp } from '../server/index.mjs';
import { EventEmitter } from 'node:events';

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
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        // non-json
      }
      resolve({ status: res.statusCode, headers, text, json });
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
      else resolve({ status: 404, headers, text: 'Not Found', json: null });
    });
  });
}

describe('TelegramPublisherBot Unit Tests', () => {
  it('initializes with the correct token and chat ID', () => {
    const mockEngine = { log: vi.fn(), emit: vi.fn() };
    const bot = new TelegramPublisherBot(mockEngine);

    expect(bot.getToken()).toBe('9077481936:AAEoTsv7ko42Dbad27RE4PZ8Jxh8v1HTh9I');
    expect(bot.getDefaultChatId()).toBe('-1004376102638');
    expect(bot.polling).toBe(false);
    expect(bot.activeDrafts.size).toBe(0);
  });

  it('manages draft lifecycle: platforms -> caption -> first comment -> confirm', async () => {
    const mockEngine = {
      log: vi.fn(),
      emit: vi.fn(),
      isBusyOperation: () => false,
      startSocialPublish: vi.fn().mockResolvedValue(true)
    };
    const bot = new TelegramPublisherBot(mockEngine);

    // Mock network calls to avoid hitting Telegram servers in unit test
    vi.spyOn(bot, 'sendMessage').mockResolvedValue({ ok: true });
    vi.spyOn(bot, 'editMessageText').mockResolvedValue({ ok: true });
    vi.spyOn(bot, 'answerCallbackQuery').mockResolvedValue({ ok: true });

    const testChatId = 123456789;

    // Step 0: create draft manually as if video was downloaded
    const draft = {
      chatId: testChatId,
      step: 'SELECT_DESTINATIONS',
      asset: { originalName: 'promo.mp4', size: 1024 * 1024 * 5 },
      filename: 'promo.mp4',
      destinations: { tiktok: true, instagram: true, facebook: false },
      caption: '',
      firstComment: '',
      firstCommentEnabled: false
    };
    bot.activeDrafts.set(testChatId, draft);

    // Step 1: toggle Facebook on
    await bot.handleCallbackQuery({
      id: 'cb1',
      data: 'toggle_fb',
      message: { chat: { id: testChatId }, message_id: 101 }
    });
    expect(bot.activeDrafts.get(testChatId).destinations.facebook).toBe(true);

    // Step 2: confirm destinations
    await bot.handleCallbackQuery({
      id: 'cb2',
      data: 'dest_done',
      message: { chat: { id: testChatId }, message_id: 101 }
    });
    expect(bot.activeDrafts.get(testChatId).step).toBe('WAIT_CAPTION');

    // Step 3: user sends caption
    await bot.handleMessage({
      chat: { id: testChatId },
      text: 'Amazing new release! Check it out now #viral #reels'
    });
    expect(bot.activeDrafts.get(testChatId).caption).toBe('Amazing new release! Check it out now #viral #reels');
    expect(bot.activeDrafts.get(testChatId).step).toBe('WAIT_FIRST_COMMENT');

    // Step 4: user sends first comment
    await bot.handleMessage({
      chat: { id: testChatId },
      text: 'Special promo link: https://example.com/deal'
    });
    expect(bot.activeDrafts.get(testChatId).firstComment).toBe('Special promo link: https://example.com/deal');
    expect(bot.activeDrafts.get(testChatId).firstCommentEnabled).toBe(true);
    expect(bot.activeDrafts.get(testChatId).step).toBe('CONFIRM_PUBLISH');

    // Step 5: trigger dry run publish
    await bot.handleCallbackQuery({
      id: 'cb3',
      data: 'publish_dry',
      message: { chat: { id: testChatId }, message_id: 102 }
    });
    expect(mockEngine.startSocialPublish).toHaveBeenCalledWith(
      expect.objectContaining({
        dryRun: true,
        triggeredBy: 'telegram',
        destinations: ['tiktok', 'instagram', 'facebook']
      })
    );
    expect(bot.activeDrafts.has(testChatId)).toBe(false);
  });

  it('allows skipping first comment', async () => {
    const mockEngine = { log: vi.fn(), emit: vi.fn() };
    const bot = new TelegramPublisherBot(mockEngine);
    vi.spyOn(bot, 'sendMessage').mockResolvedValue({ ok: true });
    vi.spyOn(bot, 'editMessageText').mockResolvedValue({ ok: true });
    vi.spyOn(bot, 'answerCallbackQuery').mockResolvedValue({ ok: true });

    const testChatId = 987654321;
    bot.activeDrafts.set(testChatId, {
      chatId: testChatId,
      step: 'WAIT_FIRST_COMMENT',
      asset: { originalName: 'demo.mp4', size: 1024 },
      destinations: { tiktok: true, instagram: false, facebook: false },
      caption: 'Demo video',
      firstComment: '',
      firstCommentEnabled: false
    });

    await bot.handleCallbackQuery({
      id: 'cb_skip',
      data: 'firstcomment_skip',
      message: { chat: { id: testChatId }, message_id: 201 }
    });

    const currentDraft = bot.activeDrafts.get(testChatId);
    expect(currentDraft.firstCommentEnabled).toBe(false);
    expect(currentDraft.step).toBe('CONFIRM_PUBLISH');
  });

  it('executes requested 4-step workflow: /start -> select workspace -> upload video -> set caption -> choose platforms and publish with raw caption only', async () => {
    const mockEngine = {
      log: vi.fn(),
      emit: vi.fn(),
      isBusyOperation: () => false,
      switchWorkspace: vi.fn().mockResolvedValue({}),
      startSocialPublish: vi.fn().mockResolvedValue(true)
    };
    const bot = new TelegramPublisherBot(mockEngine);

    vi.spyOn(bot, 'sendMessage').mockResolvedValue({ ok: true });
    vi.spyOn(bot, 'editMessageText').mockResolvedValue({ ok: true });
    vi.spyOn(bot, 'answerCallbackQuery').mockResolvedValue({ ok: true });

    const chatId = 555666777;

    // Step 1: User sends STQRT command
    await bot.handleMessage({ chat: { id: chatId }, text: 'STQRT' });
    expect(bot.sendMessage).toHaveBeenCalledWith(
      chatId,
      expect.stringContaining('[خطوة 1/4: اختر مساحة العمل]'),
      expect.objectContaining({ reply_markup: expect.any(Object) })
    );

    // Step 2: User selects workspace 'default' (abride)
    await bot.handleCallbackQuery({
      id: 'cb_ws',
      data: 'ws_select:default',
      message: { chat: { id: chatId }, message_id: 301 }
    });
    expect(mockEngine.switchWorkspace).toHaveBeenCalledWith('default');
    const draftAfterWs = bot.activeDrafts.get(chatId);
    expect(draftAfterWs).toBeDefined();
    expect(draftAfterWs.workspaceId).toBe('default');
    expect(draftAfterWs.step).toBe('WAIT_VIDEO');

    // Step 3: User uploads a video
    vi.spyOn(bot, 'apiRequest').mockImplementation(async (method) => {
      if (method === 'getFile') {
        return { ok: true, result: { file_path: 'videos/test_upload.mp4' } };
      }
      return { ok: true };
    });
    // Mock global fetch for download to avoid real telegram server call in unit test
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(async (url) => {
      if (String(url).includes('api.telegram.org/file/')) {
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => Buffer.from('fake mp4 video bytes')
        };
      }
      return origFetch(url);
    });

    try {
      await bot.handleIncomingVideo({
        chat: { id: chatId },
        video: { file_id: 'vid123', file_size: 1024 * 500, mime_type: 'video/mp4' }
      });
      const draftAfterVid = bot.activeDrafts.get(chatId);
      expect(draftAfterVid.step).toBe('WAIT_CAPTION');
      expect(draftAfterVid.asset).toBeDefined();

      // Step 4: User sends ONLY the exact caption text
      const userCaption = 'هذا هو المنشور الرسمي لخدمة التوصيل بدون اي هاشتاغ اضافي';
      await bot.handleMessage({ chat: { id: chatId }, text: userCaption });
      const draftAfterCaption = bot.activeDrafts.get(chatId);
      expect(draftAfterCaption.caption).toBe(userCaption);
      expect(draftAfterCaption.step).toBe('SELECT_DESTINATIONS');

      // Step 5: User triggers publish
      await bot.handleCallbackQuery({
        id: 'cb_pub',
        data: 'publish_live',
        message: { chat: { id: chatId }, message_id: 302 }
      });

      expect(mockEngine.startSocialPublish).toHaveBeenCalledWith(
        expect.objectContaining({
          dryRun: false,
          triggeredBy: 'telegram',
          platform: 'omni',
          destinations: ['tiktok', 'instagram', 'facebook']
        })
      );
      expect(bot.activeDrafts.has(chatId)).toBe(false);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('serves /api/telegram/status from Express', async () => {
    const app = createApp();
    const res = await invokeApp(app, { method: 'GET', url: '/api/telegram/status' });
    expect(res.status).toBe(200);
    expect(res.json).toHaveProperty('enabled');
    expect(res.json).toHaveProperty('tokenConfigured', true);
    expect(res.json.defaultChatId).toBe('-1004376102638');
  }, 15000);
});
