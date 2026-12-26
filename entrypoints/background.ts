import { defineBackground } from 'wxt/sandbox';
import { syncService } from '@/core/sync/syncService';
import { getSettings } from '@/core/settings/settingsService';
import type { CollectionKind, Post } from '@/types/models';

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

async function startAutoBrowse(params: {
  target: 'likes' | 'bookmarks' | 'current' | 'url';
  mode: 'incremental' | 'full';
  url?: string;
  autoTag?: string;
  label?: string;
}) {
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

  let initialOpenUrl = 'https://x.com/home';
  if (params.target === 'bookmarks') {
    initialOpenUrl = 'https://x.com/i/bookmarks';
  } else if (params.target === 'url' && params.url) {
    initialOpenUrl = params.url;
  }

  if (!targetTab?.id) {
    targetTab = await chrome.tabs.create({ url: initialOpenUrl, active: true });
    if (!targetTab.id) {
      throw new Error('无法打开 X 页面，请手动打开 x.com 后重试。');
    }
    await waitForTabComplete(targetTab.id);
    await new Promise((r) => setTimeout(r, 1800));
  } else if (targetTab.id !== activeTab?.id) {
    await chrome.tabs.update(targetTab.id, { active: true });
  }

  const tabId = targetTab.id;
  let collection: CollectionKind = 'like';
  let label = params.label ?? '点赞历史';

  if (params.target === 'bookmarks') {
    collection = 'bookmark';
    label = '我的书签';
    if (!targetTab.url?.includes('/i/bookmarks')) {
      await chrome.tabs.update(tabId, { url: 'https://x.com/i/bookmarks' });
      await waitForTabComplete(tabId);
      await new Promise((r) => setTimeout(r, 2000));
    }
  } else if (params.target === 'url' && params.url) {
    collection = 'watchlist';
    label = params.label || params.autoTag || '专题追踪';
    if (targetTab.url !== params.url) {
      await chrome.tabs.update(tabId, { url: params.url });
      await waitForTabComplete(tabId);
      await new Promise((r) => setTimeout(r, 2000));
    }
  } else if (params.target === 'current') {
    collection = 'watchlist';
    label = params.label || '当前 X 页面';
  } else {
    // target === 'likes'
    let pageInfo:
      | { username?: string | null; isLikesPage?: boolean }
      | undefined;
    try {
      pageInfo = (await chrome.tabs.sendMessage(tabId, {
        type: 'GET_X_PAGE_INFO',
      })) as { username?: string | null; isLikesPage?: boolean };
    } catch {
      throw new Error('请先刷新当前 X 页面，然后再点击开始同步。');
    }

    if (!pageInfo?.isLikesPage) {
      if (!pageInfo?.username) {
        throw new Error(
          '未检测到已登录的 X 账号。请先在打开的 x.com 页面登录，或手动进入你的「喜欢 (Likes)」页面再点击开始。'
        );
      }
      await chrome.tabs.update(tabId, {
        url: `https://x.com/${pageInfo.username}/likes`,
      });
      await waitForTabComplete(tabId);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  await chrome.tabs.sendMessage(tabId, {
    type: 'START_AUTO_SCROLL',
    mode: params.mode,
    collection,
    autoTag: params.autoTag,
    label,
  });

  return { tabId };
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
        .ingestWebCapturedPosts(message.posts as Post[], {
          collection: message.collection as CollectionKind | undefined,
          autoTag: message.autoTag as string | undefined,
        })
        .then((res) => sendResponse({ ok: true, result: res }))
        .catch((err) =>
          sendResponse({ ok: false, error: (err as Error).message })
        );
      return true;
    }

    if (message.type === 'START_AUTO_BROWSE_LIKES') {
      const mode = message.mode === 'full' ? 'full' : 'incremental';
      const target =
        message.target === 'bookmarks' ||
        message.target === 'current' ||
        message.target === 'url'
          ? message.target
          : 'likes';
      startAutoBrowse({
        target,
        mode,
        url: message.url as string | undefined,
        autoTag: message.autoTag as string | undefined,
        label: message.label as string | undefined,
      })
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
