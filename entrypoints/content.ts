import { defineContentScript } from 'wxt/sandbox';
import {
  extractTweetFromArticle,
  extractTweetsFromDocument,
} from '@/adapters/x-web/extractor';

const SAVE_BTN_ATTR = 'data-x-likes-search-btn';

function injectLightweightButtons() {
  const articles = document.querySelectorAll('article[data-testid="tweet"]');
  articles.forEach((article) => {
    if (article.querySelector(`[${SAVE_BTN_ATTR}]`)) return;
    const actionBar = article.querySelector('div[role="group"]');
    if (!actionBar) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute(SAVE_BTN_ATTR, '1');
    btn.title = 'Save to X Likes Search';
    btn.textContent = '★ KB';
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
            btn.textContent = '✓ Saved';
            btn.style.color = '#10b981';
            btn.style.borderColor = '#10b981';
          } else {
            btn.textContent = '★ KB';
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
    // Listen for on-demand page capture requests from Side Panel / Popup
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'EXTRACT_CURRENT_PAGE') {
        const posts = extractTweetsFromDocument(document);
        sendResponse({ posts });
        return true;
      }
      return false;
    });

    // Lightweight progressive enhancement: inject small "★ KB" save button on tweets
    injectLightweightButtons();
    const observer = new MutationObserver(() => {
      injectLightweightButtons();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  },
});
