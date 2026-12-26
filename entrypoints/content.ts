import { defineContentScript } from 'wxt/sandbox';
import {
  extractTweetFromArticle,
  extractTweetsFromDocument,
} from '@/adapters/x-web/extractor';
import type { Post } from '@/types/models';

const SAVE_BTN_ATTR = 'data-x-likes-search-btn';
const BANNER_ID = 'x-likes-search-autoscroll-banner';

interface AutoScrollState {
  running: boolean;
  mode: 'incremental' | 'full';
  scanned: number;
  added: number;
  updated: number;
  message: string;
}

let state: AutoScrollState = {
  running: false,
  mode: 'incremental',
  scanned: 0,
  added: 0,
  updated: 0,
  message: '',
};

let stopRequested = false;

function getLoggedInUsername(): string | null {
  const profileLink = document.querySelector(
    'a[data-testid="AppTabBar_Profile_Link"]'
  ) as HTMLAnchorElement | null;
  const href = profileLink?.getAttribute('href');
  if (!href) return null;
  const match = href.match(/^\/([A-Za-z0-9_]+)\/?$/);
  return match ? match[1] : null;
}

function isOnLikesPage(): boolean {
  return /^\/[A-Za-z0-9_]+\/likes\/?$/i.test(window.location.pathname);
}

function broadcastProgress() {
  try {
    chrome.runtime.sendMessage({
      type: 'AUTO_SCROLL_PROGRESS',
      state: { ...state },
    });
  } catch {
    // Side panel may be closed
  }
  updateFloatingBanner();
}

function updateFloatingBanner() {
  let banner = document.getElementById(BANNER_ID);
  if (!state.running) {
    banner?.remove();
    return;
  }

  if (!banner) {
    banner = document.createElement('div');
    banner.id = BANNER_ID;
    banner.style.cssText =
      'position:fixed;right:20px;bottom:20px;z-index:2147483647;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:12px;background:#0f172a;color:#f8fafc;font-family:-apple-system,sans-serif;font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.12);';

    const textSpan = document.createElement('span');
    textSpan.id = `${BANNER_ID}-text`;
    banner.appendChild(textSpan);

    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.textContent = '停止';
    stopBtn.style.cssText =
      'padding:4px 10px;border-radius:8px;border:none;background:#ef4444;color:#fff;font-size:12px;font-weight:600;cursor:pointer;';
    stopBtn.addEventListener('click', () => {
      stopRequested = true;
      state.message = '正在停止...';
      broadcastProgress();
    });
    banner.appendChild(stopBtn);
    document.body.appendChild(banner);
  }

  const textEl = document.getElementById(`${BANNER_ID}-text`);
  if (textEl) {
    textEl.textContent = `X Likes Search：${state.message}（已扫 ${state.scanned} 条，新增 ${state.added} 条）`;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function saveBatchToBackground(
  posts: Post[],
  collection?: string,
  autoTag?: string
): Promise<{ added: number; updated: number }> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      { type: 'SAVE_CAPTURED_POSTS', posts, collection, autoTag },
      (res) => {
        if (res?.ok && res.result) {
          resolve({
            added: res.result.added ?? 0,
            updated: res.result.updated ?? 0,
          });
        } else {
          resolve({ added: 0, updated: 0 });
        }
      }
    );
  });
}

