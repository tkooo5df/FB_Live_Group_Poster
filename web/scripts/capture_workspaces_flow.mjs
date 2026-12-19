import { chromium } from 'playwright-core';
import path from 'node:path';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const artifactDir = 'C:\\Users\\AMINE\\.gemini\\antigravity\\brain\\5b003454-e639-4a81-bb16-e300179b9166';

async function run() {
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
  });

  // 1. Desktop 1440x900 - Redesigned TopBar & Campaign Studio
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://localhost:3737/#studio', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  await page.screenshot({
    path: path.join(artifactDir, 'workspaces-topbar-desktop.png'),
    fullPage: false,
  });

  // 2. Open Workspace Switcher dropdown
  const switcherBtn = page.locator('button[title*="Switch Workspace"]').first();
  if (await switcherBtn.count() > 0) {
    await switcherBtn.click();
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(artifactDir, 'workspace-switcher-dropdown.png'),
      fullPage: false,
    });
    // Close dropdown
    await switcherBtn.click();
    await page.waitForTimeout(400);
  }

  // 3. Open Workspace Manager Modal
  const manageBtn = page.locator('button[title*="Workspaces & Brands Manager"]').first();
  if (await manageBtn.count() > 0) {
    await manageBtn.click();
    await page.waitForTimeout(600);
    await page.screenshot({
      path: path.join(artifactDir, 'workspace-manager-modal-desktop.png'),
      fullPage: false,
    });

    // Switch to "New Workspace" tab inside modal
    const newWsTab = page.locator('button:has-text("New Workspace")').first();
    if (await newWsTab.count() > 0) {
      await newWsTab.click();
      await page.waitForTimeout(400);
      await page.screenshot({
        path: path.join(artifactDir, 'workspace-create-tab.png'),
        fullPage: false,
      });
    }

    // Close modal
    const closeBtn = page.locator('button[aria-label="Close"]').first();
    if (await closeBtn.count() > 0) {
      await closeBtn.click();
      await page.waitForTimeout(400);
    }
  }

  // 4. Mobile 390x844 view
  const pageMobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await pageMobile.goto('http://localhost:3737/#studio', { waitUntil: 'networkidle' });
  await pageMobile.waitForTimeout(1000);

  await pageMobile.screenshot({
    path: path.join(artifactDir, 'workspaces-mobile-390.png'),
    fullPage: false,
  });

  await browser.close();
  console.log('Screenshots captured successfully');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
