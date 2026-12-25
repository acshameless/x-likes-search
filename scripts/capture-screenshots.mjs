import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const EXTENSION_PATH = path.resolve(process.cwd(), '.output/chrome-mv3');
const OUT_DIR = path.resolve(process.cwd(), 'website/public/screenshots');
const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'xlikes-shots-'));

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: true,
    channel: 'chromium',
    viewport: { width: 420, height: 780 },
    deviceScaleFactor: 2,
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
      '--no-sandbox',
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
    }
    const extensionId = sw.url().split('/')[2];
    const page = await context.newPage();
    await page.setViewportSize({ width: 420, height: 780 });

    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`, {
      waitUntil: 'networkidle',
    });

    // Seed realistic bilingual demo data directly into IndexedDB via the page
    await page.evaluate(async () => {
      const req = indexedDB.open('XLikesSearchDB');
      await new Promise((resolve) => {
        req.onsuccess = resolve;
      });
      const db = req.result;
      const now = new Date().toISOString();
      const tx = db.transaction(['posts', 'likes', 'authors', 'tags', 'postTags', 'notes'], 'readwrite');

      const posts = [
        {
          id: '202611200001',
          text: 'BGM0504 在代谢疾病领域的最新 II 期临床研究进展：双靶点 GLP-1/GIP 激动剂在减重与血糖控制上展现出对比替尔泊肽的潜在差异化优势，BD 合作前景值得关注。 #GLP-1 #临床研发',
          author: { id: 'u_biotech', username: 'biotech', name: 'Biotech Insights' },
          createdAt: '2026-11-20T09:15:00Z',
          media: [{ type: 'photo', url: 'https://pbs.twimg.com/media/demo.jpg' }],
          urls: ['https://example.com/bgm0504-phase2'],
          contentHash: 'h1',
          isBookmarked: true,
        },
        {
          id: '202610080002',
          text: '一种新的 AI Agent 工作流架构：通过 MCP (Model Context Protocol) 将本地个人知识库与 Cline / AgentDesk 结合，实现 Local-first 的 RAG 检索与自动化研究报告生成。 #AI #Agent',
          author: { id: 'u_tech', username: 'technology', name: 'Tech Frontier' },
          createdAt: '2026-10-08T14:30:00Z',
          media: [],
          urls: ['https://modelcontextprotocol.io'],
          contentHash: 'h2',
          isBookmarked: true,
        },
        {
          id: '202609150003',
          text: 'Chrome Manifest V3 + Side Panel + IndexedDB (Dexie) is an underrated stack for local-first productivity tools. Zero server cost, instant offline queries, and full user data ownership.',
          author: { id: 'u_dev', username: 'localfirstdev', name: 'Local-First Dev' },
          createdAt: '2026-09-15T18:00:00Z',
          media: [],
          urls: ['https://wxt.dev'],
          contentHash: 'h3',
          isBookmarked: false,
        },
      ];

      for (const p of posts) {
        tx.objectStore('posts').put(p);
        tx.objectStore('likes').put({
          id: `like_${p.id}`,
          postId: p.id,
          likedAt: p.createdAt,
          firstSeenAt: now,
          lastSeenAt: now,
          source: 'web_capture',
          status: 'active',
        });
        tx.objectStore('authors').put({
          id: p.author.id,
          username: p.author.username,
          name: p.author.name,
          updatedAt: now,
        });
      }

      tx.objectStore('tags').put({ id: 't1', name: 'GLP-1', color: '#10b981', isAuto: false, createdAt: now });
      tx.objectStore('tags').put({ id: 't2', name: '投资', color: '#f59e0b', isAuto: false, createdAt: now });
      tx.objectStore('tags').put({ id: 't3', name: 'AI', color: '#3b82f6', isAuto: false, createdAt: now });
      tx.objectStore('postTags').put({ id: '202611200001:t1', postId: '202611200001', tagId: 't1' });
      tx.objectStore('postTags').put({ id: '202611200001:t2', postId: '202611200001', tagId: 't2' });
      tx.objectStore('postTags').put({ id: '202610080002:t3', postId: '202610080002', tagId: 't3' });
      tx.objectStore('notes').put({
        id: 'n1',
        postId: '202611200001',
        content: '重点跟踪 BGM0504 III 期临床入组与海外 BD 进展。',
        updatedAt: now,
      });

      await new Promise((resolve) => {
        tx.oncomplete = resolve;
      });
    });

    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('article').first().waitFor({ timeout: 5000 });
    await page.waitForTimeout(300);

    // 1. Home screenshot (Auto-browse + Search + Cards)
    await page.screenshot({ path: path.join(OUT_DIR, 'sidepanel-home.png') });
    console.log('Saved sidepanel-home.png');

    // 2. Search screenshot
    await page.getByTestId('main-search-input').fill('GLP-1');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, 'sidepanel-search.png') });
    console.log('Saved sidepanel-search.png');

    // 3. Tools / Import / FxTwitter screenshot
    await page.getByRole('button', { name: '更多' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, 'sidepanel-tools.png') });
    console.log('Saved sidepanel-tools.png');
  } finally {
    await context.close();
    fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
