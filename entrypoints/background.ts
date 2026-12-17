import { defineBackground } from 'wxt/sandbox';
import { syncService } from '@/core/sync/syncService';
import { getSettings } from '@/core/settings/settingsService';
import type { Post } from '@/types/models';

const AUTO_SYNC_ALARM = 'x_likes_auto_sync';

export default defineBackground(() => {
  // Configure side panel behavior on install/startup
  if (chrome.sidePanel?.setPanelBehavior) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  }

  // Schedule periodic auto-sync alarm if enabled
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
      void syncService.syncLatest().catch(() => {
        // Silent background error; recorded in sync_jobs table
      });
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
