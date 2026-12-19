import fs from 'node:fs';
import path from 'node:path';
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

  // Call API to create storyboard for aircraft to space story
  const apiUrl = 'http://localhost:3737/api/flow/montage/create-script';
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coreIdea: 'قصة سينمائية: زوج طائرات كانو يتسابقو ومبعد راحو للفضا',
        scenesCount: 3,
        durationPerScene: 8,
        aspectRatio: '9:16'
      })
    });
    console.log('Script API status:', res.status);
  } catch (e) {
    console.warn('API error:', e.message);
  }

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
  });

  // 1. Desktop 1440px
  const desktopCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 }
  });
  const desktopPage = await desktopCtx.newPage();
  await desktopPage.goto('http://localhost:3737', { waitUntil: 'networkidle', timeout: 30000 });

  // Click on Google Flow tab
  const flowTab = desktopPage.locator('button:has-text("Google Flow"), [role="tab"]:has-text("Google Flow")').first();
  if (await flowTab.count() > 0) {
    await flowTab.click();
    await desktopPage.waitForTimeout(1000);
  }

  await desktopPage.screenshot({
    path: path.join(ARTIFACT_DIR, 'flow-montage-aircraft-desktop-1440.png'),
    fullPage: true
  });
  console.log('Captured desktop screenshot 1440px');
  await desktopCtx.close();

  // 2. Mobile 390px
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true
  });
  const mobilePage = await mobileCtx.newPage();
  await mobilePage.goto('http://localhost:3737', { waitUntil: 'networkidle', timeout: 30000 });

  const mFlowTab = mobilePage.locator('button:has-text("Google Flow"), [role="tab"]:has-text("Google Flow")').first();
  if (await mFlowTab.count() > 0) {
    await mFlowTab.click();
    await mobilePage.waitForTimeout(1000);
  }

  await mobilePage.screenshot({
    path: path.join(ARTIFACT_DIR, 'flow-montage-aircraft-mobile-390.png'),
    fullPage: true
  });
  console.log('Captured mobile screenshot 390px');
  await mobileCtx.close();

  await browser.close();
  console.log('Done capturing screenshots!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

