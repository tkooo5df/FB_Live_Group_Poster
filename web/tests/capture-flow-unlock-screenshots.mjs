import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '../node_modules/playwright-core/index.mjs';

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

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true
  });

  try {
    // 1. Desktop 1440
    const ctx1440 = await browser.newContext({
      viewport: { width: 1440, height: 960 }
    });
    const page1440 = await ctx1440.newPage();
    await page1440.goto('http://localhost:3737/#flow', { waitUntil: 'networkidle' });
    await page1440.waitForTimeout(1200);
    const shot1440 = path.join(ARTIFACT_DIR, 'flow-unlock-desktop-1440.png');
    await page1440.screenshot({ path: shot1440, fullPage: true });
    console.log('Saved 1440 screenshot to:', shot1440);
    await ctx1440.close();

    // 2. Mobile 390
    const ctx390 = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true
    });
    const page390 = await ctx390.newPage();
    await page390.goto('http://localhost:3737/#flow', { waitUntil: 'networkidle' });
    await page390.waitForTimeout(1200);
    const shot390 = path.join(ARTIFACT_DIR, 'flow-unlock-mobile-390.png');
    await page390.screenshot({ path: shot390, fullPage: true });
    console.log('Saved 390 screenshot to:', shot390);
    await ctx390.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

