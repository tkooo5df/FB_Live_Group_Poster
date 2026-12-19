import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { getActiveWorkspaceId, getWorkspaceDir } from './store.mjs';

const execFileAsync = promisify(execFile);
const WHATSAPP_CDP_PORT = 9234;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function parseWhatsAppContacts(raw = '') {
  const lines = String(raw || '')
    .split(/[\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out = [];
  const seen = new Set();
  for (const line of lines) {
    let phonePart = line;
    let namePart = '';
    const parts = line.split(/[,;\t|]+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const phoneIdx = parts.findIndex((p) => /^\+?[\d\s\-()]{7,20}$/.test(p));
      if (phoneIdx !== -1) {
        phonePart = parts[phoneIdx];
        namePart = parts
          .filter((_, idx) => idx !== phoneIdx)
          .join(' ')
          .trim();
      }
    }
    let digits = phonePart.replace(/[^\d+]/g, '');
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (digits.startsWith('+')) digits = digits.slice(1);
    if (/^0[567]\d{8}$/.test(digits)) {
      digits = `213${digits.slice(1)}`;
    }
    if (digits.length < 7 || digits.length > 16) continue;
    if (seen.has(digits)) continue;
    seen.add(digits);
    out.push({ phone: digits, name: namePart });
  }
  return out;
}

export function parseWhatsAppNumbers(raw = '') {
  return parseWhatsAppContacts(raw).map((c) => c.phone);
}

export function renderWhatsAppMessage(template = '', contactName = '') {
  const raw = String(template || '');
  const cleanName = String(contactName || '').trim();
  const replaced = raw.replace(/\{(?:name|الاسم)\}/gi, cleanName);
  return cleanName ? replaced : replaced.replace(/[ \t]{2,}/g, ' ').trim();
}

function getWhatsAppStorePath() {
  const wsDir = getWorkspaceDir(getActiveWorkspaceId());
  fs.mkdirSync(wsDir, { recursive: true });
  return path.join(wsDir, 'whatsapp.json');
}

function defaultWhatsAppStore() {
  return {
    settings: {
      numbersText: '',
      message: '',
      groupName: '',
      delaySeconds: 5,
      restEveryCount: 15,
      restMinutes: 10
    },
    media: [],
    history: []
  };
}

export function loadWhatsAppStore() {
  const filePath = getWhatsAppStorePath();
  if (!fs.existsSync(filePath)) return defaultWhatsAppStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const def = defaultWhatsAppStore();
    return {
      settings: {
        numbersText: String(parsed?.settings?.numbersText ?? def.settings.numbersText),
        message: String(parsed?.settings?.message ?? def.settings.message),
        groupName: String(parsed?.settings?.groupName ?? def.settings.groupName),
        delaySeconds: Number.isFinite(Number(parsed?.settings?.delaySeconds))
          ? Math.max(2, Math.min(60, Number(parsed.settings.delaySeconds)))
          : def.settings.delaySeconds,
        restEveryCount: Number.isFinite(Number(parsed?.settings?.restEveryCount))
          ? Math.max(0, Math.min(1000, Math.round(Number(parsed.settings.restEveryCount))))
          : def.settings.restEveryCount,
        restMinutes: Number.isFinite(Number(parsed?.settings?.restMinutes))
          ? Math.max(0, Math.min(180, Number(parsed.settings.restMinutes)))
          : def.settings.restMinutes
      },
      media: Array.isArray(parsed?.media) ? parsed.media : [],
      history: Array.isArray(parsed?.history) ? parsed.history.slice(0, 500) : []
    };
  } catch {
    return defaultWhatsAppStore();
  }
}

export function saveWhatsAppStore(data) {
  const filePath = getWhatsAppStorePath();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

class WhatsAppManager {
  constructor() {
    this.engine = null;
    this.context = null;
    this.page = null;
    this._usingEngineBrowser = false;
    this.status = 'idle'; // idle | running | stopping | completed | error
    this.mode = ''; // send | group
    this.browserOpen = false;
    this.loggedIn = false;
    this.sentCount = 0;
    this.failedCount = 0;
    this.totalCount = 0;
    this.currentTarget = '';
    this.lastError = '';
    this.logs = [];
    this._stopRequested = false;
    this._runningPromise = null;
  }

  attachEngine(engineRef) {
    this.engine = engineRef || null;
  }

  log(level, message) {
    this.logs.unshift({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      message
    });
    if (this.logs.length > 200) this.logs.length = 200;
  }

  getProfileDir() {
    const wsDir = getWorkspaceDir(getActiveWorkspaceId());
    const dir = path.join(wsDir, 'whatsapp-profile');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  getState() {
    const store = loadWhatsAppStore();
    return {
      runtime: {
        status: this.status,
        mode: this.mode,
        browserOpen: this.browserOpen,
        loggedIn: this.loggedIn,
        sentCount: this.sentCount,
        failedCount: this.failedCount,
        totalCount: this.totalCount,
        currentTarget: this.currentTarget,
        lastError: this.lastError,
        logs: this.logs
      },
      ...store
    };
  }

  updateSettings(patch = {}) {
    const store = loadWhatsAppStore();
    store.settings = {
      numbersText: patch.numbersText !== undefined ? String(patch.numbersText) : store.settings.numbersText,
      message: patch.message !== undefined ? String(patch.message) : store.settings.message,
      groupName: patch.groupName !== undefined ? String(patch.groupName) : store.settings.groupName,
      delaySeconds:
        patch.delaySeconds !== undefined
          ? Math.max(2, Math.min(60, Number(patch.delaySeconds) || 5))
          : store.settings.delaySeconds,
      restEveryCount:
        patch.restEveryCount !== undefined
          ? Math.max(0, Math.min(1000, Math.round(Number(patch.restEveryCount) || 0)))
          : store.settings.restEveryCount,
      restMinutes:
        patch.restMinutes !== undefined
          ? Math.max(0, Math.min(180, Number(patch.restMinutes) || 0))
          : store.settings.restMinutes
    };
    saveWhatsAppStore(store);
    return this.getState();
  }

  addMedia(files = []) {
    const store = loadWhatsAppStore();
    store.media = [...store.media, ...files];
    saveWhatsAppStore(store);
    return this.getState();
  }

  removeMedia(id) {
    const store = loadWhatsAppStore();
    const target = store.media.find((m) => m.id === id);
    store.media = store.media.filter((m) => m.id !== id);
    saveWhatsAppStore(store);
    if (target?.path && fs.existsSync(target.path)) {
      try { fs.unlinkSync(target.path); } catch {}
    }
    return this.getState();
  }

  async ensureBrowser() {
    if (this.page && !this.page.isClosed()) {
      this.browserOpen = true;
      try { await this.page.bringToFront(); } catch {}
      return this.page;
    }

    // Always prefer FBLIVE's single workspace Chrome browser instead of launching a second browser
    if (this.engine && typeof this.engine.ensureBrowser === 'function') {
      await this.engine.ensureBrowser();
      if (this.engine.context) {
        this._usingEngineBrowser = true;
        this.context = this.engine.context;
        const pages = (this.context.pages?.() || []).filter((p) => !p.isClosed());
        let waPage = pages.find((p) => p.url().includes('web.whatsapp.com')) || null;
        if (!waPage) {
          waPage = await this.context.newPage();
          await waPage.goto('https://web.whatsapp.com', {
            waitUntil: 'domcontentloaded',
            timeout: 45000
          });
        }
        this.page = waPage;
        this.browserOpen = true;
        try { await this.page.bringToFront(); } catch {}
        this.engine.page = this.page;
        await this.checkLogin();
        return this.page;
      }
    }

    this._usingEngineBrowser = false;
    const executablePath = findBrowserExecutable();
    if (!executablePath) {
      throw new Error('لم يتم العثور على Google Chrome أو Microsoft Edge على الجهاز.');
    }
    this.log('info', 'جاري فتح متصفح WhatsApp Web...');

    const profileDir = this.getProfileDir();
    let browser = null;
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${WHATSAPP_CDP_PORT}`);
    } catch {
      if (process.platform === 'win32') {
        const argList = [
          `--user-data-dir=${profileDir}`,
          `--remote-debugging-port=${WHATSAPP_CDP_PORT}`,
          '--no-first-run',
          '--no-default-browser-check',
          '--new-window',
          'https://web.whatsapp.com'
        ]
          .map((a) => `'${a.replace(/'/g, "''")}'`)
          .join(',');
        await execFileAsync(
          'powershell',
          [
            '-NoProfile',
            '-Command',
            `Start-Process -FilePath '${executablePath.replace(/'/g, "''")}' -ArgumentList ${argList} -WindowStyle Normal`
          ],
          { timeout: 8000 }
        );
        for (let i = 0; i < 15; i++) {
          await sleep(600);
          try {
            browser = await chromium.connectOverCDP(`http://127.0.0.1:${WHATSAPP_CDP_PORT}`);
            break;
          } catch {
            // wait for CDP port
          }
        }
      }
    }

    if (browser) {
      const contexts = browser.contexts();
      this.context = contexts[0] || (await browser.newContext({ viewport: null }));
      browser.on('disconnected', () => {
        this.browserOpen = false;
        this.loggedIn = false;
        this.context = null;
        this.page = null;
      });
    } else {
      this.context = await chromium.launchPersistentContext(profileDir, {
        executablePath,
        headless: false,
        viewport: null,
        args: ['--no-default-browser-check', '--disable-blink-features=AutomationControlled']
      });
      this.context.on('close', () => {
        this.browserOpen = false;
        this.loggedIn = false;
        this.context = null;
        this.page = null;
      });
    }

    const pages = this.context.pages();
    this.page = pages.find((p) => p.url().includes('web.whatsapp.com')) || pages[0] || (await this.context.newPage());
    this.browserOpen = true;
    if (!this.page.url().includes('web.whatsapp.com')) {
      await this.page.goto('https://web.whatsapp.com', { waitUntil: 'domcontentloaded', timeout: 45000 });
    }
    try { await this.page.bringToFront(); } catch {}
    await this.checkLogin();
    return this.page;
  }

  async checkLogin() {
    if (!this.page || this.page.isClosed()) {
      this.browserOpen = false;
      this.loggedIn = false;
      return this.getState();
    }
    try {
      let state = { hasSide: false, hasQr: false };
      for (let i = 0; i < 8; i++) {
        state = await this.page.evaluate(() => {
          const hasSide = Boolean(
            document.querySelector('#side, [data-testid="chat-list"], [aria-label="Chat list"], [data-testid="chatlist-header"]')
          );
          const hasQr = Boolean(
            document.querySelector('canvas[aria-label*="Scan"], [data-testid="qrcode"]')
          );
          return { hasSide, hasQr };
        });
        if (state.hasSide || state.hasQr) break;
        await sleep(600);
      }
      this.loggedIn = Boolean(state.hasSide && !state.hasQr);
      if (this.loggedIn) {
        this.log('success', 'WhatsApp Web مسجل الدخول وجاهز للعمل.');
      } else {
        this.log('info', 'يرجى مسح رمز QR من هاتفك داخل نافذة WhatsApp Web.');
      }
    } catch {
      this.loggedIn = false;
    }
    return this.getState();
  }

  async closeBrowser() {
    this.stop();
    if (this._usingEngineBrowser) {
      if (this.page && !this.page.isClosed()) {
        const allPages = (this.context?.pages?.() || []).filter((p) => !p.isClosed());
        if (allPages.length > 1) {
          try { await this.page.close(); } catch {}
        }
      }
      this._usingEngineBrowser = false;
      this.context = null;
      this.page = null;
      this.browserOpen = false;
      this.loggedIn = false;
      this.log('info', 'تم إغلاق تبويب WhatsApp Web مع إبقاء متصفح المشروع مفتوحاً.');
      return this.getState();
    }
    if (this.context) {
      try { await this.context.close(); } catch {}
    }
    this.context = null;
    this.page = null;
    this.browserOpen = false;
    this.loggedIn = false;
    this.log('info', 'تم إغلاق متصفح WhatsApp Web.');
    return this.getState();
  }

  stop() {
    this._stopRequested = true;
    if (this.status === 'running') {
      this.status = 'stopping';
      this.log('warn', 'جاري إيقاف مهمة واتساب...');
    }
    return this.getState();
  }

  async startSendMessages(payload = {}) {
    if (this._runningPromise) {
      throw new Error('توجد مهمة واتساب قيد التشغيل حالياً.');
    }
    const store = loadWhatsAppStore();
    const numbersText =
      payload.numbersText ??
      payload.numbers ??
      payload.phone ??
      payload.to ??
      payload.target ??
      store.settings.numbersText;
    const message =
      payload.message ?? payload.text ?? payload.caption ?? payload.msg ?? store.settings.message;
    const delaySeconds = Math.max(2, Math.min(60, Number(payload.delaySeconds ?? store.settings.delaySeconds) || 5));
    const restEveryCount = Math.max(
      0,
      Math.min(1000, Math.round(Number(payload.restEveryCount ?? store.settings.restEveryCount) || 0))
    );
    const restMinutes = Math.max(0, Math.min(180, Number(payload.restMinutes ?? store.settings.restMinutes) || 0));
    const contacts = parseWhatsAppContacts(numbersText);
    if (contacts.length === 0) {
      throw new Error('أدخل رقماً واحداً على الأقل مع رمز الدولة (مثال: 213555123456).');
    }
    const mediaFiles = store.media.filter((m) => m.path && fs.existsSync(m.path));
    if (!String(message || '').trim() && mediaFiles.length === 0) {
      throw new Error('أدخل نص الرسالة أو أرفق صورة/فيديو للإرسال.');
    }

    const page = await this.ensureBrowser();
    await this.checkLogin();
    if (!this.loggedIn) {
      throw new Error('يرجى مسح رمز QR وتسجيل الدخول إلى WhatsApp Web أولاً.');
    }

    this.status = 'running';
    this.mode = 'send';
    this.sentCount = 0;
    this.failedCount = 0;
    this.totalCount = contacts.length;
    this.currentTarget = '';
    this.lastError = '';
    this._stopRequested = false;
    this.log(
      'info',
      `بدء إرسال رسائل واتساب إلى ${contacts.length} رقم (فاصل ${delaySeconds}ث${
        restEveryCount > 0 && restMinutes > 0 ? `، استراحة ${restMinutes}د بعد كل ${restEveryCount}` : ''
      })...`
    );

    const sleepInterruptible = async (totalMs, onTick) => {
      const endAt = Date.now() + totalMs;
      while (!this._stopRequested) {
        const rem = endAt - Date.now();
        if (rem <= 0) break;
        if (onTick) onTick(rem);
        await sleep(Math.min(1000, rem));
      }
    };

    const runner = (async () => {
      try {
        for (const contact of contacts) {
          if (this._stopRequested) break;
          const { phone, name } = contact;
          const personalizedMessage = renderWhatsAppMessage(message || '', name);
          this.currentTarget = name ? `+${phone} (${name})` : `+${phone}`;
          this.log('info', `فتح محادثة الرقم: +${phone}${name ? ` (${name})` : ''}...`);

          const url = `https://web.whatsapp.com/send?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(personalizedMessage)}`;
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

          // Wait for either compose box or invalid number popup
          let readyState = 'timeout';
          for (let i = 0; i < 30; i++) {
            if (this._stopRequested) break;
            readyState = await page.evaluate(() => {
              const invalidBtn = document.querySelector('[data-testid="popup-controls-ok"]');
              const bodyText = document.body?.innerText || '';
              if (
                invalidBtn ||
                /phone number shared via url is invalid|غير صالح|not on whatsapp/i.test(bodyText)
              ) {
                return 'invalid';
              }
              const box = document.querySelector(
                'footer div[contenteditable="true"], [data-testid="conversation-compose-box-input"]'
              );
              return box ? 'ready' : 'loading';
            });
            if (readyState === 'ready' || readyState === 'invalid') break;
            await sleep(600);
          }

          if (this._stopRequested) break;

          if (readyState !== 'ready') {
            this.failedCount += 1;
            this.log('warn', `تعذر الإرسال إلى +${phone} (الرقم غير مسجل في واتساب أو انتهت المهلة).`);
            const okBtn = await page.$('[data-testid="popup-controls-ok"]');
            if (okBtn) await okBtn.click().catch(() => {});
            continue;
          }

          if (mediaFiles.length > 0) {
            // Click attach (+) button
            const attachBtn = await page.$(
              'footer button[title="Attach"], footer [data-testid="attach-menu-plus"], footer button[aria-label="Attach"], footer span[data-icon="plus"], footer span[data-icon="plus-rounded"]'
            );
            if (!attachBtn) {
              throw new Error('تعذر العثور على زر الإرفاق (+) في واتساب ويب.');
            }
            await attachBtn.click();
            await sleep(500);

            const fileInput = await page.$(
              'input[type="file"][accept*="image"], input[type="file"][accept*="video"], input[type="file"]'
            );
            if (!fileInput) {
              throw new Error('تعذر العثور على حقل رفع الصورة/الفيديو.');
            }
            await fileInput.setInputFiles(mediaFiles.map((m) => m.path));
            await sleep(1600);

            // Type caption text into the media preview caption box if message is provided
            const captionText = String(personalizedMessage || '').trim();
            if (captionText) {
              const captionBox = await page.evaluateHandle(() => {
                const byLabel = document.querySelector(
                  'div[role="textbox"][aria-label*="caption" i], div[contenteditable="true"][aria-placeholder*="caption" i], [aria-label*="Add a caption" i]'
                );
                if (byLabel) return byLabel;

                const byText = Array.from(document.querySelectorAll('div, span, p')).find((el) => {
                  const t = (el.textContent || '').trim();
                  if (!/^(add a caption|إضافة شرح)$/i.test(t)) return false;
                  const r = el.getBoundingClientRect();
                  return r.width > 40 && r.top > 500 && r.top < 850;
                });
                if (byText) return byText;

                const wideBtn = Array.from(document.querySelectorAll('div[role="button"]')).find((el) => {
                  if (el.closest('footer')) return false;
                  const r = el.getBoundingClientRect();
                  return r.width > 250 && r.height >= 34 && r.height <= 80 && r.top > 650 && r.top < 835;
                });
                if (wideBtn) return wideBtn;

                const candidates = Array.from(
                  document.querySelectorAll('div[contenteditable="true"][role="textbox"]')
                ).filter((el) => {
                  if (el.closest('footer')) return false;
                  const r = el.getBoundingClientRect();
                  return r.width > 100 && r.height > 20 && r.top > 450;
                });
                return candidates[candidates.length - 1] || null;
              });
              const boxEl = captionBox.asElement();
              if (boxEl) {
                await boxEl.click();
                await sleep(300);
                await page.keyboard.insertText(captionText);
                await sleep(400);
              } else {
                this.log('warn', 'لم يتم العثور على حقل التعليق في المعاينة — سيتم إرسال النص كرسالة منفصلة.');
              }
            }

            // Click Send button on media preview (exact selector: div[role="button"][aria-label^="Send"])
            const sendMediaBtn = await page.waitForSelector(
              'div[role="button"][aria-label^="Send"], [data-testid="send"], span[data-icon="send"], button[aria-label="Send"]',
              { timeout: 15000 }
            );
            await sendMediaBtn.click();
            await sleep(1600);

            // Safety net: if footer still has unsent text from ?text=..., send it too
            if (captionText) {
              const footerHasText = await page.evaluate(() => {
                const box = document.querySelector('footer div[contenteditable="true"][role="textbox"]');
                return Boolean(box && (box.textContent || '').trim().length > 0);
              });
              if (footerHasText) {
                const footerSend = await page.$(
                  'footer button[aria-label="Send"], footer [data-testid="send"], footer span[data-icon="send"]'
                );
                if (footerSend) {
                  await footerSend.click();
                  await sleep(800);
                }
              }
            }
          } else {
            // Text-only send
            const sendBtn = await page.$(
              'footer [data-testid="send"], footer span[data-icon="send"], footer button[aria-label="Send"]'
            );
            if (sendBtn) {
              await sendBtn.click();
            } else {
              const box = await page.$('footer div[contenteditable="true"]');
              if (box) {
                await box.focus();
                await page.keyboard.press('Enter');
              }
            }
            await sleep(900);
          }

          this.sentCount += 1;
          const curStore = loadWhatsAppStore();
          curStore.history.unshift({
            id: crypto.randomUUID(),
            type: 'message',
            target: `+${phone}`,
            status: 'sent',
            createdAt: new Date().toISOString()
          });
          saveWhatsAppStore(curStore);
          this.log('success', `تم الإرسال بنجاح إلى +${phone} (${this.sentCount}/${contacts.length}).`);

          if (!this._stopRequested && this.sentCount + this.failedCount < contacts.length) {
            if (restEveryCount > 0 && restMinutes > 0 && this.sentCount % restEveryCount === 0) {
              const restTotalMs = Math.round(restMinutes * 60 * 1000);
              this.log(
                'info',
                `استراحة سكون لمدة ${restMinutes} دقيقة بعد الإرسال لـ ${this.sentCount} شخص لحماية الحساب...`
              );
              await sleepInterruptible(restTotalMs, (remMs) => {
                const totalSec = Math.ceil(remMs / 1000);
                const mins = Math.floor(totalSec / 60);
                const secs = totalSec % 60;
                this.currentTarget = `استراحة سكون (${mins}د ${secs}ث)`;
              });
            } else {
              await sleepInterruptible(delaySeconds * 1000);
            }
          }
        }

        this.status = this._stopRequested ? 'idle' : 'completed';
        this.currentTarget = '';
        this.log(
          this._stopRequested ? 'warn' : 'success',
          this._stopRequested
            ? `تم إيقاف الإرسال. أُرسل ${this.sentCount} وفشل ${this.failedCount}.`
            : `اكتمل الإرسال! تم إرسال ${this.sentCount} من أصل ${contacts.length}.`
        );
      } catch (err) {
        this.status = 'error';
        this.lastError = err?.message || 'WhatsApp error';
        this.currentTarget = '';
        this.log('error', `خطأ في واتساب: ${this.lastError}`);
      }
    })();

    this._runningPromise = runner.finally(() => {
      this._runningPromise = null;
    });

    return this.getState();
  }

  async startCreateGroup(payload = {}) {
    if (this._runningPromise) {
      throw new Error('توجد مهمة واتساب قيد التشغيل حالياً.');
    }
    const store = loadWhatsAppStore();
    const groupName = String(payload.groupName ?? store.settings.groupName ?? '').trim();
    const numbersText = payload.numbersText ?? store.settings.numbersText;
    const numbers = parseWhatsAppNumbers(numbersText);

    if (!groupName) {
      throw new Error('أدخل اسم المجموعة الجديدة.');
    }
    if (numbers.length === 0) {
      throw new Error('أدخل رقماً واحداً على الأقل لإضافته للمجموعة.');
    }

    const page = await this.ensureBrowser();
    await this.checkLogin();
    if (!this.loggedIn) {
      throw new Error('يرجى مسح رمز QR وتسجيل الدخول إلى WhatsApp Web أولاً.');
    }

    this.status = 'running';
    this.mode = 'group';
    this.sentCount = 0;
    this.failedCount = 0;
    this.totalCount = numbers.length;
    this.currentTarget = groupName;
    this.lastError = '';
    this._stopRequested = false;
    this.log('info', `بدء إنشاء مجموعة "${groupName}" وإضافة ${numbers.length} رقم...`);

    const runner = (async () => {
      try {
        if (!page.url().includes('web.whatsapp.com')) {
          await page.goto('https://web.whatsapp.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
          await sleep(1500);
        }

        // Dismiss any blocking modal dialog (e.g. "Get notifications for WhatsApp") or stale drawer
        for (let i = 0; i < 3; i += 1) {
          const dlg = await page.$('div[role="dialog"][aria-modal="true"]');
          if (!dlg) break;
          const dismissBtn = await page.$(
            'div[role="dialog"][aria-modal="true"] button[aria-label*="Close"], div[role="dialog"][aria-modal="true"] button'
          );
          if (dismissBtn) {
            await dismissBtn.click().catch(() => {});
          } else {
            await page.keyboard.press('Escape').catch(() => {});
          }
          await sleep(400);
        }

        // Open New Chat or Menu -> New Group
        const newChatBtn = await page.$(
          '[data-testid="chatlist-header-new-chat"], button[aria-label="New chat"], span[data-icon="new-chat-outline"]'
        );
        if (newChatBtn) {
          await newChatBtn.click().catch(async () => {
            await page.keyboard.press('Escape').catch(() => {});
            await sleep(300);
            await newChatBtn.click();
          });
          await sleep(600);
        } else {
          const menuBtn = await page.$(
            '[data-testid="menu-bar-menu"], button[aria-label="Menu"], span[data-icon="menu"]'
          );
          if (!menuBtn) throw new Error('تعذر العثور على زر القائمة أو محادثة جديدة.');
          await menuBtn.click();
          await sleep(500);
        }

        // Click "New group"
        const clickedNewGroup = await page.evaluate(() => {
          const els = Array.from(document.querySelectorAll('div[role="button"], li, button, span'));
          const hit = els.find((el) => /^(new\s*group|مجموعة\s*جديدة)$/i.test((el.textContent || '').trim()));
          if (hit) {
            hit.click();
            return true;
          }
          return false;
        });
        if (!clickedNewGroup) {
          throw new Error('تعذر العثور على خيار "New group / مجموعة جديدة".');
        }
        await sleep(700);

        // Search and select each number
        for (const phone of numbers) {
          if (this._stopRequested) break;
          this.currentTarget = `+${phone}`;
          const searchInput = await page.$(
            'input[aria-label*="Search name"], input[placeholder*="Search name"], input[type="text"], div[contenteditable="true"]'
          );
          if (!searchInput) throw new Error('تعذر العثور على حقل البحث عن الأرقام.');
          await searchInput.click();
          await page.keyboard.press('Control+A');
          await page.keyboard.press('Backspace');
          await page.keyboard.insertText(phone);
          await sleep(1200);

          const selected = await page.evaluate((targetPhone) => {
            const leftTexts = Array.from(document.querySelectorAll('span, div'))
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.left < 470 && r.top > 125 && r.top < 450 && el.children.length === 0;
              })
              .map((el) => (el.textContent || '').trim().toLowerCase());
            if (leftTexts.some((t) => t === 'no contacts found' || t.includes('لم يتم العثور على'))) {
              return false;
            }
            const cleanDigits = targetPhone.replace(/\D/g, '');
            const tail = cleanDigits.slice(-8);
            const items = Array.from(document.querySelectorAll('div[role="listitem"]')).filter((el) => {
              const r = el.getBoundingClientRect();
              if (!(r.left > 60 && r.left < 470 && r.top > 125 && r.height >= 48 && r.height <= 110 && r.width > 200)) {
                return false;
              }
              const rowDigits = (el.innerText || '').replace(/\D/g, '');
              return !tail || !rowDigits || rowDigits.includes(tail) || true;
            });
            const first = items[0];
            if (first) {
              first.click();
              return true;
            }
            return false;
          }, phone);
          if (selected) {
            this.sentCount += 1;
            this.log('success', `تمت إضافة +${phone} إلى قائمة المجموعة.`);
          } else {
            this.failedCount += 1;
            this.log('warn', `لم يتم العثور على +${phone} في نتائج واتساب.`);
          }
          await sleep(350);
        }

        if (this._stopRequested) {
          this.status = 'idle';
          return;
        }
        if (this.sentCount === 0) {
          throw new Error('لم يتم العثور على أي رقم صالح لإضافته للمجموعة.');
        }

        // Click Next arrow / button at bottom of Add group members drawer
        let nextBtn = await page.$(
          'button[aria-label="Next"], div[role="button"][aria-label="Next"], [data-testid="next-button"], span[data-icon="arrow-forward"]'
        );
        if (!nextBtn) {
          const nextHandle = await page.evaluateHandle(() => {
            return (
              Array.from(document.querySelectorAll('button, div[role="button"]')).find((el) => {
                const r = el.getBoundingClientRect();
                return (
                  r.left > 60 &&
                  r.left < 470 &&
                  r.top > 680 &&
                  r.top < 980 &&
                  r.width > 120 &&
                  r.height >= 32 &&
                  el.getAttribute('aria-disabled') !== 'true'
                );
              }) || null
            );
          });
          nextBtn = nextHandle.asElement();
        }
        if (!nextBtn) throw new Error('تعذر العثور على زر التالي (Next).');
        await nextBtn.click();
        await sleep(800);

        // Enter Group Subject (left drawer textbox)
        const subjectBox = await page.evaluateHandle(() => {
          const specific = document.querySelector('div[contenteditable="true"][aria-label*="Group subject"], div[contenteditable="true"][aria-label*="موضوع المجموعة"]');
          if (specific) return specific;
          const els = Array.from(document.querySelectorAll('div[contenteditable="true"], input[type="text"]'));
          return els.find((el) => {
            const r = el.getBoundingClientRect();
            return r.left > 60 && r.left < 470 && r.top > 100 && r.width > 120;
          }) || null;
        });
        const subjectInput = subjectBox.asElement();
        if (!subjectInput) throw new Error('تعذر العثور على حقل اسم المجموعة.');
        await subjectInput.click();
        await page.keyboard.insertText(groupName);
        await sleep(500);

        // Click Create Group checkmark
        const createBtn = await page.$(
          'div[role="button"][data-testid="create-group-btn"], button[aria-label="Create group"], div[role="button"][aria-label="Create group"], [data-testid="create-group-button"], span[data-icon="checkmark-medium"], span[data-icon="checkmark"]'
        );
        if (!createBtn) throw new Error('تعذر العثور على زر إنشاء المجموعة (✓).');
        await createBtn.click();
        await sleep(1500);

        const curStore = loadWhatsAppStore();
        curStore.history.unshift({
          id: crypto.randomUUID(),
          type: 'group',
          target: groupName,
          status: `created (${this.sentCount} members)`,
          createdAt: new Date().toISOString()
        });
        saveWhatsAppStore(curStore);

        this.status = 'completed';
        this.currentTarget = '';
        this.log('success', `تم إنشاء المجموعة "${groupName}" بنجاح (${this.sentCount} عضو).`);
      } catch (err) {
        this.status = 'error';
        this.lastError = err?.message || 'WhatsApp group error';
        this.currentTarget = '';
        this.log('error', `خطأ إنشاء المجموعة: ${this.lastError}`);
      }
    })();

    this._runningPromise = runner.finally(() => {
      this._runningPromise = null;
    });

    return this.getState();
  }

  async startAddToGroup({ groupLink, numbersText } = {}) {
    if (this._runningPromise) {
      throw new Error('توجد عملية واتساب قيد التشغيل حالياً.');
    }
    const store = loadWhatsAppStore();
    const rawLink = String(groupLink || '').trim();
    let inviteCode = '';
    if (rawLink) {
      const codeMatch =
        rawLink.match(/(?:chat\.whatsapp\.com\/|accept\?code=)([A-Za-z0-9_-]{10,})/) ||
        rawLink.match(/^([A-Za-z0-9_-]{16,})$/);
      if (!codeMatch) {
        throw new Error('أدخل رابط دعوة مجموعة واتساب صحيح (مثال: https://chat.whatsapp.com/...).');
      }
      inviteCode = codeMatch[1];
    }

    const finalNumbersText = typeof numbersText === 'string' ? numbersText : store.settings.numbersText;
    const numbers = parseWhatsAppNumbers(finalNumbersText);
    if (numbers.length === 0) {
      throw new Error('أدخل رقماً واحداً على الأقل لإضافته للمجموعة.');
    }

    const page = await this.ensureBrowser();
    await page.bringToFront();

    this.status = 'running';
    this.sentCount = 0;
    this.failedCount = 0;
    this.totalCount = numbers.length;
    this.currentTarget = rawLink || 'المجموعة المفتوحة';
    this.lastError = '';
    this._stopRequested = false;
    this.log('info', `فتح المجموعة وإضافة ${numbers.length} رقم (على دفعات من 25)...`);

    const openAddMemberDialog = async () => {
      const alreadyOpen = await page.evaluate(() => {
        const dlg = document.querySelector('div[role="dialog"]');
        return Boolean(
          dlg &&
            dlg.querySelector(
              'input[aria-label*="Search name"], input[placeholder*="Search name"], input[type="text"]'
            )
        );
      });
      if (alreadyOpen) return true;

      let openedModal = await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button, div[role="button"]')).find((el) =>
          /^(add members|add member|added members|إضافة أعضاء|إضافة عضو)$/i.test((el.innerText || '').trim())
        );
        if (btn) {
          btn.click();
          return true;
        }
        return false;
      });

      if (!openedModal) {
        const header = await page.$('#main header');
        if (header) {
          await header.click();
          await sleep(900);
          openedModal = await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('button, div[role="button"]')).find((el) =>
              /^(add members|add member|added members|إضافة أعضاء|إضافة عضو)$/i.test((el.innerText || '').trim())
            );
            if (btn) {
              btn.click();
              return true;
            }
            return false;
          });
        }
      }
      if (openedModal) await sleep(900);
      return openedModal;
    };

    const confirmAddMemberDialog = async () => {
      const clickedConfirm = await page.evaluate(() => {
        const dlg = document.querySelector('div[role="dialog"]');
        if (!dlg) return false;
        const btn = Array.from(dlg.querySelectorAll('button, div[role="button"]')).find((el) =>
          /^(add member|add members|إضافة عضو|إضافة أعضاء|confirm|تأكيد)$/i.test((el.innerText || '').trim())
        );
        if (btn) {
          btn.click();
          return true;
        }
        return false;
      });
      if (!clickedConfirm) {
        throw new Error('تعذر العثور على زر تأكيد "Add member".');
      }
      await sleep(1200);

      // Handle secondary confirmation prompt ("Add X members to ...?" -> "Add" / "Cancel")
      for (let w = 0; w < 6; w += 1) {
        const clickedSecondary = await page.evaluate(() => {
          const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
          for (const dlg of dialogs) {
            const btn = Array.from(dlg.querySelectorAll('button, div[role="button"]')).find((el) =>
              /^(add|add member|add members|ok|confirm|إضافة|موافق)$/i.test((el.innerText || '').trim())
            );
            if (btn) {
              btn.click();
              return true;
            }
          }
          return false;
        });
        if (clickedSecondary) {
          this.log('info', 'تم النقر على زر التأكيد النهائي (Add).');
          await sleep(1800);
          break;
        }
        const stillOpen = await page.evaluate(() => Boolean(document.querySelector('div[role="dialog"]')));
        if (!stillOpen) break;
        await sleep(500);
      }
    };

    const runner = (async () => {
      try {
        if (inviteCode) {
          await page.goto(`https://web.whatsapp.com/accept?code=${inviteCode}`, {
            waitUntil: 'domcontentloaded',
            timeout: 30000
          });

          // Wait for group chat header to load (after "Checking invite link")
          let headerReady = false;
          for (let i = 0; i < 20; i += 1) {
            if (this._stopRequested) break;
            headerReady = await page.evaluate(() => Boolean(document.querySelector('#main header')));
            if (headerReady) break;
            await page.evaluate(() => {
              const dlg = document.querySelector('div[role="dialog"]');
              if (!dlg) return;
              const btn = Array.from(dlg.querySelectorAll('button, div[role="button"]')).find((el) =>
                /^(view group|join group|عرض المجموعة|انضمام)$/i.test((el.innerText || '').trim())
              );
              if (btn) btn.click();
            });
            await sleep(800);
          }
          if (!headerReady) {
            throw new Error('تعذر فتح المجموعة من الرابط. تأكد من تسجيل الدخول وأنك عضو/مشرف في المجموعة.');
          }
        }

        const BATCH_SIZE = 25;
        let selectedInBatch = 0;

        for (let i = 0; i < numbers.length; i += 1) {
          if (this._stopRequested) break;
          const phone = numbers[i];
          this.currentTarget = `+${phone}`;

          if (selectedInBatch === 0) {
            const opened = await openAddMemberDialog();
            if (!opened) {
              throw new Error('تعذر العثور على زر "Add members" (تأكد أنك مشرف في المجموعة).');
            }
          }

          const dialogSearch = await page.$(
            'div[role="dialog"] input[aria-label*="Search name"], div[role="dialog"] input[placeholder*="Search name"], div[role="dialog"] input[type="text"]'
          );
          if (!dialogSearch) {
            throw new Error('تعذر العثور على حقل البحث داخل نافذة إضافة الأعضاء.');
          }

          await dialogSearch.click();
          await page.keyboard.press('Control+A');
          await page.keyboard.press('Backspace');
          await page.keyboard.insertText(phone);
          await sleep(900);

          const noContacts = await page.evaluate(() => {
            const dlg = document.querySelector('div[role="dialog"]');
            if (!dlg) return true;
            const txt = (dlg.innerText || '').toLowerCase();
            return txt.includes('no contacts found') || txt.includes('لم يتم العثور على');
          });
          if (noContacts) {
            this.failedCount += 1;
            this.log('warn', `لم يتم العثور على +${phone} في جهات اتصال واتساب.`);
          } else {
            const contactInput = await page.$('div[role="dialog"] input[aria-label^="Select contact"]');
            if (contactInput) {
              await contactInput.click({ force: true });
              this.sentCount += 1;
              selectedInBatch += 1;
              this.log('success', `تم تحديد +${phone} للإضافة.`);
            } else {
              this.failedCount += 1;
              this.log('warn', `تعذر تحديد +${phone} (قد يكون مضافاً مسبقاً أو غير ظاهر).`);
            }
          }

          if (selectedInBatch >= BATCH_SIZE) {
            this.log('info', `تأكيد إضافة دفعة من ${selectedInBatch} عضو...`);
            await confirmAddMemberDialog();
            selectedInBatch = 0;
          } else {
            await sleep(200);
          }
        }

        if (this._stopRequested) {
          this.status = 'idle';
          return;
        }
        if (selectedInBatch > 0) {
          this.log('info', `تأكيد إضافة الدفعة الأخيرة (${selectedInBatch} عضو)...`);
          await confirmAddMemberDialog();
        }
        if (this.sentCount === 0) {
          throw new Error('لم يتم تحديد أي عضو لإضافته.');
        }

        const curStore = loadWhatsAppStore();
        curStore.history.unshift({
          id: crypto.randomUUID(),
          type: 'group',
          target: rawLink || 'current-group',
          status: `added (${this.sentCount} members)`,
          createdAt: new Date().toISOString()
        });
        saveWhatsAppStore(curStore);

        this.status = 'completed';
        this.currentTarget = '';
        this.log('success', `تمت إضافة ${this.sentCount} عضو إلى المجموعة بنجاح.`);
      } catch (err) {
        this.status = 'error';
        this.lastError = err?.message || 'WhatsApp add-to-group error';
        this.currentTarget = '';
        this.log('error', `خطأ إضافة الأعضاء: ${this.lastError}`);
      }
    })();

    this._runningPromise = runner.finally(() => {
      this._runningPromise = null;
    });

    return this.getState();
  }
}

export const whatsappManager = new WhatsAppManager();

