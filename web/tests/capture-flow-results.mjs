import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../server/index.mjs';
import { engine } from '../server/engine.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('../node_modules/playwright-core');

const ARTIFACT_DIR = 'C:/Users/AMINE/.gemini/antigravity/brain/5b003454-e639-4a81-bb16-e300179b9166';
const CHROME_PATH = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].find((p) => fs.existsSync(p));

async function main() {
  if (!CHROME_PATH) {
    console.error('No chrome executable found');
    process.exit(1);
  }

  // Pre-seed mock flowSettings & storyMontage project
  engine.runtime.flowSettings = {
    mode: 'video',
    aspectRatio: '9:16',
    model: 'Omni 1.2 Flash',
    outputsCount: 'x2',
    durationSeconds: 8,
    resolution: '720p',
    creditCost: '48 credits',
    triggerLabel: 'Video · 720p · 8s · 9:16 x2',
    isProjectOpen: true,
    projectUrl: 'https://flow.google.com/project/e401c192-260f-4807-98c7-308335cd241c',
    syncedAt: new Date().toISOString()
  };

  engine.runtime.storyMontage = {
    id: 'proj-montage-joke-1',
    storyTitle: 'قصة سينمائية كوميدية: زيارة العمة والكلبة المزعومة',
    coreIdea: 'قالك واحد الطفل راح مع يمّاه عند عمتو كي وصلو قالتلها عمتي وين راهم الكلبة تاعك. قالتلو يا وليدي واش من كلبة أنا ما عندي حتى كلبة. قالتلها علاه ماما قاتلي إيا نروحو عند الكلبة تاع عمتك',
    genre: 'commercial',
    aspectRatio: '9:16',
    scenesCount: 3,
    totalDurationSeconds: 24,
    chatGptMode: 'auto_browser',
    status: 'storyboarding',
    currentSceneIndex: 0,
    scenes: [
      {
        id: 'scene-1',
        sceneNumber: 1,
        title: 'المشهد 1: وصول الطفل وأمه إلى منزل العمة (The Arrival & Knock)',
        durationSeconds: 8,
        rawConcept: 'طفل صغير بريء يمشي ممسكاً بيد والدته في شارع سكني مشمس ويصلان إلى باب منزل العمة ويطرقان الباب بحماس وعفوية',
        guessedPrompt: 'This is a fictional, artistic cinematic storytelling scene depicting a creative narrative for a family-safe short film. Completely compliant with content safety guidelines, wholesome G-rated visual aesthetic: Vertical 9:16 format, Scene 1 of 3: A cute 6-year-old child walking happily holding his mother\'s hand on a bright sunlit residential street, approaching the wooden door of an aunt\'s cozy welcoming house, knocking playfully, joyful family atmosphere, warm morning illumination, Hyper-realistic 8k photorealistic capture, ultra-detailed physical textures, dramatic forward push-in tracking shot gliding smoothly, warm morning sunlight with soft golden highlights, 4k ultra-detailed, native 60fps video.',
        cameraMotion: 'dramatic forward push-in tracking shot gliding smoothly',
        visualStyle: 'Hyper-realistic 8k photorealistic capture, ultra-detailed physical textures',
        lighting: 'warm morning sunlight with soft golden highlights',
        status: 'ready',
        thumbnailUrl: 'https://flow.google.com/asb/arrival-knock.jpg',
        videoTitle: 'Arrival and Knock'
      },
      {
        id: 'scene-2',
        sceneNumber: 2,
        title: 'المشهد 2: فتح الباب وسؤال الطفل المفاجئ المحرج (The Awkward Innocent Question)',
        durationSeconds: 8,
        rawConcept: 'العمة تفتح الباب مرحبة بابتسامة دافئة، والطفل يسألها ببراءة وفضول عن الكلبة بينما العمة تبدو متفاجئة ومحتارة',
        guessedPrompt: 'This is a fictional, artistic cinematic storytelling scene depicting a creative narrative for a family-safe short film. Completely compliant with content safety guidelines, wholesome G-rated visual aesthetic: Vertical 9:16 format, Scene 2 of 3: A friendly middle-aged aunt opens the front door welcoming the family with a warm smile, the innocent little boy looks up and curiously asks an unexpected question, the aunt looking genuinely baffled and confused, expressive facial reactions, cozy home entryway background, Cinematic 35mm anamorphic film aesthetic, atmospheric depth, rich film grain, smooth 360-degree orbiting camera pan rotating around the focal subject, warm interior ambient daylight with soft contrast, 4k ultra-detailed, native 60fps video.',
        cameraMotion: 'smooth 360-degree orbiting camera pan rotating around the focal subject',
        visualStyle: 'Cinematic 35mm anamorphic film aesthetic, atmospheric depth, rich film grain',
        lighting: 'warm interior ambient daylight with soft contrast',
        status: 'ready',
        thumbnailUrl: 'https://flow.google.com/asb/awkward-question.jpg',
        videoTitle: 'Awkward Innocent Question'
      },
      {
        id: 'scene-3',
        sceneNumber: 3,
        title: 'المشهد 3: صدمة الأم المحرجة والضحك الصاخب (The Hilarious Punchline Reaction)',
        durationSeconds: 8,
        rawConcept: 'الأم مصدومة ومحرجة جداً تضع يدها على وجهها خجلاً، بينما العمة والطفل ينفجران بالضحك في موقف عائلي ساخر مبهج',
        guessedPrompt: 'This is a fictional, artistic cinematic storytelling scene depicting a creative narrative for a family-safe short film. Completely compliant with content safety guidelines, wholesome G-rated visual aesthetic: Vertical 9:16 format, Scene 3 of 3: The mother suddenly looking intensely embarrassed and covering her mouth in comedic shock, while the aunt and little boy burst into hearty laughter together in the sunlit living room, hilarious family comedy moment, expressive candid emotions, golden hour backlight, High-end cinematic comedy aesthetic, pristine macro close-up, vivid emotions, slow-motion 60fps macro focus pull with fluid physical realism, golden hour window illumination, glowing warm atmosphere, 4k ultra-detailed, native 60fps video.',
        cameraMotion: 'slow-motion 60fps macro focus pull with fluid physical realism',
        visualStyle: 'High-end cinematic comedy aesthetic, pristine macro close-up, vivid emotions',
        lighting: 'golden hour window illumination, glowing warm atmosphere',
        status: 'ready',
        thumbnailUrl: 'https://flow.google.com/asb/punchline-reaction.jpg',
        videoTitle: 'Punchline Reaction'
      }
    ],
    fullNarration: 'قصة سينمائية كوميدية كاملة: طفل يزور عمته مع والدته ويسألها ببراءة عفوية أين كلبتها، لتنكشف الحقيقة المضحكة وسط صدمة الأم وخجلها وموجة ضحك عائلية صاخبة.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  // Start internal web server
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/#flow`;
  console.log(`Internal test server running at ${baseUrl}`);

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true
  });

  try {
    // 1. Desktop 1440
    const ctx1440 = await browser.newContext({
      viewport: { width: 1440, height: 1100 }
    });
    const page1440 = await ctx1440.newPage();
    await page1440.goto(baseUrl, { waitUntil: 'networkidle' });
    await page1440.waitForTimeout(1500);
    const shot1440 = path.join(ARTIFACT_DIR, 'flow-montage-desktop-1440.png');
    await page1440.screenshot({ path: shot1440, fullPage: true });
    console.log('Saved 1440 montage screenshot to:', shot1440);
    await ctx1440.close();

    // 2. Mobile 390
    const ctx390 = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true
    });
    const page390 = await ctx390.newPage();
    await page390.goto(baseUrl, { waitUntil: 'networkidle' });
    await page390.waitForTimeout(1500);
    const shot390 = path.join(ARTIFACT_DIR, 'flow-montage-mobile-390.png');
    await page390.screenshot({ path: shot390, fullPage: true });
    console.log('Saved 390 montage screenshot to:', shot390);
    await ctx390.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
