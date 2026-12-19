import { chromium } from '../node_modules/playwright-core/index.mjs';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto('http://localhost:3737/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // Click Growth Tools
  const buttons = await page.$$('button');
  for (const btn of buttons) {
    const text = await btn.textContent();
    if (text && text.includes('Growth Tools')) {
      await btn.click();
      break;
    }
  }
  await page.waitForTimeout(1000);

  const outPath = 'C:/Users/AMINE/.gemini/antigravity/brain/5b003454-e639-4a81-bb16-e300179b9166/abride-growth-friends-restored.png';
  await page.screenshot({ path: outPath, fullPage: false });
  console.log('Saved Growth Tools screenshot to', outPath);

  // Also click on comments sub-button if present
  for (const btn of await page.$$('button')) {
    const text = await btn.textContent();
    if (text && (text.includes('Comments') || text.includes('التعليقات'))) {
      await btn.click();
      break;
    }
  }
  await page.waitForTimeout(1000);

  const commentsPath = 'C:/Users/AMINE/.gemini/antigravity/brain/5b003454-e639-4a81-bb16-e300179b9166/abride-comments-restored.png';
  await page.screenshot({ path: commentsPath, fullPage: false });
  console.log('Saved Comments screenshot to', commentsPath);

  await browser.close();
}

main().catch(console.error);

