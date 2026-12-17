import React, { useEffect, useState } from 'react';
import { Bookmark, StickyNote } from 'lucide-react';
import { PostCard } from '@/components/PostCard';
import { searchService } from '@/core/search/searchService';
import { useAppStore } from '@/stores/useAppStore';
import type { SearchResult } from '@/types/models';
import { cn } from '@/utils/cn';

export const BookmarksView: React.FC = () => {
  const stats = useAppStore((s) => s.stats);
  const [filter, setFilter] = useState<'bookmarked' | 'notes'>('bookmarked');
  const [items, setItems] = useState<SearchResult[]>([]);

  useEffect(() => {
    const load = async () => {
      if (filter === 'bookmarked') {
        setItems(
          await searchService.search('', {
            bookmarkedOnly: true,
            sort: 'created_at',
          })
        );
      } else {
        setItems(
          await searchService.search('has:notes', { sort: 'created_at' })
        );
      }
    };
    void load();
  }, [filter, stats]);

  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-slate-800">
        <button
          type="button"
          onClick={() => setFilter('bookmarked')}
          className={cn(
            'inline-flex items-center gap-1 rounded-md px-3 py-1 font-medium',
            filter === 'bookmarked'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
              : 'text-slate-500'
          )}
        >
          <Bookmark className="h-3.5 w-3.5" />
          已收藏 ({stats.bookmarked})
        </button>
        <button
          type="button"
          onClick={() => setFilter('notes')}
          className={cn(
            'inline-flex items-center gap-1 rounded-md px-3 py-1 font-medium',
            filter === 'notes'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
              : 'text-slate-500'
          )}
        >
          <StickyNote className="h-3.5 w-3.5" />
          含笔记 ({stats.notes})
        </button>
      </div>

      <div className="space-y-2.5">
        {items.map((item) => (
          <PostCard key={item.post.id} item={item} />
        ))}
        {items.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
            {filter === 'bookmarked'
              ? '还没有收藏的帖子，在搜索结果中点击书签图标即可收藏。'
              : '还没有写过个人笔记，点击帖子上的笔记图标即可记录。'}
          </div>
        )}
      </div>
    </div>
  );
};
