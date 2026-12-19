// ============================================================
// director.mjs - ChatGPT (director) -> validated scenes -> Google Flow (Veo)
// ============================================================

import { sanitizePromptForVeoSafety } from './engine.mjs';

// ---------- الإعدادات ----------
export const VALID_DURATIONS = [4, 6, 8]; // المدد المدعومة في Flow
export const MIN_SCENES = 2;
export const MAX_SCENES = 6;
export const MAX_RETRIES = 2;
export const RESPONSE_TIMEOUT_MS = 180000;

// تعليمات ثابتة تُضاف في بداية كل برومبت يُرسل إلى Flow
export const FLOW_INSTRUCTION =
  'Fictional cinematic scene for a creative family-safe story:';

// ---------- 1) بناء برومبت المخرج ----------
export function buildDirectorPrompt(coreIdea, aspectRatio = '9:16', scenesCount = 3) {
  const ratioText = aspectRatio === '16:9' ? '16:9 widescreen' : '9:16 vertical';
  const allowedDurations = VALID_DURATIONS.join(', ');
  const targetScenes = Number(scenesCount) > 0 ? Number(scenesCount) : 3;

  return `You are a film director, cinematographer and gaffer writing prompts for Google Veo (Flow).

THE STORY (written by the client, may be in Arabic). This is the fixed script:
"${coreIdea}"

CRITICAL REQUIREMENT - COMPLETE MULTI-SCENE STORYBOARD:
- You MUST divide the client's story into EXACTLY ${targetScenes} sequential cinematic scenes (Scene 1 through Scene ${targetScenes}) in the "scenes" array!
- Every single scene must cover its respective part of the story progression:
  * Scene 1: Introduction, atmosphere, and visual hook.
  * Scene 2: Rising action, movement, and story progression.
  * Scene 3: Climax, emotional turning point, punchline, or resolution.
- You MUST provide a full, unique, and bespoke "guessedPrompt" for EVERY scene (Scene 1, Scene 2, Scene 3... all ${targetScenes} scenes).
- NEVER output only 1 scene! The "scenes" array MUST contain all ${targetScenes} scenes!
- The story's events, characters, order and ending belong to the client. Follow them faithfully without adding unrelated plot events or changing the ending.
- durationSeconds MUST be exactly one of: ${allowedDurations} (8 for main beats, 4 or 6 for quick transitions).

STEP 1 - Build the "continuity bible" (English). Decide ONCE, never change:
- characters: fixed one-sentence description per recurring character (age, build, face, hair, exact outfit with colors).
- world: location, time of day, weather, color palette, key props.
- camera: ONE camera package for the whole film (e.g. "ARRI Alexa 35, 35mm anamorphic lens, shallow depth of field, subtle film grain, 24fps cinematic motion").
- lighting: ONE lighting setup that stays constant in direction and color temperature.
- colorGrade: ONE grade (e.g. "warm teal-orange, lifted blacks, natural skin tones").

STEP 2 - Write each scene in the "scenes" array:
- Every scene N MUST have its own bespoke "guessedPrompt" containing the unique camera movement and distinct story action for that scene!
- Scene N starts where scene N-1 ended.
- Aspect ratio: ${ratioText}.
- Each guessedPrompt under 130 words. No buzzwords (4k, 8k, 60fps).
- Family-friendly, non-violent content.

OUTPUT: ONLY valid JSON, no markdown:
{
  "continuity": {
    "characters": "...",
    "world": "...",
    "camera": "...",
    "lighting": "...",
    "colorGrade": "..."
  },
  "scenes": [
    {
      "sceneNumber": 1,
      "title": "المشهد 1: عنوان المشهد بالعربية",
      "durationSeconds": 8,
      "storyBeat": "الجزء الأول من القصة (البداية)",
      "rawConcept": "شرح الفكرة الإخراجية للمشهد 1 بالعربية",
      "shotSize": "wide shot",
      "cameraAngle": "eye-level",
      "cameraMovement": "slow push-in",
      "continuityNote": "Initial scene establishing characters and environment",
      "guessedPrompt": "[camera]. [lighting]. [colorGrade]. [characters]. [world]. [Scene 1 specific action and camera movement]"
    },
    {
      "sceneNumber": 2,
      "title": "المشهد 2: عنوان المشهد بالعربية",
      "durationSeconds": 8,
      "storyBeat": "الجزء الثاني من القصة (التطور والحركة)",
      "rawConcept": "شرح الفكرة الإخراجية للمشهد 2 بالعربية",
      "shotSize": "medium shot",
      "cameraAngle": "low-angle",
      "cameraMovement": "dynamic tracking shot",
      "continuityNote": "Continues from scene 1 at same location with same outfits",
      "guessedPrompt": "[camera]. [lighting]. [colorGrade]. [characters]. [world]. [Scene 2 specific action and camera movement]"
    },
    {
      "sceneNumber": 3,
      "title": "المشهد 3: عنوان المشهد بالعربية",
      "durationSeconds": 8,
      "storyBeat": "الجزء الثالث من القصة (الذروة أو الخاتمة)",
      "rawConcept": "شرح الفكرة الإخراجية للمشهد 3 بالعربية",
      "shotSize": "close-up",
      "cameraAngle": "eye-level",
      "cameraMovement": "smooth orbit",
      "continuityNote": "Continues from scene 2 to deliver the memorable punchline or conclusion",
      "guessedPrompt": "[camera]. [lighting]. [colorGrade]. [characters]. [world]. [Scene 3 specific action and camera movement]"
    }
  ]
}`;
}

