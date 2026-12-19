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
  const origMedia = [...(store.social?.media || [])];

  try {
    store.social = store.social || {};
    store.social.media = [
      {
        id: 'test-video-asset-id',
        originalName: 'MyProductReel_Promo.mp4',
        filename: 'test-video.mp4',
        mimeType: 'video/mp4',
        size: 15482900,
        url: '/uploads/test-video.mp4',
        platform: 'shared'
      }
    ];
    store.social.settings = store.social.settings || {};
    store.social.settings.omniCaption = 'Check out our new launch! Grab yours now before stock runs out.';
    store.social.settings.omniHashtags = '#viral #trending #reels #explore';
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');

    const browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true
    });

    try {
      // Desktop with Video Loaded
      const ctx1440 = await browser.newContext({
        viewport: { width: 1440, height: 960 }
      });
      const page1440 = await ctx1440.newPage();
      await page1440.goto('http://localhost:3737/#omni', { waitUntil: 'networkidle' });
      await page1440.waitForTimeout(1000);
      const shot1440 = path.join(ARTIFACT_DIR, 'omni-video-loaded-1440.png');
      await page1440.screenshot({ path: shot1440, fullPage: true });
      console.log('Saved loaded video desktop screenshot to:', shot1440);
      await ctx1440.close();

      // Mobile with Video Loaded
      const ctx390 = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true
      });
      const page390 = await ctx390.newPage();
      await page390.goto('http://localhost:3737/#omni', { waitUntil: 'networkidle' });
      await page390.waitForTimeout(1000);
      const shot390 = path.join(ARTIFACT_DIR, 'omni-video-loaded-390.png');
      await page390.screenshot({ path: shot390, fullPage: true });
      console.log('Saved loaded video mobile screenshot to:', shot390);
      await ctx390.close();
    } finally {
      await browser.close();
    }
  } finally {
    // Restore
    store.social.media = origMedia;
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
    if (fs.existsSync('D:/FB_Live_Group_Poster-main/web/data/uploads/test-video.mp4')) {
      fs.unlinkSync('D:/FB_Live_Group_Poster-main/web/data/uploads/test-video.mp4');
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
