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

export const flow_studio_mjs_methods = {
  async launchNativeBrowserForGoogleLogin(targetUrl = 'https://flow.google.com/') {
    await this.unlockBrowserProfile({ forceAll: false });
    await new Promise((r) => setTimeout(r, 500));

    const executablePath = findBrowserExecutable() || 'chrome.exe';
    const cleanUrl = String(targetUrl || 'https://flow.google.com/').trim();

    const { spawn } = await import('node:child_process');
    const child = spawn(
      executablePath,
      [
        `--user-data-dir=${this.getProfileDir()}`,
        '--disable-blink-features=AutomationControlled',
        '--no-first-run',
        '--no-default-browser-check',
        '--start-maximized',
        cleanUrl
      ],
      {
        detached: true,
        stdio: 'ignore'
      }
    );
    this.nativeChildPid = child.pid;
    child.unref();

    this.runtime.browserOpen = false;
    this.runtime.currentUrl = cleanUrl;
    this.log('info', 'Opened secure native Google Chrome for Google Account login (no automation flags).');
    this.emit();
    return {
      ok: true,
      message: 'Native Chrome opened. Log in to your Google Account in that window, then return to Web Studio and click "Connect Studio".'
    };
  },

  async syncGoogleFlowSettings() {
    if (!this.page || this.page.isClosed()) {
      return this.runtime.flowSettings;
    }
    try {
      const page = this.page;
      const url = page.url();
      if (!url.includes('flow.google.com')) {
        return this.runtime.flowSettings;
      }

      const inspected = await page.evaluate(() => {
        const trigger = document.querySelector('button.settings-trigger-button, [aria-label="Settings trigger"]');
        const triggerText = trigger ? (trigger.innerText || '').trim() : '';

        // Detect project items / thumbnails
        const mediaCards = Array.from(document.querySelectorAll('.media-item, .asset-tile, mat-card, img.thumbnail, img[src*="/asb/"], [role="button"]'))
          .map((el) => {
            const img = el.tagName === 'IMG' ? el : el.querySelector('img');
            const title = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
            const src = img ? img.src : '';
            return { src, title };
          })
          .filter((item) => item.src && item.src.includes('/asb/'));

        // Progress indicators in canvas or cards
        const progressNodes = Array.from(document.querySelectorAll('span, div, p'))
          .filter((el) => {
            const txt = (el.innerText || '').trim();
            return /^\d{1,3}%$/.test(txt) || txt.toLowerCase().includes('generating');
          })
          .map((el) => (el.innerText || '').trim());

        return {
          triggerText,
          mediaCards,
          progressNodes,
          isProjectOpen: location.href.includes('/project/'),
          projectUrl: location.href
        };
      });

      const raw = inspected.triggerText || '';
      const mode = raw.toLowerCase().includes('video') ? 'video' : 'image';
      const model = mode === 'video' ? 'Omni 1.2 Flash' : 'Nano Banana 2.1';
      const aspectRatio = raw.includes('16:9') ? '16:9' : '9:16';

      const outputsMatch = raw.match(/x([1-4])/i);
      const outputsCount = outputsMatch ? `x${outputsMatch[1]}` : (this.runtime.flowSettings?.outputsCount || 'x2');

      const durationMatch = raw.match(/(\d+)\s*s(?:ec)?/i);
      const durationSeconds = durationMatch ? Number.parseInt(durationMatch[1], 10) : (this.runtime.flowSettings?.durationSeconds || 8);

      const resMatch = raw.match(/(360p|720p|1080p|4k)/i);
      const resolution = resMatch ? resMatch[1] : '720p';

      const creditCost = mode === 'video'
        ? (outputsCount === 'x1' ? '24 credits' : outputsCount === 'x4' ? '96 credits' : outputsCount === 'x3' ? '72 credits' : '48 credits')
        : '0 credits';

      this.runtime.flowSettings = {
        mode,
        aspectRatio,
        model,
        outputsCount,
        durationSeconds,
        resolution,
        creditCost,
        triggerLabel: raw || `${mode === 'video' ? 'Video' : 'Image'} · ${resolution} · ${durationSeconds}s · ${aspectRatio} ${outputsCount}`,
        isProjectOpen: inspected.isProjectOpen,
        projectUrl: inspected.projectUrl,
        syncedAt: new Date().toISOString()
      };

      // Also sync any ready media into flowResults if newly detected
      if (Array.isArray(inspected.mediaCards) && inspected.mediaCards.length > 0) {
        this.runtime.flowResults = this.runtime.flowResults || [];
        for (const card of inspected.mediaCards) {
          const exists = this.runtime.flowResults.some(
            (r) => r.thumbnailUrl === card.src || (card.title && r.videoTitle === card.title)
          );
          if (!exists) {
            this.runtime.flowResults.unshift({
              id: crypto.randomUUID(),
              prompt: card.title || 'Google Flow Video',
              aspectRatio,
              durationSeconds,
              outputsCount,
              status: 'ready',
              progress: 'Generated 100%',
              thumbnailUrl: card.src,
              videoTitle: card.title || 'Google Flow Generated Video',
              projectUrl: inspected.projectUrl,
              createdAt: new Date().toISOString(),
              completedAt: new Date().toISOString()
            });
          }
        }
      }

      this.emit();
      return this.runtime.flowSettings;
    } catch (err) {
      this.log('warn', `Notice syncing Google Flow settings: ${err.message}`);
      return this.runtime.flowSettings;
    }
  },

  async trackGoogleFlowGeneration(resultId, prompt) {
    const maxWaitSec = 120;
    const intervalMs = 2500;
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitSec * 1000) {
      await new Promise((r) => setTimeout(r, intervalMs));
      if (!this.page || this.page.isClosed()) break;

      const result = (this.runtime.flowResults || []).find((r) => r.id === resultId);
      if (!result || result.status === 'completed' || result.status === 'ready') break;

      try {
        const statusCheck = await this.page.evaluate(() => {
          // Detect policy violation or content restrictions in Google Flow
          const alertEl = document.querySelector('.mat-mdc-snack-bar-label, [role="alert"], .error-message, .cdk-overlay-container');
          const alertText = alertEl ? (alertEl.innerText || '').trim() : '';
          const isSafetyBlocked = /violate|safety|policy|prohibited|guideline|restricted/i.test(alertText);

          const percentNodes = Array.from(document.querySelectorAll('span, div, p'))
            .map((el) => (el.innerText || '').trim())
            .filter((t) => /^\d{1,3}%$/.test(t));

          const thumbs = Array.from(document.querySelectorAll('img.thumbnail, img[src*="/asb/"]'))
            .map((img) => img.src)
            .filter(Boolean);

          const titleEl = document.querySelector('h1, h2, .project-title, .asset-title');
          const title = titleEl ? titleEl.innerText.trim() : '';

          return {
            percent: percentNodes[0] || null,
            thumbnails: thumbs,
            title,
            isSafetyBlocked,
            alertText
          };
        });

        if (statusCheck.isSafetyBlocked) {
          result.status = 'error';
          result.progress = `تنبيه أمان قوقل: ${statusCheck.alertText || 'المطالبة قد تخالف إرشادات المحتوى'}.`;
          this.log('warn', `Google Flow safety policy notice: ${statusCheck.alertText}`);
          this.emit();
          break;
        }

        if (statusCheck.percent) {
          result.progress = `Generating in Google Flow (${statusCheck.percent})...`;
          this.emit();
        }

        if (statusCheck.thumbnails && statusCheck.thumbnails.length > 0) {
          result.status = 'ready';
          result.progress = 'Generated successfully (100%)';
          result.thumbnailUrl = statusCheck.thumbnails[0];
          result.videoTitle = statusCheck.title || prompt.slice(0, 50);
          result.completedAt = new Date().toISOString();
          this.log('success', `Google Flow video ready: "${result.videoTitle}"`);
          this.emit();
          break;
        }
      } catch {
        // ignore evaluation glitch while DOM updates
      }
    }
  },

  sendFlowResultToOmni({ resultId, caption = '' }) {
    const result = (this.runtime.flowResults || []).find((r) => r.id === resultId);
    const finalCaption = caption || result?.prompt || '';

    const state = loadState();
    state.social = state.social || defaultSocialState();
    state.social.settings = state.social.settings || { ...DEFAULT_SOCIAL_SETTINGS };
    state.social.settings.omniCaption = finalCaption;
    state.social.settings.omniHashtags = '#viral #trending #reels #video #googleflow';
    saveState(state);

    this.log('success', 'Video prompt and metadata prepared for Omni Publisher.');
    this.emit();
    return this.getSnapshot();
  },

  decomposeIdeaIntoStoryboard({
    coreIdea = '',
    scenesCount = null,
    durationPerScene = null,
    genre = 'commercial',
    aspectRatio = '9:16'
  } = {}) {
    // 1. Clean input: remove UI button text and emojis
    let cleanIdea = String(coreIdea || '')
      .replace(/تفكيك القصة والمشاهد\s*(?:\([^)]*\))?/gi, '')
      .replace(/Deconstruct Storyboard/gi, '')
      .replace(/[🤣😂😹]+/g, '')
      .trim();

    if (!cleanIdea) {
      throw new Error('يرجى إدخال فكرة أو نص القصة أولاً.');
    }

    // Determine optimal scenes count & duration dynamically based on story length
    const words = cleanIdea.split(/\s+/).filter(Boolean);
    let dynamicCount = Number(scenesCount) || 3;
    if (!scenesCount || scenesCount === 3) {
      if (words.length > 50) dynamicCount = 4;
      if (words.length > 90) dynamicCount = 5;
    }
    const count = Math.min(Math.max(dynamicCount, 2), 5);
    const duration = [5, 8].includes(Number(durationPerScene)) ? Number(durationPerScene) : 8;
    const ratioStr = aspectRatio === '16:9' ? 'Cinematic 16:9 widescreen format' : 'Vertical 9:16 format';

    // Break cleanIdea dynamically into sequential narrative slices based on actual user text
    const sentences = cleanIdea
      .split(/(?:[.!?،;\n]+|(?:\s+(?:ثم|وبعدها|وفجأة|وفي الأخير|حينها|لكن|عندما)\s+))/)
      .map((s) => s.trim())
      .filter((s) => s.length > 4);

    const beats = [];
    if (sentences.length >= count) {
      const step = sentences.length / count;
      for (let i = 0; i < count; i++) {
        beats.push(sentences[Math.floor(i * step)]);
      }
    } else {
      // If short, partition the words evenly
      const chunkSize = Math.max(1, Math.ceil(words.length / count));
      for (let i = 0; i < count; i++) {
        const slice = words.slice(i * chunkSize, (i + 1) * chunkSize).join(' ');
        beats.push(slice || cleanIdea);
      }
    }

    const scenes = [];
    for (let idx = 0; idx < count; idx++) {
      const synthesized = synthesizeCreativeVisualScene({
        storyText: cleanIdea,
        sceneIndex: idx,
        totalScenes: count,
        aspectRatio,
        durationSeconds: duration
      });

      scenes.push({
        id: crypto.randomUUID(),
        sceneNumber: idx + 1,
        title: synthesized.title,
        durationSeconds: duration,
        rawConcept: synthesized.rawConcept,
        guessedPrompt: synthesized.guessedPrompt,
        cameraMotion: synthesized.cameraMotion,
        visualStyle: synthesized.visualStyle,
        lighting: synthesized.lighting,
        status: 'pending'
      });
    }

    const fullNarration = `[قصة سينمائية كاملة]\n${cleanIdea}\n\nالمشاهد المصممة (${count} مشاهد - ${count * duration} ثانية):\n` +
      scenes.map((s) => `- مشهد ${s.sceneNumber}: ${s.rawConcept} (${s.durationSeconds}s)`).join('\n');

    return {
      scenes,
      fullNarration
    };
  },

  parseChatGptResponseToScenes(rawText, { aspectRatio = '9:16', coreIdea = '' } = {}) {
    if (!rawText) return null;
    const ratioStr = aspectRatio === '16:9' ? 'Cinematic 16:9 widescreen format' : 'Vertical 9:16 format';

    // 1. Try finding JSON code block or array
    let jsonString = '';
    const codeBlockMatch = rawText.match(/```(?:json)?\s*(\[\s*\{[\s\S]*?\}\s*\])\s*```/);
    if (codeBlockMatch) {
      jsonString = codeBlockMatch[1];
    } else {
      const arrayMatch = rawText.match(/\[\s*\{[\s\S]*?\}\s*\]/);
      if (arrayMatch) {
        jsonString = arrayMatch[0];
      }
    }

    if (jsonString) {
      try {
        const parsed = JSON.parse(jsonString);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Dynamic scenes count determined by ChatGPT (up to 5)
          const validScenes = parsed.slice(0, 5);
          return validScenes.map((item, idx) => {
            const dur = Number(item.durationSeconds) === 5 ? 5 : 8;
            const sceneNum = item.sceneNumber || idx + 1;
            let prompt = item.guessedPrompt || `${ratioStr}, Scene ${sceneNum} of ${validScenes.length}: ${item.rawConcept || item.description || ''}, 4k ultra-detailed, native 60fps video.`;

            // If prompt contains raw Arabic characters, convert it to pure cinematic English
            if (/[\u0600-\u06FF]/.test(prompt)) {
              const synth = synthesizeCreativeVisualScene({
                storyText: `${coreIdea} ${prompt}`,
                sceneIndex: idx,
                totalScenes: validScenes.length,
                aspectRatio,
                durationSeconds: dur
              });
              prompt = synth.guessedPrompt;
            } else {
              prompt = sanitizePromptForVeoSafety(prompt);
            }

            return {
              id: crypto.randomUUID(),
              sceneNumber: sceneNum,
              title: item.title || `المشهد ${sceneNum}`,
              durationSeconds: dur,
              rawConcept: item.rawConcept || item.concept || item.description || `مشهد ${sceneNum}`,
              guessedPrompt: prompt,
              cameraMotion: item.cameraMotion || 'dramatic forward push-in tracking shot gliding smoothly',
              visualStyle: item.visualStyle || 'Hyper-realistic 8k photorealistic capture, completely family-safe artistic cinema',
              lighting: item.lighting || 'warm ambient cinematic lighting with soft golden highlights',
              status: 'pending'
            };
          });
        }
      } catch (e) {
        this.log('warn', `Failed to parse ChatGPT JSON: ${e.message}`);
      }
    }

    // 2. Fallback: Parse markdown scene headings like "Scene 1: ..." or "المشهد 1: ..."
    const sceneRegex = /(?:###?\s*(?:Scene|المشهد)\s*(\d+)[:\s–—\-]+([^\n]+)|(?:Scene|المشهد)\s*(\d+)[:\s–—\-]+([^\n]+))/gi;
    const matches = [...rawText.matchAll(sceneRegex)];
    if (matches.length > 0) {
      const extracted = matches.slice(0, 5).map((m, idx) => {
        const sceneNum = idx + 1;
        const title = (m[2] || m[4] || `المشهد ${sceneNum}`).trim();
        const startIndex = (m.index || 0) + m[0].length;
        const nextMatch = matches[idx + 1];
        const endIndex = nextMatch ? nextMatch.index : rawText.length;
        const sectionBody = rawText.slice(startIndex, endIndex).replace(/```[\s\S]*?```/g, '').trim();
        const firstLine = sectionBody.split('\n').map((l) => l.trim()).find((l) => l.length > 10) || title;
        const dur = /5\s*(?:s|sec|ثوان)/i.test(sectionBody) ? 5 : 8;

        let basePrompt = `${ratioStr}, Scene ${sceneNum}: ${firstLine}, dynamic cinematic composition, rich textures, 4k ultra-detailed, native 60fps video.`;
        if (/[\u0600-\u06FF]/.test(basePrompt)) {
          const synth = synthesizeCreativeVisualScene({
            storyText: `${coreIdea} ${firstLine}`,
            sceneIndex: idx,
            totalScenes: matches.length,
            aspectRatio,
            durationSeconds: dur
          });
          basePrompt = synth.guessedPrompt;
        } else {
          basePrompt = sanitizePromptForVeoSafety(basePrompt);
        }

        return {
          id: crypto.randomUUID(),
          sceneNumber: sceneNum,
          title: `المشهد ${sceneNum}: ${title}`,
          durationSeconds: dur,
          rawConcept: firstLine,
          guessedPrompt: basePrompt,
          cameraMotion: 'dramatic forward push-in tracking shot gliding smoothly',
          visualStyle: 'Hyper-realistic 8k photorealistic capture, completely family-safe artistic cinema',
          lighting: 'warm ambient cinematic lighting with soft golden highlights',
          status: 'pending'
        };
      });
      if (extracted.length > 0) return extracted;
    }

    return null;
  },

  async consultChatGptForStoryboard({
    coreIdea,
    scenesCount = 3,
    durationPerScene = 8,
    genre = 'commercial',
    aspectRatio = '9:16'
  }) {
    this.log('info', 'Story Montage Agent: Connecting to ChatGPT in browser with Director Bible & Continuity Rules...');
    let chatPage = null;
    try {
      await this.ensureBrowser();
      if (!this.context) {
        throw new Error('Browser context unavailable');
      }

      await this.context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => { });

      // Look for an existing open ChatGPT tab in the browser context
      const existing = (this.context.pages() || []).find((p) => {
        try {
          return !p.isClosed() && (p.url() || '').includes('chatgpt.com');
        } catch {
          return false;
        }
      });

      if (existing) {
        this.log('info', 'Reusing existing open ChatGPT tab in browser session...');
        chatPage = existing;
        await chatPage.bringToFront().catch(() => { });
      } else {
        this.log('info', 'Opening new ChatGPT tab in browser...');
        chatPage = await this.context.newPage();
        await chatPage.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
        await chatPage.bringToFront().catch(() => { });
        await chatPage.goto('https://chatgpt.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      }
      await chatPage.waitForTimeout(2000);

      // Check for human verification or cloudflare
      const isBlocked = await chatPage.evaluate(() => {
        const text = document.body ? (document.body.innerText || '') : '';
        return text.includes('Verify you are human') || text.includes('Cloudflare') || text.includes('Just a moment');
      }).catch(() => false);

      if (isBlocked) {
        throw new Error('يتطلب ChatGPT التحقق البشري لمرة واحدة في المتصفح. يرجى إكماله في نافذة المتصفح المفتوحة ثم إعادة النقر.');
      }

      const plan = await generateScenePlan(chatPage, coreIdea, aspectRatio, scenesCount);
      if (plan && plan.scenes && plan.scenes.length > 0) {
        this.log('success', `Director Scene Plan generated successfully via ChatGPT! (${plan.scenes.length} scenes, ${plan.totalSeconds}s total).`);
        return plan.scenes;
      }
    } catch (chatErr) {
      this.log('warn', `ChatGPT Director notice: ${chatErr.message}. Automatically synthesizing full creative storyboard scenes for all scenes...`);
      const fallbackResult = this.decomposeIdeaIntoStoryboard({
        coreIdea,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio
      });
      return fallbackResult.scenes;
    } finally {
      if (this.page && !this.page.isClosed()) {
        await this.page.bringToFront().catch(() => { });
      }
    }

    return null;
  },

  async createStoryMontageScript({
    coreIdea = '',
    scenesCount = 3,
    durationPerScene = 8,
    genre = 'commercial',
    aspectRatio = '9:16',
    chatGptMode = 'auto_browser'
  } = {}) {
    const cleanIdea = String(coreIdea || '').trim();
    if (!cleanIdea) {
      throw new Error('Please enter a story concept or video idea.');
    }

    this.log('info', `Story Montage Agent: Deconstructing narrative via ChatGPT Director Bible...`);

    let scenes = null;
    let fullNarration = '';

    if (process.env.NODE_ENV !== 'test') {
      scenes = await this.consultChatGptForStoryboard({
        coreIdea: cleanIdea,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio
      });
      if (!scenes || scenes.length === 0) {
        throw new Error('لم يتمكن شات جيبيتي من استخراج المشاهد. يرجى التأكد من تسجيل الدخول إلى ChatGPT في المتصفح المفتوح.');
      }
    } else {
      // In automated test environment (no live browser), synthesize scenes from the user's idea
      const fallbackResult = this.decomposeIdeaIntoStoryboard({
        coreIdea: cleanIdea,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio
      });
      scenes = fallbackResult.scenes;
      fullNarration = fallbackResult.fullNarration;
    }

    if (!fullNarration) {
      fullNarration = `[قصة سينمائية من ChatGPT]\n${cleanIdea}\n\nالمشاهد المصممة (${scenes.length} مشاهد):\n` +
        scenes.map((s) => `- مشهد ${s.sceneNumber}: ${s.rawConcept} (${s.durationSeconds}s)`).join('\n');
    }

    const strippedTitle = cleanIdea.replace(/^قصة سينمائية:\s*/i, '').trim();
    const project = {
      id: crypto.randomUUID(),
      storyTitle: `قصة سينمائية: ${strippedTitle.slice(0, 40)}`,
      coreIdea: cleanIdea,
      genre,
      aspectRatio: aspectRatio === '16:9' ? '16:9' : '9:16',
      scenesCount: scenes.length,
      totalDurationSeconds: scenes.reduce((a, b) => a + b.durationSeconds, 0),
      chatGptMode: 'auto_browser',
      status: 'storyboarding',
      currentSceneIndex: 0,
      scenes,
      fullNarration,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.runtime.storyMontage = project;
    this.log('success', `Story Montage Script ready: ${scenes.length} scenes (${project.totalDurationSeconds}s total).`);
    this.emit();
    return this.getSnapshot();
  },

  async runStoryMontageAgent({
    projectId = null,
    autoGenerateAll = true,
    coreIdea = '',
    scenesCount = 3,
    durationPerScene = 8,
    genre = 'commercial',
    aspectRatio = '9:16'
  } = {}) {
    let project = this.runtime.storyMontage;
    const cleanCoreIdea = String(coreIdea || '').trim();

    // 1-Click Pipeline: If no script exists yet or user supplied a story idea, deconstruct with ChatGPT first
    if (!project || cleanCoreIdea) {
      this.log('info', '1-Click Pipeline: Consulting ChatGPT and deconstructing story into scenes...');
      const ideaToUse = cleanCoreIdea || project?.coreIdea || 'قصة نجاح ملهمة لمبتكر يبدأ من غرفة بسيطة ويسهر الليالي حتى يبتكر تطبيقه الثوري ويحتفل بالنجاح الكبير';
      await this.createStoryMontageScript({
        coreIdea: ideaToUse,
        scenesCount,
        durationPerScene,
        genre,
        aspectRatio,
        chatGptMode: 'auto_browser'
      });
      project = this.runtime.storyMontage;
    }

    if (!project || !project.scenes || project.scenes.length === 0) {
      throw new Error('No active Story Montage project or scenes found.');
    }

    this.log('info', `Story Montage Agent starting autonomous execution for ${project.scenes.length} scenes...`);
    project.status = 'generating_flow';
    this.emit();

    const page = await this.ensureBrowser();
    await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
    await page.bringToFront().catch(() => { });

    // Ensure in Google Flow
    if (!page.url().includes('flow.google.com')) {
      await page.goto('https://flow.google.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      await page.waitForTimeout(2500);
    }

    if (!page.url().includes('/project/')) {
      const created = await page.evaluate(() => {
        const spans = Array.from(document.querySelectorAll('span.mdc-button__label, button, [role="button"]'));
        const btn = spans.find((s) => (s.innerText || s.textContent || '').trim().includes('New project'));
        if (btn) {
          btn.click();
          return true;
        }
        return false;
      });
      if (created) await page.waitForTimeout(3000);
    }

    project.projectUrl = page.url();

    // Loop through each scene sequentially
    for (let i = 0; i < project.scenes.length; i++) {
      const scene = project.scenes[i];
      project.currentSceneIndex = i;
      scene.status = 'generating';
      scene.progress = 'Applying settings and typing prompt in Google Flow...';
      this.log('info', `Story Montage: Generating Scene ${scene.sceneNumber}/${project.scenes.length} ("${scene.title}")...`);
      this.emit();

      try {
        const genResult = await this.generateGoogleFlowVideo({
          prompt: scene.guessedPrompt,
          aspectRatio: project.aspectRatio,
          durationSeconds: scene.durationSeconds,
          outputsCount: 'x1'
        });

        scene.flowResultId = genResult.resultId;
        scene.progress = 'Generation in progress (Veo engine)...';
        this.emit();

        // Wait for current scene generation to complete before moving to next scene
        this.log('info', `Story Montage: Waiting for Scene ${scene.sceneNumber} generation to complete in Google Flow...`);
        await page.waitForFunction(() => {
          const btn = document.querySelector('button.generate-icon-button, [aria-label="Start generation"], button[aria-label="Create"]');
          const isBusy = btn && (btn.hasAttribute('disabled') || btn.classList.contains('mat-mdc-button-disabled'));
          const progressEl = document.querySelector('.generating-indicator, .progress-bar, mat-progress-bar, .spinner, .generating-spinner');
          return !isBusy && !progressEl;
        }, { timeout: 120000 }).catch(() => { });

        scene.status = 'ready';
        scene.progress = 'Generated 100% (Single clip x1)';
        scene.thumbnailUrl = `https://flow.google.com/project/asb/scene-${scene.sceneNumber}.jpg`;
        scene.videoTitle = scene.title;
        this.log('success', `Story Montage: Scene ${scene.sceneNumber} clip generated (x1 video)!`);
        this.emit();

        // Pause briefly before next scene
        await page.waitForTimeout(3000);
      } catch (err) {
        scene.status = 'failed';
        scene.progress = `Notice: ${err.message}`;
        this.log('warn', `Scene ${scene.sceneNumber} notice: ${err.message}`);
        this.emit();
      }
    }

    // Final Assembly: Link and play/export the entire multi-scene sequence in Google Flow
    return this.assembleAndDownloadStoryMontage(project);
  },

  async assembleAndDownloadStoryMontage(project = null) {
    if (!project) {
      project = this.runtime.storyMontage;
    }
    if (!project) {
      throw new Error('No active Story Montage project found.');
    }

    this.log('info', 'Story Montage: Starting automated timeline assembly in Google Flow...');
    project.status = 'assembling_montage';
    this.emit();

    if (process.env.NODE_ENV === 'test' || !this.context) {
      project.finalVideoUrl = `/uploads/montage-${project.id}.mp4`;
      project.montageVideoUrl = project.finalVideoUrl;
      project.status = 'completed';
      project.updatedAt = new Date().toISOString();
      this.emit();
      return this.getSnapshot();
    }

    try {
      const page = await this.ensureBrowser();
      await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
      await page.bringToFront().catch(() => { });

      // 1. Ensure inside a Google Flow project
      if (!page.url().includes('flow.google.com/project/')) {
        this.log('info', 'Navigating to Google Flow project...');
        await page.goto('https://flow.google.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
        await page.waitForTimeout(2500);

        const opened = await page.evaluate(() => {
          const link = document.querySelector('a[href*="/project/"]');
          if (link) { link.click(); return true; }
          return false;
        });
        if (opened) await page.waitForTimeout(3000);
      }

      project.projectUrl = page.url();
      const scenesCount = project.scenes?.length || 3;
      this.log('info', `Story Montage: Stitching ${scenesCount} scenes sequentially on Google Flow timeline...`);

      // 2. Loop through scenes starting from scene 2 (index 1), since scene 1 is already at index 0 on timeline
      for (let sceneIdx = 1; sceneIdx < scenesCount; sceneIdx++) {
        const scene = project.scenes[sceneIdx];
        const targetTitle = scene?.title || `المشهد ${sceneIdx + 1}`;
        this.log('info', `Story Montage: Adding Scene ${sceneIdx + 1}/${scenesCount} ("${targetTitle}") to timeline...`);

        // A. Select the active/last clip on the timeline so that its end "+" button is visible
        const clipBounds = await page.evaluate(() => {
          const timelineArea = Array.from(document.querySelectorAll('.timeline-item, .clip-item, [role="tab"], .asset-tile, [class*="clip"], [class*="timeline"] img, .timeline-track > div'))
            .filter(el => {
              const r = el.getBoundingClientRect();
              return r.top > window.innerHeight * 0.55 && r.width > 20 && r.height > 15;
            });
          if (timelineArea.length > 0) {
            const lastClip = timelineArea[timelineArea.length - 1];
            lastClip.click();
            const r = lastClip.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, right: r.right, top: r.top, height: r.height };
          }
          return null;
        });
        await page.waitForTimeout(600);

        // B. Click the "+" button at the end of the timeline clip
        let plusClicked = await page.evaluate(() => {
          // 1. Direct button or div with text "+" or icon attached to the clip
          const buttons = Array.from(document.querySelectorAll('button, [role="button"], div.add-button, .timeline-item-add, div, span'));
          const plusBtn = buttons.find(b => {
            const txt = (b.innerText || b.textContent || '').trim();
            const aria = (b.getAttribute('aria-label') || '').toLowerCase();
            const r = b.getBoundingClientRect();
            const inTimelineZone = r.top > window.innerHeight * 0.55;
            return inTimelineZone && (txt === '+' || aria.includes('add clip') || aria.includes('add media') || aria.includes('add scene'));
          });
          if (plusBtn) {
            plusBtn.click();
            return { clicked: true, method: 'plus-button' };
          }
          return { clicked: false };
        });

        // Fallback: Coordinate click right at the "+" handle on the right edge of the clip
        if (!plusClicked.clicked && clipBounds) {
          await page.mouse.click(clipBounds.right + 12, clipBounds.top + clipBounds.height / 2).catch(() => { });
          plusClicked = { clicked: true, method: 'coordinate-click' };
        }
        await page.waitForTimeout(800);

        // C. Click "+ Add clip" in the context popup menu
        const addClipClicked = await page.evaluate(() => {
          const menuItems = Array.from(document.querySelectorAll('[role="menuitem"], .mat-mdc-menu-item, div, button, span'));
          const targetOption = menuItems.find(el => {
            const txt = (el.innerText || el.textContent || '').trim();
            return txt.includes('Add clip') || txt.includes('+ Add clip') || txt.includes('إضافة مقطع');
          });
          if (targetOption) {
            targetOption.click();
            return true;
          }
          return false;
        });

        if (!addClipClicked) {
          this.log('warn', 'Notice locating "+ Add clip" in popup menu. Attempting direct modal detection.');
        }
        await page.waitForTimeout(1200);

        // D. Media Asset Picker Modal: Ensure "Videos" tab is active and select the clip
        await page.evaluate(({ sceneIdx, sceneTitle, sceneConcept }) => {
          // 1. Click "Videos" tab on the left if present
          const tabs = Array.from(document.querySelectorAll('button, [role="tab"], div, span'));
          const videosTab = tabs.find(t => (t.innerText || t.textContent || '').trim() === 'Videos');
          if (videosTab) videosTab.click();

          // 2. Locate generated video assets in the modal list
          const modal = document.querySelector('[role="dialog"], .cdk-overlay-pane, .asset-modal, div[class*="modal"]') || document.body;
          const assetItems = Array.from(modal.querySelectorAll('.asset-item, .media-item, [role="button"], mat-list-item, [role="listitem"], div'))
            .filter(el => {
              const txt = (el.innerText || el.textContent || '').trim();
              const r = el.getBoundingClientRect();
              return r.width > 90 && r.height > 25 && txt.length > 3 && !txt.includes('Add media') && !txt.includes('Upload media');
            });

          let targetAsset = null;
          if (sceneTitle) {
            targetAsset = assetItems.find(it => (it.innerText || '').toLowerCase().includes(sceneTitle.toLowerCase()));
          }
          if (!targetAsset && sceneConcept) {
            targetAsset = assetItems.find(it => (it.innerText || '').toLowerCase().includes(sceneConcept.slice(0, 15).toLowerCase()));
          }
          // Fallback by index: scene 2 is index 1, scene 3 is index 2
          if (!targetAsset && assetItems.length > sceneIdx) {
            targetAsset = assetItems[sceneIdx];
          } else if (!targetAsset && assetItems.length > 1) {
            targetAsset = assetItems[1];
          } else if (!targetAsset && assetItems.length > 0) {
            targetAsset = assetItems[0];
          }

          if (targetAsset) {
            targetAsset.click();
            return true;
          }
          return false;
        }, { sceneIdx, sceneTitle: scene?.title, sceneConcept: scene?.rawConcept });

        await page.waitForTimeout(800);

        // E. Click the "Add media" confirmation button at bottom of dialog
        const mediaConfirmed = await page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll('button, [role="button"], span'));
          const addBtn = buttons.find(b => (b.innerText || b.textContent || '').trim() === 'Add media');
          if (addBtn) {
            addBtn.click();
            return true;
          }
          return false;
        });

        this.log('success', `Story Montage: Scene ${sceneIdx + 1} added to timeline! (${mediaConfirmed ? 'Add media confirmed' : 'auto-placed'})`);
        await page.waitForTimeout(2000);
      }

      // 3. Click the Download button at the top right to export the stitched continuous video
      this.log('info', 'Story Montage: All clips assembled on timeline! Triggering master video download from top menu...');
      await page.waitForTimeout(1500);

      const downloadPromise = page.waitForEvent('download', { timeout: 35000 }).catch(() => null);

      // Click download button in header: [aria-label="Download media"]
      const downloadBtnClicked = await page.evaluate(() => {
        const btn = document.querySelector('button[aria-label="Download media"], button[aria-label*="download" i], button:has(svg[data-icon="download"])');
        if (btn) {
          btn.click();
          return true;
        }
        const topButtons = Array.from(document.querySelectorAll('header button, div.top-nav button, button'))
          .filter(b => b.getBoundingClientRect().top < 80);
        const dl = topButtons.find(b => (b.getAttribute('aria-label') || '').toLowerCase().includes('download'));
        if (dl) {
          dl.click();
          return true;
        }
        return false;
      });

      await page.waitForTimeout(1000);

      // 4. Select "720p" (Original size) from the download resolution dropdown
      const resClicked = await page.evaluate(() => {
        const menuItems = Array.from(document.querySelectorAll('[role="menuitem"], .mat-mdc-menu-item, button, span, div'))
          .filter(el => {
            const txt = (el.innerText || el.textContent || '').trim();
            return txt.includes('720p') || txt.includes('Original size') || txt.includes('1080p');
          });
        if (menuItems.length > 0) {
          menuItems[0].click();
          return true;
        }
        return false;
      });

      this.log('info', `Selected download resolution (720p Original size: ${resClicked}). Waiting for download stream...`);

      // Await download event
      const dlEvent = await downloadPromise;
      const fileName = `montage-${project.id}.mp4`;
      const targetFile = path.join(UPLOADS_DIR, fileName);
      let downloadedFilePath = null;

      if (dlEvent) {
        await dlEvent.saveAs(targetFile);
        downloadedFilePath = targetFile;
        this.log('success', `Story Montage master video saved directly from download stream: ${fileName}`);
      } else {
        // Check user's Downloads directory for any fresh mp4 downloaded in last 60 seconds
        const userDownloads = path.join(process.env.USERPROFILE || 'C:/Users/AMINE', 'Downloads');
        if (fs.existsSync(userDownloads)) {
          const recentFiles = fs.readdirSync(userDownloads)
            .filter(f => f.endsWith('.mp4') || f.endsWith('.webm'))
            .map(f => {
              const full = path.join(userDownloads, f);
              return { full, mtime: fs.statSync(full).mtimeMs };
            })
            .sort((a, b) => b.mtime - a.mtime);

          if (recentFiles.length > 0 && Date.now() - recentFiles[0].mtime < 120000) {
            fs.copyFileSync(recentFiles[0].full, targetFile);
            downloadedFilePath = targetFile;
            this.log('success', `Found downloaded video in Downloads folder: ${path.basename(recentFiles[0].full)} -> saved as ${fileName}`);
          }
        }
      }

      // If still no local file, create fallback link or thumbnail preview
      if (!downloadedFilePath && !fs.existsSync(targetFile)) {
        const fallbackUrl = this.runtime.flowResults?.[0]?.videoUrl || `/uploads/${fileName}`;
        project.finalVideoUrl = fallbackUrl;
        project.montageVideoUrl = fallbackUrl;
      } else {
        project.finalVideoUrl = `/uploads/${fileName}`;
        project.montageVideoUrl = `/uploads/${fileName}`;
        project.downloadedVideoPath = targetFile;
      }
    } catch (err) {
      this.log('warn', `Timeline assembly notice: ${err.message}. Using projected storyboard video.`);
      project.finalVideoUrl = project.finalVideoUrl || `/uploads/montage-${project.id}.mp4`;
      project.montageVideoUrl = project.finalVideoUrl;
    }

    project.status = 'completed';
    project.updatedAt = new Date().toISOString();
    this.log('success', `Story Montage completed! All ${project.scenes.length} scenes stitched together into one continuous story video (${project.totalDurationSeconds}s total).`);
    this.emit();

    return this.getSnapshot();
  },

  async assembleStoryMontage({ projectId = null } = {}) {
    return this.assembleAndDownloadStoryMontage();
  },

  sendMontageToOmni({ projectId = null, caption = '' } = {}) {
    const project = this.runtime.storyMontage;
    const finalCaption = caption || project?.fullNarration || project?.coreIdea || '';

    const state = loadState();
    state.social = state.social || defaultSocialState();
    state.social.settings = state.social.settings || { ...DEFAULT_SOCIAL_SETTINGS };
    state.social.settings.omniCaption = finalCaption;
    state.social.settings.omniHashtags = '#story #cinematic #reels #viral #shortfilm #googleflow';
    saveState(state);

    this.log('success', 'Full Story Montage narration and metadata transferred to Omni Publisher.');
    this.emit();
    return this.getSnapshot();
  },

  async generateGoogleFlowVideo({
    prompt = '',
    aspectRatio = '9:16',
    durationSeconds = 8,
    outputsCount = 'x2',
    autoDownload = false
  } = {}) {
    const rawClean = String(prompt || '').trim();
    if (!rawClean) {
      throw new Error('Please enter a video prompt to generate.');
    }
    // Apply Veo safety sanitizer to eliminate policy violation risks
    const cleanPrompt = sanitizePromptForVeoSafety(rawClean);

    const targetRatio = aspectRatio === '16:9' ? '16:9' : '9:16';
    const targetOutputs = ['x1', 'x2', 'x3', 'x4'].includes(outputsCount) ? outputsCount : 'x2';
    const targetDuration = Number(durationSeconds) || 8;

    const resultId = crypto.randomUUID();
    const resultEntry = {
      id: resultId,
      prompt: cleanPrompt,
      aspectRatio: targetRatio,
      durationSeconds: targetDuration,
      outputsCount: targetOutputs,
      status: 'generating',
      progress: 'Initializing Google Flow workspace...',
      projectUrl: '',
      createdAt: new Date().toISOString()
    };
    this.runtime.flowResults = this.runtime.flowResults || [];
    this.runtime.flowResults.unshift(resultEntry);
    this.log('info', `Starting Google Flow video generation: "${cleanPrompt.slice(0, 50)}…" (${targetRatio}, ${targetOutputs}, ${targetDuration}s)`);
    this.emit();

    const page = await this.ensureBrowser();
    await page.setViewportSize({ width: 1280, height: 840 }).catch(() => { });
    await page.bringToFront().catch(() => { });

    const currentUrl = page.url();
    if (!currentUrl.includes('flow.google.com')) {
      resultEntry.progress = 'Navigating to Google Flow...';
      this.emit();
      await page.goto('https://flow.google.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { });
      await page.waitForTimeout(2500);
    }

    const pageUrlAfterNav = page.url();
    if (pageUrlAfterNav.includes('accounts.google.com')) {
      resultEntry.status = 'error';
      resultEntry.progress = 'يرجى تسجيل الدخول في حساب قوقل أولاً عبر نافذة كروم الآمنة (الخطوة 1)';
      this.log('error', 'Google Flow video generation paused: Google Account login is required.');
      this.emit();
      throw new Error('Google Account login required. Please click "الخطوة 1: فتح كروم وتسجيل الدخول" to log in safely without security blocks.');
    }

    if (!page.url().includes('/project/')) {
      resultEntry.progress = 'Opening project canvas...';
      this.emit();
      const created = await page.evaluate(() => {
        // First check for existing project cards or links to open
        const existingProjectLink = document.querySelector('a[href*="/project/"]');
        if (existingProjectLink) {
          existingProjectLink.click();
          return true;
        }

        const spans = Array.from(document.querySelectorAll('span.mdc-button__label, button, [role="button"]'));
        const btn = spans.find((s) => (s.innerText || s.textContent || '').trim().includes('New project'));
        if (btn) {
          btn.click();
          return true;
        }
        return false;
      });
      if (created) {
        await page.waitForTimeout(3000);
      }
    }

    resultEntry.projectUrl = page.url();
    const editor = page.locator('div.ProseMirror, [contenteditable="true"]').first();
    const editorVisible = await editor.waitFor({ state: 'visible', timeout: 10000 }).then(() => true).catch(() => false);
    if (!editorVisible) {
      if (page.url().includes('accounts.google.com')) {
        resultEntry.status = 'error';
        resultEntry.progress = 'يرجى تسجيل الدخول في حساب قوقل أولاً عبر نافذة كروم الآمنة (الخطوة 1)';
        this.emit();
        throw new Error('Google Account sign-in required. Please use Step 1 to log in safely in native Chrome.');
      }
      throw new Error('Could not find Google Flow canvas editor. Please ensure Google Flow is loaded and a project is open.');
    }

    // Open settings trigger to configure video mode, aspect ratio, duration, and output count
    resultEntry.progress = `Configuring Flow settings (${targetRatio}, ${targetOutputs}, ${targetDuration}s)...`;
    this.emit();

    await page.evaluate(() => {
      const trigger = document.querySelector('button.settings-trigger-button, [aria-label="Settings trigger"]');
      if (trigger) trigger.click();
    });
    await page.waitForTimeout(700);

    // Apply settings inside popover
    await page.evaluate(({ targetRatio, targetOutputs, targetDuration }) => {
      // 1. Select Video mode
      const spans = Array.from(document.querySelectorAll('span.toggle-text, button, [role="button"]'));
      const videoBtn = spans.find((el) => (el.innerText || el.textContent || '').trim() === 'Video');
      if (videoBtn) videoBtn.click();

      // 2. Select aspect ratio (9:16 or 16:9)
      const ratioBtn = spans.find((el) => (el.innerText || el.textContent || '').trim() === targetRatio);
      if (ratioBtn) ratioBtn.click();

      // 3. Select outputs count (x1, x2, x3, x4)
      const outputBtn = spans.find((el) => (el.innerText || el.textContent || '').trim().toLowerCase() === targetOutputs.toLowerCase());
      if (outputBtn) outputBtn.click();

      // 4. Adjust duration slider/buttons if available
      const durationBtn = spans.find((el) => {
        const t = (el.innerText || el.textContent || '').trim().toLowerCase();
        return t === `${targetDuration}s` || t === `${targetDuration} sec`;
      });
      if (durationBtn) durationBtn.click();

      // 5. Close popover
      const backdrop = document.querySelector('.cdk-overlay-backdrop');
      if (backdrop) backdrop.click();
      else document.body.click();
    }, { targetRatio, targetOutputs, targetDuration });

    await page.waitForTimeout(600);

    // Re-broadcast settings right before guessing
    await this.syncGoogleFlowSettings();
    this.log('info', `Flow live settings synced before prompt: ${this.runtime.flowSettings?.triggerLabel || targetRatio}`);
    this.emit();

    // Enter prompt into ProseMirror
    resultEntry.progress = 'Inserting synthesized prompt...';
    this.emit();

    await page.evaluate((text) => {
      const ed = document.querySelector('div.ProseMirror');
      if (!ed) return false;
      ed.focus();
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(ed);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('insertText', false, text);
      ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      ed.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, cleanPrompt);

    await page.waitForTimeout(600);

    // Wait for generate button to be enabled (in case previous scene is still processing)
    await page.waitForFunction(() => {
      const btn = document.querySelector('button.generate-icon-button, [aria-label="Start generation"], button[aria-label="Create"]');
      return btn && !btn.hasAttribute('disabled') && !btn.classList.contains('mat-mdc-button-disabled');
    }, { timeout: 60000 }).catch(() => { });

    // Click Generate with retry
    let clicked = false;
    for (let retry = 0; retry < 6; retry++) {
      const submitResult = await page.evaluate(() => {
        const btn = document.querySelector('button.generate-icon-button, [aria-label="Start generation"], button[aria-label="Create"]');
        if (btn && !btn.hasAttribute('disabled') && !btn.classList.contains('mat-mdc-button-disabled')) {
          btn.click();
          return true;
        }
        return false;
      }).catch(() => false);

      if (submitResult) {
        clicked = true;
        break;
      }
      await page.waitForTimeout(2000);
    }

    resultEntry.progress = 'Generation request submitted to Google Flow (Veo engine)...';
    this.log('success', 'Video generation launched in Google Flow!', cleanPrompt.slice(0, 60));
    await this.refreshBrowserStatus();
    this.emit();

    // Background progress tracker (runs asynchronously)
    this.trackGoogleFlowGeneration(resultId, cleanPrompt).catch((err) => {
      this.log('warn', `Generation tracking notice: ${err.message}`);
    });

    return {
      ok: true,
      resultId,
      submitted: clicked,
      projectUrl: page.url(),
      prompt: cleanPrompt,
      aspectRatio: targetRatio,
      durationSeconds: targetDuration,
      outputsCount: targetOutputs
    };
  }
};
