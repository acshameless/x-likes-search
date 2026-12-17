import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import {
  Bookmark,
  LayoutDashboard,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Tag,
} from 'lucide-react';
import '@/styles/globals.css';
import { useAppStore, type NavTab } from '@/stores/useAppStore';
import { DashboardView } from '@/features/dashboard/DashboardView';
import { SearchView } from '@/features/search/SearchView';
import { AIChatView } from '@/features/ai-chat/AIChatView';
import { TopicsView } from '@/features/topics/TopicsView';
import { BookmarksView } from '@/features/bookmarks/BookmarksView';
import { SyncView } from '@/features/sync/SyncView';
import { SettingsView } from '@/features/settings/SettingsView';
import { cn } from '@/utils/cn';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: '概览', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
  { id: 'search', label: '搜索', icon: <Search className="h-3.5 w-3.5" /> },
  { id: 'ai', label: 'AI', icon: <Sparkles className="h-3.5 w-3.5" /> },
  { id: 'topics', label: '标签', icon: <Tag className="h-3.5 w-3.5" /> },
  { id: 'bookmarks', label: '收藏', icon: <Bookmark className="h-3.5 w-3.5" /> },
  { id: 'sync', label: '同步', icon: <RefreshCw className="h-3.5 w-3.5" /> },
  { id: 'settings', label: '设置', icon: <Settings className="h-3.5 w-3.5" /> },
];

const SidePanelApp: React.FC = () => {
  const { activeTab, setActiveTab, refreshAll, toast } = useAppStore();

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-3 pt-2.5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-blue-600">
              X
            </div>
            <div>
              <h1 className="text-sm font-bold leading-none">X Likes Search</h1>
              <p className="text-[10px] text-slate-500">
                Personal X Knowledge Engine
              </p>
            </div>
          </div>
        </div>

        {/* Tab Bar */}
        <nav className="flex gap-0.5 overflow-x-auto pb-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition',
                activeTab === item.id
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
              )}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-3">
        {activeTab === 'dashboard' && <DashboardView />}
        {activeTab === 'search' && <SearchView />}
        {activeTab === 'ai' && <AIChatView />}
        {activeTab === 'topics' && <TopicsView />}
        {activeTab === 'bookmarks' && <BookmarksView />}
        {activeTab === 'sync' && <SyncView />}
        {activeTab === 'settings' && <SettingsView />}
      </main>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-3 left-3 right-3 z-50 rounded-xl bg-slate-900 px-3 py-2 text-center text-xs font-medium text-white shadow-lg dark:bg-blue-600">
          {toast}
        </div>
      )}
    </div>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SidePanelApp />
  </React.StrictMode>
);