// ---------- 2) الإرسال إلى ChatGPT وقراءة الرد ----------
export async function sendToChatGPT(chatPage, prompt) {
  // Dismiss any popups, modal overlays, or "Stay logged out" banners gently
  await chatPage.keyboard.press('Escape').catch(() => {});
  await chatPage.waitForTimeout(300);

  await chatPage.evaluate(() => {
    // Dismiss open dialogs/modals
    const dialogs = document.querySelectorAll('dialog[open], [role="dialog"]');
    dialogs.forEach((d) => {
      const btns = Array.from(d.querySelectorAll('button, a'));
      const close = btns.find((b) => {
        const aria = (b.getAttribute('aria-label') || '').toLowerCase();
        const txt = (b.innerText || '').trim();
        return aria === 'close' || aria === 'dismiss' || txt === '×' || txt === 'Close';
      });
      if (close) close.click();
    });

    const buttons = Array.from(document.querySelectorAll('button, a'));
    const stayLoggedOut = buttons.find((b) => {
      const t = (b.innerText || '').toLowerCase();
      return t.includes('stay logged out') || t.includes('البقاء خارج الحساب');
    });
    if (stayLoggedOut) stayLoggedOut.click();

    const acceptCookie = buttons.find((b) => {
      const t = (b.innerText || '').toLowerCase();
      return t.includes('accept all') || t.includes('قبول الكل') || b.id === 'onetrust-accept-btn-handler';
    });
    if (acceptCookie) acceptCookie.click();
  }).catch(() => {});

  const inputSelector =
    '#mobile-composer-prompt, #prompt-textarea, textarea[aria-label*="Chat"], textarea, div[contenteditable="true"]';
  const input = chatPage.locator(inputSelector).first();
  await input.waitFor({ state: 'visible', timeout: 15000 });

  await input.click({ delay: 60 });
  await chatPage.waitForTimeout(400);

  // Use genuine clipboard paste or synthetic typing
  let pasted = false;
  try {
    await chatPage.evaluate(async (text) => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      }
    }, prompt);

    const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
    await chatPage.keyboard.press(`${modifier}+V`);
    await chatPage.waitForTimeout(500);

    pasted = await chatPage.evaluate(() => {
      const el = document.querySelector('#mobile-composer-prompt, #prompt-textarea, textarea, div[contenteditable="true"]');
      if (!el) return false;
      const val = ('value' in el ? el.value : el.innerText) || '';
      return val.trim().length > 10;
    });
  } catch {}

  // Fallback if clipboard paste didn't populate: use keyboard.insertText
  if (!pasted) {
    await chatPage.keyboard.insertText(prompt).catch(async () => {
      await input.fill(prompt).catch(() => {});
    });
  }

  // Critical for OpenAI Sentinel: wait at least 2.5 seconds after inserting text
  // so the client-side Proof-of-Work (PoW) and Turnstile token calculation completes
  // before clicking the send button, avoiding the "unusual activity" flag.
  await chatPage.waitForTimeout(2500);

  // Send button selector
  const sendBtn = chatPage.locator(
    'button[aria-label="Send message"], button[aria-label="Send prompt"], button[data-testid="send-button"], button[aria-label="Send"]'
  ).first();

  await chatPage.waitForFunction(() => {
    const btn = document.querySelector(
      'button[aria-label="Send message"], button[aria-label="Send prompt"], button[data-testid="send-button"], button[aria-label="Send"]'
    );
    return btn && !btn.hasAttribute('disabled') && !btn.disabled;
  }, { timeout: 6000 }).catch(() => {});

  const isEnabled = await sendBtn.isEnabled().catch(() => false);
  if (isEnabled) {
    await sendBtn.hover().catch(() => {});
    await chatPage.waitForTimeout(200);
    await sendBtn.click({ delay: 60 }).catch(async () => {
      await chatPage.keyboard.press('Enter');
    });
  } else {
    await chatPage.keyboard.press('Enter');
  }
}

