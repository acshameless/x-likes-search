import { defineBackground } from 'wxt/sandbox';
import { syncService } from '@/core/sync/syncService';
import { getSettings } from '@/core/settings/settingsService';
import type { Post } from '@/types/models';

const AUTO_SYNC_ALARM = 'x_likes_auto_sync';

async function waitForTabComplete(tabId: number, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, timeoutMs);

    const listener = (
      updatedTabId: number,
      changeInfo: chrome.tabs.TabChangeInfo
    ) => {
      if (updatedTabId === tabId && changeInfo.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function startAutoBrowseLikes(mode: 'incremental' | 'full') {
  // 1. Find active tab or any open x.com / twitter.com tab
  const [activeTab] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });

  let targetTab =
    activeTab?.url && /^https:\/\/(x|twitter)\.com\//.test(activeTab.url)
      ? activeTab
      : undefined;

  if (!targetTab) {
    const xTabs = await chrome.tabs.query({
      url: ['https://x.com/*', 'https://twitter.com/*'],
    });
    targetTab = xTabs[0];
  }

  if (!targetTab?.id) {
    // Open x.com/home for the user so we can detect their logged-in username
    targetTab = await chrome.tabs.create({ url: 'https://x.com/home', active: true });
    if (!targetTab.id) {
      throw new Error('无法打开 X 页面，请手动打开 x.com 后重试。');
    }
    await waitForTabComplete(targetTab.id);
    await new Promise((r) => setTimeout(r, 1500));
  } else if (targetTab.id !== activeTab?.id) {
    await chrome.tabs.update(targetTab.id, { active: true });
  }

  const tabId = targetTab.id;

  // 2. Ask content script if we're already on /likes or what the logged-in username is
  let pageInfo:
    | { username?: string | null; isLikesPage?: boolean }
    | undefined;
  try {
    pageInfo = (await chrome.tabs.sendMessage(tabId, {
      type: 'GET_X_PAGE_INFO',
    })) as { username?: string | null; isLikesPage?: boolean };
  } catch {
    throw new Error('请先刷新当前 X 页面，然后再点击「自动同步点赞历史」。');
  }

  // 3. If not on /likes, automatically navigate to https://x.com/<username>/likes
  if (!pageInfo?.isLikesPage) {
    if (!pageInfo?.username) {
      throw new Error(
        '未检测到已登录的 X 账号。请先在打开的 x.com 页面登录，或手动进入你的「喜欢 (Likes)」页面再点击开始。'
      );
    }
    const likesUrl = `https://x.com/${pageInfo.username}/likes`;
    await chrome.tabs.update(tabId, { url: likesUrl });
    await waitForTabComplete(tabId);
    // Give X SPA a moment to mount the Likes timeline & content script
    await new Promise((r) => setTimeout(r, 2000));
  }

  // 4. Trigger auto-scroll collection in content script
  await chrome.tabs.sendMessage(tabId, {
    type: 'START_AUTO_SCROLL',
    mode,
  });

  return { tabId, username: pageInfo?.username ?? null };
}

export default defineBackground(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  }

  const refreshAlarm = async () => {
    const settings = await getSettings();
    await chrome.alarms.clear(AUTO_SYNC_ALARM);
    if (settings.xApi.autoSyncEnabled) {
      chrome.alarms.create(AUTO_SYNC_ALARM, {
        periodInMinutes: Math.max(15, settings.xApi.autoSyncIntervalMinutes),
      });
    }
  };

  chrome.runtime.onInstalled.addListener(() => {
    void refreshAlarm();
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === AUTO_SYNC_ALARM) {
      void syncService.syncLatest().catch(() => {});
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'SAVE_CAPTURED_POSTS' && Array.isArray(message.posts)) {
      syncService
        .ingestWebCapturedPosts(message.posts as Post[])
        .then((res) => sendResponse({ ok: true, result: res }))
        .catch((err) =>
          sendResponse({ ok: false, error: (err as Error).message })
        );
      return true;
    }

    if (message.type === 'START_AUTO_BROWSE_LIKES') {
      const mode = message.mode === 'full' ? 'full' : 'incremental';
      startAutoBrowseLikes(mode)
        .then((res) => sendResponse({ ok: true, ...res }))
        .catch((err) =>
          sendResponse({ ok: false, error: (err as Error).message })
        );
      return true;
    }

    if (message.type === 'STOP_AUTO_BROWSE_LIKES') {
      chrome.tabs
        .query({ url: ['https://x.com/*', 'https://twitter.com/*'] })
        .then(async (tabs) => {
          for (const t of tabs) {
            if (t.id) {
              await chrome.tabs
                .sendMessage(t.id, { type: 'STOP_AUTO_SCROLL' })
                .catch(() => {});
            }
          }
          sendResponse({ ok: true });
        });
      return true;
    }

    if (message.type === 'OPEN_SIDEPANEL') {
      const windowId = sender.tab?.windowId ?? message.windowId;
      if (windowId && chrome.sidePanel?.open) {
        chrome.sidePanel
          .open({ windowId })
          .then(() => sendResponse({ ok: true }))
          .catch((err) =>
            sendResponse({ ok: false, error: (err as Error).message })
          );
        return true;
      }
      sendResponse({ ok: false, error: 'Side Panel API unavailable' });
      return false;
    }

    if (message.type === 'REFRESH_ALARMS') {
      refreshAlarm()
        .then(() => sendResponse({ ok: true }))
        .catch((err) =>
          sendResponse({ ok: false, error: (err as Error).message })
        );
      return true;
    }

    return false;
  });
});
