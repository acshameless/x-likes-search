import React, { useState } from 'react';
import {
  Bookmark,
  Database,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Tag as TagIcon,
} from 'lucide-react';
import { dataService } from '@/core/data/dataService';
import { useAppStore, type NavTab } from '@/stores/useAppStore';

export const DashboardView: React.FC = () => {
  const { stats, setActiveTab, runSearch, refreshAll, showToast } = useAppStore();
  const [quickQuery, setQuickQuery] = useState('');
  const [seeding, setSeeding] = useState(false);

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveTab('search');
    void runSearch(quickQuery);
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const count = await dataService.seedDemoData();
      await refreshAll();
      showToast(`已导入 ${count} 条示例点赞数据`);
    } finally {
      setSeeding(false);
    }
  };

  const navCards: Array<{
    tab: NavTab;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      tab: 'search',
      title: '全文搜索',
      desc: '关键词、语法、作者与时间筛选',
      icon: <Search className="h-4 w-4 text-blue-500" />,
    },
    {
      tab: 'ai',
      title: 'AI 知识库',
      desc: '语义检索、问答溯源与研究报告',
      icon: <Sparkles className="h-4 w-4 text-indigo-500" />,
    },
    {
      tab: 'topics',
      title: '主题标签',
      desc: '自动主题分类与个人标签管理',
      icon: <TagIcon className="h-4 w-4 text-emerald-500" />,
    },
    {
      tab: 'bookmarks',
      title: '我的收藏',
      desc: '重点帖子收藏与研究笔记',
      icon: <Bookmark className="h-4 w-4 text-amber-500" />,
    },
    {
      tab: 'sync',
      title: '数据同步',
      desc: 'X API、Archive 导入与网页采集',
      icon: <RefreshCw className="h-4 w-4 text-cyan-500" />,
    },
    {
      tab: 'settings',
      title: '数据管理',
      desc: '备份、恢复、导出与 MCP 快照',
      icon: <Settings className="h-4 w-4 text-slate-500" />,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Quick Search */}
      <form onSubmit={handleQuickSearch} className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={quickQuery}
          onChange={(e) => setQuickQuery(e.target.value)}
          placeholder="搜索点赞过的帖子... (如 BGM0504, author:biotech)"
          className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm shadow-xs focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
        />
      </form>

      {/* Primary Metrics */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {stats.posts.toLocaleString()}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">已索引帖子</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {stats.authors.toLocaleString()}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">作者数量</div>
        </div>
      </div>

      {/* Secondary Stats */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-200/80 bg-slate-50 py-2 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="text-sm font-semibold">{stats.tags}</div>
          <div className="text-[11px] text-slate-500">主题标签</div>
        </div>
        <div className="rounded-lg border border-slate-200/80 bg-slate-50 py-2 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="text-sm font-semibold">{stats.notes}</div>
          <div className="text-[11px] text-slate-500">个人笔记</div>
        </div>
        <div className="rounded-lg border border-slate-200/80 bg-slate-50 py-2 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="text-sm font-semibold">{stats.bookmarked}</div>
          <div className="text-[11px] text-slate-500">收藏帖子</div>
        </div>
      </div>

      {/* Empty state quick onboarding */}
      {stats.posts === 0 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs dark:border-blue-900/60 dark:bg-blue-950/30">
          <div className="font-semibold text-blue-900 dark:text-blue-200">
            欢迎使用 X Likes Search
          </div>
          <p className="mt-1 text-blue-800/80 dark:text-blue-300/80">
            当前本地知识库为空。你可以前往「数据同步」导入 X Archive ZIP / 采集当前页面，或一键加载示例数据体验全部检索与 AI 功能。
          </p>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
            >
              {seeding ? '正在加载...' : '加载示例数据'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sync')}
              className="rounded-lg border border-blue-300 bg-white px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300"
            >
              导入 X Archive
            </button>
          </div>
        </div>
      )}

      {/* Navigation Grid */}
      <div>
        <div className="mb-2 text-xs font-medium text-slate-500">功能导航</div>
        <div className="grid grid-cols-2 gap-2.5">
          {navCards.map((card) => (
            <button
              key={card.tab}
              type="button"
              onClick={() => setActiveTab(card.tab)}
              className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-blue-400 hover:shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-600"
            >
              <div className="mb-2 rounded-lg bg-slate-100 p-1.5 dark:bg-slate-800">
                {card.icon}
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {card.title}
              </div>
              <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                {card.desc}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Footer status */}
      <div className="flex items-center justify-between rounded-lg border border-slate-200/70 bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
        <span className="inline-flex items-center gap-1.5">
          <Database className="h-3.5 w-3.5 text-emerald-500" />
          Local-first IndexedDB 已连接
        </span>
        <span>向量索引: {stats.embeddings}</span>
      </div>
    </div>
  );
};
