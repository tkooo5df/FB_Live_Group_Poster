import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const candidates = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];

const executablePath = candidates.find((c) => fs.existsSync(c));
if (!executablePath) {
  console.error('No browser executable found');
  process.exit(1);
}

const outDir = 'C:\\Users\\AMINE\\.gemini\\antigravity\\brain\\5b003454-e639-4a81-bb16-e300179b9166';

async function run() {
  const browser = await chromium.launch({ executablePath, headless: true });

  // 1) Desktop 1440px
  const desktopPage = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await desktopPage.goto('http://localhost:3737/', { waitUntil: 'networkidle' });
  await desktopPage.waitForTimeout(1000);

  // Switch to Facebook tab
  const fbTab = desktopPage.locator('button:has-text("Facebook"), a:has-text("Facebook Workspace")').first();
  if (await fbTab.isVisible().catch(() => false)) {
    await fbTab.click();
    await desktopPage.waitForTimeout(1000);
  }

  // Scroll to Target Facebook Groups
  const groupCard = desktopPage.locator('.card:has-text("Target Facebook Groups")').first();
  if (await groupCard.isVisible().catch(() => false)) {
    await groupCard.scrollIntoViewIfNeeded();
    await desktopPage.waitForTimeout(500);
  }

  await desktopPage.screenshot({
    path: path.join(outDir, 'target-groups-desktop-1440.png'),
    fullPage: false
  });
  console.log('Saved target-groups-desktop-1440.png');

  // 2) Mobile 390px
  const mobilePage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobilePage.goto('http://localhost:3737/', { waitUntil: 'networkidle' });
  await mobilePage.waitForTimeout(1000);

  const fbTabMobile = mobilePage.locator('button:has-text("Facebook"), a:has-text("Facebook Workspace")').first();
  if (await fbTabMobile.isVisible().catch(() => false)) {
    await fbTabMobile.click();
    await mobilePage.waitForTimeout(1000);
  }

  const mobileGroupCard = mobilePage.locator('.card:has-text("Target Facebook Groups")').first();
  if (await mobileGroupCard.isVisible().catch(() => false)) {
    await mobileGroupCard.scrollIntoViewIfNeeded();
    await mobilePage.waitForTimeout(500);
  }

  await mobilePage.screenshot({
    path: path.join(outDir, 'target-groups-mobile-390.png'),
    fullPage: false
  });
  console.log('Saved target-groups-mobile-390.png');

  await browser.close();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
