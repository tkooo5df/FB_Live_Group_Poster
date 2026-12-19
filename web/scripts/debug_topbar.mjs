import { chromium } from 'playwright-core';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function run() {
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const page = await browser.newPage();
  await page.goto('http://localhost:3737/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  const html = await page.evaluate(() => {
    const el = document.querySelector('.topbar-inner > div');
    return el ? el.innerHTML : 'none';
  });
  console.log('TopBar left inner:', html);
  await browser.close();
}

run().catch(console.error);
