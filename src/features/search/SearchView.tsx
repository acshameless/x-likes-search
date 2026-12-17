import React, { useEffect } from 'react';
import { Filter, Search, SlidersHorizontal } from 'lucide-react';
import { PostCard } from '@/components/PostCard';
import { useAppStore } from '@/stores/useAppStore';
import { cn } from '@/utils/cn';

const SYNTAX_HINTS = [
  'author:biotech',
  'after:2026-01-01',
  'has:images',
  'has:links',
  'tag:投资',
  '"GLP-1" AND 临床',
];

export const SearchView: React.FC = () => {
  const {
    query,
    searchOptions,
    results,
    isSearching,
    authors,
    tags,
    setQuery,
    runSearch,
  } = useAppStore();

  useEffect(() => {
    const timer = setTimeout(() => {
      void runSearch();
    }, 180);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  const appendHint = (hint: string) => {
    const next = query.trim() ? `${query.trim()} ${hint}` : hint;
    setQuery(next);
  };

  return (
    <div className="space-y-3">
      {/* Search Input */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='输入关键词或语法: BGM0504 AND (临床 OR BD)'
          className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm shadow-xs focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
        />
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-slate-800">
          {(
            [
              { id: 'fulltext', label: '全文' },
              { id: 'semantic', label: '语义' },
              { id: 'hybrid', label: '混合' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => void runSearch(undefined, { mode: m.id })}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition',
                (searchOptions.mode ?? 'fulltext') === m.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <select
            value={searchOptions.sort ?? 'created_at'}
            onChange={(e) =>
              void runSearch(undefined, {
                sort: e.target.value as 'relevance' | 'created_at' | 'liked_at',
              })
            }
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <option value="relevance">按相关度</option>
            <option value="created_at">按发布时间</option>
            <option value="liked_at">按点赞时间</option>
          </select>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-3 gap-1.5 text-xs">
        <select
          value={searchOptions.author ?? ''}
          onChange={(e) =>
            void runSearch(undefined, { author: e.target.value || undefined })
          }
          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="">全部作者</option>
          {authors.map((a) => (
            <option key={a.id} value={a.username}>
              @{a.username}
            </option>
          ))}
        </select>

        <select
          value={searchOptions.tags?.[0] ?? ''}
          onChange={(e) =>
            void runSearch(undefined, {
              tags: e.target.value ? [e.target.value] : [],
            })
          }
          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="">全部标签</option>
          {tags.map((t) => (
            <option key={t.id} value={t.name}>
              #{t.name} ({t.count})
            </option>
          ))}
        </select>

        <select
          value={searchOptions.mediaType ?? ''}
          onChange={(e) =>
            void runSearch(undefined, {
              mediaType: (e.target.value || undefined) as
                | 'photo'
                | 'video'
                | 'any'
                | 'none'
                | undefined,
            })
          }
          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="">全部媒体</option>
          <option value="photo">含图片</option>
          <option value="video">含视频</option>
          <option value="any">含任意媒体</option>
          <option value="none">纯文字</option>
        </select>
      </div>

      {/* Syntax quick chips */}
      <div className="flex flex-wrap items-center gap-1">
        <Filter className="mr-0.5 h-3 w-3 text-slate-400" />
        {SYNTAX_HINTS.map((hint) => (
          <button
            key={hint}
            type="button"
            onClick={() => appendHint(hint)}
            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 hover:border-blue-400 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
          >
            {hint}
          </button>
        ))}
      </div>

      {/* Count */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          {isSearching ? '搜索中...' : `找到 ${results.length} 条结果`}
        </span>
        {(query || searchOptions.author || searchOptions.tags?.length || searchOptions.mediaType) && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              void runSearch('', {
                author: undefined,
                tags: [],
                mediaType: undefined,
              });
            }}
            className="text-blue-600 hover:underline"
          >
            重置筛选
          </button>
        )}
      </div>

      {/* Results List */}
      <div className="space-y-2.5">
        {results.map((item) => (
          <PostCard key={item.post.id} item={item} />
        ))}
        {!isSearching && results.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
            没有匹配的帖子。尝试调整关键词或切换「混合」搜索模式。
          </div>
        )}
      </div>
    </div>
  );
};
