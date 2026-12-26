import React, { useState } from 'react';
import {
  BookOpen,
  Bookmark,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Link as LinkIcon,
  Plus,
  Sparkles,
  StickyNote,
  Video,
  X,
} from 'lucide-react';
import { repo } from '@/database/repositories';
import { aiService } from '@/core/ai/aiService';
import { syncService } from '@/core/sync/syncService';
import { useAppStore } from '@/stores/useAppStore';
import { ReaderModal } from '@/components/ReaderModal';
import type { SearchResult } from '@/types/models';
import { cn, formatShortDate, getTweetUrl } from '@/utils/cn';

interface PostCardProps {
  item: SearchResult;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (postId: string) => void;
}

export const PostCard: React.FC<PostCardProps> = ({
  item,
  selectable = false,
  selected = false,
  onToggleSelect,
}) => {
  const { post, like, tags, note } = item;
  const refreshAll = useAppStore((s) => s.refreshAll);
  const showToast = useAppStore((s) => s.showToast);

  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(note?.content ?? '');
  const [addingTag, setAddingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [threading, setThreading] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);

  const handleToggleBookmark = async () => {
    const next = await repo.toggleBookmark(post.id);
    showToast(next ? '已加入收藏' : '已取消收藏');
    await refreshAll();
  };

  const handleSaveNote = async () => {
    await repo.saveNote(post.id, noteDraft);
    setEditingNote(false);
    showToast('笔记已保存');
    await refreshAll();
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tagDraft.trim();
    if (!trimmed) return;
    const tag = await repo.ensureTag(trimmed, false);
    await repo.attachTag(post.id, tag.id);
    setTagDraft('');
    setAddingTag(false);
    await refreshAll();
  };

  const handleRemoveTag = async (tagId: string) => {
    await repo.detachTag(post.id, tagId);
    await refreshAll();
  };

  const handleExtractAI = async () => {
    setExtracting(true);
    try {
      await aiService.classify(post.id);
      showToast('AI 知识提取与分类完成');
      await refreshAll();
    } catch (err) {
      showToast(`AI 提取失败: ${(err as Error).message}`);
    } finally {
      setExtracting(false);
    }
  };

  const handleReconstructThread = async () => {
    setThreading(true);
    try {
      const res = await syncService.reconstructThread(post.id);
      await refreshAll();
      showToast(
        res.partsCount > 1
          ? `Thread 还原成功：共拼接 ${res.partsCount} 条推文`
          : '该推文没有更早的作者自回复（已更新最新正文）'
      );
    } catch (err) {
      showToast(`还原 Thread 失败: ${(err as Error).message}`);
    } finally {
      setThreading(false);
    }
  };

  const tweetUrl = getTweetUrl(post.id, post.author.username);

  return (
    <>
      <article
        className={cn(
          'rounded-xl border bg-white p-3.5 shadow-xs transition dark:bg-slate-900/90',
          selected
            ? 'border-blue-500 ring-1 ring-blue-500/30'
            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            {selectable && (
              <input
                type="checkbox"
                checked={selected}
                onChange={() => onToggleSelect?.(post.id)}
                className="mt-1 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {post.author.name}
                </span>
                <span className="truncate text-xs text-slate-500">
                  @{post.author.username}
                </span>
                {post.collections?.includes('bookmark') && (
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
                    书签
                  </span>
                )}
                {post.isArticle && (
                  <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-medium text-purple-700 dark:bg-purple-950/70 dark:text-purple-300">
                    X Article
                  </span>
                )}
                {post.threadPosts && post.threadPosts.length > 1 && (
                  <span className="rounded bg-cyan-100 px-1.5 py-0.5 text-[10px] font-medium text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300">
                    Thread · {post.threadPosts.length} 条
                  </span>
                )}
                {like?.status === 'inactive' && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    已取消点赞
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span>{formatShortDate(post.createdAt)}</span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => setReaderOpen(true)}
              title="纯净阅读 / 导出 Markdown / 推至 clip.shameless.top"
              data-testid="open-reader-btn"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
            >
              <BookOpen className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleReconstructThread}
              disabled={threading}
              title="还原整串 Thread 长推"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-cyan-600 dark:hover:bg-slate-800"
            >
              <Layers
                className={cn(
                  'h-3.5 w-3.5',
                  threading && 'animate-pulse text-cyan-500'
                )}
              />
            </button>
            <button
              type="button"
              onClick={handleExtractAI}
              disabled={extracting}
              title="AI 提取摘要与主题"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-500 dark:hover:bg-slate-800"
            >
              <Sparkles
                className={cn(
                  'h-3.5 w-3.5',
                  extracting && 'animate-spin text-indigo-500'
                )}
              />
            </button>
            <button
              type="button"
              onClick={() => {
                setNoteDraft(note?.content ?? '');
                setEditingNote((v) => !v);
              }}
              title="个人笔记"
              className={cn(
                'rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800',
                note ? 'text-amber-500' : 'text-slate-400 hover:text-slate-600'
              )}
            >
              <StickyNote className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleBookmark}
              title={post.isBookmarked ? '取消收藏' : '加入收藏'}
              className={cn(
                'rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800',
                post.isBookmarked
                  ? 'text-blue-500'
                  : 'text-slate-400 hover:text-slate-600'
              )}
            >
              <Bookmark
                className={cn('h-3.5 w-3.5', post.isBookmarked && 'fill-current')}
              />
            </button>
            <a
              href={tweetUrl}
              target="_blank"
              rel="noreferrer"
              title="查看原帖"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Body */}
        <p className="mt-2 line-clamp-6 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200">
          {post.text}
        </p>

        {/* Nested Quote Tweet Card */}
        {post.quote && (
          <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 text-xs dark:border-slate-700/80 dark:bg-slate-800/50">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span>
                引用 {post.quote.authorName}{' '}
                <span className="text-slate-400">
                  @{post.quote.authorUsername}
                </span>
              </span>
              {post.quote.url && (
                <a
                  href={post.quote.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-500 hover:underline"
                >
                  原帖 ↗
                </a>
              )}
            </div>
            <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
              {post.quote.text}
            </p>
          </div>
        )}

        {/* Media & Links indicators */}
        {(post.media.length > 0 || post.urls.length > 0) && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            {post.media.some((m) => m.type === 'photo' || m.type === 'gif') && (
              <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">
                <ImageIcon className="h-3 w-3" />
                图片 ({post.media.filter((m) => m.type !== 'video').length})
              </span>
            )}
            {post.media.some((m) => m.type === 'video') && (
              <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">
                <Video className="h-3 w-3" />
                视频
              </span>
            )}
            {post.urls.slice(0, 2).map((u) => (
              <a
                key={u}
                href={u}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-[180px] items-center gap-1 truncate rounded bg-blue-50 px-1.5 py-0.5 text-blue-600 hover:underline dark:bg-blue-950/50 dark:text-blue-300"
              >
                <LinkIcon className="h-3 w-3 shrink-0" />
                <span className="truncate">{u.replace(/^https?:\/\//, '')}</span>
              </a>
            ))}
          </div>
        )}

        {/* AI Summary */}
        {post.aiExtraction && (
          <div className="mt-2.5 rounded-lg border border-indigo-100 bg-indigo-50/60 p-2.5 text-xs dark:border-indigo-900/50 dark:bg-indigo-950/30">
            <div className="flex items-center justify-between font-medium text-indigo-700 dark:text-indigo-300">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> AI 摘要
              </span>
              <span>重要度 {post.aiExtraction.importance}/5</span>
            </div>
            <p className="mt-1 text-slate-700 dark:text-slate-300">
              {post.aiExtraction.summary}
            </p>
          </div>
        )}

        {/* Personal Note */}
        {note && !editingNote && (
          <div className="mt-2 rounded-lg border border-amber-200/70 bg-amber-50/60 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-200">
            <span className="font-medium">笔记：</span>
            {note.content}
          </div>
        )}

        {editingNote && (
          <div className="mt-2 space-y-1.5">
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={2}
              placeholder="写下你的思考或研究笔记..."
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditingNote(false)}
                className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveNote}
                className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
              >
                保存笔记
              </button>
            </div>
          </div>
        )}

        {/* Tags */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag.id}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: tag.color }}
              />
              #{tag.name}
              <button
                type="button"
                onClick={() => handleRemoveTag(tag.id)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-100"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}

          {addingTag ? (
            <form onSubmit={handleAddTag} className="inline-flex items-center gap-1">
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                placeholder="标签名"
                autoFocus
                className="w-20 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] text-white"
              >
                添加
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAddingTag(true)}
              className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-slate-500 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700"
            >
              <Plus className="h-2.5 w-2.5" />
              标签
            </button>
          )}
        </div>
      </article>

      {readerOpen && (
        <ReaderModal item={item} onClose={() => setReaderOpen(false)} />
      )}
    </>
  );
};
