import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { Globe, PanelRightOpen, Search } from 'lucide-react';
import '@/styles/globals.css';
import { repo } from '@/database/repositories';
import { searchService } from '@/core/search/searchService';
import { syncService } from '@/core/sync/syncService';
import type { Post, SearchResult } from '@/types/models';
import { getTweetUrl } from '@/utils/cn';

const PopupApp: React.FC = () => {
  const [stats, setStats] = useState({ posts: 0, authors: 0, tags: 0 });
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    void repo.getStats().then((s) =>
      setStats({ posts: s.posts, authors: s.authors, tags: s.tags })
    );
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => {
      void searchService.search(query, { limit: 5 }).then(setResults);
    }, 150);
    return () => clearTimeout(t);
  }, [query]);

  const handleOpenSidePanel = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
      window.close();
    }
  };

  const handleQuickCapture = async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !tab.url?.match(/^https:\/\/(x|twitter)\.com\//)) {
        setStatusMsg('请先打开 x.com 的 Likes 页面');
        return;
      }
      const res = (await chrome.tabs.sendMessage(tab.id, {
        type: 'EXTRACT_CURRENT_PAGE',
      })) as { posts?: Post[] } | undefined;
      const posts = res?.posts ?? [];
      if (posts.length === 0) {
        setStatusMsg('当前页面未找到已加载帖子');
        return;
      }
      const saved = await syncService.ingestWebCapturedPosts(posts);
      const nextStats = await repo.getStats();
      setStats({
        posts: nextStats.posts,
        authors: nextStats.authors,
        tags: nextStats.tags,
      });
      setStatusMsg(`采集完成：新增 ${saved.added}，更新 ${saved.updated}`);
    } catch {
      setStatusMsg('采集失败，请刷新 X 页面后重试');
    }
  };

  return (
    <div className="space-y-3 p-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-blue-600">
            X
          </div>
          <span className="text-sm font-bold">X Likes Search</span>
        </div>
        <span className="text-[11px] text-slate-500">
          {stats.posts} 篇 · {stats.authors} 作者
        </span>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="快速搜索点赞..."
          className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
        />
      </div>

      {results.length > 0 && (
        <div className="max-h-52 space-y-1.5 overflow-y-auto">
          {results.map((r) => (
            <a
              key={r.post.id}
              href={getTweetUrl(r.post.id, r.post.author.username)}
              target="_blank"
              rel="noreferrer"
              className="block rounded-lg border border-slate-200 bg-white p-2 text-xs hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="font-semibold text-slate-700 dark:text-slate-200">
                @{r.post.author.username}
              </div>
              <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                {r.post.text}
              </div>
            </a>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleOpenSidePanel}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          <PanelRightOpen className="h-3.5 w-3.5" />
          打开侧边工作台
        </button>
        <button
          type="button"
          onClick={handleQuickCapture}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <Globe className="h-3.5 w-3.5" />
          采集当前页
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-center text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {statusMsg}
        </div>
      )}
    </div>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PopupApp />
  </React.StrictMode>
);
