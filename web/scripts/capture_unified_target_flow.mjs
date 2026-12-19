import { chromium } from 'playwright-core';
import path from 'node:path';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const artifactDir = 'C:\\Users\\AMINE\\.gemini\\antigravity\\brain\\5b003454-e639-4a81-bb16-e300179b9166';

async function run() {
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
  });

  // 1. Desktop 1440x1100 on main Campaign Studio tab
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  await page.goto('http://localhost:3737/#studio', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // Scroll down to Target Facebook Groups section
  const targetHeader = page.locator('h2:has-text("Target Facebook Groups")');
  await targetHeader.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);

  // Screenshot showing unified Target Facebook Groups with categories and 1-click send deck
  await page.screenshot({
    path: path.join(artifactDir, 'unified-target-groups-desktop.png'),
    fullPage: false,
  });

  // Click on "LES TQXII" category pill to filter and show "Select All in 'LES TQXII'" button
  const catPill = page.locator('span:has-text("LES TQXII")').first();
  if (await catPill.count() > 0) {
    await catPill.click();
    await page.waitForTimeout(600);
    await page.screenshot({
      path: path.join(artifactDir, 'unified-target-groups-category-selected.png'),
      fullPage: false,
    });
  }

  // 2. Mobile 390x844
  const pageMobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await pageMobile.goto('http://localhost:3737/#studio', { waitUntil: 'networkidle' });
  await pageMobile.waitForTimeout(1000);

  const targetHeaderMobile = pageMobile.locator('h2:has-text("Target Facebook Groups")');
  await targetHeaderMobile.scrollIntoViewIfNeeded();
  await pageMobile.waitForTimeout(600);

  await pageMobile.screenshot({
    path: path.join(artifactDir, 'unified-target-groups-mobile.png'),
    fullPage: false,
  });

  await browser.close();
  console.log('Capture completed successfully');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
