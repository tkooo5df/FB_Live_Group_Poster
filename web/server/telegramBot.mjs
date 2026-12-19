import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  UPLOADS_DIR,
  addScheduledPost,
  cancelScheduledPost,
  getScheduledPosts,
  loadState,
  saveState,
  buildSocialCaption,
  buildFirstCommentText,
  loadWorkspacesIndex,
  getActiveWorkspaceId,
  getWorkspaceUploadsDir,
  getWorkspaceStoreFile
} from './store.mjs';

export class TelegramPublisherBot {
  constructor(engine) {
    this.engine = engine;
    this.token = '9077481936:AAEoTsv7ko42Dbad27RE4PZ8Jxh8v1HTh9I';
    this.defaultChatId = '-1004376102638';
    this.polling = false;
    this.lastUpdateId = 0;
    this.activeDrafts = new Map(); // chatId -> draft object
    this.abortController = null;
    this.botInfo = null;
  }

  getToken() {
    try {
      const state = loadState();
      return state.social?.settings?.telegramBotToken || this.token;
    } catch {
      return this.token;
    }
  }

  getDefaultChatId() {
    try {
      const state = loadState();
      return state.social?.settings?.telegramChatId || this.defaultChatId;
    } catch {
      return this.defaultChatId;
    }
  }

  async getBotInfo() {
    if (this.botInfo) return this.botInfo;
    try {
      const res = await this.apiRequest('getMe');
      if (res && res.ok) {
        this.botInfo = res.result;
        return this.botInfo;
      }
      return { error: res?.description || 'Failed to fetch bot profile' };
    } catch (err) {
      return { error: err.message };
    }
  }

