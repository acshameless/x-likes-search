import React, { useEffect, useMemo, useState } from 'react';
import ReactDOM from 'react-dom/client';
import {
  Bookmark,
  CheckSquare,
  CloudUpload,
  Copy,
  Play,
  Search,
  Settings,
  Sparkles,
  Square,
  Upload,
  Users,
} from 'lucide-react';
import '@/styles/globals.css';
import { useAppStore } from '@/stores/useAppStore';
import { syncService } from '@/core/sync/syncService';
import { PostCard } from '@/components/PostCard';
import { BookmarksView } from '@/features/bookmarks/BookmarksView';
import { WatchlistView } from '@/features/watchlist/WatchlistView';
import { SyncView } from '@/features/sync/SyncView';
import { AIChatView } from '@/features/ai-chat/AIChatView';
import { SettingsView } from '@/features/settings/SettingsView';
import { formatBundleForAI } from '@/core/integrations/exporters';
import { cn } from '@/utils/cn';

type SimpleView = 'home' | 'bookmarks' | 'tools';
type ToolSubTab = 'watchlist' | 'sync' | 'ai' | 'settings';
type BrowseTarget = 'likes' | 'bookmarks' | 'current';
type CollectionFilter = 'all' | 'like' | 'bookmark' | 'article';

interface AutoScrollProgress {
  running: boolean;
  scanned: number;
  added: number;
  updated: number;
  message: string;
}

