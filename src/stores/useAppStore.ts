import { create } from 'zustand';
import { repo } from '@/database/repositories';
import { searchService } from '@/core/search/searchService';
import { getSettings, saveSettings } from '@/core/settings/settingsService';
import { syncService, type SyncStatus } from '@/core/sync/syncService';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type AuthorRecord,
  type SearchOptions,
  type SearchResult,
  type SyncJob,
  type Tag,
} from '@/types/models';

export type NavTab =
  | 'dashboard'
  | 'search'
  | 'ai'
  | 'topics'
  | 'bookmarks'
  | 'sync'
  | 'settings';

interface Stats {
  posts: number;
  activeLikes: number;
  authors: number;
  tags: number;
  notes: number;
  embeddings: number;
  bookmarked: number;
}

interface AppState {
  activeTab: NavTab;
  stats: Stats;
  query: string;
  searchOptions: SearchOptions;
  results: SearchResult[];
  isSearching: boolean;
  tags: Array<Tag & { count: number }>;
  authors: AuthorRecord[];
  syncJobs: SyncJob[];
  syncStatus: SyncStatus;
  settings: AppSettings;
  toast: string | null;

  setActiveTab: (tab: NavTab) => void;
  setQuery: (query: string) => void;
  setSearchOptions: (partial: Partial<SearchOptions>) => void;
  showToast: (msg: string) => void;
  refreshAll: () => Promise<void>;
  runSearch: (overrideQuery?: string, overrideOptions?: Partial<SearchOptions>) => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  jumpToTagSearch: (tagName: string) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  activeTab: 'dashboard',
  stats: {
    posts: 0,
    activeLikes: 0,
    authors: 0,
    tags: 0,
    notes: 0,
    embeddings: 0,
    bookmarked: 0,
  },
  query: '',
  searchOptions: {
    mode: 'fulltext',
    sort: 'created_at',
    status: 'all',
  },
  results: [],
  isSearching: false,
  tags: [],
  authors: [],
  syncJobs: [],
  syncStatus: { connected: false },
  settings: DEFAULT_SETTINGS,
  toast: null,

  setActiveTab: (activeTab) => set({ activeTab }),
  setQuery: (query) => set({ query }),
  setSearchOptions: (partial) =>
    set((s) => ({ searchOptions: { ...s.searchOptions, ...partial } })),

  showToast: (msg) => {
    set({ toast: msg });
    setTimeout(() => {
      if (get().toast === msg) {
        set({ toast: null });
      }
    }, 3200);
  },

  refreshAll: async () => {
    const [stats, tags, authors, syncJobs, syncStatus, settings] =
      await Promise.all([
        repo.getStats(),
        repo.getAllTagsWithCounts(),
        repo.getAllAuthors(),
        repo.getRecentSyncJobs(15),
        syncService.getStatus(),
        getSettings(),
      ]);
    set({ stats, tags, authors, syncJobs, syncStatus, settings });
    await get().runSearch();
  },

  runSearch: async (overrideQuery, overrideOptions) => {
    const q = overrideQuery ?? get().query;
    const opts = overrideOptions
      ? { ...get().searchOptions, ...overrideOptions }
      : get().searchOptions;

    if (overrideQuery !== undefined) set({ query: q });
    if (overrideOptions) set({ searchOptions: opts });

    set({ isSearching: true });
    try {
      const results = await searchService.search(q, opts);
      set({ results, isSearching: false });
    } catch {
      set({ isSearching: false });
    }
  },

  updateSettings: async (partial) => {
    const next = await saveSettings(partial);
    set({ settings: next });
    get().showToast('设置已保存');
  },

  jumpToTagSearch: (tagName) => {
    set({
      activeTab: 'search',
      query: `tag:${tagName}`,
    });
    void get().runSearch(`tag:${tagName}`);
  },
}));
