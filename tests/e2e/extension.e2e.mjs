import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const EXTENSION_PATH = path.resolve(process.cwd(), '.output/chrome-mv3');
const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'xlikes-e2e-'));

async function main() {
  if (!fs.existsSync(path.join(EXTENSION_PATH, 'manifest.json'))) {
    throw new Error('Extension not built. Run `pnpm build` first.');
  }

  console.log('[E2E] Launching Chromium with extension:', EXTENSION_PATH);

  // Try Playwright-bundled Chromium first; fallback to local Chrome if present
  const launchOptions = {
    headless: true,
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
      '--no-sandbox',
    ],
  };

  let context;
  try {
    context = await chromium.launchPersistentContext(USER_DATA_DIR, launchOptions);
  } catch (err) {
    const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    if (fs.existsSync(chromePath)) {
      console.log('[E2E] Falling back to local Google Chrome...');
      context = await chromium.launchPersistentContext(USER_DATA_DIR, {
        headless: true,
        executablePath: chromePath,
        args: launchOptions.args,
      });
    } else {
      throw err;
    }
  }

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
    }
    const extensionId = sw.url().split('/')[2];
    console.log('[E2E] Loaded extension ID:', extensionId);

    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`, {
      waitUntil: 'networkidle',
    });

    // 1. Verify Side Panel header
    await page.getByText('X Likes Search').first().waitFor({ timeout: 10000 });
    console.log('[E2E] Side Panel loaded');

    // 2. Navigate to Sync tab and capture a REAL public tweet via FxTwitter API
    await page.getByRole('button', { name: '同步', exact: true }).click();
    const urlInput = page.getByTestId('fxtwitter-url-input');
    await urlInput.fill('https://x.com/jack/status/20');
    await page.getByTestId('fxtwitter-import-btn').click();

    // Wait for toast confirmation from real FxTwitter API call
    await page.getByText(/帖子抓取完成|X Article/).waitFor({ timeout: 15000 });
    console.log('[E2E] Live FxTwitter capture succeeded for https://x.com/jack/status/20');

    // 3. Switch to Search tab and verify full-text search finds the captured tweet in IndexedDB
    await page.getByRole('button', { name: '搜索', exact: true }).click();
    const searchInput = page.locator('input[placeholder*="BGM0504"]');
    await searchInput.fill('twttr');

    await page.locator('article').getByText('@jack').first().waitFor({ timeout: 10000 });
    const bodyText = await page.locator('article').first().innerText();
    assert.match(bodyText.toLowerCase(), /just setting up my twttr/);
    console.log('[E2E] Search verified: @jack + "just setting up my twttr" rendered in DOM');

    // 4. Switch to Dashboard and verify stats updated
    await page.getByRole('button', { name: '概览', exact: true }).click();
    const dashText = await page.locator('main').innerText();
    assert.match(dashText, /1\s+已索引帖子/);
    console.log('[E2E] Dashboard stats verified (1 indexed post)');

    console.log('[E2E] ALL CHECKS PASSED!');
  } finally {
    await context.close();
    fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[E2E] FAILED:', err);
  process.exit(1);
});