export async function waitForReplyAndRead(chatPage, initialTurnCount = 0) {
  const assistantSel =
    '[data-message-role="assistant"], [data-message-author-role="assistant"], article, [data-testid*="conversation-turn-"]';
  const stopSel =
    'button[data-testid="stop-button"], button[aria-label="Stop streaming"], button[aria-label="Stop generating"]';

  // Check for anti-bot or blocked messages early
  const checkBlocked = async () => {
    return chatPage.evaluate(() => {
      const text = document.body ? (document.body.innerText || '') : '';
      return (
        text.includes('unusual activity') ||
        text.includes('browser extensions that modify the page') ||
        text.includes('Something went wrong') ||
        text.includes('نشاط غير معتاد')
      );
    }).catch(() => false);
  };

  // Wait for the new assistant turn to register or begin streaming
  const startWait = Date.now();
  while (Date.now() - startWait < 45000) {
    if (await checkBlocked()) {
      throw new Error('ChatGPT anti-bot detection triggered (unusual activity)');
    }
    const currentCount = await chatPage.locator(assistantSel).count().catch(() => 0);
    const streaming = await chatPage.locator(stopSel).count().catch(() => 0);
    if (currentCount > initialTurnCount || streaming > 0) {
      break;
    }
    await chatPage.waitForTimeout(600);
  }

  // Wait for assistant turn to be attached
  await chatPage.locator(assistantSel).last().waitFor({ state: 'attached', timeout: 35000 });

  // Wait until writing is complete (stop button disappears and message-complete is set)
  const start = Date.now();
  await chatPage.waitForTimeout(1500);
  while (Date.now() - start < RESPONSE_TIMEOUT_MS) {
    if (await checkBlocked()) {
      throw new Error('ChatGPT anti-bot detection triggered (unusual activity)');
    }
    const streaming = await chatPage.locator(stopSel).count().catch(() => 0);
    const complete = await chatPage
      .locator('[data-message-role="assistant"][data-message-complete], [data-message-complete]')
      .count()
      .catch(() => 0);
    if (!streaming && complete > 0) break;
    if (!streaming && Date.now() - start > 10000) break;
    await chatPage.waitForTimeout(1000);
  }
  await chatPage.waitForTimeout(1500);

  // Locate the last assistant response
  const lastTurn = chatPage.locator(assistantSel).last();

  // If ChatGPT placed the JSON inside a markdown code block, extract that directly
  const codeBlock = lastTurn.locator('code').first();
  if (await codeBlock.isVisible().catch(() => false)) {
    const codeText = await codeBlock.innerText().catch(() => '');
    if (codeText && codeText.includes('{')) {
      return codeText;
    }
  }

  return await lastTurn.innerText();
}

// ---------- 3) استخراج JSON والتحقق ----------
export function extractJson(text) {
  if (!text) throw new Error('No text provided for JSON extraction');
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first === -1 || last === -1 || last <= first) {
    throw new Error('No JSON object found in reply');
  }
  const jsonSubstring = cleaned.slice(first, last + 1);
  try {
    return JSON.parse(jsonSubstring);
  } catch (err) {
    // Repair common LLM JSON nuances like trailing commas or smart quotes
    const repaired = jsonSubstring
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u201C\u201D]/g, '"');
    return JSON.parse(repaired);
  }
}