async function runAutoScroll(
  mode: 'incremental' | 'full',
  options: { maxTweets?: number; collection?: string; autoTag?: string; label?: string } = {}
) {
  if (state.running) return;
  const maxTweets = options.maxTweets ?? 2000;
  const label = options.label ?? '点赞历史';

  stopRequested = false;
  state = {
    running: true,
    mode,
    scanned: 0,
    added: 0,
    updated: 0,
    message: `正在自动浏览${label}...`,
  };
  broadcastProgress();

  const seenThisRun = new Set<string>();
  let idleRounds = 0;
  let consecutiveAllExistingRounds = 0;

  try {
    for (let w = 0; w < 10 && !stopRequested; w++) {
      if (document.querySelector('article[data-testid="tweet"]')) break;
      await sleep(500);
    }

    while (!stopRequested && seenThisRun.size < maxTweets) {
      const visible = extractTweetsFromDocument(document);
      const freshPosts = visible.filter((p) => !seenThisRun.has(p.id));

      if (freshPosts.length > 0) {
        idleRounds = 0;
        freshPosts.forEach((p) => seenThisRun.add(p.id));
        const res = await saveBatchToBackground(
          freshPosts,
          options.collection,
          options.autoTag
        );
        state.scanned = seenThisRun.size;
        state.added += res.added;
        state.updated += res.updated;
        state.message = `正在自动浏览${label}...`;
        broadcastProgress();

        if (mode === 'incremental') {
          if (res.added === 0 && res.updated > 0) {
            consecutiveAllExistingRounds++;
            if (consecutiveAllExistingRounds >= 2) {
              state.message = '已同步到上次记录，自动结束';
              break;
            }
          } else {
            consecutiveAllExistingRounds = 0;
          }
        }
      } else {
        idleRounds++;
        state.message = `等待加载更多内容 (${idleRounds}/4)...`;
        broadcastProgress();
        if (idleRounds >= 4) {
          state.message = '已到达页面底部，采集完成';
          break;
        }
      }

      const step = Math.max(700, Math.floor(window.innerHeight * 0.85));
      window.scrollBy({ top: step, behavior: 'smooth' });
      await sleep(1600);
    }

    if (stopRequested) {
      state.message = '已手动停止采集';
    }
  } finally {
    state.running = false;
    broadcastProgress();
  }
}

function injectLightweightButtons() {
  const articles = document.querySelectorAll('article[data-testid="tweet"]');
  articles.forEach((article) => {
    if (article.querySelector(`[${SAVE_BTN_ATTR}]`)) return;
    const actionBar = article.querySelector('div[role="group"]');
    if (!actionBar) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute(SAVE_BTN_ATTR, '1');
    btn.title = '保存到 X Likes Search';
    btn.textContent = '★ 收藏';
    btn.style.cssText =
      'margin-left:8px;padding:2px 7px;border-radius:999px;border:1px solid rgba(113,118,123,0.4);background:transparent;color:rgb(113,118,123);font-size:11px;font-weight:600;cursor:pointer;line-height:1.4;';

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const post = extractTweetFromArticle(article);
      if (!post) return;
      btn.textContent = '...';
      chrome.runtime.sendMessage(
        { type: 'SAVE_CAPTURED_POSTS', posts: [post] },
        (res) => {
          if (res?.ok) {
            btn.textContent = '✓ 已存';
            btn.style.color = '#10b981';
            btn.style.borderColor = '#10b981';
          } else {
            btn.textContent = '★ 收藏';
          }
        }
      );
    });

    actionBar.appendChild(btn);
  });
}

export default defineContentScript({
  matches: ['https://x.com/*', 'https://twitter.com/*'],
  runAt: 'document_idle',
  main() {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'EXTRACT_CURRENT_PAGE') {
        const posts = extractTweetsFromDocument(document);
        sendResponse({ posts });
        return true;
      }

      if (message?.type === 'GET_X_PAGE_INFO') {
        sendResponse({
          username: getLoggedInUsername(),
          isLikesPage: isOnLikesPage(),
          url: window.location.href,
          running: state.running,
          state: { ...state },
        });
        return true;
      }

      if (message?.type === 'START_AUTO_SCROLL') {
        const mode = message.mode === 'full' ? 'full' : 'incremental';
        void runAutoScroll(mode, {
          maxTweets: message.maxTweets ?? 2000,
          collection: message.collection,
          autoTag: message.autoTag,
          label: message.label,
        });
        sendResponse({ ok: true, state: { ...state } });
        return true;
      }

      if (message?.type === 'STOP_AUTO_SCROLL') {
        stopRequested = true;
        sendResponse({ ok: true });
        return true;
      }

      return false;
    });

    injectLightweightButtons();
    const observer = new MutationObserver(() => {
      injectLightweightButtons();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  },
});
