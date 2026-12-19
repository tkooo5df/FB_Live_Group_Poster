import { chromium } from 'playwright-core';
import path from 'node:path';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const artifactDir = 'C:\\Users\\AMINE\\.gemini\\antigravity\\brain\\5b003454-e639-4a81-bb16-e300179b9166';

async function run() {
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
  });

  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  await page.goto('http://localhost:3737/#groups', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // Click on "LES TQXII" text inside the category pill to filter the list by this category
  const catPill = page.locator('button span:has-text("LES TQXII")').first();
  await catPill.click();
  await page.waitForTimeout(600);

  await page.evaluate(() => {
    window.scrollTo(0, 520);
  });
  await page.waitForTimeout(400);

  // Screenshot showing category filter active + "Delete All 34 Groups in Category" button
  await page.screenshot({
    path: path.join(artifactDir, 'category-filter-and-batch-delete.png'),
    fullPage: false,
  });

  // Mobile screenshot of the modal
  const pageMobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await pageMobile.goto('http://localhost:3737/#groups', { waitUntil: 'networkidle' });
  await pageMobile.waitForTimeout(1000);

  const editBtnMobile = pageMobile.locator('button[title*="Edit category"]').last();
  await editBtnMobile.click();
  await pageMobile.waitForTimeout(600);

  await pageMobile.screenshot({
    path: path.join(artifactDir, 'category-edit-modal-mobile.png'),
    fullPage: false,
  });

  await browser.close();
  console.log('Finished capturing all required views');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