export function snapDuration(n) {
  const num = Number(n);
  if (VALID_DURATIONS.includes(num)) return num;
  return VALID_DURATIONS.reduce((a, b) =>
    Math.abs(b - num) < Math.abs(a - num) ? b : a
  );
}

export function validate(parsed) {
  const c = parsed && parsed.continuity;
  const scenes = parsed && parsed.scenes;
  if (!c) throw new Error('Missing continuity');
  for (const k of ['characters', 'world', 'camera', 'lighting', 'colorGrade']) {
    if (!c[k] || typeof c[k] !== 'string') throw new Error(`Missing continuity.${k}`);
  }
  if (!Array.isArray(scenes)) throw new Error('Missing scenes array');
  if (scenes.length < MIN_SCENES || scenes.length > MAX_SCENES) {
    throw new Error(`Scene count ${scenes.length} outside ${MIN_SCENES}-${MAX_SCENES}`);
  }
  scenes.forEach((s, i) => {
    if (!s.guessedPrompt) throw new Error(`Scene ${i + 1} has no guessedPrompt`);
  });
}

// ---------- 4) دمج الكتلة الثابتة برمجياً ----------
export function buildFinalScenes(parsed, aspectRatio = '9:16') {
  const c = parsed.continuity;
  const header =
    `${c.camera}. ${c.lighting}. ${c.colorGrade}. ${c.characters}. ${c.world}.`;

  return parsed.scenes.map((s, i) => {
    // أزل أي تكرار للكتلة الثابتة إن نسخها النموذج داخل البرومبت
    let action = s.guessedPrompt;
    [c.camera, c.lighting, c.colorGrade, c.characters, c.world].forEach((part) => {
      if (part) {
        action = action.split(part).join('');
      }
    });
    action = action.replace(/^[\s.,]+/, '').trim();

    const combinedPrompt = `${header} ${action}`.trim();
    const safePrompt = sanitizePromptForVeoSafety(combinedPrompt);

    return {
      id: s.id || crypto.randomUUID(),
      sceneNumber: i + 1,
      title: s.title || `المشهد ${i + 1}`,
      durationSeconds: snapDuration(s.durationSeconds),
      storyBeat: s.storyBeat || `جزء ${i + 1}`,
      rawConcept: s.rawConcept || s.storyBeat || s.title || `مشهد ${i + 1}`,
      shotSize: s.shotSize || 'medium shot',
      cameraAngle: s.cameraAngle || 'eye-level',
      cameraMovement: s.cameraMovement || 'smooth forward push-in tracking shot',
      cameraMotion: s.cameraMovement || 'smooth forward push-in tracking shot',
      visualStyle: `${c.camera}, ${c.colorGrade}`,
      lighting: c.lighting,
      continuityNote: s.continuityNote || '',
      guessedPrompt: safePrompt,
      flowPrompt: safePrompt,
      status: 'pending'
    };
  });
}

// ---------- 5) الدالة الرئيسية ----------
export async function generateScenePlan(chatPage, coreIdea, aspectRatio = '9:16', scenesCount = 3) {
  const prompt = buildDirectorPrompt(coreIdea, aspectRatio, scenesCount);
  let lastError;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const assistantSel =
        '[data-message-role="assistant"], [data-message-author-role="assistant"], article, [data-testid*="conversation-turn-"]';
      const initialTurnCount = await chatPage.locator(assistantSel).count().catch(() => 0);

      await sendToChatGPT(chatPage, prompt);
      const reply = await waitForReplyAndRead(chatPage, initialTurnCount);
      const parsed = extractJson(reply);
      validate(parsed);

      const scenes = buildFinalScenes(parsed, aspectRatio);
      const totalSeconds = scenes.reduce((sum, s) => sum + s.durationSeconds, 0);

      return { continuity: parsed.continuity, scenes, totalSeconds };
    } catch (err) {
      lastError = err;
      console.warn(`[director] attempt ${attempt + 1} failed: ${err.message}`);
      // ابدأ محادثة جديدة قبل إعادة المحاولة حتى لا يتأثر الرد بالمحاولة الفاشلة
      if (attempt < MAX_RETRIES && chatPage && !chatPage.isClosed()) {
        await chatPage.goto('https://chatgpt.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
        await chatPage.waitForTimeout(2000);
      }
    }
  }
  throw new Error(`Director failed after ${MAX_RETRIES + 1} attempts: ${lastError.message}`);
}