const TARGET_LABELS: Record<BrowseTarget, string> = {
  likes: '自动同步我的点赞',
  bookmarks: '自动同步我的书签',
  current: '自动采集当前 X 页面',
};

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
  const [browseTarget, setBrowseTarget] = useState<BrowseTarget>('likes');
  const [scrollMode, setScrollMode] = useState<'incremental' | 'full'>('incremental');
  const [colFilter, setColFilter] = useState<CollectionFilter>('all');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [starting, setStarting] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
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

  useEffect(() => {
    const t = setTimeout(() => {
      void runSearch(query, { sort: 'created_at', mode: 'fulltext' });
    }, 150);
    return () => clearTimeout(t);
  }, [query, runSearch]);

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

  const filteredResults = useMemo(() => {
    if (colFilter === 'all') return results;
    if (colFilter === 'article') {
      return results.filter(
        (r) => r.post.isArticle || (r.post.threadPosts?.length ?? 0) > 1
      );
    }
    return results.filter((r) =>
      (r.post.collections ?? ['like']).includes(colFilter)
    );
  }, [results, colFilter]);

  const handleToggleSelect = (postId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) next.delete(postId);
      else next.add(postId);
      return next;
    });
  };

  const handleCopyForAI = async () => {
    const picked =
      selectedIds.size > 0
        ? filteredResults.filter((r) => selectedIds.has(r.post.id))
        : filteredResults.slice(0, 20);

    if (picked.length === 0) {
      showToast('当前没有可打包的帖子');
      return;
    }

    const bundle = formatBundleForAI(picked, query);
    await navigator.clipboard.writeText(bundle);
    showToast(`已打包 ${picked.length} 条帖子为 AI 研报上下文（已复制）`);
  };

  const handleStartAutoBrowse = async () => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      showToast('请在 Chrome 扩展环境中使用自动同步');
      return;
    }
    setStarting(true);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'START_AUTO_BROWSE_LIKES',
        target: browseTarget,
        mode: scrollMode,
      })) as { ok?: boolean; error?: string } | undefined;

      if (!res?.ok) {
        showToast(res?.error || '启动失败，请先打开并登录 x.com');
      } else {
        setProgress((p) => ({
          ...p,
          running: true,
          message: `正在打开页面并${TARGET_LABELS[browseTarget]}...`,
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

  const handleCloudSync = async () => {
    setCloudSyncing(true);
    try {
      const res = await syncService.pushAllToCloud();
      showToast(
        res.total === 0
          ? '本地暂无内容可同步'
          : `云端同步完成：新增 ${res.added}，更新 ${res.updated}`
      );
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setCloudSyncing(false);
    }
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
              onClick={handleCloudSync}
              disabled={cloudSyncing}
              title="一键同步到云端工作台 (xlikes.shameless.top)"
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 disabled:opacity-50 dark:hover:bg-slate-800"
            >
              <CloudUpload
                className={cn('h-3.5 w-3.5', cloudSyncing && 'animate-bounce text-blue-500')}
              />
            </button>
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
              title="专题追踪、导入、AI 与设置"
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
            {/* Primary Action: Multi-target Auto-Browse */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              {!progress.running ? (
                <div className="space-y-2">
                  {/* Target pills */}
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800">
                    {(
                      [
                        { id: 'likes', label: '我的点赞' },
                        { id: 'bookmarks', label: '我的书签' },
                        { id: 'current', label: '当前 X 页' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setBrowseTarget(t.id)}
                        className={cn(
                          'rounded-md py-1 font-medium transition',
                          browseTarget === t.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    data-testid="auto-browse-btn"
                    onClick={handleStartAutoBrowse}
                    disabled={starting}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {starting ? '正在打开页面...' : TARGET_LABELS[browseTarget]}
                  </button>

                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>自动去重，不覆盖笔记与标签</span>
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
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                      {progress.message || '正在自动浏览...'}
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
              )}

              {!progress.running && progress.message && (
                <div className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                  {progress.message}（本次扫描 {progress.scanned} 条，新增 {progress.added} 条）
                </div>
              )}
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                data-testid="main-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索点赞、书签、长文、引用内容..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm shadow-xs focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
              />
            </div>

            {/* Filter + Copy for AI bar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: 'like', label: '点赞' },
                    { id: 'bookmark', label: '书签' },
                    { id: 'article', label: '长文/串' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setColFilter(f.id)}
                    className={cn(
                      'rounded-full px-2 py-0.5 font-medium transition',
                      colFilter === f.id
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'bg-slate-200/70 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode((v) => !v);
                    setSelectedIds(new Set());
                  }}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-medium',
                    selectMode
                      ? 'border-blue-500 bg-blue-50 text-blue-600 dark:bg-blue-950/50'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  )}
                >
                  <CheckSquare className="h-3 w-3" />
                  多选
                </button>
                <button
                  type="button"
                  data-testid="copy-for-ai-btn"
                  onClick={handleCopyForAI}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2 py-1 font-medium text-white hover:bg-indigo-700"
                >
                  <Copy className="h-3 w-3" />
                  {selectedIds.size > 0
                    ? `喂给 AI (${selectedIds.size})`
                    : '打包喂给 AI'}
                </button>
              </div>
            </div>

            {/* Results */}
            <div className="space-y-2.5">
              {filteredResults.map((item) => (
                <PostCard
                  key={item.post.id}
                  item={item}
                  selectable={selectMode}
                  selected={selectedIds.has(item.post.id)}
                  onToggleSelect={handleToggleSelect}
                />
              ))}

              {!isSearching && filteredResults.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs leading-relaxed text-slate-500 dark:border-slate-800">
                  {stats.posts === 0 ? (
                    <>
                      <p className="font-medium text-slate-700 dark:text-slate-300">
                        还没有保存任何内容
                      </p>
                      <p className="mt-1">
                        选择「我的点赞」或「我的书签」，点击上方蓝色按钮即可自动浏览并去重保存。
                      </p>
                    </>
                  ) : (
                    <p>当前筛选条件下没有匹配的帖子。</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'bookmarks' && <BookmarksView />}

        {view === 'tools' && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 text-[11px] dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setToolTab('watchlist')}
                className={cn(
                  'inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium',
                  toolTab === 'watchlist'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500'
                )}
              >
                <Users className="h-3 w-3" />
                专题
              </button>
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
                <Upload className="h-3 w-3" />
                导入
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
                <Sparkles className="h-3 w-3" />
                AI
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
                <Settings className="h-3 w-3" />
                设置
              </button>
            </div>

            {toolTab === 'watchlist' && <WatchlistView />}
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
