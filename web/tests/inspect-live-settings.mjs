import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('../node_modules/playwright-core');

const PROFILE_DIR = path.resolve('web/data/fb-profile');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function main() {
  console.log('Launching browser with profile...');
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox']
  });

  const page = context.pages()[0] || await context.newPage();
  await page.goto('https://flow.google.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(3000);
  console.log('Current URL:', page.url());

  // Check if we are in a project or need to open one
  if (!page.url().includes('/project/')) {
    const projectLink = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a[href*="/project/"]'));
      if (links.length > 0) {
        links[0].click();
        return links[0].href;
      }
      return null;
    });
    console.log('Clicked project link:', projectLink);
    await page.waitForTimeout(3000);
  }

  console.log('Now at project:', page.url());

  // Inspect settings trigger
  const triggerInfo = await page.evaluate(() => {
    const btn = document.querySelector('button.settings-trigger-button, [aria-label="Settings trigger"]');
    return {
      found: !!btn,
      text: btn ? btn.innerText : null,
      aria: btn ? btn.getAttribute('aria-label') : null,
      className: btn ? btn.className : null
    };
  });
  console.log('Trigger info:', triggerInfo);

  // Click settings trigger to open popover
  await page.evaluate(() => {
    const btn = document.querySelector('button.settings-trigger-button, [aria-label="Settings trigger"]');
    if (btn) btn.click();
  });
  await page.waitForTimeout(1000);

  // Dump popover content and elements
  const popoverDump = await page.evaluate(() => {
    const overlay = document.querySelector('.cdk-overlay-container');
    if (!overlay) return { found: false };

    // All clickable chips / buttons / spans in overlay
    const elements = Array.from(overlay.querySelectorAll('button, [role="button"], span, mat-slider, input, .mat-mdc-chip'))
      .map(el => {
        const text = (el.innerText || el.textContent || '').trim();
        return {
          tag: el.tagName,
          role: el.getAttribute('role') || '',
          text: text.slice(0, 40),
          className: el.className ? String(el.className).slice(0, 50) : '',
          aria: el.getAttribute('aria-label') || '',
          value: el.getAttribute('value') || el.value || '',
          min: el.getAttribute('min') || '',
          max: el.getAttribute('max') || ''
        };
      })
      .filter(el => el.text || el.role || el.tag === 'MAT-SLIDER' || el.tag === 'INPUT');

    return {
      found: true,
      textSnippet: overlay.innerText ? overlay.innerText.slice(0, 500) : '',
      elements
    };
  });

  console.log('POPOVER TEXT SNIPPET:\n', popoverDump.textSnippet);
  console.log('POPOVER ELEMENTS:\n', JSON.stringify(popoverDump.elements, null, 2));

  // Inspect media items / generated videos on canvas
  const canvasItems = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('.media-item, .asset-tile, [role="button"], mat-card, img.thumbnail, img[src*="/asb/"]'))
      .map((el, i) => {
        const img = el.tagName === 'IMG' ? el : el.querySelector('img');
        const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
        return {
          index: i,
          tag: el.tagName,
          src: img ? img.src : '',
          text: text.slice(0, 80)
        };
      })
      .filter(it => it.src);
    return items;
  });
  console.log('CANVAS MEDIA ITEMS:', JSON.stringify(canvasItems, null, 2));

  await context.close();
}

main().catch(err => {
  console.error('Inspection error:', err);
  process.exit(1);
});
