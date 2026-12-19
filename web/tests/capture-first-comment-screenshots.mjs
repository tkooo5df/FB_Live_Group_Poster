import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ARTIFACT_DIR = 'C:/Users/AMINE/.gemini/antigravity/brain/5b003454-e639-4a81-bb16-e300179b9166';
const STORE_PATH = 'D:/FB_Live_Group_Poster-main/web/data/campaign.json';

const CHROME_PATH = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].find((p) => fs.existsSync(p));

async function main() {
  const storeRaw = fs.readFileSync(STORE_PATH, 'utf8');
  const store = JSON.parse(storeRaw);
  const origSettings = { ...(store.social?.settings || {}) };

  try {
    store.social = store.social || {};
    store.social.settings = {
      ...store.social.settings,
      firstCommentEnabled: true,
      firstCommentText: 'Get 20% OFF today with code VIRAL20 at https://example.com/shop #deals #exclusive',
      firstCommentDelaySeconds: 4
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');

    const browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true
    });

    try {
      // 1. Desktop 1440 with First Comment active
      const ctx1440 = await browser.newContext({
        viewport: { width: 1440, height: 960 }
      });
      const page1440 = await ctx1440.newPage();
      await page1440.goto('http://localhost:3737/#omni', { waitUntil: 'networkidle' });
      await page1440.waitForTimeout(1000);
      const shot1440 = path.join(ARTIFACT_DIR, 'first-comment-desktop-1440.png');
      await page1440.screenshot({ path: shot1440, fullPage: true });
      console.log('Saved first comment desktop screenshot to:', shot1440);
      await ctx1440.close();

      // 2. Mobile 390 with First Comment active
      const ctx390 = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true
      });
      const page390 = await ctx390.newPage();
      await page390.goto('http://localhost:3737/#omni', { waitUntil: 'networkidle' });
      await page390.waitForTimeout(1000);
      const shot390 = path.join(ARTIFACT_DIR, 'first-comment-mobile-390.png');
      await page390.screenshot({ path: shot390, fullPage: true });
      console.log('Saved first comment mobile screenshot to:', shot390);
      await ctx390.close();
    } finally {
      await browser.close();
    }
  } finally {
    // Restore
    store.social.settings = origSettings;
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

