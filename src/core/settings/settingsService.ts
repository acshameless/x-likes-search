import { DEFAULT_SETTINGS, type AppSettings } from '@/types/models';

const SETTINGS_KEY = 'x_likes_search_settings_v1';

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

export async function getSettings(): Promise<AppSettings> {
  if (hasChromeStorage()) {
    const res = await chrome.storage.local.get(SETTINGS_KEY);
    const saved = res[SETTINGS_KEY] as Partial<AppSettings> | undefined;
    return mergeSettings(saved);
  }
  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      try {
        return mergeSettings(JSON.parse(raw) as Partial<AppSettings>);
      } catch {
        return { ...DEFAULT_SETTINGS };
      }
    }
  }
  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const next = mergeSettings({
    xApi: { ...current.xApi, ...(partial.xApi ?? {}) },
    ai: { ...current.ai, ...(partial.ai ?? {}) },
    integrations: {
      ...(current.integrations ?? DEFAULT_SETTINGS.integrations!),
      ...(partial.integrations ?? {}),
    },
    ui: { ...current.ui, ...(partial.ui ?? {}) },
  });

  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  } else if (typeof localStorage !== 'undefined') {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  }
  return next;
}

function mergeSettings(saved?: Partial<AppSettings>): AppSettings {
  return {
    xApi: { ...DEFAULT_SETTINGS.xApi, ...(saved?.xApi ?? {}) },
    ai: { ...DEFAULT_SETTINGS.ai, ...(saved?.ai ?? {}) },
    integrations: {
      ...DEFAULT_SETTINGS.integrations!,
      ...(saved?.integrations ?? {}),
    },
    ui: { ...DEFAULT_SETTINGS.ui, ...(saved?.ui ?? {}) },
  };
}
