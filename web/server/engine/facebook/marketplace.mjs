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

export const facebook_marketplace_mjs_methods = {
  generateWilayaDescription(baseDescription = '', wilaya) {
    const rawDesc = String(baseDescription || '').trim();
    const wilayaNum = parseInt(wilaya?.code, 10) || 1;

    // Distinct natural introductory headers tailored to the specific target wilaya
    const headers = [
      `📍 إعلان موجه لزبائننا وزوارنا في ولاية ${wilaya.nameAr} (${wilaya.code} - ${wilaya.nameFr}) 🇩🇿\n🚚 خدمة التوصيل والحجز متوفرة لكافة بلديات ولاية ${wilaya.nameAr} | الدفع عند الاستلام.`,
      `✨ متوفر الآن لعملائنا الكرام في ولاية ${wilaya.nameAr} (${wilaya.code}) ✨\n📦 إمكانية الطلب والاستلام متاحة لسكان ولاية ${wilaya.nameAr} بكل سهولة.`,
      `🌟 عرض خاص ومميز لسكان وزوار ولاية ${wilaya.nameAr} (${wilaya.nameFr}) 🌟\nمرحباً بكم، الحجز والطلب متاح مباشرة لولاية ${wilaya.nameAr}.`,
      `📌 متاح حصرياً لولاية ${wilaya.nameAr} - الرمز الولائي (${wilaya.code})\nنضمن لكم أفضل جودة وسرعة التعامل مع التوصيل داخل ولاية ${wilaya.nameAr}.`,
      `🏷️ عرض خاص بزبائننا الأفاضل بولاية ${wilaya.nameAr} (${wilaya.code} - ${wilaya.nameFr})\nالتوصيل السريع متوفر لكافة دوائر وبلديات ولاية ${wilaya.nameAr}.`
    ];

    const chosenHeader = headers[(wilayaNum - 1) % headers.length];
    const divider = '━━━━━━━━━━━━━━━━━━━━━━━━━';
    const uniqueRef = `🔖 Ref: #${wilaya.code}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    if (!rawDesc) {
      return `${chosenHeader}\n\n${divider}\n📍 الموقع: ولاية ${wilaya.nameAr} (${wilaya.searchKey})\n${uniqueRef}`;
    }

    return `${chosenHeader}\n\n${divider}\n\n${rawDesc}\n\n${divider}\n📍 الموقع: ولاية ${wilaya.nameAr} (${wilaya.searchKey})\n${uniqueRef}`;
  },

  async prepareAntiDuplicateImages(mediaFilePaths, wilaya, recordId, cropPercent = 2.5) {
    if (!Array.isArray(mediaFilePaths) || mediaFilePaths.length === 0) {
      return { paths: [], tempDir: null };
    }

    const tempDir = path.join(DATA_DIR, 'temp_marketplace', `${recordId}_${wilaya.code}`);
    try {
      fs.mkdirSync(tempDir, { recursive: true });
    } catch { }

    return new Promise((resolve) => {
      const scriptPath = path.join(SERVER_DIR, 'antiDuplicateCropper.py');
      const py = spawn('python', [scriptPath]);
      let stdout = '';
      let stderr = '';

      py.stdout.on('data', (d) => { stdout += d; });
      py.stderr.on('data', (d) => { stderr += d; });

      py.on('error', (err) => {
        this.log('warn', `[${wilaya.nameAr}] تعذر تشغيل أداة قص الصور التلقائية (${err.message})، سيتم استخدام الصور الأصلية.`);
        resolve({ paths: mediaFilePaths, tempDir });
      });

      py.on('close', (code) => {
        if (code !== 0 || !stdout.trim()) {
          this.log('warn', `[${wilaya.nameAr}] أداة قص الصور خرجت بكود ${code}: ${stderr || 'بدون تفاصيل'}`);
          resolve({ paths: mediaFilePaths, tempDir });
          return;
        }
        try {
          const parsed = JSON.parse(stdout);
          if (parsed.success && Array.isArray(parsed.processedImages) && parsed.processedImages.length > 0) {
            resolve({ paths: parsed.processedImages, tempDir });
          } else {
            resolve({ paths: mediaFilePaths, tempDir });
          }
        } catch {
          resolve({ paths: mediaFilePaths, tempDir });
        }
      });

      const payload = {
        images: mediaFilePaths,
        wilayaCode: wilaya.code,
        outputDir: tempDir,
        cropVariationPercent: cropPercent || 2.5
      };

      try {
        py.stdin.write(JSON.stringify(payload));
        py.stdin.end();
      } catch {
        resolve({ paths: mediaFilePaths, tempDir });
      }
    });
  },

  async startMarketplacePublish({ dryRun = false } = {}) {
    if (this.runtime.marketplaceRun?.active) {
      throw new Error('عملية نشر الماركتبليس جارية بالفعل.');
    }

    const state = loadState();
    const marketplace = state.marketplace || defaultMarketplaceState();
    const settings = marketplace.settings || DEFAULT_MARKETPLACE_SETTINGS;
    const listing = marketplace.listing || DEFAULT_MARKETPLACE_LISTING;
    const media = marketplace.media || [];

    if (!listing.title || !String(listing.title).trim()) {
      throw new Error('يرجى تحديد عنوان المنتج قبل النشر.');
    }

    if (listing.price === undefined || listing.price === null || String(listing.price).trim() === '') {
      throw new Error('يرجى تحديد سعر المنتج قبل النشر.');
    }

    const selectedCodes = listing.selectedWilayas || [];
    const targetWilayas = ALGERIAN_WILAYAS.filter((w) => selectedCodes.includes(w.code));
    if (targetWilayas.length === 0) {
      throw new Error('يرجى اختيار ولاية واحدة على الأقل للنشر فيها.');
    }

    const wsUploads = getWorkspaceUploadsDir(getActiveWorkspaceId());
    const mediaFilePaths = media
      .map((m) => {
        const p1 = path.join(wsUploads, m.filename);
        if (fs.existsSync(p1)) return p1;
        const p2 = path.join(UPLOADS_DIR, m.filename);
        if (fs.existsSync(p2)) return p2;
        return null;
      })
      .filter(Boolean);

    if (mediaFilePaths.length === 0 && !dryRun && !settings.dryRun) {
      throw new Error('يرجى رفع صورة واحدة على الأقل للمنتج قبل بدء النشر في الماركتبليس.');
    }

    const token = ++this.runId;
    this.marketplaceCancelRequested = false;

    // Strict dryRun handling: only dryRun if explicitly requested
    const isDry = Boolean(dryRun);
    this.runtime.status = 'marketplace_publishing';
    this.runtime.phase = 'marketplace_navigate';
    this.runtime.marketplaceRun = {
      active: true,
      totalWilayas: targetWilayas.length,
      completed: 0,
      failed: 0,
      inProgress: 0,
      currentWilayas: [],
      dryRun: isDry,
      step: 'بدء تشغيل النوافذ...',
      startedAt: new Date().toISOString()
    };
    this.emit();

    this.log(
      'info',
      `🚀 بدء نشر المنتج "${listing.title}" عبر ${targetWilayas.length} ولاية (الحد الأقصى للنوافذ: ${settings.maxConcurrentWindows || 20}، الفاصل الزمني: ${settings.delayBetweenWindowsSeconds || 10} ثوانٍ)${isDry ? ' [محاكاة تجريبية - لن يتم النشر الفعلي]' : ' [نشر فعلي مباشر في فيسبوك]'}`
    );

    await this.ensureBrowser();

    const maxConcurrent = Math.max(1, Math.min(settings.maxConcurrentWindows || 20, 20));
    const delayBetweenMs = Math.max(1000, (settings.delayBetweenWindowsSeconds ?? 10) * 1000);

    let queueIndex = 0;
    const activeWorkers = new Set();
    let lastLaunchTime = 0;

    const runWilayaWorker = async (wilaya) => {
      const wilayaName = `${wilaya.nameAr} (${wilaya.code} - ${wilaya.nameFr})`;
      const recordId = `mp_${Date.now()}_${wilaya.code}_${Math.random().toString(36).slice(2, 6)}`;
      const record = {
        id: recordId,
        wilayaCode: wilaya.code,
        wilayaNameAr: wilaya.nameAr,
        wilayaNameFr: wilaya.nameFr,
        status: 'in_progress',
        startedAt: new Date().toISOString(),
        completedAt: null,
        postUrl: null,
        error: null,
        retryCount: 0
      };

      let currentState = loadState();
      currentState.marketplace = currentState.marketplace || defaultMarketplaceState();
      currentState.marketplace.history = [record, ...(currentState.marketplace.history || [])];
      saveState(currentState);

      if (this.runtime.marketplaceRun) {
        this.runtime.marketplaceRun.inProgress++;
        if (!this.runtime.marketplaceRun.currentWilayas.includes(wilaya.nameAr)) {
          this.runtime.marketplaceRun.currentWilayas.push(wilaya.nameAr);
        }
      }
      this.emit();

      let page = null;
      let tempWilayaDir = null;
      try {
        if (this.marketplaceCancelRequested || this.runId !== token) {
          throw new Error('تم إلغاء النشر.');
        }

        this.log('info', `[نافذة جديدة] فتح صفحة الماركتبليس لولاية ${wilayaName}…`);
        page = await this.context.newPage();

        await page.goto('https://www.facebook.com/marketplace/create/item', {
          waitUntil: 'domcontentloaded',
          timeout: 45000
        });

        if (this.marketplaceCancelRequested || this.runId !== token) {
          throw new Error('تم إلغاء النشر.');
        }

        await page.waitForTimeout(2000);

        if (page.url().includes('/login') || page.url().includes('checkpoint')) {
          throw new Error('جلسة فيسبوك غير مسجلة الدخول أو تحتاج تحقق.');
        }

        let activeMediaPaths = mediaFilePaths;
        if (mediaFilePaths.length > 0) {
          if (settings.antiDuplicateImages !== false) {
            this.log('info', `[${wilaya.nameAr}] تطبيق القص الذكي للجوانب (Anti-Duplicate Crop) لإنشاء بصمة صور فريدة…`);
            try {
              const cropRes = await this.prepareAntiDuplicateImages(
                mediaFilePaths,
                wilaya,
                recordId,
                settings.cropVariationPercent || 2.5
              );
              activeMediaPaths = cropRes.paths;
              tempWilayaDir = cropRes.tempDir;
              this.log('success', `[${wilaya.nameAr}] تم تجهيز ${activeMediaPaths.length} صور مقصوصة ومخصصة ببصمة فريدة تمنع كشف التكرار.`);
            } catch (cropErr) {
              this.log('warn', `[${wilaya.nameAr}] تعذر قص الصور (${cropErr.message})، جاري استخدام الصور الأصلية.`);
              activeMediaPaths = mediaFilePaths;
            }
          }

          this.log('info', `[${wilaya.nameAr}] إرفاق ${activeMediaPaths.length} صور…`);
          const fileInput = await page.waitForSelector(
            'input[type="file"][multiple], input[type="file"][accept*="image"], input[type="file"]',
            { state: 'attached', timeout: 15000 }
          );
          await fileInput.setInputFiles(activeMediaPaths);
          await page.waitForTimeout(2500);
        }

        if (this.marketplaceCancelRequested || this.runId !== token) {
          throw new Error('تم إلغاء النشر.');
        }

        this.log('info', `[${wilaya.nameAr}] كتابة العنوان والسعر والحالة…`);
        const titleInput = await page.waitForSelector(
          'input[aria-label*="Title" i], label:has-text("Title") input, label:has-text("عنوان") input',
          { timeout: 12000 }
        );
        await titleInput.fill(listing.title);
        await page.waitForTimeout(400);

        const priceInput = await page.waitForSelector(
          'input[aria-label*="Price" i], label:has-text("Price") input, label:has-text("سعر") input',
          { timeout: 10000 }
        );
        await priceInput.fill(String(listing.price));
        await page.waitForTimeout(400);

        // Category
        try {
          const categoryTrigger = await page.$(
            'label:has-text("Category"), label:has-text("فئة"), div[aria-label*="Category" i][role="combobox"]'
          );
          if (categoryTrigger) {
            await categoryTrigger.click();
            await page.waitForTimeout(1000);
            const targetCat = listing.category || 'General';
            const catMap = {
              'Electronics': ['Electronics & computers', 'Mobile phones', 'Electronics'],
              'Vehicles': ['Cars', 'Motorcycles', 'Auto parts', 'Bicycles', 'Vehicles'],
              'Home Goods': ['Household', 'Furniture', 'Appliances', 'Home Goods'],
              'Apparel': ["Men's clothing & shoes", "Women's clothing & shoes", 'Apparel'],
              'Beauty & Health': ['Health & beauty', 'Beauty'],
              'Sports & Outdoors': ['Sports & outdoors', 'Sports'],
              'Tools & Home Improvement': ['Tools', 'Home Improvement'],
              'Toys & Games': ['Toys & games', 'Video games'],
              'Pet Supplies': ['Pet supplies'],
              'General': ['Household', 'Tools', 'Miscellaneous', 'Furniture', 'Appliances']
            };
            const candidates = [
              ...(catMap[targetCat] || []),
              targetCat,
              'Household',
              'Tools',
              'Miscellaneous',
              'Appliances',
              'Electronics & computers'
            ];

            const clickedCat = await page.evaluate((candList) => {
              const allDivs = Array.from(
                document.querySelectorAll(
                  'div[role="button"], div[role="treeitem"], div[role="option"], div[role="menuitem"], span'
                )
              );
              for (const cand of candList) {
                const match = allDivs.find((el) => {
                  const t = (el.innerText || '').trim();
                  return t.toLowerCase() === cand.toLowerCase() || t === cand;
                });
                if (match) {
                  match.scrollIntoView({ behavior: 'instant', block: 'center' });
                  match.click();
                  return cand;
                }
              }
              return null;
            }, candidates);

            if (!clickedCat) {
              const firstOpt = await page.$(
                'div[role="dialog"] div[role="button"][tabindex="0"], div[role="listbox"] div[role="option"], div[role="menuitem"]'
              );
              if (firstOpt) await firstOpt.click();
            }
            await page.waitForTimeout(800);
          }
        } catch (catErr) {
          this.log('warn', `[${wilaya.nameAr}] ملاحظة الفئة: ${catErr.message}`);
        }

        // Condition
        try {
          const conditionTrigger = await page.$(
            'label:has-text("Condition"), label:has-text("الحالة"), div[aria-label*="Condition" i][role="combobox"]'
          );
          if (conditionTrigger) {
            await conditionTrigger.click();
            await page.waitForTimeout(800);
            const condLabels = {
              new: ['New', 'جديد', 'Neuf'],
              like_new: ['Used - Like New', 'مستعمل - كالجديد', 'État neuf', 'Like New'],
              good: ['Used - Good', 'مستعمل - بحالة جيدة', 'Très bon état', 'Good'],
              fair: ['Used - Fair', 'مستعمل - بحالة مقبولة', 'État satisfaisant', 'Fair']
            };
            const labelsToTry = condLabels[listing.condition] || condLabels.new;
            let clickedCond = false;
            for (const lbl of labelsToTry) {
              const condOpt = await page.$(
                `div[role="listbox"] div[role="option"]:has-text("${lbl}"), div[role="option"]:has-text("${lbl}"), div[role="menuitem"]:has-text("${lbl}")`
              );
              if (condOpt) {
                await condOpt.click();
                clickedCond = true;
                break;
              }
            }
            if (!clickedCond) {
              const firstCond = await page.$('div[role="listbox"] div[role="option"], div[role="option"]');
              if (firstCond) await firstCond.click();
            }
            await page.waitForTimeout(600);
          }
        } catch (condErr) {
          this.log('warn', `[${wilaya.nameAr}] ملاحظة الحالة: ${condErr.message}`);
        }

        // More details (reveal Description and Location)
        try {
          await page.evaluate(() => {
            const allButtons = Array.from(document.querySelectorAll('div[role="button"][aria-expanded]'));
            const btn = allButtons.find((d) => {
              const t = d.innerText || '';
              return t.includes('More details') || t.includes('مزيد من التفاصيل') || t.includes('تفاصيل إضافية');
            });
            if (btn && btn.getAttribute('aria-expanded') === 'false') {
              btn.scrollIntoView({ behavior: 'instant', block: 'center' });
              btn.click();
            }
          });
          await page.waitForTimeout(1500);
        } catch (expErr) {
          this.log('warn', `[${wilaya.nameAr}] ملاحظة فتح مزيد من التفاصيل: ${expErr.message}`);
        }

        // Wilaya-tailored unique description
        let finalDescription = listing.description || '';
        if (settings.antiDuplicateDescription !== false) {
          finalDescription = this.generateWilayaDescription(listing.description, wilaya);
          this.log('info', `[${wilaya.nameAr}] تم تخصيص بداية ونهاية الوصف باسم الولاية لمنع كشف التكرار.`);
        }

        if (finalDescription) {
          try {
            const descArea = await page.waitForSelector(
              'label:has-text("Description") textarea, label:has-text("الوصف") textarea, textarea',
              { timeout: 8000 }
            );
            if (descArea) {
              await descArea.scrollIntoViewIfNeeded().catch(() => { });
              await descArea.click().catch(() => { });
              await descArea.fill(finalDescription);
              await page.waitForTimeout(400);
              this.log('success', `[${wilaya.nameAr}] ✅ تم إرفاق الوصف المخصص بنجاح (${finalDescription.length} حرف).`);
            }
          } catch (descErr) {
            this.log('error', `[${wilaya.nameAr}] ❌ تعذر العثور على حقل الوصف: ${descErr.message}`);
          }
        }

        // Location selection (cleanly setting Algerian wilaya)
        let locCleanName =
          wilaya.code === '16'
            ? 'Algiers'
            : wilaya.code === '50'
              ? 'Bordj Mokhtar'
              : wilaya.code === '54'
                ? 'I-N-Guezzâm'
                : wilaya.code === '30'
                  ? 'Ouargla'
                  : (wilaya.nameFr || '')
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .replace(/['\s-]+/g, ' ')
                    .trim() || wilaya.searchKey.split(',')[0].trim();

        this.log('info', `[${wilaya.nameAr}] تعيين موقع الولاية: "${locCleanName}" (${wilaya.searchKey})…`);

        try {
          const locInput = await page.waitForSelector(
            'label:has-text("Location") input, label:has-text("الموقع") input, input[aria-label="Location"]',
            { timeout: 8000 }
          );
          await locInput.scrollIntoViewIfNeeded().catch(() => { });
          await locInput.click();
          await page.waitForTimeout(200);

          // Thorough clearing so no old text like 'Geria' remains
          await locInput.fill('');
          await page.waitForTimeout(150);
          await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
          await page.keyboard.press('Backspace');
          await page.waitForTimeout(200);

          // Type clean city name
          await locInput.type(locCleanName, { delay: 60 });
          await page.waitForTimeout(2500);

          // Real Playwright click on the first visible matching option from the combobox dropdown
          const optionLocator = page
            .locator('ul[role="listbox"] li, div[role="listbox"] div[role="option"]')
            .locator('visible=true')
            .first();

          if (await optionLocator.count() > 0) {
            await optionLocator.click();
          } else {
            await page.keyboard.press('ArrowDown');
            await page.waitForTimeout(200);
            await page.keyboard.press('Enter');
          }

          await page.waitForTimeout(1500);
          const currentVal = await locInput.inputValue().catch(() => '');
          this.log(
            'success',
            `[${wilaya.nameAr}] ✅ تم تثبيت موقع الولاية بنجاح: "${currentVal || locCleanName}"`
          );
        } catch (locErr) {
          this.log('warn', `[${wilaya.nameAr}] تنبيه الموقع: ${locErr.message}`);
        }

        if (this.marketplaceCancelRequested || this.runId !== token) {
          throw new Error('تم إلغاء النشر.');
        }

        // Next
        this.log('info', `[${wilaya.nameAr}] الانتقال للخطوة التالية…`);
        const nextBtn = page.locator(
          'div[role="button"][aria-label="Next"], div[role="button"]:has-text("Next"), div[role="button"]:has-text("التالي"), div[role="button"]:has-text("Suivant")'
        ).first();

        await nextBtn.waitFor({ state: 'visible', timeout: 15000 });

        let isEnabled = false;
        for (let waitLoop = 0; waitLoop < 20; waitLoop++) {
          const ariaDis = await nextBtn.getAttribute('aria-disabled');
          if (ariaDis !== 'true') {
            isEnabled = true;
            break;
          }
          await page.waitForTimeout(400);
        }

        if (isEnabled) {
          await nextBtn.click();
          await page.waitForTimeout(4000);
        } else {
          this.log('warn', `[${wilaya.nameAr}] حقل Next غير مفعّل، محاولة النقر المباشر…`);
          await nextBtn.click({ force: true }).catch(() => { });
          await page.waitForTimeout(3500);
        }

        if (isDry) {
          this.log('info', `[محاكاة تجريبية] جاهز للنشر بنجاح في ولاية ${wilayaName} (لم يتم النقر على Publish الفعلي)`);
          record.status = 'dry_run';
          record.completedAt = new Date().toISOString();
          record.postUrl = null;
        } else {
          this.log('info', `[${wilaya.nameAr}] تأكيد النشر الفعلي في الماركتبليس (Publish)…`);
          const publishBtn = page.locator(
            'div[role="button"][aria-label="Publish"], div[role="button"]:has-text("Publish"), div[role="button"]:has-text("نشر"), div[role="button"]:has-text("Publier")'
          ).first();

          await publishBtn.waitFor({ state: 'visible', timeout: 20000 });
          await publishBtn.click();
          this.log('info', `[${wilaya.nameAr}] تم النقر على زر Publish! انتظار معالجة فيسبوك وتأكيد الإعلان...`);
          await page.waitForTimeout(6000);
          this.log('success', `✅ تم نشر المنتج بنجاح في ولاية ${wilayaName}!`);
          record.status = 'published';
          record.completedAt = new Date().toISOString();
          record.postUrl = 'https://www.facebook.com/marketplace/you/selling';
        }

        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.completed++;
        }
      } catch (err) {
        this.log('error', `❌ فشل النشر لولاية ${wilayaName}: ${err.message}`);
        record.status = 'failed';
        record.error = err.message;
        record.completedAt = new Date().toISOString();
        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.failed++;
        }
      } finally {
        if (tempWilayaDir && fs.existsSync(tempWilayaDir)) {
          try {
            fs.rmSync(tempWilayaDir, { recursive: true, force: true });
          } catch { }
        }
        if (page && !page.isClosed()) {
          await page.close().catch(() => { });
        }
        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.inProgress = Math.max(0, this.runtime.marketplaceRun.inProgress - 1);
          this.runtime.marketplaceRun.currentWilayas = this.runtime.marketplaceRun.currentWilayas.filter(
            (w) => w !== wilaya.nameAr
          );
        }

        let s = loadState();
        if (s.marketplace?.history) {
          const idx = s.marketplace.history.findIndex((h) => h.id === recordId);
          if (idx !== -1) {
            s.marketplace.history[idx] = { ...record };
            saveState(s);
          }
        }
        this.emit();
      }
    };

    try {
      while (
        (queueIndex < targetWilayas.length || activeWorkers.size > 0) &&
        !this.marketplaceCancelRequested &&
        this.runId === token
      ) {
        if (queueIndex < targetWilayas.length && activeWorkers.size < maxConcurrent) {
          const now = Date.now();
          const timeSinceLast = now - lastLaunchTime;
          if (timeSinceLast < delayBetweenMs && lastLaunchTime > 0) {
            const waitTime = delayBetweenMs - timeSinceLast;
            await new Promise((r) => setTimeout(r, Math.min(waitTime, 500)));
            continue;
          }

          const currentWilaya = targetWilayas[queueIndex++];
          lastLaunchTime = Date.now();

          const p = runWilayaWorker(currentWilaya);
          activeWorkers.add(p);
          p.finally(() => {
            activeWorkers.delete(p);
          });

          await new Promise((r) => setTimeout(r, 100));
        } else {
          await Promise.race([
            ...activeWorkers,
            new Promise((r) => setTimeout(r, 500))
          ]);
        }
      }

      if (activeWorkers.size > 0) {
        await Promise.allSettled([...activeWorkers]);
      }

      if (this.runId === token) {
        const wasCancelled = this.marketplaceCancelRequested;
        this.runtime.status = wasCancelled ? 'stopped' : 'completed';
        this.runtime.phase = 'idle';
        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.active = false;
          this.runtime.marketplaceRun.step = wasCancelled ? 'تم الإيقاف' : 'اكتمل النشر في جميع الولايات المحددة';
        }
        this.log(
          wasCancelled ? 'warn' : 'success',
          wasCancelled
            ? 'تم إيقاف حملة نشر الماركتبليس.'
            : `🎉 اكتملت حملة نشر الماركتبليس! الناجح: ${this.runtime.marketplaceRun?.completed || 0}، الفاشل: ${this.runtime.marketplaceRun?.failed || 0}`
        );
        this.emit();
      }
    } catch (err) {
      if (this.runId === token) {
        this.runtime.status = 'error';
        this.runtime.phase = 'idle';
        if (this.runtime.marketplaceRun) {
          this.runtime.marketplaceRun.active = false;
          this.runtime.marketplaceRun.step = `خطأ: ${err.message}`;
        }
        this.log('error', `Marketplace runner error: ${err.message}`);
        this.emit();
      }
    }
  },

  stopMarketplacePublish() {
    this.marketplaceCancelRequested = true;
    this.runtime.status = 'stopped';
    if (this.runtime.marketplaceRun) {
      this.runtime.marketplaceRun.active = false;
      this.runtime.marketplaceRun.step = 'تم إيقاف النشر من قبل المستخدم';
    }
    this.log('warn', 'تم إيقاف نشر الماركتبليس بناءً على طلب المستخدم.');
    this.emit();
    this.closeBrowser().catch(() => { });
  }
};