  async sendTestMessage(chatId = null) {
    const targetChat = chatId || this.getDefaultChatId();
    try {
      const text =
        `<b>[AutoPost Multi-Channel Studio Connected]</b>\n\n` +
        `This is a test notification from Web Studio.\n` +
        `- Shared Chrome Session: Active\n` +
        `- Multi-Platform Publishing: TikTok, Instagram, Facebook Profile\n` +
        `- Workspace Isolation: Active\n\n` +
        `Send /start to begin interactive publishing workflow.`;
      const res = await this.sendMessage(targetChat, text);
      return { ok: Boolean(res && res.ok), result: res };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  start() {
    if (this.polling) return;
    this.polling = true;
    this.abortController = new AbortController();
    this.pollLoop().catch((err) => {
      if (this.engine?.log) {
        this.engine.log('warn', `Telegram bot polling notice: ${err.message}`);
      }
    });
    if (this.engine?.log) {
      this.engine.log('info', 'Telegram Publisher Bot started polling (@AUTOPioOST_bot).');
    }
  }

  stop() {
    this.polling = false;
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  async apiRequest(method, payload = {}) {
    const token = this.getToken();
    const url = `https://api.telegram.org/bot${token}/${method}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: this.abortController?.signal
    });
    const data = await res.json();
    return data;
  }

  async sendMessage(chatId, text, extra = {}) {
    return this.apiRequest('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      ...extra
    });
  }

  async editMessageText(chatId, messageId, text, extra = {}) {
    return this.apiRequest('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      ...extra
    });
  }

  async answerCallbackQuery(callbackQueryId, text = '') {
    return this.apiRequest('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text
    });
  }

  async pollLoop() {
    while (this.polling) {
      try {
        const res = await this.apiRequest('getUpdates', {
          offset: this.lastUpdateId + 1,
          timeout: 25,
          allowed_updates: ['message', 'callback_query']
        });

        if (res && res.ok && Array.isArray(res.result)) {
          for (const update of res.result) {
            this.lastUpdateId = Math.max(this.lastUpdateId, update.update_id);
            await this.handleUpdate(update).catch((err) => {
              if (this.engine?.log) {
                this.engine.log('warn', `Telegram bot update error: ${err.message}`);
              }
            });
          }
        }
      } catch (err) {
        if (!this.polling) break;
        // Wait 3 seconds on network error before retrying
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }

  async handleUpdate(update) {
    if (update.callback_query) {
      await this.handleCallbackQuery(update.callback_query);
      return;
    }

    if (update.message) {
      await this.handleMessage(update.message);
    }
  }

  async handleMessage(msg) {
    const chatId = msg.chat?.id;
    if (!chatId) return;

    const text = (msg.text || '').trim();
    const lower = text.toLowerCase();

    // 1. Workflow entry commands: /start, START, stqrt, STQRT, /workspace
    if (
      lower === '/start' ||
      lower === 'start' ||
      lower === 'stqrt' ||
      lower === '/stqrt' ||
      lower === '/workspace' ||
      lower === '/workspaces' ||
      lower === '/help'
    ) {
      await this.sendWorkspaceSelectionMessage(chatId);
      return;
    }

    if (text === '/status') {
      await this.sendStatusReport(chatId);
      return;
    }

    if (text === '/report' || text === '/analytics') {
      await this.sendAnalyticsReport(chatId);
      return;
    }

    if (
      lower === '/schedule' ||
      lower === '/agenda' ||
      lower === 'agenda' ||
      lower === 'schedule' ||
      lower === 'المواعيد' ||
      lower === 'الاجندة' ||
      lower === 'الأجندة'
    ) {
      await this.sendScheduleQueueReport(chatId);
      return;
    }

    if (text === '/cancel') {
      this.activeDrafts.delete(chatId);
      await this.sendMessage(chatId, '[Cancelled / تم الإلغاء] Current publishing workflow cleared. Send /start anytime to begin.');
      return;
    }

    // 2. Video or Animation attachment sent
    if (msg.video || msg.animation || msg.document?.mime_type?.startsWith('video/')) {
      await this.handleIncomingVideo(msg);
      return;
    }

    // 3. User is in the middle of a text step in their draft
    const draft = this.activeDrafts.get(chatId);
    if (draft) {
      if (draft.step === 'WAIT_CAPTION') {
        draft.caption = (text === '/skip' || text.toLowerCase() === 'skip') ? '' : text;
        if (draft.destDone) {
          draft.step = 'WAIT_FIRST_COMMENT';
          await this.sendMessage(
            chatId,
            `<b>[First Comment]</b>\n\n` +
            `Caption set to:\n<i>${escapeHtml(draft.caption || 'None')}</i>\n\n` +
            `Now send text for First Comment or /skip:`,
            {
              reply_markup: {
                inline_keyboard: [
                  [{ text: '[Skip First Comment]', callback_data: 'firstcomment_skip' }],
                  [{ text: '[Cancel Post]', callback_data: 'draft_cancel' }]
                ]
              }
            }
          );
          return;
        }
        draft.step = 'SELECT_DESTINATIONS';
        await this.sendDestinationSelectionMessage(chatId, draft);
        return;
      }

      if (draft.step === 'WAIT_FIRST_COMMENT') {
        if (text === '/skip' || text.toLowerCase() === 'skip') {
          draft.firstCommentEnabled = false;
          draft.firstComment = '';
        } else {
          draft.firstCommentEnabled = true;
          draft.firstComment = text;
        }
        draft.step = 'CONFIRM_PUBLISH';
        await this.sendReviewAndConfirmMessage(chatId, draft);
        return;
      }

      if (draft.step === 'WAIT_SCHEDULE_CUSTOM_TIME') {
        const parsedDate = this.parseUserTimeString(text);
        if (!parsedDate) {
          await this.sendMessage(
            chatId,
            `⚠️ <b>[تنسيق توقيت غير مفهوم]</b> يرجى إدخال الساعة بالشكل التالي:\n\n` +
            `• مثال لليوم: <code>18:30</code> أو <code>21:00</code>\n` +
            `• مثال لتاريخ محدد: <code>2026-11-21 21:00</code>\n\n` +
            `أو أرسل /cancel لإلغاء الجدولة.`
          );
          return;
        }
        await this.commitSchedule(chatId, draft, parsedDate);
        return;
      }

      if (draft.step === 'WAIT_VIDEO') {
        const wsName = this.getWorkspaceName(draft.workspaceId);
        await this.sendMessage(
          chatId,
          `<b>[خطوة 2/4: ارفع الفيديو]</b>\n` +
          `<b>[Step 2/4: Upload Video]</b>\n\n` +
          `مساحة العمل المحددة: <b>${escapeHtml(wsName)}</b>\n\n` +
          `يرجى إرسال ملف الفيديو (MP4 / MOV) الآن كملف فيديو لمتابعة النشر.`
        );
        return;
      }
    }

    // Default message
    const curWsId = getActiveWorkspaceId();
    const curWsName = this.getWorkspaceName(curWsId);
    await this.sendMessage(
      chatId,
      `🤖 <b>[AutoPost Multi-Channel Studio Bot]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n` +
      `🏢 <b>مساحة العمل النشطة:</b> <code>${escapeHtml(curWsName)}</code>\n\n` +
      `✨ <b>سير العمل الذكي للنشر (4 خطوات):</b>\n` +
      `1️⃣ 🏢 <b>اختيار مساحة العمل</b> (Select Workspace)\n` +
      `2️⃣ 🎬 <b>رفع الفيديو</b> (Upload Video)\n` +
      `3️⃣ ✍️ <b>كتابة الكابشن المخصص</b> (Set Raw Caption)\n` +
      `4️⃣ 🌐 <b>تحديد المنصات والنشر المباشر</b> (Publish to TikTok, Instagram & Facebook)\n\n` +
      `🚀 <i>أرسل <b>/start</b> أو اضغط على الأزرار التفاعلية أدناه:</i>`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: '🚀 بدء نشر جديد | Start New Post', callback_data: 'start_workflow' }],
            [
              { text: '📊 إحصائيات | Analytics', callback_data: 'view_analytics' },
              { text: '⚙️ حالة النظام | System Status', callback_data: 'view_status' }
            ]
          ]
        }
      }
    );
  }

  getWorkspaceName(workspaceId) {
    try {
      const idx = loadWorkspacesIndex();
      const ws = idx.workspaces.find((w) => w.id === workspaceId);
      return ws ? ws.name : workspaceId;
    } catch {
      return workspaceId || 'Default';
    }
  }

  // STEP 1: Choose Workspace
  async sendWorkspaceSelectionMessage(chatId, draft = null, messageIdToEdit = null) {
    const idx = loadWorkspacesIndex();
    const workspaces = Array.isArray(idx.workspaces) && idx.workspaces.length > 0
      ? idx.workspaces
      : [{ id: 'default', name: 'abride' }];
    const activeWsId = draft?.workspaceId || getActiveWorkspaceId();

    const buttons = workspaces.map((w) => [
      {
        text: w.id === activeWsId ? `💼 [● ${w.name} (نشط)] ✨` : `💼 [○ ${w.name}]`,
        callback_data: `ws_select:${w.id}`
      }
    ]);

    buttons.push([{ text: '❌ [إلغاء / Cancel]', callback_data: 'draft_cancel' }]);

    const text =
      `🏢 <b>[خطوة 1/4: اختر مساحة العمل]</b>\n` +
      `<i>Step 1/4: Choose Workspace</i>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `اختر مساحة العمل التي تريد نشر الفيديو عليها:\n` +
      `<i>Select target workspace for isolated accounts:</i>`;

    const reply_markup = { inline_keyboard: buttons };

    if (messageIdToEdit) {
      await this.editMessageText(chatId, messageIdToEdit, text, { reply_markup });
    } else {
      await this.sendMessage(chatId, text, { reply_markup });
    }
  }

  // STEP 2: Upload Video
  async handleIncomingVideo(msg) {
    const chatId = msg.chat?.id;
    const videoObj = msg.video || msg.animation || msg.document;
    const fileId = videoObj.file_id;
    const fileSize = videoObj.file_size || 0;
    const initialCaption = (msg.caption || '').trim();

    let draft = this.activeDrafts.get(chatId);
    if (!draft) {
      draft = {
        chatId,
        workspaceId: getActiveWorkspaceId(),
        step: 'WAIT_CAPTION',
        destinations: { tiktok: true, instagram: true, facebook: true },
        caption: initialCaption,
        firstComment: '',
        firstCommentEnabled: false
      };
      this.activeDrafts.set(chatId, draft);
    }

    const wsName = this.getWorkspaceName(draft.workspaceId);
    const sizeMb = (fileSize / (1024 * 1024)).toFixed(1);
    await this.sendMessage(
      chatId,
      `⏳ <b>[معالجة الفيديو / Processing Video]</b>\n` +
      `📥 جاري تنزيل الملف (${sizeMb} MB) وتجهيزه لمساحة العمل 🏢 <b>"${escapeHtml(wsName)}"</b>...`
    );

    try {
      // 1. Get file path from Telegram
      const fileInfoRes = await this.apiRequest('getFile', { file_id: fileId });
      if (!fileInfoRes || !fileInfoRes.ok || !fileInfoRes.result?.file_path) {
        throw new Error('Could not retrieve file metadata from Telegram servers.');
      }

      const filePathOnTg = fileInfoRes.result.file_path;
      const downloadUrl = `https://api.telegram.org/file/bot${this.token}/${filePathOnTg}`;

      // 2. Download and write to disk
      const ext = path.extname(filePathOnTg) || '.mp4';
      const cleanFileName = `tg-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;

      // Write to root UPLOADS_DIR
      const diskPath = path.join(UPLOADS_DIR, cleanFileName);

      // Also ensure workspace-specific uploads dir exists and copy there
      const wsUploadsDir = getWorkspaceUploadsDir(draft.workspaceId);
      const wsDiskPath = path.join(wsUploadsDir, cleanFileName);

      const downloadRes = await fetch(downloadUrl);
      if (!downloadRes.ok) {
        throw new Error(`Failed to download video file: HTTP ${downloadRes.status}`);
      }
      const buffer = await downloadRes.arrayBuffer();
      const nodeBuf = Buffer.from(buffer);
      fs.writeFileSync(diskPath, nodeBuf);
      try {
        fs.writeFileSync(wsDiskPath, nodeBuf);
      } catch {}

      // 3. Register media in campaign store for this workspace
      const storePath = getWorkspaceStoreFile(draft.workspaceId);
      const state = loadState(draft.workspaceId);
      state.social = state.social || {};
      const newAsset = {
        id: crypto.randomUUID(),
        originalName: msg.document?.file_name || cleanFileName,
        filename: cleanFileName,
        mimeType: videoObj.mime_type || 'video/mp4',
        size: fileSize,
        url: `/uploads/${cleanFileName}`,
        platform: 'shared'
      };
      state.social.media = [newAsset, ...(state.social.media || [])];
      saveState(state, storePath);
      if (this.engine) this.engine.emit();

      // 4. Update draft state
      draft.asset = newAsset;
      draft.filename = cleanFileName;
      if (initialCaption) {
        draft.caption = initialCaption;
      }
      draft.step = 'WAIT_CAPTION';

      // 5. Proceed to Step 3: Prompt for Caption
      await this.sendCaptionPromptMessage(chatId, draft);
    } catch (err) {
      await this.sendMessage(chatId, `❌ <b>[خطأ / Error]</b> فشل استلام الفيديو: ${escapeHtml(err.message)}`);
    }
  }

  // STEP 3: Set Caption
  async sendCaptionPromptMessage(chatId, draft, messageIdToEdit = null) {
    const wsName = this.getWorkspaceName(draft.workspaceId);
    const hasExistingCaption = Boolean(draft.caption && draft.caption.trim());

    const text =
      `✍️ <b>[خطوة 3/4: ضع الكابشن]</b>\n` +
      `<i>Step 3/4: Set Caption</i>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏢 مساحة العمل: <b>${escapeHtml(wsName)}</b>\n` +
      `🎬 الفيديو: <b>${escapeHtml(draft.asset?.originalName || 'video.mp4')}</b> (${((draft.asset?.size || 0) / (1024 * 1024)).toFixed(1)} MB)\n\n` +
      (hasExistingCaption ? `📝 <b>الكابشن الحالي المرفق:</b>\n<i>${escapeHtml(draft.caption)}</i>\n\n` : '') +
      `💬 أرسل الآن نص <b>الكابشن</b> للمنشور.\n` +
      `💡 <i>ملاحظة هامة: سيتم إرفاق الكابشن الذي تضعه هنا فقط بدون أي إضافات أو هاشتاغات تلقائية.</i>\n\n` +
      `أو اختر من الإجراءات السريعة أدناه:`;

    const keyboardRows = [];
    if (hasExistingCaption) {
      keyboardRows.push([{ text: '✅ [استخدام الكابشن الحالي / Keep Caption]', callback_data: 'caption_keep' }]);
    }
    keyboardRows.push([
      { text: '⏭️ [بدون كابشن / Skip Caption]', callback_data: 'caption_skip' }
    ]);
    keyboardRows.push([
      { text: '🔄 [تغيير مساحة العمل]', callback_data: 'change_ws' },
      { text: '❌ [إلغاء / Cancel]', callback_data: 'draft_cancel' }
    ]);

    const reply_markup = { inline_keyboard: keyboardRows };

    if (messageIdToEdit) {
      await this.editMessageText(chatId, messageIdToEdit, text, { reply_markup });
    } else {
      await this.sendMessage(chatId, text, { reply_markup });
    }
  }

  // STEP 4: Choose Platforms & Publish
  async sendDestinationSelectionMessage(chatId, draft, messageIdToEdit = null) {
    const d = draft.destinations || { tiktok: true, instagram: true, facebook: true, insta_fb: false };
    const ttMark = d.tiktok ? '🎵 [✅ TikTok]' : '🎵 [⬜ TikTok]';
    const igMark = d.instagram ? '📸 [✅ Instagram]' : '📸 [⬜ Instagram]';
    const fbMark = d.facebook ? '👤 [✅ Facebook Profile]' : '👤 [⬜ Facebook Profile]';
    const instaFbMark = d.insta_fb ? '📸⚡👤 [✅ INSTA + FB]' : '📸⚡👤 [⬜ INSTA + FB]';

    const selectedList = [
      d.tiktok ? 'TikTok 🎵' : null,
      d.instagram ? 'Instagram 📸' : null,
      d.facebook ? 'Facebook Profile 👤' : null,
      d.insta_fb ? 'INSTA + FB 📸⚡👤' : null
    ].filter(Boolean);

    const wsName = this.getWorkspaceName(draft.workspaceId);
    const captionPreview = draft.caption && draft.caption.trim() ? draft.caption : '(بدون كابشن / No Caption)';

    const text =
      `🌐 <b>[خطوة 4/4: اختر المنصات للنشر]</b>\n` +
      `<i>Step 4/4: Choose Platforms</i>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏢 مساحة العمل: <b>${escapeHtml(wsName)}</b>\n` +
      `🎬 الفيديو: <b>${escapeHtml(draft.asset?.originalName || draft.filename || 'video.mp4')}</b>\n` +
      `✍️ الكابشن المعتمد:\n<i>${escapeHtml(captionPreview)}</i>\n\n` +
      `🎯 المنصات المحددة: <b>${selectedList.length > 0 ? selectedList.join(' • ') : '⚠️ لم يتم تحديد أي منصة'}</b>\n\n` +
      `💡 <i>زر [INSTA + FB] ينشر على إنستغرام ويفعل خيار النشر على فيسبوك تلقائياً.</i>\n\n` +
      `👇 <i>اضغط على المنصات لتفعيلها أو تعطيلها، ثم اضغط زر النشر:</i>`;

    const keyboard = {
      inline_keyboard: [
        [
          { text: ttMark, callback_data: 'toggle_tt' },
          { text: igMark, callback_data: 'toggle_ig' }
        ],
        [
          { text: fbMark, callback_data: 'toggle_fb' },
          { text: instaFbMark, callback_data: 'toggle_insta_fb' }
        ],
        [
          {
            text: `🚀 [نشر فوري الآن (${selectedList.length}) / Publish Now]`,
            callback_data: 'publish_live'
          },
          {
            text: `⏰ [جدولة لموعد محدد / Schedule]`,
            callback_data: 'prompt_schedule'
          }
        ],
        [
          { text: '🧪 [تجربة محاكاة / Dry Run Simulation]', callback_data: 'publish_dry' }
        ],
        [
          { text: '✏️ [تعديل الكابشن]', callback_data: 'edit_caption' },
          { text: '🔄 [تغيير مساحة العمل]', callback_data: 'change_ws' }
        ],
        [
          { text: '❌ [إلغاء / Cancel]', callback_data: 'draft_cancel' }
        ]
      ]
    };

    if (messageIdToEdit) {
      await this.editMessageText(chatId, messageIdToEdit, text, { reply_markup: keyboard });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: keyboard });
    }
  }

  async sendReviewAndConfirmMessage(chatId, draft, messageIdToEdit = null) {
    return this.sendDestinationSelectionMessage(chatId, draft, messageIdToEdit);
  }

  async handleCallbackQuery(cb) {
    const chatId = cb.message?.chat?.id;
    const msgId = cb.message?.message_id;
    const data = cb.data || '';
    await this.answerCallbackQuery(cb.id);

    // 1. Handling Workspace Selection callback
    if (data.startsWith('ws_select:')) {
      const selectedWsId = data.replace('ws_select:', '').trim();
      let draft = this.activeDrafts.get(chatId);
      if (!draft) {
        draft = {
          chatId,
          workspaceId: selectedWsId,
          step: 'WAIT_VIDEO',
          destinations: { tiktok: true, instagram: true, facebook: true },
          caption: '',
          firstComment: '',
          firstCommentEnabled: false
        };
        this.activeDrafts.set(chatId, draft);
      } else {
        draft.workspaceId = selectedWsId;
      }

      if (this.engine?.switchWorkspace) {
        await this.engine.switchWorkspace(selectedWsId).catch(() => {});
      }

      const wsName = this.getWorkspaceName(selectedWsId);

      // If video was already uploaded, move directly to caption
      if (draft.asset) {
        draft.step = 'WAIT_CAPTION';
        await this.sendCaptionPromptMessage(chatId, draft, msgId);
        return;
      }

      draft.step = 'WAIT_VIDEO';
      const text =
        `🏢 <b>[خطوة 1/4: تم تحديد مساحة العمل]</b>\n` +
        `✅ <b>المساحة المختارة:</b> <code>${escapeHtml(wsName)}</code>\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n\n` +
        `🎬 <b>[خطوة 2/4: ارفع الفيديو]</b>\n` +
        `<i>Step 2/4: Upload Video</i>\n\n` +
        `📹 يرجى الآن إرسال ملف الفيديو (MP4 / MOV) الذي تريد نشره كملف أو فيديو في المحادثة.\n` +
        `📥 <i>Send your video file now to proceed with publishing.</i>`;

      const keyboard = {
        inline_keyboard: [
          [{ text: '🔄 [تغيير مساحة العمل]', callback_data: 'change_ws' }],
          [{ text: '❌ [إلغاء / Cancel]', callback_data: 'draft_cancel' }]
        ]
      };
      await this.editMessageText(chatId, msgId, text, { reply_markup: keyboard });
      return;
    }

    if (data === 'start_workflow') {
      await this.sendWorkspaceSelectionMessage(chatId, null, msgId);
      return;
    }

    if (data === 'view_analytics') {
      await this.sendAnalyticsReport(chatId);
      return;
    }

    if (data === 'view_status') {
      await this.sendStatusReport(chatId);
      return;
    }

    const draft = this.activeDrafts.get(chatId);
    if (!draft) {
      if (data === 'change_ws') {
        await this.sendWorkspaceSelectionMessage(chatId, null, msgId);
        return;
      }
      await this.sendMessage(chatId, '⚠️ [تنبيه / Notice] لا توجد مسودة نشطة حالياً. أرسل /start للبدء.');
      return;
    }

    if (data === 'change_ws') {
      await this.sendWorkspaceSelectionMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'toggle_tt') {
      draft.destinations.tiktok = !draft.destinations.tiktok;
      await this.sendDestinationSelectionMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'toggle_ig') {
      draft.destinations.instagram = !draft.destinations.instagram;
      await this.sendDestinationSelectionMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'toggle_fb') {
      draft.destinations.facebook = !draft.destinations.facebook;
      await this.sendDestinationSelectionMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'toggle_insta_fb') {
      draft.destinations.insta_fb = !draft.destinations.insta_fb;
      await this.sendDestinationSelectionMessage(chatId, draft, msgId);
      return;
    }

    // Schedule Prompt & Execution
    if (data === 'prompt_schedule') {
      draft.step = 'CHOOSE_SCHEDULE_TIME';
      await this.sendScheduleSelectionMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'back_to_dest') {
      draft.step = 'SELECT_DESTINATIONS';
      await this.sendDestinationSelectionMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'sched_in_15') {
      const targetTime = new Date(Date.now() + 15 * 60 * 1000);
      await this.commitSchedule(chatId, draft, targetTime, msgId);
      return;
    }

    if (data === 'sched_in_30') {
      const targetTime = new Date(Date.now() + 30 * 60 * 1000);
      await this.commitSchedule(chatId, draft, targetTime, msgId);
      return;
    }

    if (data === 'sched_in_60') {
      const targetTime = new Date(Date.now() + 60 * 60 * 1000);
      await this.commitSchedule(chatId, draft, targetTime, msgId);
      return;
    }

    if (data === 'sched_in_180') {
      const targetTime = new Date(Date.now() + 180 * 60 * 1000);
      await this.commitSchedule(chatId, draft, targetTime, msgId);
      return;
    }

    if (data === 'sched_tonight_20') {
      const now = new Date();
      let target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 20, 0, 0);
      if (target.getTime() <= now.getTime()) {
        target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 20, 0, 0);
      }
      await this.commitSchedule(chatId, draft, target, msgId);
      return;
    }

    if (data === 'sched_tomorrow_10') {
      const now = new Date();
      const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 0, 0);
      await this.commitSchedule(chatId, draft, target, msgId);
      return;
    }

    if (data === 'sched_tomorrow_18') {
      const now = new Date();
      const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 18, 0, 0);
      await this.commitSchedule(chatId, draft, target, msgId);
      return;
    }

    if (data === 'sched_custom') {
      draft.step = 'WAIT_SCHEDULE_CUSTOM_TIME';
      await this.editMessageText(
        chatId,
        msgId,
        `✍️ <b>[إدخال ساعة مخصصة للجدولة]</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n\n` +
        `أرسل الساعة التي ترغب بالنشر فيها بتنسيق مثل:\n` +
        `• <code>18:30</code> (لليوم)\n` +
        `• <code>21:15</code> (لليوم)\n` +
        `• <code>2026-11-21 20:30</code> (لتاريخ محدد)\n\n` +
        `أو أرسل /cancel لإلغاء العملية.`
      );
      return;
    }

    if (data.startsWith('sched_cancel:')) {
      const jobId = data.replace('sched_cancel:', '').trim();
      const wsId = getActiveWorkspaceId();
      cancelScheduledPost(wsId, jobId);
      if (this.engine) this.engine.emit();
      await this.sendMessage(chatId, `🗑️ <b>[تم الإلغاء]</b> تم إلغاء المنشور المجدول بنجاح.`);
      await this.sendScheduleQueueReport(chatId);
      return;
    }

    if (data.startsWith('sched_pubnow:')) {
      const jobId = data.replace('sched_pubnow:', '').trim();
      const wsId = getActiveWorkspaceId();
      await this.sendMessage(chatId, `⏳ <b>[جاري التنفيذ]</b> بدء النشر الفوري للمنشور المجدول...`);
      try {
        if (this.engine) {
          await this.engine.publishScheduledPostNow(jobId, wsId);
          await this.sendMessage(chatId, `✅ <b>[اكتمل النشر]</b> تم نشر المنشور بنجاح!`);
        }
      } catch (err) {
        await this.sendMessage(chatId, `❌ <b>[خطأ]</b> فشل النشر: ${escapeHtml(err.message)}`);
      }
      await this.sendScheduleQueueReport(chatId);
      return;
    }

    if (data === 'refresh_agenda') {
      await this.sendScheduleQueueReport(chatId);
      return;
    }

    if (data === 'dest_done') {
      draft.destDone = true;
      draft.step = 'WAIT_CAPTION';
      await this.sendCaptionPromptMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'caption_keep') {
      draft.step = 'SELECT_DESTINATIONS';
      await this.sendDestinationSelectionMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'caption_skip') {
      draft.caption = '';
      draft.step = 'SELECT_DESTINATIONS';
      await this.sendDestinationSelectionMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'firstcomment_skip') {
      draft.firstCommentEnabled = false;
      draft.firstComment = '';
      draft.step = 'CONFIRM_PUBLISH';
      await this.sendDestinationSelectionMessage(chatId, draft, msgId);
      return;
    }

    if (data === 'edit_caption') {
      draft.step = 'WAIT_CAPTION';
      await this.sendMessage(chatId, '✍️ <i>يرجى إرسال نص الكابشن الجديد في رسالة (أو أرسل /skip للنشر بدون كابشن):</i>');
      return;
    }

    if (data === 'draft_cancel') {
      this.activeDrafts.delete(chatId);
      await this.editMessageText(chatId, msgId, '❌ [تم الإلغاء / Cancelled] تم إلغاء مسودة النشر. أرسل /start للبدء مجدداً.');
      return;
    }

    if (data === 'publish_live' || data === 'publish_dry') {
      const isDry = data === 'publish_dry';
      await this.executeDraftPublish(chatId, msgId, draft, isDry);
    }
  }

  async executeDraftPublish(chatId, messageId, draft, dryRun = false) {
    if (this.engine && this.engine.isBusyOperation()) {
      await this.sendMessage(
        chatId,
        '⚠️ <b>[تعارض / Conflict]</b> توجد عملية نشر أو أتمتة تعمل حالياً في استوديو الويب. يرجى الانتظار أو التحقق من /status.'
      );
      return;
    }

    const destinationsList = [];
    if (draft.destinations.tiktok) destinationsList.push('tiktok');
    if (draft.destinations.instagram) destinationsList.push('instagram');
    if (draft.destinations.facebook) destinationsList.push('facebook');
    if (draft.destinations.insta_fb) destinationsList.push('insta_fb');

    if (destinationsList.length === 0) {
      await this.sendMessage(chatId, '⚠️ <b>[تنبيه / Warning]</b> يرجى تحديد منصة واحدة على الأقل قبل النشر.');
      return;
    }

    // Switch workspace in engine if needed
    if (this.engine?.switchWorkspace && draft.workspaceId) {
      await this.engine.switchWorkspace(draft.workspaceId).catch(() => {});
    }

    // Update campaign store settings for this specific workspace with ONLY user's caption
    const storePath = getWorkspaceStoreFile(draft.workspaceId || getActiveWorkspaceId());
    const state = loadState(draft.workspaceId || getActiveWorkspaceId());
    state.social = state.social || {};
    state.social.settings = state.social.settings || {};

    const userCaption = draft.caption || '';
    state.social.settings.omniCaption = userCaption;
    state.social.settings.caption = userCaption;
    state.social.settings.tiktokCaption = userCaption;
    state.social.settings.instagramCaption = userCaption;
    state.social.settings.facebookCaption = userCaption;

    // Clear auto hashtags to strictly enforce attaching ONLY user caption
    state.social.settings.omniHashtags = '';
    state.social.settings.hashtags = '';
    state.social.settings.tiktokHashtags = '';
    state.social.settings.instagramHashtags = '';
    state.social.settings.useRawCaptionOnly = true;

    // Disable extra first comment unless explicitly configured
    state.social.settings.firstCommentEnabled = Boolean(draft.firstCommentEnabled);
    state.social.settings.firstCommentText = draft.firstComment || '';
    state.social.settings.firstCommentDelaySeconds = 4;

    saveState(state, storePath);

    const wsName = this.getWorkspaceName(draft.workspaceId);
    await this.editMessageText(
      chatId,
      messageId,
      `🚀 <b>[بدء النشر المباشر / Publishing Started]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏢 <b>مساحة العمل:</b> ${escapeHtml(wsName)}\n` +
      `🎯 <b>النوع:</b> ${dryRun ? '🧪 تجربة محاكاة (Dry Run)' : '⚡ نشر مباشر فعلي'}\n` +
      `🌐 <b>المنصات المستهدفة:</b> ${destinationsList.map(d => d.toUpperCase()).join(' • ')}\n` +
      `✍️ <b>الكابشن المرفق:</b> <i>${escapeHtml(userCaption || '(بدون كابشن)')}</i>\n\n` +
      `⏳ <b>جاري التحكم في المتصفح ورفع الفيديو في الخلفية...</b>\n` +
      `⏱️ <i>يرجى الانتظار، ستصلك رسالة بالنتائج فور اكتمال النشر.</i>`
    );

    this.activeDrafts.delete(chatId);

    try {
      if (this.engine) {
        await this.engine.startSocialPublish({
          dryRun,
          triggeredBy: 'telegram',
          platform: 'omni',
          destinations: destinationsList
        });

        // Generate report after execution
        await this.sendPublishCompletionReport(chatId, draft, destinationsList, dryRun);
      }
    } catch (err) {
      await this.sendMessage(
        chatId,
        `❌ <b>[خطأ في النشر / Publish Error]</b>\n\n` +
        `فشلت العملية: <code>${escapeHtml(err.message)}</code>\n\n` +
        `تحقق من /status أو افتح Web Studio عبر: http://localhost:3737`
      );
    }
  }

  async sendPublishCompletionReport(chatId, draft, destinationsList, dryRun = false) {
    const wsId = draft.workspaceId || getActiveWorkspaceId();
    const state = loadState(wsId);
    const history = state.social?.history || [];
    const recentItems = history.slice(0, destinationsList.length);
    const wsName = this.getWorkspaceName(wsId);

    let itemsReport = '';
    for (const item of recentItems) {
      const isSuccess = item.status === 'published';
      const isDry = item.status === 'dry_run';
      const icon = isSuccess ? '✅' : isDry ? '🧪' : '❌';
      const platformIcon = item.platform === 'tiktok'
        ? '🎵'
        : item.platform === 'instagram'
          ? '📸'
          : item.platform === 'insta_fb'
            ? '📸⚡👤'
            : '👤';
      const platformName = item.platform === 'insta_fb'
        ? 'INSTAGRAM + FACEBOOK CROSS-POST'
        : item.platform === 'facebook'
          ? 'FACEBOOK PROFILE'
          : item.platform.toUpperCase();
      const statusTag = isSuccess ? 'تم النشر بنجاح' : isDry ? 'تجربة ناجحة' : 'فشل النشر';
      itemsReport += `\n${platformIcon} <b>${platformName}</b>: ${icon} <b>${statusTag}</b>\n   └ <i>${escapeHtml(item.note || item.status)}</i>\n`;
    }

    const reportText =
      `🎉 <b>===========================</b>\n` +
      `🚀 <b>[تقرير النشر والنتائج / REPORT]</b>\n` +
      `🎉 <b>===========================</b>\n\n` +
      `✨ <b>الحالة:</b> ${dryRun ? '🧪 اكتملت المحاكاة بنجاح' : '✅ تم النشر المباشر بنجاح'}\n` +
      `🏢 <b>مساحة العمل:</b> <code>${escapeHtml(wsName)}</code>\n` +
      `🎬 <b>الفيديو:</b> <code>${escapeHtml(draft.asset?.originalName || draft.filename || 'video.mp4')}</code>\n` +
      `🌐 <b>المنصات:</b> ${destinationsList.map(d => d.toUpperCase()).join(' • ')}\n` +
      `✍️ <b>الكابشن المرفق:</b> <i>${escapeHtml(draft.caption || '(بدون كابشن)')}</i>\n\n` +
      `📋 <b>نتائج المنصات:</b>${itemsReport || '\n  ✅ تمت العملية بنجاح.'}\n\n` +
      `📊 <b>إحصائيات مساحة العمل:</b>\n` +
      `- إجمالي المنشورات المسجلة: <b>${history.length}</b>\n` +
      `- جلسة المتصفح المستقلة: <b>🟢 نشطة ومستقرة</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━`;

    await this.sendMessage(chatId, reportText);

    // Also notify default configured group if different from sender chat
    if (this.defaultChatId && String(this.defaultChatId) !== String(chatId)) {
      await this.sendMessage(this.defaultChatId, reportText).catch(() => {});
    }
  }

  async sendStatusReport(chatId) {
    const runtime = this.engine?.runtime || {};
    const isOpen = runtime.browserOpen;
    const ttLogged = runtime.socialAuth?.tiktokLoggedIn;
    const igLogged = runtime.socialAuth?.instagramLoggedIn;
    const fbLogged = runtime.loggedIn;
    const activeWsId = getActiveWorkspaceId();
    const activeWsName = this.getWorkspaceName(activeWsId);

    const text =
      `⚙️ <b>[لوحة تحكم استوديو النشر / System Status]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏢 <b>مساحة العمل النشطة:</b> ${escapeHtml(activeWsName)} (<code>${activeWsId}</code>)\n` +
      `⚡ <b>حالة المحرك:</b> <code>${runtime.status || 'idle'}</code>\n` +
      `🖥️ <b>جلسة Chrome:</b> ${isOpen ? '🟢 قيد التشغيل (' + (runtime.browserName || 'Chrome') + ')' : '🔴 مغلق / غير نشط'}\n\n` +
      `📱 <b>حالة الحسابات والمنصات:</b>\n` +
      `- 🎵 <b>TikTok:</b> ${ttLogged === true ? '✅ [متصل / Connected]' : ttLogged === false ? '⚠️ [يتطلب تسجيل الدخول]' : '⚪ [لم يتم الفحص]'}\n` +
      `- 📸 <b>Instagram:</b> ${igLogged === true ? '✅ [متصل / Connected]' : igLogged === false ? '⚠️ [يتطلب تسجيل الدخول]' : '⚪ [لم يتم الفحص]'}\n` +
      `- 👤 <b>Facebook Profile:</b> ${fbLogged ? '✅ [متصل / Connected]' : '⚠️ [يتطلب تسجيل الدخول]'}\n\n` +
      `🌐 <b>رابط استوديو الويب:</b> <code>http://localhost:3737</code>`;

    await this.sendMessage(chatId, text, {
      reply_markup: {
        inline_keyboard: [
          [{ text: '🚀 بدء نشر جديد | Start New Post', callback_data: 'start_workflow' }],
          [{ text: '📊 عرض الإحصائيات | Analytics', callback_data: 'view_analytics' }]
        ]
      }
    });
  }

  async sendAnalyticsReport(chatId) {
    const activeWsId = getActiveWorkspaceId();
    const state = loadState(activeWsId);
    const history = state.social?.history || [];
    const ttCount = history.filter((h) => h.platform === 'tiktok').length;
    const igCount = history.filter((h) => h.platform === 'instagram').length;
    const fbCount = history.filter((h) => h.platform === 'facebook').length;
    const activeWsName = this.getWorkspaceName(activeWsId);

    const text =
      `📊 <b>[إحصائيات النشر والوصول - ${escapeHtml(activeWsName)}]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `📈 <b>إجمالي عمليات النشر:</b> <b>${history.length}</b>\n` +
      `🎵 <b>منشورات TikTok:</b> <b>${ttCount}</b>\n` +
      `📸 <b>منشورات Instagram:</b> <b>${igCount}</b>\n` +
      `👤 <b>منشورات Facebook Profile:</b> <b>${fbCount}</b>\n\n` +
      `👥 <b>مجموعات فيسبوك المسجلة:</b> <b>${(state.targets || []).length}</b>\n` +
      `🎬 <b>ملفات الوسائط المحفوظة:</b> <b>${(state.social?.media || []).length}</b>\n\n` +
      `✨ <i>للبدء في نشر فيديو جديد، اضغط على الزر أدناه:</i>`;

    await this.sendMessage(chatId, text, {
      reply_markup: {
        inline_keyboard: [
          [{ text: '🚀 بدء نشر جديد | Start New Post', callback_data: 'start_workflow' }],
          [{ text: '⚙️ حالة النظام | System Status', callback_data: 'view_status' }]
        ]
      }
    });
  }
  async sendScheduleSelectionMessage(chatId, draft, messageIdToEdit = null) {
    const wsName = this.getWorkspaceName(draft.workspaceId);
    const d = draft.destinations || {};
    const selectedList = [
      d.tiktok ? 'TikTok 🎵' : null,
      d.instagram ? 'Instagram 📸' : null,
      d.facebook ? 'Facebook Profile 👤' : null,
      d.insta_fb ? 'INSTA + FB 📸⚡👤' : null
    ].filter(Boolean);

    const text =
      `⏰ <b>[جدولة المنشور في الأجندة / Smart Schedule]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏢 مساحة العمل: <b>${escapeHtml(wsName)}</b>\n` +
      `🌐 المنصات: <b>${escapeHtml(selectedList.join(' • ') || 'INSTA + FB')}</b>\n` +
      `🎬 الفيديو: <b>${escapeHtml(draft.asset?.originalName || draft.filename || 'video.mp4')}</b>\n` +
      `✍️ الكابشن:\n<i>${escapeHtml((draft.caption || '(بدون كابشن)').slice(0, 100))}</i>\n\n` +
      `👇 <b>اختر أحد المواعيد السريعة أدناه، أو أرسل توقيتاً مخصصاً:</b>`;

    const keyboard = {
      inline_keyboard: [
        [
          { text: '⚡ بعد 15 دقيقة (+15m)', callback_data: 'sched_in_15' },
          { text: '⚡ بعد 30 دقيقة (+30m)', callback_data: 'sched_in_30' }
        ],
        [
          { text: '🕐 بعد ساعة (+1h)', callback_data: 'sched_in_60' },
          { text: '🕒 بعد 3 ساعات (+3h)', callback_data: 'sched_in_180' }
        ],
        [
          { text: '🌙 الليلة 20:00', callback_data: 'sched_tonight_20' },
          { text: '🌅 غداً 10:00', callback_data: 'sched_tomorrow_10' }
        ],
        [
          { text: '🌇 غداً 18:00', callback_data: 'sched_tomorrow_18' },
          { text: '✍️ ساعة مخصصة', callback_data: 'sched_custom' }
        ],
        [
          { text: '🔙 [رجوع لاختيار المنصات]', callback_data: 'back_to_dest' }
        ]
      ]
    };

    if (messageIdToEdit) {
      await this.editMessageText(chatId, messageIdToEdit, text, { reply_markup: keyboard });
    } else {
      await this.sendMessage(chatId, text, { reply_markup: keyboard });
    }
  }

  async commitSchedule(chatId, draft, scheduledDate, messageId = null) {
    const wsId = draft.workspaceId || getActiveWorkspaceId();
    const destinationsList = [];
    if (draft.destinations?.tiktok) destinationsList.push('tiktok');
    if (draft.destinations?.instagram) destinationsList.push('instagram');
    if (draft.destinations?.facebook) destinationsList.push('facebook');
    if (draft.destinations?.insta_fb) destinationsList.push('insta_fb');
    if (destinationsList.length === 0) destinationsList.push('insta_fb');

    const scheduledIso = scheduledDate.toISOString();
    const mediaName = draft.asset?.filename || draft.filename || '';

    const item = addScheduledPost(wsId, {
      workspaceId: wsId,
      scheduledAt: scheduledIso,
      caption: draft.caption || '',
      destinations: destinationsList,
      mediaNames: mediaName ? [mediaName] : [],
      source: 'telegram'
    });

    if (this.engine) this.engine.emit();
    this.activeDrafts.delete(chatId);

    const wsName = this.getWorkspaceName(wsId);
    const dateStr = scheduledDate.toLocaleString('ar-EG', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    const diffMinutes = Math.max(1, Math.round((scheduledDate.getTime() - Date.now()) / 60000));
    const countdownStr =
      diffMinutes < 60
        ? `بعد ${diffMinutes} دقيقة`
        : `بعد ${Math.floor(diffMinutes / 60)} ساعة و ${diffMinutes % 60} دقيقة`;

    const successMsg =
      `📅 <b>[تمت الجدولة بنجاح في الأجندة / Post Scheduled]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏢 <b>مساحة العمل:</b> ${escapeHtml(wsName)}\n` +
      `⏰ <b>الموعد المحدد:</b> <b>${escapeHtml(dateStr)}</b>\n` +
      `⏳ <b>العد التنازلي:</b> <i>${escapeHtml(countdownStr)}</i>\n` +
      `🌐 <b>المنصات:</b> ${destinationsList.map((d) => d.toUpperCase()).join(' • ')}\n` +
      `🎬 <b>الملف:</b> ${escapeHtml(mediaName)}\n` +
      `✍️ <b>الكابشن:</b> <i>${escapeHtml(draft.caption || '(بدون كابشن)')}</i>\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n` +
      `🤖 <b>النشر الآلي:</b> مفعّل وسيتم النشر تلقائياً فور اقتراب الموعد دون الحاجة لتدخلك!\n` +
      `🔔 <i>ستصلك رسالة تأكيد هنا فور اكتمال النشر.</i>`;

    if (messageId) {
      await this.editMessageText(chatId, messageId, successMsg);
    } else {
      await this.sendMessage(chatId, successMsg);
    }
  }

  parseUserTimeString(str) {
    if (!str) return null;
    const clean = str.trim();
    const now = new Date();

    const fullMatch = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})$/);
    if (fullMatch) {
      const d = new Date(
        Number(fullMatch[1]),
        Number(fullMatch[2]) - 1,
        Number(fullMatch[3]),
        Number(fullMatch[4]),
        Number(fullMatch[5]),
        0
      );
      return !isNaN(d.getTime()) && d.getTime() > Date.now() ? d : null;
    }

    const timeMatch = clean.match(/^(\d{1,2}):(\d{1,2})$/);
    if (timeMatch) {
      const hh = Number(timeMatch[1]);
      const mm = Number(timeMatch[2]);
      if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
      const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
      if (candidate.getTime() <= now.getTime()) {
        candidate.setDate(candidate.getDate() + 1);
      }
      return candidate;
    }

    return null;
  }

  async sendScheduleQueueReport(chatId) {
    const wsId = getActiveWorkspaceId();
    const wsName = this.getWorkspaceName(wsId);
    const posts = getScheduledPosts(wsId);
    const pending = posts.filter((p) => p.status === 'pending');

    if (pending.length === 0) {
      await this.sendMessage(
        chatId,
        `📅 <b>[أجندة المواعيد / Schedule Agenda]</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━\n\n` +
          `🏢 مساحة العمل الحالية: <b>${escapeHtml(wsName)}</b>\n\n` +
          `✨ <i>لا توجد منشورات مجدولة قيد الانتظار حالياً.</i>\n\n` +
          `💡 <i>لبدء جدولة منشور جديد، أرسل فيديو ثم اختر ⏰ جدولة.</i>`
      );
      return;
    }

    let text =
      `📅 <b>[أجندة المواعيد القادمة / Scheduled Queue]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏢 مساحة العمل: <b>${escapeHtml(wsName)}</b>\n` +
      `📊 إجمالي المجدول: <b>${pending.length} منشور</b>\n\n`;

    const inline_keyboard = [];
    for (let i = 0; i < Math.min(pending.length, 5); i++) {
      const j = pending[i];
      const d = new Date(j.scheduledAt);
      const timeStr = d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      const dateStr = d.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' });
      const diffMin = Math.max(0, Math.round((d.getTime() - Date.now()) / 60000));
      const countdown = diffMin < 60 ? `بعد ${diffMin}د` : `بعد ${Math.floor(diffMin / 60)}س`;

      text +=
        `🔹 <b>#${i + 1}</b> • ⏰ <b>${dateStr} (${timeStr})</b> [${countdown}]\n` +
        `   🌐 المنصات: <code>${j.destinations.join('+')}</code>\n` +
        `   ✍️ الكابشن: <i>${escapeHtml((j.caption || 'بدون كابشن').slice(0, 45))}</i>\n\n`;

      inline_keyboard.push([
        { text: `🚀 نشر الآن #${i + 1}`, callback_data: `sched_pubnow:${j.id}` },
        { text: `🗑️ إلغاء #${i + 1}`, callback_data: `sched_cancel:${j.id}` }
      ]);
    }

    inline_keyboard.push([{ text: '🔄 تحديث الأجندة', callback_data: 'refresh_agenda' }]);

    await this.sendMessage(chatId, text, { reply_markup: { inline_keyboard } });
  }

  async notifyScheduledPublishSuccess(job, wsId) {
    const chatId = this.defaultChatId;
    const wsName = this.getWorkspaceName(wsId);
    const msg =
      `🎉 <b>[نجاح النشر المجدول الآلي / Scheduled Post Live]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏢 <b>مساحة العمل:</b> ${escapeHtml(wsName)}\n` +
      `🌐 <b>المنصات:</b> ${job.destinations.map((d) => d.toUpperCase()).join(' • ')}\n` +
      `✍️ <b>الكابشن:</b> <i>${escapeHtml(job.caption || '(بدون كابشن)')}</i>\n` +
      `⏰ <b>توقيت التنفيذ:</b> ${new Date().toLocaleTimeString('ar-EG')}\n` +
      `${job.postUrl ? `🔗 <b>الرابط:</b> <a href="${job.postUrl}">${job.postUrl}</a>\n` : ''}` +
      `✅ <i>تم النشر بنجاح من محرك الأجندة التلقائي.</i>`;
    await this.sendMessage(chatId, msg).catch(() => {});
  }

  async notifyScheduledPublishFailure(job, errorMsg, wsId) {
    const chatId = this.defaultChatId;
    const wsName = this.getWorkspaceName(wsId);
    const msg =
      `⚠️ <b>[فشل النشر المجدول / Scheduled Post Error]</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏢 <b>مساحة العمل:</b> ${escapeHtml(wsName)}\n` +
      `🌐 <b>المنصات:</b> ${job.destinations.map((d) => d.toUpperCase()).join(' • ')}\n` +
      `❌ <b>سبب الخطأ:</b> <code>${escapeHtml(errorMsg)}</code>\n\n` +
      `💡 <i>يمكنك مراجعة المحتوى وإعادة جدولته من الأجندة.</i>`;
    await this.sendMessage(chatId, msg).catch(() => {});
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
