import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import {
  Bookmark,
  Play,
  Search,
  Settings,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import '@/styles/globals.css';
import { useAppStore } from '@/stores/useAppStore';
import { PostCard } from '@/components/PostCard';
import { BookmarksView } from '@/features/bookmarks/BookmarksView';
import { SyncView } from '@/features/sync/SyncView';
import { AIChatView } from '@/features/ai-chat/AIChatView';
import { SettingsView } from '@/features/settings/SettingsView';
import { cn } from '@/utils/cn';

type SimpleView = 'home' | 'bookmarks' | 'tools';
type ToolSubTab = 'sync' | 'ai' | 'settings';

interface AutoScrollProgress {
  running: boolean;
  scanned: number;
  added: number;
  updated: number;
  message: string;
}

const SidePanelApp: React.FC = () => {
  const {
    stats,
    query,
    results,
    isSearching,
    toast,
    setQuery,
    runSearch,
    refreshAll,
    showToast,
  } = useAppStore();

  const [view, setView] = useState<SimpleView>('home');
  const [toolTab, setToolTab] = useState<ToolSubTab>('sync');
  const [scrollMode, setScrollMode] = useState<'incremental' | 'full'>('incremental');
  const [starting, setStarting] = useState(false);
  const [progress, setProgress] = useState<AutoScrollProgress>({
    running: false,
    scanned: 0,
    added: 0,
    updated: 0,
    message: '',
  });

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Debounced instant search
  useEffect(() => {
    const t = setTimeout(() => {
      void runSearch(query, { sort: 'created_at', mode: 'fulltext' });
    }, 150);
    return () => clearTimeout(t);
  }, [query, runSearch]);

  // Listen for live auto-scroll progress from content script
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;
    const listener = (message: { type?: string; state?: AutoScrollProgress }) => {
      if (message?.type === 'AUTO_SCROLL_PROGRESS' && message.state) {
        setProgress(message.state);
        void refreshAll();
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [refreshAll]);

  const handleStartAutoBrowse = async () => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      showToast('请在 Chrome 扩展环境中使用自动同步');
      return;
    }
    setStarting(true);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'START_AUTO_BROWSE_LIKES',
        mode: scrollMode,
      })) as { ok?: boolean; error?: string } | undefined;

      if (!res?.ok) {
        showToast(res?.error || '启动失败，请先打开并登录 x.com');
      } else {
        setProgress((p) => ({
          ...p,
          running: true,
          message: '正在打开点赞页并开始自动浏览...',
        }));
      }
    } catch (err) {
      showToast(`启动失败: ${(err as Error).message}`);
    } finally {
      setStarting(false);
    }
  };

  const handleStopAutoBrowse = async () => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    await chrome.runtime.sendMessage({ type: 'STOP_AUTO_BROWSE_LIKES' });
    setProgress((p) => ({ ...p, running: false, message: '已停止' }));
    await refreshAll();
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Clean Minimal Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-blue-600">
              X
            </div>
            <span className="text-sm font-bold">X Likes Search</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {stats.posts} 条
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setView('home')}
              className={cn(
                'rounded-lg px-2.5 py-1 text-xs font-medium transition',
                view === 'home'
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              搜索
            </button>
            <button
              type="button"
              onClick={() => setView('bookmarks')}
              title="收藏与笔记"
              className={cn(
                'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition',
                view === 'bookmarks'
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              <Bookmark className="h-3.5 w-3.5" />
              收藏
            </button>
            <button
              type="button"
              onClick={() => setView('tools')}
              title="导入、AI 与设置"
              className={cn(
                'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition',
                view === 'tools'
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              <Settings className="h-3.5 w-3.5" />
              更多
            </button>
          </div>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 p-3">
        {view === 'home' && (
          <div className="space-y-3">
            {/* Primary Action: One-click Auto-Browse Likes */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              {!progress.running ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    data-testid="auto-browse-btn"
                    onClick={handleStartAutoBrowse}
                    disabled={starting}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {starting ? '正在打开你的 X 点赞页...' : '自动浏览并同步我的点赞'}
                  </button>

                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>自动跳转到你的 Likes 页并慢慢滚动保存</span>
                    <div className="inline-flex rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setScrollMode('incremental')}
                        className={cn(
                          'rounded px-2 py-0.5 text-[10px] font-medium',
                          scrollMode === 'incremental'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                            : 'text-slate-500'
                        )}
                      >
                        仅最新
                      </button>
                      <button
                        type="button"
                        onClick={() => setScrollMode('full')}
                        className={cn(
                          'rounded px-2 py-0.5 text-[10px] font-medium',
                          scrollMode === 'full'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                            : 'text-slate-500'
                        )}
                      >
                        全量回溯
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {progress.message || '正在自动浏览点赞历史...'}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        本次已扫描 <strong>{progress.scanned}</strong> 条 · 新增{' '}
                        <strong>{progress.added}</strong> 条
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleStopAutoBrowse}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      停止
                    </button>
                  </div>
                </div>
              )}

              {!progress.running && progress.message && (
                <div className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                  {progress.message}（本次扫描 {progress.scanned} 条，新增 {progress.added} 条）
                </div>
              )}
            </div>

            {/* Clean Search Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                data-testid="main-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索你点赞过的帖子（关键词、作者名）..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm shadow-xs focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
              />
            </div>

            {/* Results */}
            <div className="space-y-2.5">
              {results.map((item) => (
                <PostCard key={item.post.id} item={item} />
              ))}

              {!isSearching && results.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs leading-relaxed text-slate-500 dark:border-slate-800">
                  {stats.posts === 0 ? (
                    <>
                      <p className="font-medium text-slate-700 dark:text-slate-300">
                        还没有保存任何点赞
                      </p>
                      <p className="mt-1">
                        点击上方蓝色按钮 <strong>「自动浏览并同步我的点赞」</strong>，插件会自动打开你的 X 点赞页并慢慢滚动保存。
                      </p>
                    </>
                  ) : (
                    <p>没有找到匹配的帖子，换个关键词试试。</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'bookmarks' && <BookmarksView />}

        {view === 'tools' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setToolTab('sync')}
                className={cn(
                  'inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium',
                  toolTab === 'sync'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500'
                )}
              >
                <Upload className="h-3.5 w-3.5" />
                导入/链接
              </button>
              <button
                type="button"
                onClick={() => setToolTab('ai')}
                className={cn(
                  'inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium',
                  toolTab === 'ai'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500'
                )}
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI 问答
              </button>
              <button
                type="button"
                onClick={() => setToolTab('settings')}
                className={cn(
                  'inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium',
                  toolTab === 'settings'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500'
                )}
              >
                <Settings className="h-3.5 w-3.5" />
                设置/导出
              </button>
            </div>

            {toolTab === 'sync' && <SyncView />}
            {toolTab === 'ai' && <AIChatView />}
            {toolTab === 'settings' && <SettingsView />}
          </div>
        )}
      </main>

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
